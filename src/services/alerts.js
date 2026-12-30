// Alerts on this device, also while the site is closed. The server's side is worker/push.js.
import { api } from './storage.js';

export const canAlert = () => 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window;
const worker = async () => (await navigator.serviceWorker.ready).pushManager, mine = async () => (await worker()).getSubscription();
const text = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');

export const alertsOn = async () => canAlert() && Notification.permission === 'granted' && !!(await mine());
export async function turnOnAlerts(key) {
  if ((await Notification.requestPermission()) !== 'granted') throw Error('Notifications are blocked for this site. Allow them from the icon beside the address bar.');
  await renewAlerts(key, true);
}
// Tells the server on each visit which sign-in this device has now. After the server was set up again its key is another one, and the device asks for a new address.
export async function renewAlerts(key, make) {
  let s = await mine();
  if (!s && !make) return;
  if (s?.options.applicationServerKey && text(s.options.applicationServerKey) !== key) { await s.unsubscribe(); s = null; }
  s ||= await (await worker()).subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await api('POST', 'push', { endpoint: s.endpoint });
}
export async function turnOffAlerts(tell = true) {
  const s = await mine();
  if (s && tell) await api('DELETE', 'push', { endpoint: s.endpoint });
  await s?.unsubscribe();
}
