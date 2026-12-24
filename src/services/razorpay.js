// Opens Razorpay's own window. The card or UPI details go to Razorpay and never touch this site.
let script;
const razorpay = () => (script ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js'; s.onload = ok; s.onerror = () => { script = null; s.remove(); no(Object.assign(Error('The payment window did not load. Check your internet and try again.'), { closed: true })); }; document.head.append(s); }));

// `method` opens the window on one way to pay ('upi', 'card', 'netbanking', 'wallet'). `checking` runs once Razorpay has answered.
// Razorpay's answer alone is never taken as paid: the server checks its signature, and Razorpay itself, first.
export async function payOnline(server, pay, ref, method, checking) {
  await razorpay();
  return new Promise((ok, no) => {
    let why = '';
    const w = new window.Razorpay({ key: pay.key, order_id: pay.orderId, amount: pay.amount, currency: pay.currency, name: pay.name, description: pay.description, prefill: { ...pay.prefill, ...(method && { method }) }, theme: { color: '#ff5a1f' },
      handler: (r) => { checking?.(); server('POST', `/orders/${ref}/paid`, { razorpay_order_id: r.razorpay_order_id, razorpay_payment_id: r.razorpay_payment_id, razorpay_signature: r.razorpay_signature }).then(ok, no); },
      modal: { ondismiss: () => no(Object.assign(Error(why || 'You closed the payment window.'), { closed: true })) } });
    w.on('payment.failed', (r) => { why = r?.error?.description || ''; }); // Razorpay shows it too and offers another try itself
    w.open();
  });
}
