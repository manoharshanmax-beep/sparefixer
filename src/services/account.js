// Rules about one person's own things, the same with and without the marketplace server. Covered by `npm test`.
// ---- Kinds of accounts ----
export const ROLES = { customer: 'Customer', seller: 'Spare parts seller', mechanic: 'Mechanic', provider: 'Service provider', centre: 'Authorised service centre', admin: 'Administrator' };
export const isSeller = (a) => ['seller', 'mechanic', 'provider', 'centre'].includes(a?.role);
// ---- Profile ----
export const AGE = [13, 110];
export const isAge = (v) => (v === '' || v == null || (/^\d{1,3}$/.test(String(v).trim()) && +v >= AGE[0] && +v <= AGE[1]) ? '' : `Enter your age in whole years, from ${AGE[0]} to ${AGE[1]}`);
export const isName = (v) => (/\p{L}.*\p{L}/u.test(String(v || '')) && !/\d/.test(v) ? '' : 'Enter your full name, in letters');
// What a customer still has to fill in. Signing in with a code gives the name “Customer 1234”, which is not a real one.
// Age is optional, so it is asked along with something else and never opens a window by itself.
export const missing = (a) => { const l = a.role !== 'customer' || a.profiled ? [] : [isName(a.name) && 'name', !a.phone && 'phone'].filter(Boolean); return l.length && a.age == null ? [...l, 'age'] : l; };
