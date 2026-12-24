// Push notifications through Firebase, only when its public settings were given at build time.
import { call } from './api.js';

const config = import.meta.env.VITE_FIREBASE_CONFIG ? JSON.parse(import.meta.env.VITE_FIREBASE_CONFIG) : null, vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;
export const pushReady = () => !!(config && vapidKey && 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window);
export async function turnOnPush() {
  if ((await Notification.requestPermission()) !== 'granted') throw Error('Notifications are blocked for this site. Allow them from the icon beside the address bar.');
  const [{ initializeApp }, { getMessaging, getToken }, serviceWorkerRegistration] = await Promise.all([import('@firebase/app'), import('@firebase/messaging'), navigator.serviceWorker.ready]);
  await call('PUT', '/me/push', { token: await getToken(getMessaging(initializeApp(config)), { vapidKey, serviceWorkerRegistration }) });
}
