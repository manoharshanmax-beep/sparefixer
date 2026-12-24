// Set VITE_API_URL when building and the site uses the marketplace server (backend/).
// Leave it empty and the site works as before, with worker/ or on its own.
export const API = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
export const LIVE = !!import.meta.env.VITE_API_URL; // written this way so an ordinary build leaves the live code out
