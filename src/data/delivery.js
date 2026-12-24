// Where Sparefixer delivers. Each entry is the start of a PIN code, so edit this list to add or drop an area.
const PINS = ['6250', '6251', /* Madurai */ '6262', /* Sattur */ '6285' /* Kovilpatti */];
export const AREA = 'Madurai, Sattur and Kovilpatti';
export const delivers = (pin) => PINS.some((start) => String(pin).startsWith(start));
