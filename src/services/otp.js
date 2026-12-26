// The sign-in code of a copy without a server: shown on the screen and checked here, by the same rules as on the server.
const LIFE = 6e5, TRIES = 3, KEY = 'sparefixer:otp', codes = {};
const load = () => { try { return JSON.parse(sessionStorage.getItem(KEY)) || {}; } catch { return {}; } }, save = (all) => { try { sessionStorage.setItem(KEY, JSON.stringify(all)); } catch { /* storage is blocked */ } };
const no = (message, code, left) => { throw Object.assign(Error(message), { code, left }); };
export const incorrect = (left) => (left > 0 ? no(`Incorrect OTP. You have ${left} ${left === 1 ? 'attempt' : 'attempts'} remaining.`, 'wrong', left) : no('Too many incorrect attempts. Please log in again.', 'locked', 0));
// A new code keeps the count of wrong tries, unless the last sign-in ended or ran out.
export function demoCode(phone) {
  const all = load(), old = all[phone], n = old && old.until > Date.now() && old.n < TRIES ? old.n : 0;
  codes[phone] = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, '0');
  save({ ...all, [phone]: { n, until: Date.now() + LIFE } });
  return { shown: codes[phone], lasts: LIFE / 1000, wait: 30, left: TRIES - n };
}
export function demoCheck(phone, code) {
  const all = load(), at = all[phone];
  if (!at || at.until < Date.now()) no('This OTP has expired. Press “Resend OTP” to get a new one.', 'expired');
  if (code === codes[phone] && at.n < TRIES) { delete all[phone]; delete codes[phone]; return save(all); }
  save({ ...all, [phone]: { ...at, n: at.n + 1 } });
  return incorrect(TRIES - at.n - 1);
}
