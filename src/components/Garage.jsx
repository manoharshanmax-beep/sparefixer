import { useState } from 'react';
import { useStore } from '../context/Store.jsx';
import { plain, vehicleDetail, vehicleName } from '../services/fitment.js';
import { plural } from '../services/text.js';
import { Confirm, Dialog, Plate } from './ui.jsx';
import VehiclePicker from './VehiclePicker.jsx';

// The saved vehicles with everything that can be done to them. `onUse` runs after one is chosen.
export default function Garage({ onUse }) {
  const { data, vehicle, pickVehicle, clearVehicle, mainVehicle, editVehicle, toast } = useStore(), [gone, setGone] = useState(null), [edit, setEdit] = useState(null);
  const use = (v) => { pickVehicle(v); if (onUse) onUse(v); else toast(`Showing parts for your ${vehicleName(v)}`, { label: 'See parts', to: '/parts' }); };
  return <><div className="sheet rows" style={{ paddingBlock: 4 }}>{data.vehicles.map((v) => { const on = v.id === vehicle?.id; return <div key={v.id} className="between" style={{ paddingBlock: 16 }}>
    <div className="stack-s"><span className="row-s" style={{ flexWrap: 'wrap' }}><Plate vehicle={v} />{on && <span className="tag ok">In use</span>}{v.id === data.mainId && <span className="tag">Default</span>}</span><span className="small soft">{v.make}{vehicleDetail(v) && `, ${vehicleDetail(v)}`}</span></div>
    <div className="row" style={{ gap: 16 }}>{on ? <button className="btn line sm" onClick={() => { clearVehicle(); toast('No vehicle selected. Parts for every vehicle are shown.'); }}>Stop using it</button> : <button className="btn sm" onClick={() => use(v)}>Use this vehicle</button>}
      {v.id !== data.mainId && <button className="link small" onClick={() => { mainVehicle(v.id); toast(`The ${vehicleName(v)} is your default vehicle`); }}>Set as default</button>}<button className="link small" onClick={() => setEdit(v)}>Edit</button><button className="link small" onClick={() => setGone(v)}>Remove</button></div></div>; })}</div>
    {gone && <RemoveVehicle vehicle={gone} onClose={() => setGone(null)} />}
    {edit && <Dialog className="wide" title={`Edit your ${edit.model}`} onClose={() => setEdit(null)}><VehiclePicker start={(({ type, make, model }) => ({ type, make, model }))(plain(edit))} onDone={(v) => { editVehicle(edit.id, v); setEdit(null); toast(v.id === edit.id ? 'Nothing changed' : `Changed to ${vehicleName(v)}. The parts shown and your cart were checked again.`); }} /></Dialog>}</>;
}

export function RemoveVehicle({ vehicle: v, onClose }) {
  const { data, dropVehicle, toast } = useStore(), waiting = data.cart.filter((l) => l.vehicle?.id === v.id).length;
  return <Confirm title="Are you sure you want to remove this vehicle?" text={`${vehicleName(v)}. Your past orders stay as they are.${waiting ? ` ${plural(waiting, 'part')} in your cart ${waiting > 1 ? 'are' : 'is'} for it: ${waiting > 1 ? 'they stay' : 'it stays'} there, but cannot be ordered until you add the vehicle back.` : ''}`} action="Remove vehicle" keep="Cancel" onClose={onClose} onYes={() => { dropVehicle(v.id); toast(`${vehicleName(v)} removed`); }} />;
}
