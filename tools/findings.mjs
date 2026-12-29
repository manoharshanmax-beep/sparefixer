// Lists what the code scan (CodeQL) found, worst first, and fails on a serious one that is not explained here. Used by .github/workflows/checks.yml.
import { readFileSync } from 'node:fs';

// Looked at and accepted: 'rule file': 'why'.
const EXPLAINED = {
  'js/xss-through-dom src/components/OrderPhoto.jsx': 'The preview of a photo someone just chose, as a blob: address in an <img>. An image cannot run a script there, and the server checks what the file really is.',
  'js/user-controlled-bypass src/live/LiveStore.jsx': 'The code in an email link is sent to Supabase, which checks it. The browser unlocks nothing by itself, and this file is not part of the site that is online.',
};
const all = process.argv.slice(2).flatMap((f) => JSON.parse(readFileSync(f, 'utf8')).runs).flatMap((run) => {
  const rules = new Map([run.tool.driver, ...(run.tool.extensions || [])].flatMap((t) => t.rules || []).map((r) => [r.id, r]));
  return (run.results || []).map((r) => { const at = r.locations?.[0]?.physicalLocation, rule = rules.get(r.ruleId || r.rule?.id); return { rule: r.ruleId || r.rule?.id, risk: +(rule?.properties?.['security-severity'] || 0), file: at?.artifactLocation?.uri || '', line: at?.region?.startLine, text: r.message.text.replace(/\s+/g, ' ').slice(0, 220) }; });
}).sort((a, b) => b.risk - a.risk);
let bad = 0;
for (const x of all) { const why = EXPLAINED[`${x.rule} ${x.file}`], live = !x.file.startsWith('backend/'), fails = x.risk >= 7 && live && !why; bad += fails; console.log(`${fails ? 'FIX  ' : why ? 'known' : 'note '} ${x.risk.toFixed(1)} ${x.rule} ${x.file}:${x.line}\n      ${why || x.text}`); }
console.log(`${all.length} findings, ${bad} to fix.`); process.exit(bad ? 1 : 0);
