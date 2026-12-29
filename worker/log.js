// The only way to write to Cloudflare's log. Passwords, codes, keys, cards and personal data are taken out first.
const HIDE = [
  [/\b(?:Basic|Bearer)\s+[\w+/=.~-]+/gi, '[key]'],
  [/("?\b(?:password|passcode|otp|token|secret|cookie|authorization|api[-_]?key|x-api-key|signature|hash|address|house|street|line|name|customer|email|phone|contact)\b"?\s*[:=]\s*)("[^"]*"?|[^\s,;}]+)/gi, '$1[hidden]'],
  [/\brzp_(?:live|test)_\w+/g, '[key]'],
  [/[^\s"'<>@:,;(]+@[^\s"'<>@,;)]+\.[a-z]{2,}/gi, '[email]'],
  [/(?<![\w.-])(?:\d[ -]?){12,18}\d(?![\w-])/g, (n) => (/^(?:91|0)?[6-9]\d{9}$/.test(n.replace(/\D/g, '')) ? '[phone]' : '[card]')],
  [/(?<![\w.-])(?:\+?91[ -]?|0)?[6-9]\d{4}[ -]?\d{5}(?![\w-])/g, '[phone]'],
  [/\b[0-9a-f]{32,}\b/gi, '[key]'],
  [/\beyJ[\w-]+\.[\w-]+\.[\w-]*/g, '[key]'],
  [/".*(?=" is not valid JSON)/gs, '"[hidden]'], // Node quotes what it could not read
];
export const hide = (x) => HIDE.reduce((s, [what, by]) => s.replace(what, by), String(x?.stack || x)).slice(0, 2000);
export const problem = (...x) => console.error(...x.map(hide));
