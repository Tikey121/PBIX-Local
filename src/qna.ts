// Q&A: a question turned into a visual, matching the words Power BI's own Q&A knows for the model.
import { DateTime, type Value } from 'daxlang';
import type { FieldExpr, Filter, Json, Visual } from './report.js';
import type { PbixModel } from './model.js';

/** A word Q&A takes for a table (no name) or for one of its columns or measures. */
export interface Term { table: string; name?: string; term: string; weight: number }

/** Terms from the model's linguistic schema (the JSON kind; the old XML kind has none worth reading). */
export function termsOf(text: unknown): Term[] {
  if (typeof text !== 'string' || !text.trimStart().startsWith('{')) return [];
  let j: Json;
  try { j = JSON.parse(text); } catch { return []; }
  const out: Term[] = [];
  for (const e of Object.values<Json>(j?.Entities ?? {})) {
    const bind = e?.Definition?.Binding ?? e?.Binding;
    if (typeof bind?.ConceptualEntity !== 'string' || e.State === 'Deleted') continue;
    for (const t of e.Terms ?? []) for (const [term, info] of Object.entries<Json>(t ?? {})) {
      if (info?.State === 'Deleted' || info?.State === 'Rejected' || !/[\p{L}\p{N}]{2}/u.test(term)) continue;
      const weight = typeof info?.Weight === 'number' ? info.Weight : info?.State === 'Suggested' ? 0.5 : 1;
      out.push({ table: bind.ConceptualEntity, name: typeof bind.ConceptualProperty === 'string' ? bind.ConceptualProperty : undefined, term, weight });
    }
  }
  return out;
}

type Plain = Extract<FieldExpr, { table: string; name: string }>;
interface Named { label: string; names: { text: string; w: number }[]; f: Plain }

const CHARTS: [RegExp, string][] = [
  [/stacked bar/, 'barChart'], [/stacked column/, 'columnChart'], [/bar/, 'clusteredBarChart'], [/column/, 'clusteredColumnChart'],
  [/line/, 'lineChart'], [/area/, 'areaChart'], [/donut|doughnut/, 'donutChart'], [/pie/, 'pieChart'], [/treemap/, 'treemap'],
  [/table|list/, 'tableEx'], [/card/, 'card'],
];
const STOP = new Set(['the', 'and', 'for', 'top', 'bottom', 'total', 'average', 'count', 'number', 'show', 'what', 'which', 'how', 'many', 'per', 'each', 'with', 'from', 'all', 'yes', 'none', 'other', 'others']);
const words = (x: string) => x.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length >= 3);
const quote = (v: Value) => (typeof v === 'string' ? `'${v.replace(/'/g, "''")}'` : typeof v === 'number' ? (Number.isInteger(v) ? `${v}L` : `${v}D`) : String(v));

/** Distinct texts of the model's visible columns, lowercased, to find values named in a question. */
const valueIndex = new WeakMap<PbixModel, Map<string, { table: string; column: string; value: Value }[]>>();
function valuesOf(m: PbixModel) {
  let ix = valueIndex.get(m);
  if (ix) return ix;
  ix = new Map();
  for (const t of m.tables) if (!t.hidden && !t.auto) for (const c of t.columns) {
    if (c.hidden || (c.type !== 'string' && c.type !== 'int')) continue;
    let dict: Value[];
    try { dict = c.data().dict; } catch { continue; }
    if (dict.length > 20000) continue;
    // Whole numbers only as years: 2019 in "sales in 2019".
    const years = c.type === 'int' && /year|année|jahr|año/i.test(c.name);
    if (c.type === 'int' && !years) continue;
    for (const v of dict) {
      const k = String(v).toLowerCase();
      if (k.length < 3 || k.length > 60 || STOP.has(k) || (years && !/^(19|20)\d\d$/.test(k))) continue;
      const list = ix.get(k) ?? [];
      list.push({ table: t.name, column: c.name, value: v });
      ix.set(k, list);
    }
  }
  valueIndex.set(m, ix);
  return ix;
}

/** The visual a question asks for, or undefined when nothing in the model matches it. */
export function askModel(m: PbixModel, question: string, terms: Term[] = m.terms ?? []): Visual | undefined {
  let text = ` ${question.toLowerCase().replace(/[?!.,;:]/g, ' ').replace(/\s+/g, ' ')} `;
  // "as a stacked column chart", said last.
  let type: string | undefined;
  const as = /\s(?:as|in) (?:an? )?((?:stacked |clustered )?\w+)(?: chart| graph| visual)?\s*$/.exec(text);
  if (as) { const hit = CHARTS.find(([r]) => r.test(as[1]!)); if (hit) { type = hit[1]; text = `${text.slice(0, as.index)} `; } }
  // "top 5 products by sales", "bottom 3 ..."
  let top: { n: number; desc: boolean } | undefined;
  const tn = /\s(top|bottom|best|worst)\s+(\d{1,3})\s/.exec(text);
  if (tn) { top = { n: Number(tn[2]), desc: tn[1] === 'top' || tn[1] === 'best' }; text = text.replace(tn[0], ' '); }
  const count = /\s(how many|number of|count of|count)\s/.test(text);
  const fn = /\s(average|avg|mean)\s/.test(text) ? 1 : /\s(min|minimum|lowest|smallest)\s/.test(text) ? 3 : /\s(max|maximum|highest|largest|biggest)\s/.test(text) ? 4 : 0;
  // Aggregation words say how, not what: left out when matching names.
  const plain = text.replace(/\s(how many|number of|count of|count|average|avg|mean|total|sum of|sum|min|minimum|lowest|smallest|max|maximum|highest|largest|biggest|of|the|show|me|what is|what are|list)(?=\s)/g, ' ');
  let [what = '', byPart = ''] = plain.split(/\sby\s|\sper\s|\sfor each\s|\sover\s/);
  what = ` ${what.trim()} `; byPart = byPart.trim() ? ` ${byPart.trim()} ` : '';

  // Each field with its own name and the terms the model gives it.
  const termsFor = (table: string, name?: string) => terms.filter(t => t.table === table && t.name === name).map(t => ({ text: t.term, w: Math.min(1, t.weight) }));
  const named = (label: string, f: Plain, table: string, name: string): Named => ({ label, f, names: [{ text: name, w: 1 }, ...termsFor(table, name)] });
  const score = (part: string, n: Named) => match(part, n).s;
  const match = (part: string, n: Named) => {
    let best = 0, said = '';
    for (const { text: nm, w } of n.names) {
      const low = nm.toLowerCase();
      let s = 0;
      if (part.includes(` ${low} `) || part.includes(` ${low}s `)) s = 100 + low.length;
      else {
        const ws = words(low), have = words(part);
        const hit = ws.length ? ws.filter(x => have.some(y => y === x || y === `${x}s` || `${y}s` === x)).length : 0;
        s = hit ? (hit / ws.length) * 50 + hit : 0;
      }
      if (s * w > best) { best = s * w; said = low; }
    }
    return { s: best, said };
  };
  const find = (part: string, list: Named[]) => list.map(x => ({ x, s: score(part, x) })).filter(x => x.s >= 20).sort((a, z) => z.s - a.s);
  const shown = m.tables.filter(t => !t.hidden && !t.auto);
  const measures = m.measures.filter(x => !x.hidden).map(x => named(x.name, { kind: 'measure', table: x.table, name: x.name }, x.table, x.name));
  const cols = shown.flatMap(t => t.columns.filter(c => !c.hidden).map(c => named(c.name, { kind: 'column', table: t.name, name: c.name }, t.name, c.name)));
  // Keys and IDs are numbers nobody adds up.
  const numbers = m.tables.filter(t => !t.auto).flatMap(t => t.columns.filter(c => /int|double|decimal/.test(c.type) && !/(id|key|code)$/i.test(c.name)).map(c => named(`${['Sum', 'Average', '', 'Min', 'Max'][fn]} of ${c.name}`, { kind: 'agg', table: t.name, name: c.name, fn }, t.name, c.name)));
  const tables = shown.filter(t => t.columns.some(c => !c.hidden)).map(t => ({ label: `Count of ${t.name}`, f: { kind: 'agg' as const, table: t.name, name: t.columns.find(c => !c.hidden)!.name, fn: 5 }, names: [{ text: t.name, w: 1 }, ...termsFor(t.name)] }));

  // "top 5 accounts by revenue": the measure comes after "by".
  if (!find(what, measures).length && byPart && find(byPart, measures).length) [what, byPart] = [` ${byPart} `, what];
  // Two measures only when both are named in full; otherwise the best match.
  // In the order the question names them.
  const ms = find(what, measures).filter((x, i) => i === 0 || x.s >= 100).map(x => x.x).sort((x, y) => what.indexOf(` ${match(what, x).said}`) - what.indexOf(` ${match(what, y).said}`));
  let ys = ms.length && !fn ? ms : count ? find(what, tables).slice(0, 1).map(x => x.x) : [];
  if (!ys.length) ys = find(what, numbers).slice(0, 1).map(x => x.x);
  if (!ys.length && ms.length) ys = ms;
  // A table named stands for its first text column ("by company" for Account[Name]).
  const labelOf = (t: string) => cols.find(c => c.f.table === t && m.tables.find(x => x.name === t)?.columns.find(k => k.name === c.f.name)?.type === 'string');
  const groupsIn = (part: string, most: number) => {
    const hits = [...find(part, cols), ...find(part, tables).flatMap(x => { const c = labelOf(x.x.f.table); return c ? [{ x: c, s: x.s - 1 }] : []; })].sort((a, z) => z.s - a.s);
    // Further columns only when named in full, by other words than the first.
    const out: Named[] = [], said: string[] = [];
    for (const h of hits) {
      if (out.length >= most || out.includes(h.x)) continue;
      const w = match(part, h.x).said;
      if (out.length && (h.s < 100 || said.some(x => x.includes(w) || w.includes(x)))) continue;
      out.push(h.x); said.push(w);
    }
    return out;
  };
  let gs = byPart ? groupsIn(` ${byPart} `, 2) : [];
  // "over time", "by date": the date table's date, else the first date column.
  const timely = /\s(over time|by time|by date|trend)\s/.test(text) || /^\s*time\s/.test(byPart);
  if (timely && !gs.some(g => m.tables.find(t => t.name === g.f.table)?.columns.find(c => c.name === g.f.name)?.type === 'dateTime')) {
    const t = shown.find(x => x.isDate && x.columns.some(c => c.type === 'dateTime')) ?? shown.find(x => x.columns.some(c => c.type === 'dateTime' && !c.hidden));
    const c = t?.columns.find(k => k.type === 'dateTime' && !k.hidden) ?? t?.columns.find(k => k.type === 'dateTime');
    if (t && c) gs = [named(c.name, { kind: 'column', table: t.name, name: c.name }, t.name, c.name)];
  }
  // Only a column named: list its values.
  const listOnly = !ys.length;
  if (listOnly) gs = groupsIn(plain, 3);
  if (!ys.length && !gs.length) return undefined;

  // Values named in the question become filters ("in Midwest", "for 2019"), unless they are a field's name.
  const fieldWords = new Set([...measures, ...cols, ...tables].flatMap(x => x.names.map(n => n.text.toLowerCase())));
  const used = new Set([...ys, ...gs].flatMap(x => x.names.map(n => n.text.toLowerCase())));
  const ws = text.trim().split(' '), picked = new Map<string, { table: string; column: string; values: Value[] }>(), ix = valuesOf(m);
  for (let i = 0; i < ws.length; i++) for (let n = Math.min(6, ws.length - i); n >= 1; n--) {
    const k = ws.slice(i, i + n).join(' '), hits = ix.get(k);
    if (!hits || used.has(k) || fieldWords.has(k)) continue;
    // A value of a column already asked for wins; then the first found.
    const h = hits.find(x => gs.some(g => g.f.table === x.table && g.f.name === x.column)) ?? hits[0]!;
    const key = `${h.table}\u0001${h.column}`, p = picked.get(key) ?? { table: h.table, column: h.column, values: [] };
    if (!p.values.some(v => String(v) === String(h.value))) p.values.push(h.value);
    picked.set(key, p);
    i += n - 1;
    break;
  }
  const filters: Filter[] = [...picked.values()].map(p => ({
    field: { kind: 'column', table: p.table, name: p.column }, type: 'Categorical', from: { q: p.table },
    where: [{ Condition: { In: { Expressions: [{ Column: { Expression: { SourceRef: { Source: 'q' } }, Property: p.column } }], Values: p.values.map(v => [{ Literal: { Value: v instanceof DateTime ? `datetime'${String(v)}'` : quote(v) } }]) } } }],
  }));
  // A column filtered to one value says nothing as a category.
  if (!listOnly) gs = gs.filter(g => !picked.get(`${g.f.table}\u0001${g.f.name}`) || picked.get(`${g.f.table}\u0001${g.f.name}`)!.values.length > 1);
  // Several named category members on a time axis are separate series.
  if (timely && gs.length===1 && ys.length===1) {
    const split=[...picked.values()].find(v=>v.values.length>1 && v.values.length<=20);
    const series=split&&cols.find(c=>c.f.table===split.table&&c.f.name===split.column);
    if (series && !gs.includes(series)) gs.push(series);
  }
  // Shaped as in a file: the condition names the column, the inner query its order.
  if (top && gs[0] && ys[0]) filters.push({ field: gs[0].f, type: 'TopN', from: { q: gs[0].f.table }, sub: { by: ys[0].f, desc: top.desc, n: top.n }, where: [{ Condition: { In: { Expressions: [{ Column: { Expression: { SourceRef: { Source: 'q' } }, Property: gs[0].f.name } }], Table: { SourceRef: { Source: 'top' } } } } }] });

  const p = (x: Named) => ({ field: x.f, ref: x.label, label: x.label, active: true });
  const kind = listOnly ? 'tableEx' : type ?? (timely && gs.length ? 'lineChart' : gs.length ? 'clusteredBarChart' : 'card');
  // Lines keep their axis order (months, dates); other charts rank by the value.
  const dated = gs[0] && m.tables.find(t => t.name === gs[0]!.f.table)?.columns.find(c => c.name === gs[0]!.f.name)?.type === 'dateTime';
  const sort = ys[0] && gs.length && !/line|area/i.test(kind) && (top || !dated) ? [{ field: ys[0].f, desc: top ? top.desc : true }] : [];
  let roles: Visual['roles'];
  if (kind === 'tableEx') roles = { Values: [...gs, ...ys.slice(0, 2)].map(p) };
  else if (kind === 'card' || !gs.length) roles = { Values: ys.slice(0, 2).map(p) };
  else if (kind === 'treemap') roles = { Group: gs.slice(0, 1).map(p), Values: ys.slice(0, 1).map(p) };
  else if (kind === 'pieChart' || kind === 'donutChart') roles = { Category: gs.slice(0, 1).map(p), Y: ys.slice(0, 1).map(p) };
  else roles = { Category: gs.slice(0, 1).map(p), Series: gs.slice(1).map(p), Y: ys.slice(0, 2).map(p) };
  return { id: 'qna', type: gs.length || kind === 'tableEx' ? kind : 'card', x: 0, y: 0, w: 0, h: 0, z: 0, hidden: false, roles, sort, filters, objects: {}, container: {} } as Visual;
}

/** Generate answerable examples from visible report fields only. Do not
 * include private dictionary entries, hidden pages, or tooltip-only fields. */
export function suggestedQuestions(model:PbixModel,pages:{hidden:boolean;kind:string;visuals:Visual[]}[]) {
  const groups=new Set<string>(), values=new Set<string>(), candidates=new Set<string>();
  const blocked=(name:string)=>/^(?:https?:|data:)|[\r\n]/i.test(name)||name.length>80;
  for(const page of pages){
    if(page.hidden||page.kind==='tooltip')continue;
    for(const v of page.visuals){
      if(v.hidden)continue;
      const labels=['Category','Rows','Group','Values','ExplainBy'].flatMap(r=>v.roles[r]??[]);
      const measures=['Y','Values','Data','Analyze','Indicator','Value'].flatMap(r=>v.roles[r]??[]);
      const cats=labels.flatMap(({field})=>{
        if(field.kind!=='column'||blocked(field.name))return [];
        const col=model.tables.find(t=>t.name===field.table&&!t.hidden)?.columns.find(c=>c.name===field.name&&!c.hidden);
        return col && (col.type==='string'||col.type==='dateTime')&&!/url/i.test(col.category??'')?[field.name.trim()]:[];
      });
      const data=measures.flatMap(({field})=>field.kind==='measure'&&!blocked(field.name)&&model.measures.some(m=>m.name===field.name&&!m.hidden)?[field.name.trim()]:[]);
      for(const cat of cats)if(cat)groups.add(cat);
      for(const value of data)if(value)values.add(value);
      if(cats[0]&&data[0])candidates.add(data[0]+' by '+cats[0]);
    }
  }
  for(const value of [...values].slice(0,5))for(const cat of [...groups].slice(0,4))candidates.add(value+' by '+cat);
  const suggestions:string[]=[];
  for(const text of [...candidates].slice(0,18)){
    const result=askModel(model,text);
    if(result?.roles.Category?.length && result.roles.Y?.length)suggestions.push(text);
    if(suggestions.length===9)break;
  }
  return suggestions;
}
