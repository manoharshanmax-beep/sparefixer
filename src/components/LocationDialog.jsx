import { useState } from 'react';
import { ArrowLeft, Building2, House, LocateFixed, MapPin, Plus, TriangleAlert } from 'lucide-react';
import { load } from '../services/storage.js';
import AddressForm, { AddressLines, RoadsideForm } from './AddressForm.jsx';
import { Dialog } from './ui.jsx';

const WAYS = {
  live: [LocateFixed, 'Live location', 'Right where you are now', 'Your live location'],
  home: [House, 'Home', 'Your house or flat', 'Home address'],
  work: [Building2, 'Office', 'Your shop or workplace', 'Office address'],
  roadside: [TriangleAlert, 'Roadside location', 'Broken down on the way? We come to your vehicle', 'Where is your vehicle?'],
  other: [MapPin, 'Other location', 'A friend, a mechanic or anywhere else', 'Other address'],
  new: [Plus, 'Add new address', 'Choose its type and save it', 'New address'],
};
const wayOf = (a) => (a.kind !== 'roadside' ? a.kind || 'home' : a.details?.handover === 'here' ? 'live' : 'roadside');

// Where should it go? First the kind of place, and only then the window for it. `edit` opens a saved address straight away.
// `saved` are the addresses to offer again, and `once` is there at the checkout, where one can be for this order only.
export default function LocationDialog({ edit, saved = [], once, action, onUse, onSave, onClose }) {
  const [way, setWay] = useState(edit ? wayOf(edit) : ''), [kind, setKind] = useState(''), [fresh, setFresh] = useState(false);
  const is = way === 'new' ? kind : way, known = way === 'new' || fresh || edit ? [] : saved.filter((a) => wayOf(a) === way);
  const back = () => { setWay(''); setKind(''); setFresh(false); }, form = { start: edit || { pin: load('pin', '') }, action, once: once && (!edit || edit.once), onSave };
  return <Dialog className={way ? 'mid' : ''} title={way ? WAYS[way][3] : 'Where should it go?'} onClose={onClose}><div className="stack">
    {!way && <div className="stack-s">{Object.entries(WAYS).map(([k, [I, name, text]]) => <button key={k} type="button" className="pick" onClick={() => setWay(k)}><I size={22} aria-hidden="true" style={{ flex: 'none', color: 'var(--orange-text)' }} /><span><b>{name}</b><br /><span className="small soft">{text}</span></span></button>)}</div>}
    {way && !edit && <button type="button" className="link small row-s" style={{ justifySelf: 'start' }} onClick={back}><ArrowLeft size={15} aria-hidden="true" />Choose another kind of place</button>}
    {way === 'new' && <div className="stack-s"><span className="legend">What kind of address is it?</span><div className="chips" role="radiogroup" aria-label="Address type">{['home', 'work', 'roadside', 'other'].map((k) => <label key={k} className="chip"><input type="radio" name="address-kind" checked={kind === k} onChange={() => setKind(k)} />{{ home: 'Home', work: 'Office', roadside: 'Roadside', other: 'Other' }[k]}</label>)}</div></div>}
    {known.length > 0 ? <>{known.map((a) => <div key={a.id} className="sheet stack-s"><AddressLines a={a} /><button type="button" className="btn sm" style={{ justifySelf: 'start' }} onClick={() => onUse(a)}>Use this address</button></div>)}<button type="button" className="btn line" style={{ justifySelf: 'start' }} onClick={() => setFresh(true)}><Plus size={17} aria-hidden="true" />Enter another one</button></>
      : is && (['live', 'roadside'].includes(is) ? <RoadsideForm key={is} road={is === 'roadside'} {...form} /> : <AddressForm key={is} kind={is} {...form} />)}
  </div></Dialog>;
}
