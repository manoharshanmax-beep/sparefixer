// Where Sparefixer delivers. Each entry is the start of a PIN code, so edit this list to add or drop an area.
let pins = ['6250', '6251', /* Madurai */ '6262', /* Sattur */ '6285' /* Kovilpatti */];
export let AREA = 'Madurai, Sattur and Kovilpatti';
export const delivers = (pin) => pins.some((start) => String(pin).startsWith(start));
// With the marketplace server an administrator sets the area in the website settings.
export function setArea(list, name) { pins = list; AREA = name; }
