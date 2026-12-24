import { useStore } from '../context/Store.jsx';
import { newId } from '../services/storage.js';
import { Field, need, useForm } from './ui.jsx';
const REASONS = { product: ['Wrong photo', 'Wrong fitment', 'Wrong price or stock', 'Not a genuine part', 'Something else'], shop: ['Closed or moved', 'Wrong location', 'Wrong contact details', 'Not a real shop', 'Something else'] };
export default function ReportForm({ about, onDone }) {
  const { put, toast, account, online } = useStore();
  const form = useForm({ reason: REASONS[about.kind][0], text: '' }, { text: need('what is wrong') });
  const send = async (e) => { e.preventDefault(); if (!form.check()) return; try { await put('reports', { id: newId('report'), ...about, ...form.values, by: account?.name || 'Guest', at: Date.now() }); toast(online ? 'Report sent to Sparefixer' : 'Report saved for the admin on this device'); onDone(); } catch (err) { form.setErrors({ text: err.message }); } };
  return <form className="form" onSubmit={send}><Field label="Reason" name="reason" as="select" form={form}>{REASONS[about.kind].map((r) => <option key={r}>{r}</option>)}</Field><Field label="What is wrong?" name="text" as="textarea" form={form} /><button className="btn">Send report</button></form>;
}
