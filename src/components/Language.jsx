import { useId } from 'react';
import { useStore } from '../context/Store.jsx';
import { language, LANGS } from '../i18n/index.js';

// Each language in its own letters, so everyone finds theirs.
export default function Language() {
  const { setLang } = useStore(), group = useId(); // its own group: the footer has these buttons as well
  return <div className="langs" role="radiogroup" aria-label="Language">{Object.entries(LANGS).map(([k, name]) => <label key={k} className="chip" lang={k}><input type="radio" name={group} checked={language() === k} onChange={() => setLang(k)} />{name}</label>)}</div>;
}
