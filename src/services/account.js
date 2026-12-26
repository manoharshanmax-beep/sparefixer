// Rules about one person's own things, the same with and without the marketplace server. Covered by `npm test`.
// ---- Garage: `vehicleId` is the vehicle parts are shown for now, `mainId` the default one, chosen when someone signs in ----
export const addVehicle = (d, v, max) => ({ vehicles: d.vehicles.some((x) => x.id === v.id) ? d.vehicles : [v, ...d.vehicles].slice(0, max), vehicleId: v.id, mainId: d.vehicles.length ? d.mainId : v.id });
// Never moves on to another vehicle by itself. Cart lines stay and say that their vehicle is gone.
export const dropVehicle = (d, id) => ({ vehicles: d.vehicles.filter((v) => v.id !== id), vehicleId: d.vehicleId === id ? null : d.vehicleId, mainId: d.mainId === id ? null : d.mainId });
// A corrected vehicle takes the place of the old one, also in the cart, where its fit is checked again.
export function editVehicle(d, id, v) {
  if (id === v.id) return {};
  const at = (x) => (x === id ? v.id : x), seen = new Set();
  const moved = (list) => list.map((l) => (l.vehicle?.id === id ? { ...l, key: `${l.id}@${v.id}`, vehicle: v } : l)).filter((l) => !seen.has(l.key) && seen.add(l.key));
  return { vehicles: d.vehicles.filter((x) => x.id !== v.id).map((x) => (x.id === id ? v : x)), vehicleId: at(d.vehicleId), mainId: at(d.mainId), cart: moved(d.cart), later: moved(d.later) };
}

// ---- Profile ----
export const AGE = [13, 110];
export const isAge = (v) => (v === '' || v == null || (/^\d{1,3}$/.test(String(v).trim()) && +v >= AGE[0] && +v <= AGE[1]) ? '' : `Enter your age in whole years, from ${AGE[0]} to ${AGE[1]}`);
export const isName = (v) => (/\p{L}.*\p{L}/u.test(String(v || '')) && !/\d/.test(v) ? '' : 'Enter your full name, in letters');
// What a customer still has to fill in. Signing in with a code gives the name “Customer 1234”, which is not a real one.
// Age is optional, so it is asked along with something else and never opens a window by itself.
export const missing = (a) => { const l = a.role !== 'customer' || a.profiled ? [] : [isName(a.name) && 'name', !a.phone && 'phone'].filter(Boolean); return l.length && a.age == null ? [...l, 'age'] : l; };
