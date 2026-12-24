// The same description as the OpenAPI file, in the form Postman imports.
import type { Row } from './db.ts';

const example = (s: Row, all: Row = s): any => {
  if (!s) return null;
  if (s.default !== undefined) return s.default;
  if (s.enum) return s.enum[0];
  if (s.const !== undefined) return s.const;
  if (s.anyOf || s.oneOf) return example((s.anyOf || s.oneOf).find((x: Row) => x.type !== 'null'), all);
  if (s.type === 'object') return Object.fromEntries(Object.entries(s.properties || {}).filter(([k]) => s.required?.includes(k)).map(([k, v]) => [k, example(v as Row, all)]));
  if (s.type === 'array') return s.prefixItems ? s.prefixItems.map((x: Row) => example(x, all)) : s.minItems ? [example(s.items, all)] : [];
  return { number: s.minimum ?? 1, integer: s.minimum ?? 1, boolean: true, string: s.format === 'uuid' ? '00000000-0000-4000-8000-000000000000' : s.format === 'email' ? 'name@example.com' : '' }[s.type as string] ?? null;
};
export function postman(spec: Row) {
  const folders = new Map<string, Row[]>();
  for (const [path, methods] of Object.entries(spec.paths) as [string, Row][]) for (const [method, o] of Object.entries(methods) as [string, Row][]) {
    const query = (o.parameters || []).filter((p: Row) => p.in === 'query'), body = o.requestBody?.content?.['application/json']?.schema;
    if (!folders.has(o.tags[0])) folders.set(o.tags[0], []);
    folders.get(o.tags[0])!.push({ name: o.summary, request: {
      method: method.toUpperCase(), description: o.description, ...(!o.security && { auth: { type: 'noauth' } }),
      url: { raw: `{{api}}${path.replace(/\{(\w+)\}/g, ':$1')}`, host: ['{{api}}'], path: path.slice(1).split('/').map((p) => p.replace(/^\{(\w+)\}$/, ':$1')), query: query.map((p: Row) => ({ key: p.name, value: '', disabled: !p.required })), variable: [...path.matchAll(/\{(\w+)\}/g)].map(([, key]) => ({ key, value: '' })) },
      ...(body && { header: [{ key: 'Content-Type', value: 'application/json' }], body: { mode: 'raw', raw: JSON.stringify(example(body), null, 2) } }), ...(o.requestBody?.content?.['application/octet-stream'] && { body: { mode: 'file' } }),
    } });
  }
  return { info: { name: 'Sparefixer API', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json', description: 'Set the variable `token` to a Supabase access token. Import docs/Sparefixer.postman_collection.json into Postman.' }, auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}', type: 'string' }] }, variable: [{ key: 'api', value: 'http://localhost:4000/v1' }, { key: 'token', value: '' }], item: [...folders].map(([name, item]) => ({ name, item })) };
}
