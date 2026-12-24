import { useState } from 'react';
import { Camera, ImagePlus } from 'lucide-react';
import { savePhoto } from '../services/storage.js';
import { Stored } from './ui.jsx';

// photos: list of photo ids. The first tile marked "Cover" is the one shown on cards.
export default function PhotoUpload({ photos, onChange, cover, onCover, max = 8, label = 'photo' }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const add = async (files, replace) => {
    setBusy(true); setError('');
    let list = [...photos], main = cover;
    try {
      for (const f of [...files].slice(0, replace ? 1 : max - photos.length)) {
        const id = await savePhoto(f);
        if (replace) { list = list.map((x) => (x === replace ? id : x)); if (main === replace) main = id; } else list.push(id);
        if (!main) main = id;
      }
    } catch (e) { setError(e.message); }
    onChange(list, main); setBusy(false);
  };
  const drop = (id) => { const list = photos.filter((x) => x !== id); onChange(list, cover === id ? list[0] : cover); };
  const input = (props, on) => <input type="file" accept="image/*" className="sr" {...props} onChange={(e) => { on(e.target.files); e.target.value = ''; }} />;
  return (
    <div className="stack-s">
      {photos.length > 0 && <div className="pics">{photos.map((id) => <figure key={id}><div className={`photo cover ${id === cover && onCover ? 'on' : ''}`} style={{ aspectRatio: 1 }}><Stored id={id} alt={label} /></div>
        <figcaption>{onCover && max > 1 && (id === cover ? <b>Cover</b> : <button type="button" className="link" onClick={() => onCover(id)}>Make cover</button>)}<label className="link" style={{ cursor: 'pointer' }}>Replace{input({}, (f) => f.length && add(f, id))}</label><button type="button" className="link" onClick={() => drop(id)}>Remove</button></figcaption></figure>)}</div>}
      {photos.length < max && <div className="row"><label className="btn line sm" style={{ cursor: 'pointer' }}><Camera size={17} />Take {label}{input({ capture: 'environment' }, (f) => f.length && add(f))}</label><label className="btn line sm" style={{ cursor: 'pointer' }}><ImagePlus size={17} />Upload {label}{input({ multiple: max > 1 }, (f) => f.length && add(f))}</label>{busy && <span className="small soft" role="status">Saving photo</span>}</div>}
      {error && <p className="err" role="alert">{error}</p>}
    </div>
  );
}
