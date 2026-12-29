// Where Sparefixer delivers. Each entry is the start of a PIN code, so edit this list to add or drop an area.
let pins = ['6250', '6251', /* Madurai */ '6262', /* Sattur */ '6285' /* Kovilpatti */];
export let AREA = 'Madurai, Sattur and Kovilpatti';
export const delivers = (pin, area = pins) => area.some((start) => String(pin || '').startsWith(start));
// With the marketplace server an administrator sets the area in the website settings.
export function setArea(list, name) { pins = list; AREA = name; }

// A roadside stop often has no PIN code, so the distance to one of these towns decides as well.
// shortcut: a fixed list and one distance for all, move it into the website settings when the area grows
const TOWNS = [[9.9252, 78.1198], [9.3562, 77.9245], [9.1756, 77.8687]];
export const ROADSIDE_KM = 25;
const km = (p, [lat, lng]) => Math.hypot((p.lat - lat) * 111.2, (p.lng - lng) * 111.2 * Math.cos((lat * Math.PI) / 180));
export const reaches = (a, area) => delivers(a.pin, area) || (a.kind === 'roadside' && !!a.point && TOWNS.some((t) => km(a.point, t) <= ROADSIDE_KM));
export const cannotReach = (a, name = AREA) => (a.kind === 'roadside' ? `We do not reach this spot yet, only up to ${ROADSIDE_KM} km around ${name}.` : `We do not deliver to ${a.pin} yet, only in the ${name} area.`);

// ---- What an address and a roadside stop can say ----
export const KINDS = { home: 'Home', work: 'Office', other: 'Other' };
export const HANDOVER = { here: 'Bring it to the pinned location', call: 'Call me on arrival', pin: 'Meet me at the pinned location', mechanic: 'Deliver to my mechanic', workshop: 'Deliver to a nearby workshop' };
export const REASONS = ['Ordered by mistake', 'Selected the wrong spare part', 'Selected the wrong vehicle', 'Product is incompatible with my vehicle', 'Incorrect delivery address', 'Delivery is taking too long', 'Found a better price elsewhere', 'Product is no longer required', 'Purchased from a nearby shop', 'My vehicle has already been repaired', 'Payment-related issue', 'Seller requested cancellation', 'Delivery charges are too high', 'Other reason'];
export const RETURN_REASONS = ['It is damaged or broken', 'It does not fit my vehicle', 'The wrong part was sent', 'It does not work', 'I do not need it any more'];
// The text counts only for “Other reason”, where it is needed. Answers { reason } to save, or { error }.
export function cancelReason(reason, text = '') {
  if (!REASONS.includes(reason)) return { error: 'Choose a reason' };
  if (reason !== REASONS.at(-1)) return { reason };
  return text.trim() ? { reason: `Other reason: ${text.trim().slice(0, 500)}` } : { error: 'Tell us why you are cancelling' };
}
