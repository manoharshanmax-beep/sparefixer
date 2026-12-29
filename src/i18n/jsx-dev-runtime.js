// The same as jsx-runtime.js, for `npm run dev`.
import * as react from 'react/jsx-dev-runtime';
import { shown } from './index.js';

export const Fragment = react.Fragment;
export const jsxDEV = (type, props, ...more) => react.jsxDEV(type, shown(type, props), ...more);
