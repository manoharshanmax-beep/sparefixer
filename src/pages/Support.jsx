import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CreditCard, Mail, MessageCircle, Package, PhoneCall, Store, Truck, Wrench } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { EMAIL, PHONE, PHONE_TEXT } from '../data/contact.js';
import { isName } from '../services/account.js';
import { HEAD } from '../services/head.js';
import { newId } from '../services/storage.js';
import { Field, isPhone, need, Note, useForm, useSeo } from '../components/ui.jsx';

// What a question can be about. `text` starts the message.
const TOPICS = { order: [Package, 'An order', 'Order question'], product: [Wrench, 'A product', 'Product question'], delivery: [Truck, 'Delivery', 'Delivery question'], payment: [CreditCard, 'Payment', 'Payment question'], sell: [Store, 'Selling with you', 'Wants to sell'] };

// The name and number are filled in as soon as the server has said who this is.
export default function Support() { return <Page key={useStore().account?.id || ''} />; }
function Page() {
  const { account, put, online } = useStore(), [q] = useSearchParams(), order = /^SF\w+$/.test(q.get('order') || '') ? q.get('order') : '', [topic, setTopic] = useState(TOPICS[q.get('topic')] ? q.get('topic') : order ? 'order' : ''), [state, setState] = useState(''), [problem, setProblem] = useState('');
  const form = useForm({ order, name: account && !isName(account.name) ? account.name : '', phone: account?.phone || '', text: '' }, { name: need('your name'), phone: isPhone, text: need('your question') }), v = form.values;
  useSeo(...HEAD.support);
  const send = async (e) => {
    e.preventDefault(); if (!topic) return setProblem('Choose what your question is about.'); if (!form.check()) return;
    setState('busy'); setProblem(''); const about = ['order', 'delivery', 'payment'].includes(topic) && v.order.trim().toUpperCase();
    try { await put('reports', { id: newId('report'), kind: 'support', ref: about || 'support', label: about ? `Order ${about}` : TOPICS[topic][1], reason: TOPICS[topic][2], text: `${v.text.trim()} Call ${v.phone}`, by: v.name.trim(), at: Date.now() }); setState('sent'); } catch (err) { setProblem(err.message); setState(''); }
  };
  return <div className="wrap page stack-l"><div><h1>Customer service</h1><p className="soft measure">Ask about an order, a part, a delivery or a payment. Calling is the quickest.</p></div>
    <div className="ways three"><a className="pick" href={`tel:${PHONE}`}><PhoneCall size={24} aria-hidden="true" /><span><b>Call us</b><br /><span className="num">{PHONE_TEXT}</span></span></a>
      <a className="pick" href={`mailto:${EMAIL}${order ? `?subject=${encodeURIComponent('Order ' + order)}` : ''}`}><Mail size={24} aria-hidden="true" /><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}><b>Email us</b><br />{EMAIL}</span></a>
      <a className="pick" href={`https://wa.me/${PHONE.slice(1)}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={24} aria-hidden="true" /><span><b>WhatsApp</b><br />Message this number</span></a></div>
    {state === 'sent' ? <Note kind="ok"><b>We have your question.</b> {online ? `We call ${v.phone} back.` : 'This copy of the site has no server, so it is saved only in this browser.'} <button className="link" onClick={() => { form.set('text', ''); setState(''); }}>Ask something else</button></Note>
      : <form className="sheet form" style={{ maxWidth: 760 }} noValidate onSubmit={send}><h2>Send a question</h2><fieldset className="stack-s"><legend className="legend" style={{ marginBottom: 8 }}>What is it about?</legend><div className="chips">{Object.entries(TOPICS).map(([k, [I, name]]) => <label key={k} className="chip"><input type="radio" name="topic" checked={topic === k} onChange={() => { setTopic(k); setProblem(''); }} /><I size={16} aria-hidden="true" />{name}</label>)}</div></fieldset>
        {topic && !['product', 'sell'].includes(topic) && <Field label="Order number (optional)" name="order" form={form} autoCapitalize="characters" hint="It starts with SF. You find it in My orders." />}
        {topic === 'product' && <p className="small soft">Write your vehicle’s model, year and engine, and the number printed on the old part.</p>}
        {topic === 'sell' && <p className="small soft">Write the name of your shop, its town and what you sell. We call you, check the shop and give you an account.</p>}
        <div className="cols"><Field label="Your name" name="name" form={form} autoComplete="name" /><Field label="Mobile number" name="phone" type="tel" form={form} autoComplete="tel" /></div><Field label="Your question" name="text" as="textarea" form={form} maxLength={900} />
        {problem && <Note kind="bad">{problem}</Note>}<button className="btn" style={{ justifySelf: 'start' }} disabled={state === 'busy'}>{state === 'busy' ? 'Sending' : 'Send question'}</button></form>}
    <p className="soft">Quick answers: <Link className="link" to="/account/orders">Track, cancel or return an order</Link>, <Link className="link" to="/shipping">Shipping and delivery</Link>, <Link className="link" to="/returns">Returns and refunds</Link>, <Link className="link" to="/faq">Common questions</Link>. You also find us on <a className="link" href="https://www.instagram.com/sparefixer/" target="_blank" rel="noopener noreferrer">Instagram</a>.</p></div>;
}
