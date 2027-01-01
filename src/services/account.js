// Rules about one person's own things, the same with and without the marketplace server. Covered by `npm test`.
// ---- Kinds of accounts ----
export const ROLES = { customer: 'Customer', seller: 'Spare parts seller', mechanic: 'Mechanic', provider: 'Service provider', centre: 'Authorised service centre', admin: 'Administrator' };
export const isSeller = (a) => ['seller', 'mechanic', 'provider', 'centre'].includes(a?.role);
// How hard a password is to guess, from 0 to 4. Only advice: the server asks for 10 characters and nothing else.
export function strength(p) {
  const s = String(p).trim(), kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z\d]/].filter((r) => r.test(s)).length, easy = /password|qwerty|12345|54321|abcde|sparefixer|admin|(.)\1{3}/i.test(s) || new Set(s.toLowerCase()).size < 6;
  return s.length < 10 ? 0 : easy ? 1 : Math.min(4, 1 + (s.length > 11) + (s.length > 15) + (kinds > 2));
}
// ---- Profile ----
export const AGE = [13, 110];
export const isAge = (v) => (v === '' || v == null || (/^\d{1,3}$/.test(String(v).trim()) && +v >= AGE[0] && +v <= AGE[1]) ? '' : `Enter your age in whole years, from ${AGE[0]} to ${AGE[1]}`);
export const isName = (v) => (/\p{L}.*\p{L}/u.test(String(v || '')) && !/\d/.test(v) ? '' : 'Enter your full name, in letters');
// What a customer still has to fill in. Signing in with a code gives the name “Customer 1234”, which is not a real one.
// Age is optional, so it is asked along with something else and never opens a window by itself.
export const missing = (a) => { const l = a.role !== 'customer' || a.profiled ? [] : [isName(a.name) && 'name', !a.phone && 'phone'].filter(Boolean); return l.length && a.age == null ? [...l, 'age'] : l; };
