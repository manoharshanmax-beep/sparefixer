import { useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus } from 'lucide-react';
import { saveOrderPhoto } from '../services/storage.js';
import { Dialog, Note, Stored } from './ui.jsx';

const TYPES = 'image/jpeg,image/png,image/webp', touch = () => matchMedia('(pointer: coarse)').matches;
// One photo that an order needs. `kind` is 'vehicle' or 'part', `onChange` gets the id of the saved photo, or '' when it was removed.
export default function OrderPhoto({ kind, label, hint, value, missing, onChange }) {
  const [busy, setBusy] = useState(null), [problem, setProblem] = useState(''), [warn, setWarn] = useState(''), [cam, setCam] = useState(false), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const add = async (file) => {
    if (!file) return;
    const url = URL.createObjectURL(file); setBusy({ url, done: 0 }); setProblem(''); setWarn('');
    try { const r = await saveOrderPhoto(file, kind, (done) => alive.current && setBusy((b) => b && { ...b, done })); if (!alive.current) return; await onChange(r.id); setWarn(r.warn || ''); } catch (e) { if (alive.current) setProblem(e.message); }
    URL.revokeObjectURL(url); if (alive.current) setBusy(null);
  };
  const pick = (props) => <input type="file" accept={TYPES} className="sr" disabled={!!busy} {...props} onChange={(e) => { add(e.target.files[0]); e.target.value = ''; }} />, webcam = !touch() && !!navigator.mediaDevices?.getUserMedia;
  const buttons = <div className="row">{webcam ? <button type="button" className="btn line sm" disabled={!!busy} onClick={() => setCam(true)}><Camera size={17} aria-hidden="true" />Take photo</button> : <label className="btn line sm"><Camera size={17} aria-hidden="true" />Take photo{pick({ capture: 'environment' })}</label>}
    <label className="btn line sm"><ImagePlus size={17} aria-hidden="true" />{value ? 'Replace image' : 'Choose from gallery'}{pick()}</label>{value && !busy && <button type="button" className="link small" onClick={() => { setWarn(''); onChange(''); }}>Remove image</button>}</div>;
  return <div className="order-photo" data-missing={missing && !value ? '' : undefined}><div className="photo">{busy ? <img src={busy.url} alt="" style={{ opacity: .5 }} /> : value ? <Stored id={value} alt={label} /> : <Camera size={30} aria-hidden="true" />}</div>
    <div className="stack-s" style={{ minWidth: 0 }}><div><b>{label}</b><p className="small soft">{hint}</p></div>
      {busy && <div role="status"><progress value={busy.done} max="1" aria-label="Upload" /><span className="small soft">{busy.done < 1 ? `Uploading, ${Math.round(busy.done * 100)}%` : 'Checking the photo'}</span></div>}{buttons}
      {problem && <p className="err" role="alert">{problem}</p>}{missing && !value && !problem && !busy && <p className="err" role="alert">This photo is needed before you can order.</p>}{warn && <Note kind="warn">{warn}</Note>}</div>
    {cam && <Webcam title={label} onShot={(f) => { setCam(false); add(f); }} onClose={() => setCam(false)} />}</div>;
}
// A computer has no camera app that a file button could open, so the picture is taken here.
function Webcam({ title, onShot, onClose }) {
  const video = useRef(null), [problem, setProblem] = useState(''), [on, setOn] = useState(false);
  useEffect(() => {
    let stream, gone = false;
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 } } }).then((s) => { if (gone) return s.getTracks().forEach((t) => t.stop()); stream = s; video.current.srcObject = s; video.current.play(); }, () => setProblem('The camera could not be opened. Allow it for this site beside the address bar, or choose a photo from your files.'));
    return () => { gone = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  const shoot = () => { const v = video.current, c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0); c.toBlob((b) => onShot(new File([b], 'photo.jpg', { type: 'image/jpeg' })), 'image/jpeg', 0.92); };
  return <Dialog title={title} onClose={onClose}><div className="stack">{problem ? <Note kind="warn">{problem}</Note> : <video ref={video} muted playsInline onPlaying={() => setOn(true)} style={{ width: '100%', borderRadius: 12, background: '#000' }} />}<button type="button" className="btn" disabled={!on} onClick={shoot}><Camera size={18} aria-hidden="true" />Take photo</button></div></Dialog>;
}
