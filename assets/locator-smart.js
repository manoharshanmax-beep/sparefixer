// Pure helpers for the locator: opening hours, "help" search intent, vehicle type and
// WhatsApp numbers. No DOM access, so the same file is covered by `npm test`.
const SparefixerSmart = (() => {
  // ---------- Opening hours (OSM `opening_hours`, common subset) ----------
  // Anything outside the supported subset returns null (unknown). We never guess.
  const DAYS = ['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su'];
  const dayIndex = (d) => DAYS.indexOf(d.slice(0, 2).toLowerCase());
  function parseDays(text) {
    const days = new Set();
    for (const part of text.split(',')) {
      const m = part.trim().match(/^([A-Za-z]{2})(?:\s*-\s*([A-Za-z]{2}))?$/);
      if (!m) return null;
      const a = dayIndex(m[1]),
        b = m[2] ? dayIndex(m[2]) : a;
      if (a < 0 || b < 0) return null;
      for (let d = a; ; d = (d + 1) % 7) {
        days.add(d);
        if (d === b) break;
      }
    }
    return days;
  }
  function parseTimes(text) {
    const spans = [];
    for (const part of text.split(',')) {
      const m = part.trim().match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/);
      if (!m) return null;
      const start = +m[1] * 60 + +m[2];
      let end = +m[3] * 60 + +m[4];
      if (+m[1] > 24 || +m[3] > 24 || +m[2] > 59 || +m[4] > 59) return null;
      if (end <= start) end += 1440; // overnight, e.g. 22:00-02:00
      spans.push([start, end]);
    }
    return spans.length ? spans : null;
  }
  function schedule(hours) {
    const text = String(hours || '').trim();
    if (!text) return null;
    if (/^24\s*\/\s*7$/i.test(text)) return Array.from({ length: 7 }, () => [[0, 1440]]);
    // Months, weeks, holidays' exceptions, sunrise/sunset, comments, "+" extensions: not modelled.
    if (/[\[\]"+]|sunrise|sunset|dawn|dusk|week|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|\d{4}/i.test(text))
      return null;
    const table = Array.from({ length: 7 }, () => null);
    let any = false;
    for (const raw of text.split(';')) {
      const rule = raw.trim();
      if (!rule) continue;
      if (/^(ph|sh)\b/i.test(rule)) continue; // holiday-only rules cannot be evaluated offline
      const m = rule.match(/^((?:[A-Za-z]{2}(?:\s*-\s*[A-Za-z]{2})?(?:\s*,\s*)?)+)?\s*(.*)$/);
      if (!m) return null;
      const days = m[1] ? parseDays(m[1].replace(/,\s*$/, '')) : new Set([0, 1, 2, 3, 4, 5, 6]);
      if (!days) return null;
      const rest = m[2].trim();
      let spans;
      if (/^(off|closed)$/i.test(rest)) spans = [];
      else if (/^24\s*\/\s*7$/i.test(rest) || /^00:00\s*-\s*24:00$/.test(rest)) spans = [[0, 1440]];
      else spans = parseTimes(rest);
      if (!spans) return null;
      for (const d of days) table[d] = spans;
      any = true;
    }
    return any ? table.map((x) => x || []) : null;
  }
  // true = open now, false = closed now, null = unknown or unsupported.
  function openState(hours, when = new Date()) {
    const table = schedule(hours);
    if (!table) return null;
    const day = (when.getDay() + 6) % 7,
      minute = when.getHours() * 60 + when.getMinutes();
    if (table[day].some(([s, e]) => minute >= s && minute < Math.min(e, 1440))) return true;
    const yesterday = table[(day + 6) % 7];
    return yesterday.some(([, e]) => e > 1440 && minute < e - 1440);
  }

  // ---------- Vehicle type ----------
  const BIKE = /\b(bikes?|motor ?cycles?|motor ?bikes?|scooters?|scooty|two ?wheelers?|2 ?wheelers?|royal enfield|bullet)\b/i;
  const CAR = /\b(cars?|four ?wheelers?|4 ?wheelers?|suv|sedan|hatchback|jeeps?)\b/i;
  function vehiclesOf(shop) {
    if (shop._vehicles) return shop._vehicles;
    const found = new Set(shop.vehicles || []);
    const label = shop.vehicle || '';
    if (/motorcycle/i.test(label)) found.add('bike');
    if (/^car\b/i.test(label)) found.add('car');
    const name = shop.name || '';
    if (BIKE.test(name)) found.add('bike');
    if (CAR.test(name)) found.add('car');
    return (shop._vehicles = [...found]);
  }
  // A shop that states nothing is not excluded; one that states only the other type is.
  function serves(shop, type) {
    const v = vehiclesOf(shop);
    return !v.length || v.includes(type);
  }

  // ---------- Help search ----------
  const normalize = (q) =>
    String(q || '')
      .toLowerCase()
      .replace(/[’'`]/g, '')
      .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const intents = [
    {
      kinds: ['tyres', 'emergency'],
      re: /\b(flat|puncture\w*|punctured|tyres?|tires?|tubeless|tube|wheels?|alignment|balancing)\b/g,
    },
    {
      kinds: ['battery', 'electrical', 'mechanic'],
      re: /\b(batter(?:y|ies)|jump ?start\w*|starter|ignition|self start|(?:wont|doesnt|cant|didnt|not|never|unable to|fails? to|failed to|refuses? to|no) (?:start|starting|turn on|crank))\b/g,
    },
    {
      kinds: ['emergency', 'mechanic'],
      emergency: true,
      re: /\b(break ?down|broke ?down|broken down|stuck|stranded|tow(?:ing)?|cranes?|recovery|roadside|emergency|sos|accident|stalled|engine (?:died|failure|off))\b/g,
    },
    {
      kinds: ['electrical'],
      re: /\b(electric(?:al|ian)?|wiring|headlights?|headlamps?|alternator|horn|indicators?|fuse|short circuit)\b/g,
    },
    {
      kinds: ['parts'],
      re: /\b(spares?|spare parts?|parts?|accessor(?:y|ies)|brake pads?|filters?|clutch plates?|spark plugs?)\b/g,
    },
    {
      kinds: ['service', 'mechanic'],
      re: /\b(servic(?:e|ing)|oil change|maintenance|tune ?up|general service)\b/g,
    },
    { kinds: ['mechanic', 'service'], re: /\b(mechanics?|garage|workshop|repairs?|engine|fix)\b/g },
  ];
  const STOP = new Set(
    ('my the a an i me need needs want to for in at near nearby nearest around of is are am it its and or ' +
      'with on please help urgent urgently now shop shops store stores centre center centres centers open ' +
      'closest best good find get looking any some there here that this up out problem issue ' +
      'replacement replace replacing change changing new old fixing damaged damage low problems issues trouble')
      .split(' '),
  );
  // Returns which categories/vehicle a free-text request asks for, and any words left over
  // (a shop name or a place), which the caller resolves against shops, then areas.
  function interpret(query) {
    let rest = normalize(query);
    const kinds = new Set();
    let emergency = false,
      matched = false;
    for (const intent of intents) {
      const before = rest;
      rest = rest.replace(intent.re, ' ');
      if (rest !== before) {
        matched = true;
        for (const k of intent.kinds) kinds.add(k);
        if (intent.emergency) emergency = true;
      }
    }
    const bike = BIKE.test(rest),
      car = CAR.test(rest);
    const vehicle = bike && !car ? 'bike' : car && !bike ? 'car' : null;
    if (bike || car) {
      matched = true;
      rest = rest.replace(new RegExp(BIKE.source, 'gi'), ' ').replace(new RegExp(CAR.source, 'gi'), ' ');
    }
    const openNow = /\bopen\b/.test(normalize(query));
    if (openNow) matched = true;
    const leftover = rest
      .split(' ')
      .filter((w) => w && !STOP.has(w))
      .join(' ');
    return { matched, kinds: kinds.size ? [...kinds] : null, vehicle, emergency, openNow, leftover };
  }
  function nameMatch(shop, text) {
    const words = normalize(text).split(' ').filter(Boolean);
    if (!words.length) return false;
    const hay = normalize((shop.name || '') + ' ' + (shop.address || ''));
    return words.every((w) => hay.includes(w));
  }

  // ---------- WhatsApp ----------
  // Only numbers we can justify: an explicit contact:whatsapp tag, or an Indian mobile number.
  function whatsapp(shop) {
    const digitsOf = (v) => String(v || '').replace(/[^\d+]/g, '');
    const asIndian = (d) => {
      const m = d.replace(/^\+/, '').match(/^(?:91|0)?([6-9]\d{9})$/);
      return m ? '91' + m[1] : '';
    };
    for (const part of String(shop.whatsapp || '').split(/[;,/]/)) {
      const d = digitsOf(part);
      if (/^\+\d{8,15}$/.test(d)) return d.slice(1);
      const india = asIndian(d);
      if (india) return india;
    }
    for (const part of String(shop.phone || '').split(/[;,/]/)) {
      const india = asIndian(digitsOf(part));
      if (india) return india;
    }
    return '';
  }

  return { openState, schedule, vehiclesOf, serves, interpret, nameMatch, whatsapp, normalize };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = SparefixerSmart;
