// A whole number from 0 up to, and not including, `max`. Every one is equally likely, which “random % max” does not give.
export function pick(max) {
  const mask = 2 ** Math.ceil(Math.log2(max)) - 1, box = new Uint32Array(1);
  do crypto.getRandomValues(box); while ((box[0] & mask) >= max);
  return box[0] & mask;
}
