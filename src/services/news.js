// "Something changed": the marketplace server's live news, or the demo store telling its own pages. Pages that show it load again.
const ears = new Set();
export const onNews = (fn) => { ears.add(fn); return () => ears.delete(fn); };
export const tellNews = (m) => ears.forEach((fn) => fn(m));
