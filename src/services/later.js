// A page or window whose code is fetched when it is needed. React's lazy() shows it 300 ms late even when the code is here already, this one shows it at once.
import { createElement, use } from 'react';

export function later(load, name = 'default') {
  let got, wait;
  const Later = (props) => createElement(got || use(wait ||= load().then((m) => (got = m[name]))), props);
  Later.fetch = () => load().then((m) => { got = m[name]; }, () => {}); // ahead of time. Without a connection it is asked for again when it is opened
  return Later;
}
