// Key influencers: for each value of each field, the target in that group against the rest.
// A plain comparison of groups; Power BI fits a statistical model, so its ranking can differ.
import { Ctx, DateTime, type Value } from 'daxlang';
import type { Binding, ColumnRef } from './bind.js';
import type { FieldExpr } from './report.js';

export interface Influence { field: string; value: string; raw: Value[]; score: number; group: number; rest: number; count: number }
export interface Breakdown { label: string; value: number; count: number }
export interface Influencers { kind: 'share' | 'average'; target: string; targetValue?: string; overall: number; list: Influence[]; detail: Map<string, Breakdown[]> }

const q = (t: string) => `'${t.replace(/'/g, "''")}'`, b = (c: string) => `[${c.replace(/]/g, ']]')}]`;
const lit = (v: Value) => (typeof v === 'string' ? `"${v.replace(/"/g, '""')}"` : v instanceof DateTime ? `DATE(${String(v).slice(0, 10).split('-').map(Number).join(',')})` : String(v));

export function keyInfluencers(bind: Binding, target: FieldExpr, targetLabel: string, targetValue: string | undefined, explain: { field: FieldExpr; label: string }[], ctx: Ctx): Influencers {
  const e = bind.engine, tref = bind.columnOf(target);
  // Share of rows where the target is a value, or the average of a measure.
  let kind: Influencers['kind'], metric: string, rows: string | undefined;
  const ttype = tref && bind.col(tref)?.type, continuous = ttype === 'int' || ttype === 'double' || ttype === 'decimal';
  // A number column is analysed by its average, as Power BI does.
  if (tref && targetValue !== undefined && !continuous) {
    kind = 'share';
    rows = tref.table;
    metric = `DIVIDE(CALCULATE(COUNTROWS(${q(rows)}), ${q(rows)}${b(tref.column)} = ${lit(typeValue(bind, tref, targetValue))}), COUNTROWS(${q(rows)}))`;
  } else {
    kind = 'average';
    metric = bind.expressionOf(target) ?? (tref ? `AVERAGE(${q(tref.table)}${b(tref.column)})` : '');
    if (!metric) throw new Error('This target cannot be analysed.');
  }
  // Groups are sized by the rows of the target's table, when it is a column.
  const sized = rows ?? tref?.table, count = sized ? `COUNTROWS(${q(sized)})` : '1';
  const overall = Number(e.scalar(metric, ctx) ?? 0);
  const list: Influence[] = [], detail = new Map<string, Breakdown[]>();
  for (const x of explain) {
    const ref = bind.columnOf(x.field) ?? (x.field.kind === 'agg' ? { table: x.field.table, column: x.field.name } : undefined);
    if (!ref || !bind.col(ref)) continue;
    const col = bind.col(ref)!, numeric = col.type === 'int' || col.type === 'double' || col.type === 'decimal';
    // Rows without a value for the field are left out of the comparison, as Power BI does.
    const groups = numeric ? bins(bind, ref, ctx) : bind.engine.query([ref], [], ctx, { max: 300 }).rows.map(r => ({ label: show(r[0]), values: [r[0]] }));
    if (groups.length < 2 || groups.length > 300) continue;
    const parts: Breakdown[] = [];
    for (const g of groups) {
      const inside = e.context([{ ...ref, values: g.values }], ctx), all = new Set(g.values.map(show));
      const others = e.context([{ ...ref, values: (g.values.includes(null) ? [null, ...col.data().dict] : col.data().dict).filter(v => !all.has(show(v))) }], ctx);
      const mv = e.scalar(metric, inside), mo = e.scalar(metric, others), n = Number(e.scalar(count, inside) ?? 0);
      if (mv === null || typeof mv !== 'number') continue;
      parts.push({ label: g.label, value: mv, count: n });
      const rest = typeof mo === 'number' ? mo : overall, score = kind === 'share' ? (rest > 0 ? mv / rest : 0) : mv - rest;
      // Small groups say little.
      if (sized && n < 10) continue;
      list.push({ field: x.label, value: g.label, raw: g.values, score, group: mv, rest, count: n });
    }
    if (!numeric) parts.sort((a, z) => z.value - a.value);
    detail.set(x.label, parts);
  }
  list.sort((a, z) => z.score - a.score);
  const better = list.filter(x => (kind === 'share' ? x.score > 1.05 : x.score > Math.abs(overall) * 0.01));
  const tv = targetValue === undefined ? undefined : targetValue;
  return { kind, target: targetLabel, targetValue: tv, overall, list: better.slice(0, 12), detail };
}

function typeValue(bind: Binding, ref: ColumnRef, v: string): Value {
  const t = bind.col(ref)?.type;
  if (t === 'int' || t === 'double' || t === 'decimal') return Number(v);
  if (t === 'boolean') return /^true$/i.test(v);
  return v;
}

/** Numbers in five ranges with about as many rows each. */
function bins(bind: Binding, ref: ColumnRef, ctx: Ctx): { label: string; values: Value[] }[] {
  const t = bind.engine.store.tab(ref.table), c = t.byName.get(ref.column.toLowerCase())!;
  const vals: number[] = [];
  for (const r of ctx.visible(t)) { const v = c.value(r); if (typeof v === 'number') vals.push(v); }
  if (!vals.length) return [];
  vals.sort((a, z) => a - z);
  const edges = [0.2, 0.4, 0.6, 0.8].map(p => vals[Math.floor(p * (vals.length - 1))]), out: { label: string; values: Value[] }[] = [];
  const distinct = [...new Set(vals)];
  let lo = -Infinity;
  for (const hi of [...new Set(edges), Infinity]) {
    const inside = distinct.filter(v => v > lo && v <= hi);
    if (inside.length) out.push({ label: hi === Infinity ? `> ${fmt(lo)}` : lo === -Infinity ? `≤ ${fmt(hi)}` : `${fmt(lo)} – ${fmt(hi)}`, values: inside });
    lo = hi;
  }
  return out;
}
const fmt = (n: number) => (Math.abs(n) >= 1000 ? Math.round(n).toLocaleString('en-US') : String(Number(n.toPrecision(3))));
const show = (v: Value) => (v === null ? '(blank)' : v instanceof DateTime ? String(v).slice(0, 10) : String(v));
