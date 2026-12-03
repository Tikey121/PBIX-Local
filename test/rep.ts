import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { readReport } from '../src/report.js';
const t = new Map<string, number>(), kinds = new Map<string, number>(), ft = new Map<string, number>(), conds = new Map<string, number>(); const roles = new Map<string, Set<string>>();
const inc = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
for (const f of process.argv.slice(2)) { const z = unzipSync(readFileSync(f), { filter: e => e.name.startsWith('Report/') }); const r = readReport(new Map(Object.entries(z)));
  console.log(f.split('/').at(-1), r?.pages.length, 'pages', r?.pages.reduce((n, p) => n + p.visuals.length, 0), 'visuals', r?.theme.slice(0, 3), r?.images.size);
  for (const p of r?.pages ?? []) for (const v of p.visuals) { inc(t, v.type); for (const [k, l] of Object.entries(v.roles)) { (roles.get(v.type) ?? roles.set(v.type, new Set()).get(v.type)!).add(k); for (const x of l) inc(kinds, x.field.kind); } for (const x of [...v.filters, ...p.filters]) { inc(ft, x.type); for (const w of x.where) inc(conds, Object.keys(w.Condition ?? {}).join() + (w.Condition?.Not ? '>' + Object.keys(w.Condition.Not.Expression ?? {}) : '')); } } }
const s = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]).map(x => x.join(':')).join(' '); console.log(s(t)); console.log(s(kinds)); console.log(s(ft)); console.log(s(conds)); for (const [k, v] of roles) console.log(k, [...v].join());
