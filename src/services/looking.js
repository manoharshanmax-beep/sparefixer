import { matchPath } from 'react-router-dom';

// The model someone is looking at now. Layout keeps it, and the vehicle questions go on from there instead of starting again.
export const looking = { at: null };

// The model named in a page's address, on /brands/:type/:make/:model and on ?type=&make=&model=.
export function modelInAddress({ pathname, search }) {
  const q = new URLSearchParams(search), path = matchPath('/brands/:type/:make/:model', pathname)?.params;
  if (!path) return q.get('type') && q.get('make') && q.get('model') ? { type: q.get('type'), make: q.get('make'), model: q.get('model') } : null;
  try { return { type: path.type, make: decodeURIComponent(path.make), model: decodeURIComponent(path.model) }; } catch { return null; } // a broken % in the address
}
