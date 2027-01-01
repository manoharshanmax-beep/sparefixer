import { tr } from '../i18n/index.js';
import { inSentence } from '../services/text.js';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { Check, CircleAlert, Eye, EyeOff, Info, Minus, Plus, Star, X } from 'lucide-react';
import { asset } from '../services/catalogue.js';
import { PHOTOS } from '../data/photos.js';
import { get } from '../services/storage.js';
import { typeOf, logoFile } from '../data/types.js';
import { strength } from '../services/account.js';

const SITE = 'https://sparefixer.com';
export function useSeo(title, description, extra = {}) {
  const { schema, index = true } = extra;
  const json = schema ? JSON.stringify(schema) : '';
  useEffect(() => {
    const full = title ? `${tr(title)} | Sparefixer` : 'Sparefixer | Find the right part. Fix it right.';
    const url = SITE + location.pathname;
    document.title = full;
    const set = (sel, attr, value) => document.head.querySelector(sel)?.setAttribute(attr, value);
    set('link[rel=canonical]', 'href', url);
    set('meta[name=description]', 'content', description || 'Choose your vehicle and find spare parts listed for it, with part numbers, printed MRP and shops near you.');
    set('meta[name=robots]', 'content', index ? 'index,follow' : 'noindex');
    set('meta[property="og:title"]', 'content', full);
    set('meta[property="og:description"]', 'content', description || '');
    set('meta[property="og:url"]', 'content', url);
    if (!json) return;
    const s = document.createElement('script');
    s.type = 'application/ld+json'; s.text = json.replace(/</g, '\\u003c');
    document.head.append(s);
    return () => s.remove();
  }, [title, description, json, index]);
}

export function Img({ src, alt, missing = 'Photo not available', eager, ...rest }) {
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [src]);
  if (!src || bad) return typeof missing === 'string' && missing ? <span className="noimg">{missing}</span> : missing || null;
  return <img src={src} alt={alt} loading={eager ? 'eager' : 'lazy'} fetchPriority={eager ? 'high' : undefined} decoding="async" onError={() => setBad(true)} {...rest} />;
}
// A photo someone added: online, or kept in IndexedDB on this device.
export const Stored = (p) => (p.id?.startsWith('http') ? <Img src={p.id} alt={p.alt} missing={p.missing} /> : p.id?.startsWith('web-') ? <Img src={'/api/photos/' + p.id} alt={p.alt} missing={p.missing} /> : <OnDevice {...p} />);
function OnDevice({ id, alt, missing }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let made;
    setUrl(null);
    if (id) get('photos', id).then((p) => { if (p) setUrl(made = URL.createObjectURL(p.blob)); else setUrl(''); }).catch(() => setUrl(''));
    return () => made && URL.revokeObjectURL(made);
  }, [id]);
  if (id && url === null) return <span className="noimg" aria-hidden="true" />;
  return <Img src={url} alt={alt} missing={missing} />;
}
export const vehiclePhoto = (path) => (path ? asset('images/vehicles/' + path) : '');
// The picture of a part or vehicle type: a real photo when we have one, otherwise our own 3D picture.
export const partPic = (pic) => asset(PHOTOS[pic]?.file || `images/parts/${pic}.webp`);
// Phones take the copy in images/small, 480 px wide. `npm test` names a picture that has none.
const inTwo = (src, sizes = '(max-width: 720px) 46vw, 240px') => ({ srcSet: `${src.replace('images/', 'images/small/')} 480w, ${src} 800w`, sizes });
export const STAGE = '(max-width: 720px) 235px, 560px'; // the big picture of a part or product
export const PartPic = ({ pic, alt = '', eager, sizes }) => <Img src={pic && partPic(pic)} {...(pic && inTwo(partPic(pic), sizes))} alt={alt} eager={eager} width="720" height="720" />;
// The pictures of a product, best first: the seller's photos, then our picture of the part type, then the maker's own small photo.
export const shotsOf = (p) => [...(p.photos || []).map((id) => ({ kind: 'seller', id })), ...(p.pic ? [{ kind: 'type', src: partPic(p.pic) }] : []), ...(p.img ? [{ kind: p.drawing ? 'drawing' : 'maker', src: asset('images/products/' + p.img) }] : [])];
export function ProductPhoto({ product: p, index = 0, eager, sizes }) {
  const shot = shotsOf(p)[index], alt = `${p.brand} ${p.name}`;
  return shot?.id ? <Stored id={shot.id} alt={alt} missing={p.pic && <PartPic pic={p.pic} />} /> : <Img src={shot?.src} {...(shot?.kind === 'type' && inTwo(shot.src, sizes))} alt={shot?.kind === 'type' ? `Typical ${p.name.toLowerCase()}` : `${alt}, part number ${p.partNo}`} eager={eager} />;
}
// A model photo, or our drawing of that kind of vehicle when we hold no photo.
export const VehiclePic = ({ type, photo, alt = '', eager }) => { const t = typeOf(type); return photo ? <Img src={vehiclePhoto(photo)} alt={alt} missing="Photo not available" eager={eager} /> : t?.pic ? <PartPic pic={t.pic} alt={alt && `Typical ${inSentence(t.label)}`} eager={eager} /> : <span className="noimg">Photo not available</span>; };
export function MakeLogo({ make, type }) {
  const file = logoFile(make, type);
  return file ? <Img src={asset('images/brands/' + file)} alt="" missing={make} /> : <span className="word" aria-hidden="true">{make}</span>;
}

// Drawn scenes, not photos of a real shop or a real street.
export const ShopScene = () => <Img src={asset('images/hero/shop.webp')} alt="Drawing of a small parts shop with tyres by the door and an auto rickshaw outside" width="1500" height="1170" missing="" />;
export const MapScene = () => <Img src={asset('images/hero/map.webp')} alt="Drawing of a town map with shops pinned around you" width="1500" height="1110" missing="" />;
export const GuideCards = ({ list }) => <div className="index">{list.map((g) => <Link key={g.id} className="guide" to={`/guides/${g.id}`}><span className="tile-pic"><PartPic pic={g.pic} /></span><span>{g.title}<small>{g.excerpt}</small></span></Link>)}</div>;

export function Plate({ vehicle: v }) {
  const colour = v.ev ? 'green' : typeOf(v.type)?.plate;
  return <span className={`plate ${colour}`}><i aria-hidden="true">IND</i><span>{v.model} {v.year}</span></span>;
}

export function Dialog({ title, top, onClose, children, className = '' }) {
  const ref = useRef(null);
  // The keyboard goes back to the button that opened it.
  useEffect(() => { const d = ref.current, from = document.activeElement; if (!d.open) d.showModal(); document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = ''; if (from?.isConnected) from.focus({ preventScroll: true }); }; }, []);
  // Drawn outside the page, so the styles of a card or list it was opened from do not reach it.
  return createPortal(
    <dialog ref={ref} className={className} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onMouseDown={(e) => e.target === ref.current && onClose()}>
      <div className="dialog-head">{top}<h2>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="Close"><X size={20} /></button></div>
      <div className="dialog-body">{children}</div>
    </dialog>, document.body);
}
export function Confirm({ title, text, action, keep = 'Keep it', onYes, onClose }) {
  return <Dialog title={title} onClose={onClose}><div className="stack"><p className="soft">{text}</p><div className="row"><button className="btn" onClick={() => { onYes(); onClose(); }}>{action}</button><button className="btn line" onClick={onClose}>{keep}</button></div></div></Dialog>;
}

// The menu of a dashboard. On a phone it scrolls sideways, so the entry of the open page is brought into view.
export function DashNav({ label, children }) {
  const ref = useRef(null), { pathname } = useLocation();
  useEffect(() => { const n = ref.current, a = n.querySelector('.active')?.getBoundingClientRect(), r = n.getBoundingClientRect(); if (a) n.scrollLeft += a.left - r.left - (r.width - a.width) / 2; }, [pathname]);
  return <nav ref={ref} className="dash-nav" aria-label={label}>{children}</nav>;
}

// `top` makes the title the page heading, for pages that show nothing else.
export function Empty({ title, children, action, to, onClick, top, pic = top && 'gears' }) {
  const H = top ? 'h1' : 'h2';
  return <div className="empty"><H>{title}</H>{children && <p>{children}</p>}{action && (to ? <Link className="btn" to={to}>{action}</Link> : <button className="btn" onClick={onClick}>{action}</button>)}{pic && <PartPic pic={pic} />}</div>;
}
const NOTE_ICONS = { ok: Check, warn: CircleAlert, bad: CircleAlert };
export function Note({ kind = '', children, ...rest }) {
  const I = NOTE_ICONS[kind] || Info;
  return <div className={`note ${kind}`} role={kind === 'bad' ? 'alert' : undefined} {...rest}><I size={18} aria-hidden="true" /><div>{children}</div></div>;
}
export function Loading({ rows = 3, label = 'Loading' }) {
  return <div className="stack" role="status"><span className="sr">{label}</span>{Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton" style={{ height: 88 }} />)}</div>;
}
export const LoadError = ({ retry }) => <Empty title="The catalogue did not load" action="Try again" onClick={retry}>Check your internet connection. Your cart and saved vehicles are safe on this device.</Empty>;

export function Qty({ value, max = 99, onChange, label = 'Quantity' }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = (n) => { const v = Math.max(1, Math.min(max, Math.round(Number(n)) || 1)); setText(String(v)); if (v !== value) onChange(v); };
  return (
    <span className="qty">
      <button type="button" aria-label="Decrease quantity" disabled={value <= 1} onClick={() => commit(value - 1)}><Minus size={16} /></button>
      <input aria-label={label} inputMode="numeric" value={text} onChange={(e) => setText(e.target.value.replace(/\D/g, ''))} onBlur={() => commit(text)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), commit(text))} />
      <button type="button" aria-label="Increase quantity" disabled={value >= max} onClick={() => commit(value + 1)}><Plus size={16} /></button>
    </span>
  );
}
export function Stars({ value }) {
  return <span className="row-s" style={{ gap: 2 }} role="img" aria-label={`${value} out of 5`}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} size={15} fill={n <= Math.round(value) ? 'currentColor' : 'none'} aria-hidden="true" />)}</span>;
}

// <Field label="Name" name="name" form={form} /> where form comes from useForm()
// A password can be shown, and `strong` adds how hard it is to guess.
export function Field({ label, name, form, hint, as: As = 'input', children, strong, ...rest }) {
  const err = form.errors[name], [seen, setSeen] = useState(false), secret = rest.type === 'password', value = form.values[name] ?? '', level = strong && value ? strength(value) : -1;
  const box = <As name={name} value={value} onChange={(e) => form.set(name, e.target.value)} aria-invalid={!!err} aria-describedby={err ? name + '-err' : undefined} {...rest} aria-label={secret ? label : rest['aria-label']} {...(secret && seen && { type: 'text', autoCapitalize: 'none', spellCheck: 'false' })}>{children}</As>;
  return (
    <label className="field"><span>{label}</span>
      {secret ? <span className="secret">{box}<button type="button" aria-pressed={seen} aria-label={seen ? 'Hide what you typed' : 'Show what you typed'} onClick={() => setSeen(!seen)}>{seen ? <EyeOff size={19} /> : <Eye size={19} />}</button></span> : box}
      {level >= 0 && <span className="strong" data-level={level} role="status"><i aria-hidden="true" />{['Too short', 'Easy to guess', 'Fair', 'Good', 'Strong'][level]}</span>}
      {err ? <span className="err" id={name + '-err'}>{err}</span> : hint && <small>{hint}</small>}
    </label>
  );
}
// rules: { name: (value, values) => 'message' or falsy }
export function useForm(start, rules = {}) {
  const [values, setValues] = useState(start);
  const [errors, setErrors] = useState({});
  const check = (names = Object.keys(rules)) => {
    const found = {};
    for (const n of names) { const m = rules[n]?.(values[n], values); if (m) found[n] = m; }
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) requestAnimationFrame(() => document.querySelector(`[name="${first}"]`)?.focus());
    return !first;
  };
  return { values, errors, setErrors, check, setValues, set: (n, v) => { setValues((s) => ({ ...s, [n]: v })); setErrors((e) => (e[n] ? { ...e, [n]: undefined } : e)); } };
}
export const need = (what) => (v) => (!String(v ?? '').trim() ? `Enter ${what}` : '');
export const isEmail = (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || '').trim()) ? '' : 'Enter an email address like name@example.com');
export const isPhone = (v) => (/^(\+?91[\s-]?|0)?[6-9]\d{9}$/.test(String(v || '').replace(/[\s-]/g, '')) ? '' : 'Enter a 10-digit Indian mobile number');
export const isPin = (v) => (/^[1-9]\d{5}$/.test(String(v || '').trim()) ? '' : 'Enter a 6-digit PIN code');
export const gstOk = (v) => (v && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(v.trim().toUpperCase()) ? 'A GST number has 15 characters, like 33ABCDE1234F1Z5' : '');
export const priceOk = (v) => (v === '' || v == null || (Number(v) > 0 && Number(v) < 1e7) ? '' : 'Enter a price above zero, or leave it empty');
