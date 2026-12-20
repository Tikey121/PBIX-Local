// Key influencers: each value of each field against the rest, kept when the difference is significant
// (p < 0.05). Number fields with many values get a fitted trend, as Power BI shows them.
import { Ctx, DateTime, type Value } from 'daxlang';
import type { Binding, ColumnRef } from './bind.js';
import type { FieldExpr } from './report.js';

export interface Influence { field: string; value: string; raw: Value[]; score: number; group: number; rest: number; count: number; p?: number; step?: number }
export interface Breakdown { label: string; value: number; count: number }
export interface Influencers { kind: 'share' | 'average'; target: string; targetValue?: string; overall: number; list: Influence[]; lower?: Influence[]; sampled?: boolean; detail: Map<string, Breakdown[]> }

const q = (t: string) => `'${t.replace(/'/g, "''")}'`, b = (c: string) => `[${c.replace(/]/g, ']]')}]`;
const lit = (v: Value) => (typeof v === 'string' ? `"${v.replace(/"/g, '""')}"` : v instanceof DateTime ? `DATE(${String(v).slice(0, 10).split('-').map(Number).join(',')})` : String(v));

// Measures must be evaluated once for each distinct combination of
// explanatory fields. A sum over the entire category is not a sample mean.
export function groupedInfluence(rows:Value[][], fields:string[], target:string, sampled=false):Influencers {
  const y=fields.length, detail=new Map<string,Breakdown[]>(), list:Influence[]=[];
  const data=rows.filter(r=>typeof r[y]==='number'&&Number.isFinite(r[y]));
  const summarize=(values:number[])=>{
    let mean=0,m2=0,n=0;
    for(const value of values){const delta=value-mean;mean+=delta/++n;m2+=delta*(value-mean);}
    return {mean,n,variance:n>1?m2/(n-1):0};
  };
  const overall=summarize(data.map(r=>r[y] as number)).mean;
  fields.forEach((field,k)=>{
    const groups=new Map<Value,number[]>();
    for(const row of data){
      const key=row[k];
      if(key==null || key instanceof DateTime)continue;
      const group=groups.get(key)??[];group.push(row[y] as number);groups.set(key,group);
    }
    if(groups.size<2)return;
    const parts:Breakdown[]=[];
    const keys=[...groups.keys()];
    const continuous=keys.length>10&&keys.every(x=>typeof x==='number');
    if(!continuous&&keys.length>300)return;
    const bins:Value[][]=[];
    // A numeric driver is evaluated per population standard deviation.
    // Quantile bins below describe its distribution, not separate drivers.
    if(continuous){
      const pairs=data.filter(r=>typeof r[k]==='number');
      const x=summarize(pairs.map(r=>r[k] as number)), yStats=summarize(pairs.map(r=>r[y] as number));
      const sd=Math.sqrt(x.variance*(x.n-1)/x.n);
      if (x.n>=20 && sd>0 && yStats.variance>0) {
        const cov=pairs.reduce((sum,r)=>sum+((r[k] as number)-x.mean)*((r[y] as number)-yStats.mean),0)/(x.n-1);
        const correlation=Math.max(-1,Math.min(1,cov/Math.sqrt(x.variance*yStats.variance)));
        const t=Math.abs(correlation)*Math.sqrt((x.n-2)/Math.max(Number.EPSILON,1-correlation**2));
        const p=2*(1-tcdf(t,x.n-2));
        const score=cov/x.variance*sd;
        if(p<.05)list.push({field,value:fmt(sd),raw:[],step:sd,score,group:yStats.mean+score,rest:yStats.mean,count:x.n,p});
      }
      keys.sort((a,b)=>Number(a)-Number(b));
      const size=Math.ceil(keys.length/5);
      for(let j=0;j<keys.length;j+=size)bins.push(keys.slice(j,j+size));
    }else for(const x of keys)bins.push([x]);
    for(const raw of bins){
      const set=new Set(raw);
      const selected=summarize(raw.flatMap(x=>groups.get(x)!));
      const rest=summarize(data.filter(r=>!set.has(r[k])).map(r=>r[y] as number));
      const label=continuous?fmt(Number(raw[0]))+' – '+fmt(Number(raw.at(-1))):show(raw[0]);
      parts.push({label,value:selected.mean,count:selected.n});
      if(continuous||selected.n<10||rest.n<10)continue;
      const p=means(selected.mean, selected.variance, selected.n, rest.mean, rest.variance, rest.n);
      if(p==null||p>=.05)continue;
      list.push({field,value:label,raw,score:selected.mean-rest.mean,group:selected.mean,rest:rest.mean,count:selected.n,p});
    }
    if(!continuous)parts.sort((a,b)=>b.value-a.value);
    detail.set(field,parts);
  });
  list.sort((a,b)=>b.score-a.score);
  const useful=list.filter(e=>Math.abs(e.score)>Math.abs(overall)*.01);
  return {kind:'average',target,overall,detail,sampled,list:useful.filter(x=>x.score>0).slice(0,12),lower:useful.filter(x=>x.score<0).reverse().slice(0,12)};
}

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
  if(target.kind==='measure'||target.kind==='agg'){
    const groupFields=explain.flatMap(x=>{
      const ref=bind.columnOf(x.field)??(x.field.kind==='agg'?{table:x.field.table,column:x.field.name}:undefined);
      return ref&&bind.col(ref)?[{ref,label:x.label}]:[];
    });
    if(groupFields.length){
      const result=e.query(groupFields.map(x=>x.ref),[{name:'target',expression:metric}],ctx,{max:10000,ms:bind.ms});
      if(result.errors[0])throw new Error(result.errors[0]);
      return groupedInfluence(result.rows,groupFields.map(x=>x.label),targetLabel,result.truncated);
    }
  }
  // Groups are sized by the rows of the target's table, when it is a column.
  // A number column, or the average of one: its rows can be tested.
  const yref = tref && continuous && !bind.expressionOf(target) ? tref : undefined;
  const sized = rows ?? tref?.table ?? yref?.table, count = sized ? `COUNTROWS(${q(sized)})` : '1';
  const overall = Number(e.scalar(metric, ctx) ?? 0);
  // What a significance test needs: row counts, and the spread of a number column.
  const ycol = kind === 'average' && yref ? `${q(yref.table)}${b(yref.column)}` : undefined;
  const nOf = ycol ? `COUNT(${ycol})` : count, total = Number(e.scalar(nOf, ctx) ?? 0);
  const list: Influence[] = [], detail = new Map<string, Breakdown[]>();
  for (const x of explain) {
    const ref = bind.columnOf(x.field) ?? (x.field.kind === 'agg' ? { table: x.field.table, column: x.field.name } : undefined);
    if (!ref || !bind.col(ref)) continue;
    const col = bind.col(ref)!, numeric = col.type === 'int' || col.type === 'double' || col.type === 'decimal';
    // Many distinct numbers: a trend, with ranges shown beside it.
    const trend = numeric && col.data().dict.length > 10 ? fitTrend(bind, ref, ctx, kind, metric, yref?.table, ycol, sized) : undefined;
    if (trend) list.push({ field: x.label, value: fmt(trend.step), raw: [], score: trend.score, group: 0, rest: overall, count: trend.n, p: trend.p, step: trend.step });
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
      if (trend) continue;
      const rest = typeof mo === 'number' ? mo : overall, score = kind === 'share' ? (rest > 0 ? mv / rest : 0) : mv - rest;
      // Small groups say little.
      if (sized && n < 10) continue;
      let p: number | undefined;
      if (kind === 'share' && sized) p = proportions(mv, n, rest, total - n);
      else if (ycol) {
        const n1 = Number(e.scalar(nOf, inside) ?? 0), v1 = Number(e.scalar(`VAR.S(${ycol})`, inside) ?? 0), v2 = Number(e.scalar(`VAR.S(${ycol})`, others) ?? 0);
        p = means(mv, v1, n1, rest, v2, total - n1);
      }
      if (p !== undefined && !(p < 0.05)) continue;
      list.push({ field: x.label, value: g.label, raw: g.values, score, group: mv, rest, count: n, p });
    }
    if (!numeric) parts.sort((a, z) => z.value - a.value);
    detail.set(x.label, parts);
  }
  list.sort((a, z) => z.score - a.score);
  const better = list.filter(x => (kind === 'share' ? x.score > 1.05 : x.score > Math.abs(overall) * 0.01));
  const tv = targetValue === undefined ? undefined : targetValue;
  return { kind, target: targetLabel, targetValue: tv, overall, list: better.slice(0, 12), detail };
}

/** A number field's effect over one standard deviation: logistic for a share, a straight line for an average. */
function fitTrend(bind: Binding, ref: ColumnRef, ctx: Ctx, kind: Influencers['kind'], metric: string, ytab: string | undefined, ycol: string | undefined, sized: string | undefined): { step: number; score: number; p: number; n: number } | undefined {
  const cnt = sized ? `COUNTROWS(${q(sized)})` : '1';
  const ms = kind === 'share' ? [{ name: 'n', expression: cnt }, { name: 'k', expression: `${metric} * ${cnt}` }]
    : ycol ? [{ name: 'n', expression: `COUNT(${ycol})` }, { name: 'k', expression: `SUM(${ycol})` }, { name: 'kk', expression: `SUMX(${q(ytab!)}, ${ycol} * ${ycol})` }]
    : [{ name: 'n', expression: cnt }, { name: 'k', expression: metric }];
  const r = bind.engine.query([ref], ms, ctx, { max: 20000 });
  if (r.errors.some(x => x)) return undefined;
  const pts = r.rows.filter(x => typeof x[0] === 'number' && typeof x[1] === 'number' && (x[1] as number) > 0 && typeof x[2] === 'number').map(x => ({ x: x[0] as number, n: x[1] as number, k: x[2] as number, kk: x[3] as number | undefined }));
  if (pts.length < 3) return undefined;
  const N = pts.reduce((t, a) => t + a.n, 0), mx = pts.reduce((t, a) => t + a.n * a.x, 0) / N, sxx = pts.reduce((t, a) => t + a.n * (a.x - mx) ** 2, 0), sd = Math.sqrt(sxx / N);
  if (!sd || N < 20) return undefined;
  const step = nice(sd);
  if (kind === 'share') {
    // Newton's method on counts per value, x centred and scaled for stability.
    let a = 0, c = 0;
    for (let it = 0; it < 30; it++) {
      let ga = 0, gc = 0, haa = 0, hac = 0, hcc = 0;
      for (const t of pts) { const z = (t.x - mx) / sd, pr = 1 / (1 + Math.exp(-(a + c * z))), w = t.n * pr * (1 - pr); ga += t.k - t.n * pr; gc += (t.k - t.n * pr) * z; haa += w; hac += w * z; hcc += w * z * z; }
      const det = haa * hcc - hac * hac;
      if (!det) return undefined;
      const da = (hcc * ga - hac * gc) / det, dc = (haa * gc - hac * ga) / det;
      a += da; c += dc;
      if (Math.abs(da) + Math.abs(dc) < 1e-9) break;
    }
    let haa = 0, hac = 0, hcc = 0;
    for (const t of pts) { const z = (t.x - mx) / sd, pr = 1 / (1 + Math.exp(-(a + c * z))), w = t.n * pr * (1 - pr); haa += w; hac += w * z; hcc += w * z * z; }
    const se = Math.sqrt(haa / (haa * hcc - hac * hac)), slope = c / sd, at = (x: number) => 1 / (1 + Math.exp(-(a + slope * (x - mx))));
    return { step, score: at(mx + step) / at(mx), p: 2 * (1 - phi(Math.abs(c / se))), n: N };
  }
  // Least squares; with a column the residuals come from its own sums, otherwise from the group values.
  const my = pts.reduce((t, a) => t + (ycol ? a.k : a.n * a.k), 0) / N, sxy = pts.reduce((t, a) => t + (a.x - mx) * (ycol ? a.k - a.n * my : a.n * (a.k - my)), 0), slope = sxy / sxx;
  const syy = ycol ? pts.reduce((t, a) => t + (a.kk ?? 0), 0) - N * my * my : pts.reduce((t, a) => t + a.n * (a.k - my) ** 2, 0);
  const df = ycol ? N - 2 : pts.length - 2, sse = Math.max(0, syy - slope * sxy), se = Math.sqrt(sse / Math.max(1, df) / (ycol ? sxx : sxx * pts.length / N));
  return { step, score: slope * step, p: se ? 2 * (1 - tcdf(Math.abs(slope / se), df)) : 0, n: N };
}

/** A round step close to `x`: 1, 2 or 5 times a power of ten. */
const nice = (x: number) => { const e = 10 ** Math.floor(Math.log10(x)), m = x / e; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * e; };

/** Two-sided p of two shares (pooled z-test). */
function proportions(p1: number, n1: number, p2: number, n2: number): number | undefined {
  if (n1 < 1 || n2 < 1) return undefined;
  const p = (p1 * n1 + p2 * n2) / (n1 + n2), se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2));
  return se ? 2 * (1 - phi(Math.abs(p1 - p2) / se)) : p1 === p2 ? 1 : 0;
}

/** Two-sided p of two means (Welch's t-test). */
function means(m1: number, v1: number, n1: number, m2: number, v2: number, n2: number): number | undefined {
  if (n1 < 2 || n2 < 2) return undefined;
  const a = v1 / n1, c = v2 / n2, se = Math.sqrt(a + c);
  if (!se) return m1 === m2 ? 1 : 0;
  const df = (a + c) ** 2 / (a * a / (n1 - 1) + c * c / (n2 - 1));
  return 2 * (1 - tcdf(Math.abs(m1 - m2) / se, df));
}

/** Normal distribution function. */
function phi(z: number): number {
  // Abramowitz and Stegun 7.1.26.
  const t = 1 / (1 + 0.3275911 * z / Math.SQRT2), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z / 2);
  return 0.5 * (1 + y);
}

/** Student's t distribution function, for t >= 0. */
function tcdf(t: number, df: number): number {
  if (df > 200) return phi(t);
  return 1 - 0.5 * ibeta(df / (df + t * t), df / 2, 0.5);
}

function ibeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x > (a + 1) / (a + b + 2)) return 1 - ibeta(1 - x, b, a);
  // Lentz's continued fraction.
  let f = 1, c = 1, d = 0;
  for (let i = 0; i <= 200; i++) {
    const m = i >> 1, num = i === 0 ? 1 : i % 2 === 0 ? (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m)) : -((a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1));
    d = 1 + num * d; d = Math.abs(d) < 1e-30 ? 1e-30 : d; d = 1 / d;
    c = 1 + num / c; c = Math.abs(c) < 1e-30 ? 1e-30 : c;
    const cd = c * d;
    f *= cd;
    if (Math.abs(1 - cd) < 1e-10) break;
  }
  return (front * (f - 1)) / a;
}

function lgamma(z: number): number {
  const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let x = z, y = z, tmp = x + 5.5, ser = 1.000000000190015;
  tmp -= (x + 0.5) * Math.log(tmp);
  for (const c of g) ser += c / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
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
