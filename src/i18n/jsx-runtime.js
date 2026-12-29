// What `<p>…</p>` in a page becomes, see `jsxImportSource` in vite.config.js: React’s own functions, with the text in the chosen language.
import * as react from 'react/jsx-runtime';
import { shown } from './index.js';

export const Fragment = react.Fragment;
export const jsx = (type, props, key) => react.jsx(type, shown(type, props), key);
export const jsxs = (type, props, key) => react.jsxs(type, shown(type, props), key);
