import { DateTime, DaxError, format, keyOf, text, type Ctx, type Engine, type Measure, type Node, type Value } from 'daxlang';
import type { PbixModel } from './model.js';
type Env = Parameters<Engine['eval']>[1];
type Result = ReturnType<Engine['eval']>;
type Column = ReturnType<Engine['colOf']>;
const hasAlternate = (n:Node) => n.k==='call' && n.fn==='SELECTEDVALUE' && n.args.length===2;

/** A foreign key that matches nothing creates a virtual BLANK row on the
 * lookup side. The blank must be reachable through the whole expanded
 * table, including a further date lookup and one-to-one extensions. If
 * it stops midway, SUMMARIZE or FILTER on a fact table can silently drop
 * every fact that points at this unknown member. */
export function propagateUnknownMembers(engine: Engine) {
  type Table = Engine['store']['tabs'][number];
  type Link = Engine['store']['rels'][number];
  const incoming = new Map<Table,Link[]>();
  for (const t of engine.store.tabs) incoming.set(t, []);
  for (const r of engine.store.rels) {
    if (r.many2many) continue;
    incoming.get(r.to)!.push(r);
    if (r.one2one && r.def.active && r.def.both) incoming.get(r.from)!.push(r);
  }
  const known = new Map<Table,boolean>();
  // Do not touch any row data until the store first needs it. A worker
  // can own large columns, and a secured store has its own physical rows.
  const hasBlank = (t: Table) => {
    const hit = known.get(t);
    if (hit !== undefined) return hit;
    const reached = new Set([t]);
    for (const at of reached) {
      for (const r of incoming.get(at)!) {
        if (r.rowMap.includes(r.to.rows)) { known.set(t,true); return true; }
        if (r.def.active) reached.add(r.other(at));
      }
    }
    known.set(t,false);
    return false;
  };
  for (const [t,links] of incoming) {
    if (!links.some(r => r.from === t || r.def.active && incoming.get(r.from)!.length)) continue;
    Object.defineProperty(t,'blank',{ configurable:true, get() {
      const blank = hasBlank(t);
      if (blank) for (const r of links) {
        if (r.to !== t || !r.def.active || !hasBlank(r.from)) continue;
        const actual = r.rowMap;
        if (actual.length !== r.from.rows) continue;
        const extended = new Int32Array(actual.length+1);
        extended.set(actual);
        extended[actual.length] = r.to.rows;
        Object.defineProperty(r,'rowMap',{ configurable:true,value:extended });
      }
      Object.defineProperty(t,'blank',{ configurable:true,value:blank });
      return blank;
    } });
  }
}

function preserveSingleColumn(engine: Engine) {
  const calculate = engine.calculate.bind(engine);
  engine.calculate = (args, env) => {
    const ctx = calculate(args, env);
    if (!args.some(arg => arg?.k === 'call' && arg.fn === 'ALLEXCEPT') ||
        !ctx.tuples.some(t => t.cols.length === 1)) return ctx;
    // ALLEXCEPT can project a whole-row filter to just one key. Treat that
    // key as a normal column filter. Keeping it as a tuple on the expanded
    // table would also filter an unselected bidirectional child and remove
    // parents without a matching child.
    const retained = new Set<Column>();
    for (const a of args) if (a?.k==='call' && a.fn==='ALLEXCEPT') {
      for (const x of a.args.slice(1)) if (x?.k==='col') retained.add(engine.colOf(x,env));
    }
    if (!retained.size) return ctx;
    const result = ctx.clone();
    result.tuples = ctx.tuples.filter(t => {
      if (t.cols.length !== 1 || !retained.has(t.cols[0])) return true;
      result.setCodes(t.cols[0], Array.from(t.set, Number), true);
      return false;
    });
    return result;
  };
}

/** A declared Currency measure returns four decimals to its consumers,
 * even when the visual uses a different display format. */
function declaredMeasures(engine: Engine) {
  const names = new Set(engine.model.measures.filter(m => (m as Measure & { currency?:boolean }).currency)
    .map(m => m.name.toLowerCase()));
  const empty = new Set(engine.model.measures.filter(m => !m.expression.trim()).map(m => m.name.toLowerCase()));
  if (!names.size && !empty.size) return;
  const measure = engine.measure.bind(engine);
  engine.measure = (name, env, applied) => {
    // Imported placeholder measures with no expression evaluate to BLANK.
    // A calculation item, if present, can still supply an expression.
    if (empty.has(name.toLowerCase()) && !engine.model.calcGroups?.length) return null;
    const value = measure(name, env, applied);
    if (typeof value !== 'number' || !Number.isFinite(value) || !names.has(name.toLowerCase())) return value;
    const scaled = Math.abs(value)*10000;
    if (scaled >= Number.MAX_SAFE_INTEGER) return value;
    return Math.sign(value)*Math.round(scaled)/10000;
  };
}

/** Scalar cards and table expressions use the same external selections
 * as an ungrouped visual. Leave an existing outer context intact. */
function outerSelection(engine: Engine) {
  const contexts = new WeakMap<Ctx,Ctx>();
  const outer = (ctx?:Ctx) => {
    if (!ctx || ctx.selected || ctx.scope.size || !(ctx.cols.size || ctx.rows.length || ctx.tuples.length)) return ctx;
    let copy = contexts.get(ctx);
    if (!copy) {
      copy = ctx.clone();
      copy.selected = ctx;
      contexts.set(ctx,copy);
    }
    return copy;
  };
  const scalar = engine.scalar.bind(engine), table = engine.table.bind(engine);
  engine.scalar = (expression,ctx,ms) => scalar(expression,outer(ctx),ms);
  engine.table = (expression,ctx,ms) => table(expression,outer(ctx),ms);
}

function daxFormat(engine:Engine) {
  const culture = (engine.model as PbixModel).culture ?? 'en-US';
  const separators = new Map<string,{decimal:string;group:string}>();
  return (args:(Node|null)[],env:Env) => {
    const [value,pattern,locale] = args.map(a=>engine.val(a,env));
    let mask = text(pattern ?? null);
    if (value instanceof DateTime) {
      // In a VBA time mask the M immediately after an hour means minutes.
      const ampm = /am\/pm/i.test(mask);
      mask = mask.replace(/"[^"]*"|'[^']*'|\\.|(h{1,2})([:\s.]*)(m{1,2})(?!m)/gi,
        (s,h,sep,m) => h ? (ampm ? h.toLowerCase() : h)+sep+m.toLowerCase() : s);
    }
    if (typeof value !== 'number') return format(value,mask);
    // 1..9 are literal digits in a numeric mask, unlike # and 0. Keep a
    // decimal point before a literal suffix even with no fraction places.
    mask = mask.replace(/"[^"]*"|\\.|([#0])\.(?=[1-9]+(?:[^#0;]*)(?:;|$))/g,
      (s,digit) => digit ? digit+'\\.' : s);
    const rendered = format(value,mask);
    const tag = typeof locale === 'string' && locale || culture;
    if (/^en(?:-|$)/i.test(tag) || !/[.,]/.test(rendered)) return rendered;
    let digits = separators.get(tag);
    if (!digits) {
      try {
        const parts = new Intl.NumberFormat(tag).formatToParts(12345.6);
        digits = {decimal:parts.find(p=>p.type==='decimal')?.value ?? '.',group:parts.find(p=>p.type==='group')?.value ?? ','};
        separators.set(tag,digits);
      } catch { return rendered; }
    }
    return rendered.replace(/(\d)([.,])(?=\d)/g,(_,d,p)=>d+(p==='.' ? digits.decimal : digits.group));
  };
}

// Index the physical rows of each store once. Even with a shared dictionary,
// a role gets a distinct column, and cannot see dates excluded by its filters.
const calendars = new WeakMap<Column,{byCode:Int32Array;months:Map<number,DateTime[]>}>();
function calendar(date: Column) {
  const cached = calendars.get(date);
  if (cached) return cached;
  const byCode = new Int32Array(date.dict.length).fill(-1), months = new Map<number,DateTime[]>();
  for (const code of date.codes) {
    if (code < 0 || byCode[code] !== -1) continue;
    const value = date.dict[code];
    if (!(value instanceof DateTime)) continue;
    const d = value.date;
    const month = byCode[code] = d.getUTCFullYear()*12+d.getUTCMonth();
    const stored = months.get(month);
    if (stored) stored.push(value);
    else months.set(month,[value]);
  }
  const index = {byCode,months};
  calendars.set(date,index);
  return index;
}

/** DATEADD shifts a whole selected month as a unit. On a sparse date
 * column all *stored* dates in the month may be selected even though the
 * column contains neither the first nor the last calendar day. */
function completeDateShift(engine: Engine, n: Extract<Node,{k:'call'}>, env: Env, original: Result): Result {
  if (!original || typeof original !== 'object' || !('cols' in original) || n.args[0]?.k !== 'col') return original;
  const date = original.cols[0]?.col;
  if (!date || date.def.type !== 'dateTime') return original;
  let delta = -12;
  if (n.fn === 'DATEADD') {
    const size = n.args[1], interval = n.args[2];
    if (interval?.k !== 'name' || !size) return original;
    const months = ({MONTH:1,QUARTER:3,YEAR:12} as Record<string,number>)[interval.name.toUpperCase()];
    if (!months) return original;
    const amount = size.k === 'num' ? size.v : size.k === 'un' && size.op === '-' && size.a.k === 'num' ? -size.a.v : null;
    if (amount == null || !Number.isInteger(amount) || !amount) return original;
    delta = amount * months;
  }
  const visible = engine.transition(env).visible(date.tab);
  if (!visible.length) return original;
  const {byCode,months} = calendar(date);
  const selected = new Set<number>(), counts = new Map<number,number>();
  for (const row of visible) {
    const code = date.codes[row], month = byCode[code];
    if (!(month >= 0) || selected.has(code)) continue;
    selected.add(code);
    counts.set(month,(counts.get(month) ?? 0)+1);
  }
  const whole = [...counts].filter(([month,n]) => n === months.get(month)?.length && months.has(month+delta));
  if (!whole.length) return original;
  const all = new Map<number,DateTime>();
  for (let i=0;i<original.n;i++) {
    const d = original.get(i,0);
    if (d instanceof DateTime) all.set(d.v,d);
  }
  const before = all.size;
  for (const [m] of whole) for (const d of months.get(m+delta)!) all.set(d.v,d);
  if (all.size === before) return original;
  const dates = [...all.values()].sort((a,b)=>a.v-b.v);
  return { cols:original.cols,n:dates.length,get:(r):Value=>dates[r] };
}

export function applyDaxSemantics(engine: Engine) {
  preserveSingleColumn(engine);
  declaredMeasures(engine);
  outerSelection(engine);
  const render = daxFormat(engine);
  const topInputs = new WeakSet<Node>();
  const evaluate = engine.eval.bind(engine);
  engine.eval = (n,env) => {
    if (n.k==='bin' && n.op==='==' && (hasAlternate(n.a) || hasAlternate(n.b))) {
      // SELECTEDVALUE(TextColumn,0) is a variant. A selected string never
      // equals its numeric fallback, even when the text happens to be "0".
      const a=engine.val(n.a,env), b=engine.val(n.b,env);
      return keyOf(a instanceof DateTime ? a.v : a)===keyOf(b instanceof DateTime ? b.v : b);
    }
    if (n.k==='call') {
      if (n.fn==='CONTAINSSTRING' && n.args.length===2) {
        // The Desktop text search accepts at most 2^21 - 1 UTF-16 units.
        // Keep the original wildcard matcher and evaluate the input once.
        const value=text(engine.val(n.args[0],env));
        if (value.length >= 2**21) throw new DaxError('CONTAINSSTRING: text exceeds the maximum length of 2097151');
        return evaluate({...n,args:[{k:'str',v:value},n.args[1]]},env);
      }
      if (n.fn==='TOPN' && n.args[1]?.k==='call' && n.args[1].fn==='VALUES' && n.args[1].args[0]?.k==='col') {
        topInputs.add(n.args[1]);
      }
      if (n.fn==='FORMAT' && n.args.length>=2 && n.args.length<=3) return render(n.args,env);
      if ((n.fn==='UPPER' || n.fn==='LOWER') && n.args.length===1) {
        const value = engine.val(n.args[0],env);
        if (value === null) return null;
        return n.fn==='UPPER' ? text(value).toUpperCase() : text(value).toLowerCase();
      }
    }
    const result = evaluate(n,env);
    if (n.k==='call' && n.fn==='VALUES' && topInputs.has(n) && result && typeof result==='object' &&
        'cols' in result && result.n>1 && result.code && result.cols.length===1 && result.cols[0].col) {
      // TOPN includes every tie at the boundary. Use dictionary order for
      // its VALUES input, so equal keys retain VertiPaq's enumeration order
      // in a downstream CONCATENATEX. Explicit sort keys still take priority.
      const col = result.cols[0].col;
      const codes = Int32Array.from({length:result.n},(_,i)=>result.code!(i,0)).sort();
      return {cols:result.cols,n:result.n,code:r=>codes[r],get:r=>codes[r]<0 ? null : col.dict[codes[r]]};
    }
    if (n.k==='call' && (n.fn==='DATEADD' || n.fn==='SAMEPERIODLASTYEAR')) return completeDateShift(engine,n,env,result);
    return result;
  };
}
