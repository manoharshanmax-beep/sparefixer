import { useEffect, useState } from 'react';
import { BellOff, BellRing } from 'lucide-react';
import { useStore } from '../context/Store.jsx';
import { alertsOn, canAlert, turnOffAlerts, turnOnAlerts } from '../services/alerts.js';

// Asks once per place to switch on alerts, and is gone when they are on. `full` stays, to switch them off again.
export default function Alerts({ children, full }) {
  const { pushKey, toast } = useStore(), [on, setOn] = useState(null), [busy, setBusy] = useState(false);
  useEffect(() => { alertsOn().then(setOn, () => setOn(false)); }, []);
  const phone = /iP(hone|ad)/.test(navigator.userAgent);
  if (!pushKey || on === null || (on && !full) || !(canAlert() || phone)) return null; // no server, or a browser without alerts
  const flip = async () => { setBusy(true); try { await (on ? turnOffAlerts() : turnOnAlerts(pushKey)); setOn(!on); if (on) toast('Alerts are off on this device'); } catch (e) { toast(e.message); } setBusy(false); };
  const Icon = on ? BellRing : BellOff;
  return <section className="sheet between alerts"><div className="row-s" style={{ flexWrap: 'nowrap', minWidth: 0 }}><Icon size={22} aria-hidden="true" /><div><b>{on ? 'Alerts are on for this device' : children}</b><p className="small soft">{on ? 'They also come while Sparefixer is closed.' : canAlert() ? 'It comes on this device at once, also while Sparefixer is closed.' : 'On an iPhone, first add Sparefixer to your Home Screen: Share, then Add to Home Screen. Then open it from there.'}</p></div></div>
    {canAlert() && <button className={`btn sm ${on ? 'line' : ''}`} disabled={busy} onClick={flip}>{busy ? 'One moment' : on ? 'Turn off' : 'Turn on alerts'}</button>}</section>;
}
