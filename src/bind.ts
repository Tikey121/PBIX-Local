// From report fields and filters to engine queries.
import { applyDaxSemantics, propagateUnknownMembers } from './daxSemantics.js';
import { reuseIteratorValues } from './daxIterators.js';
import { visualCalcs } from './calcs.js';
import { Ctx, DateTime, DaxError, Engine, compare, type Node, type QueryMeasure, type QueryResult, type Value } from 'daxlang';
import { fieldOf, literal, type FieldExpr, type Filter, type Json, type Visual } from './report.js';
import type { PbixColumn, PbixModel } from './model.js';
import type { Remote } from './remote.js';

export interface ColumnRef { table: string; column: string }
const q = (t: string) => `'${t.replace(/'/g, "''")}'`;
const b = (c: string) => `[${c.replace(/]/g, ']]')}]`;
const AGG = ['SUM', 'AVERAGE', 'DISTINCTCOUNT', 'MIN', 'MAX', 'COUNTA', 'MEDIAN', 'STDEV.P', 'VAR.P'];

/** A visual that takes longer is given up, so that the page stays usable. */
const VISUAL_MS = 5000;

/** Filters of one column the person chose on the page. */
export type Picks = Map<string, Value[]>;
export const pickKey = (c: ColumnRef) => `${c.table}\u0001${c.column}`;

interface DataOptions {
  levels?: number;
  max?: number;
  /** Keep only the ordered head in the worker response for a report table. */
  tablePreview?: number;
  /** Sort a complete table before returning it from the model worker. */
  tableOrder?: boolean;
  extra?: { key: string; expression: string }[];
}

export interface Data {
  groups: { label: string; ref: ColumnRef; format?: string; category?: string }[];
  measures: { label: string; role: string; format?: string; error?: string; category?: string }[];
  rows: Value[][];
  /** Bounds before a table is shortened for display, including rule inputs. */
  ranges?: Record<number,{min:number;max:number}>;
  truncated: boolean;
}

const timeFilter = /^(?:(?:PREVIOUS|NEXT)(?:DAY|MONTH|QUARTER|YEAR)|(?:STARTOF|ENDOF)(?:MONTH|QUARTER|YEAR)|DATES[MQY]TD|DATEADD|PARALLELPERIOD|DATESBETWEEN|DATESINPERIOD|SAMEPERIODLASTYEAR)$/;

/** When a time filter replaces a date column it must replace the linked
 * automatic date hierarchy too. Otherwise, for example, May's dates
 * intersect the report's June filter and PREVIOUSMONTH returns BLANK.
 * Add a modifier at CALCULATE time, after the original dates are evaluated.
 * The engine then reapplies any other explicit filters as usual. */
function useAutoDateHierarchy(engine: Engine) {
  const modifiers = new Map<ReturnType<Engine['store']['col']>, Node>();
  for (const rel of engine.store.rels) {
    if (!rel.def.active || rel.many2many || !(rel.to.def as PbixModel['tables'][number]).auto ||
        rel.fromCol.def.type !== 'dateTime' || !/^LocalDateTable_/i.test(rel.to.name)) continue;
    modifiers.set(rel.fromCol, { k:'call', fn:'REMOVEFILTERS', args:rel.to.cols.map(col=>({k:'col',table:rel.to.name,name:col.name})) });
  }
  if (!modifiers.size) return;
  const calculate = engine.calculate.bind(engine);
  engine.calculate = (args,env) => {
    let extra: Node[] | undefined;
    for (const arg of args) {
      // Do not unwrap KEEPFILTERS. Its intersection is intentional.
      if (arg?.k !== 'call' || !timeFilter.test(arg.fn) || arg.args[0]?.k !== 'col') continue;
      const modifier = modifiers.get(engine.colOf(arg.args[0],env));
      if (modifier) (extra ??= []).push(modifier);
    }
    return calculate(extra ? [...args,...extra] : args,env);
  };
}

/**
 * In a populated group, CALCULATE(SUM(T[X]), T[K]=SELECTEDVALUE(T[K]))
 * already has the requested filter. Avoid a scan of the entire key domain
 * for every group. Never drop modifiers or filters from a different table.
 */
function groupedSum(engine:Engine, call: Extract<Node,{k:'call'}>, ctx:Ctx) {
  if (call.args.length<2 || !ctx.scope.size || ctx.rows.length || ctx.tuples.length || ctx.rels.size) return;
  const [sum,...filters]=call.args;
  if (sum?.k!=='call' || sum.fn!=='SUM' || sum.args.length!==1) return;
  const field=sum.args[0];
  if (field?.k!=='col' || !field.table || field.level) return;
  const table=engine.store.byName.get(field.table.toLowerCase());
  if (!table) return;
  for (const f of filters) {
    if (f?.k!=='bin' || f.op!=='=' || f.a.k!=='col' || f.a.table!==field.table || f.a.level) return;
    if (f.b.k!=='call' || f.b.fn!=='SELECTEDVALUE' || f.b.args.length!==1) return;
    const selected=f.b.args[0];
    if (selected?.k!=='col' || selected.level || selected.table!==field.table || selected.name!==f.a.name) return;
    const key=table.byName.get(f.a.name.toLowerCase());
    if (!key || !ctx.scope.has(key)) return;
    const code=ctx.cols.get(key);
    if (typeof code!=='number' || code<0) return;
    // Loose DAX equality can make BLANK equal to zero, false or empty text.
    const value=key.dict[code];
    if (!value || value instanceof DateTime && value.v===0) return;
  }
  return ctx.visible(table).length ? sum : undefined;
}

/** Install compatibility helpers on each store, including role-specific ones. */
function shareUnknownMembers(engine: Engine): Engine {
  useAutoDateHierarchy(engine);
  reuseIteratorValues(engine);
  applyDaxSemantics(engine);
  // Running-total quick measures use a lexicographic cursor in FILTER.
  // Keep the original expressions intact for the formula inspector.
  const evaluate = engine.eval.bind(engine);
  engine.eval = (n, env) => {
    // A temporary column created by SUMMARIZECOLUMNS or ADDCOLUMNS
    // takes precedence over an unqualified global measure in this iterator.
    if (n.k==='col' && n.table===undefined && n.level===undefined && env.frames.length &&
        engine.store.measures.has(n.name.toLowerCase())) {
      for (let j=env.frames.length-1;j>=0;j--) {
        const {tv,r}=env.frames[j], i=engine.find(tv,n);
        if (i<0) continue;
        if (!tv.cols[i].col) return tv.get(r,i);
        break;
      }
    }
    if (n.k==='call' && n.fn==='CALCULATE' && !env.frames.length) {
      const sum=groupedSum(engine,n,env.ctx);
      if (sum) return evaluate(sum,env);
    }
    if (n.k !== 'call' || (n.fn !== 'ISONORAFTER' && n.fn !== 'ISAFTER')) return evaluate(n, env);
    const args = n.args;
    if (!args.length || args.length % 3 === 1) return evaluate(n, env);
    for (let i = 0; i < args.length; i += 3) {
      const order = args[i+2];
      const dir = order?.k === 'name' && !order.quoted ? order.name.toUpperCase() : order ? '' : 'ASC';
      if (!args[i] || !args[i+1] || (dir !== 'ASC' && dir !== 'DESC')) return evaluate(n, env);
      const diff = compare(engine.val(args[i], env), engine.val(args[i+1], env));
      if (diff) return dir === 'DESC' ? diff < 0 : diff > 0;
    }
    return n.fn === 'ISONORAFTER';
  };
  propagateUnknownMembers(engine);
  return engine;
}

export class Binding {
  engine: Engine;
  /** The engine with every row; `engine` may be a role's view of it. */
  readonly full: Engine;
  private readonly cols = new Map<string, PbixColumn>();
  /** Time a visual's query may take. */
  ms = VISUAL_MS;
  /** Sends the work away while a visual is drawn (see remote.ts). */
  remote?: Remote;
  constructor(readonly model: PbixModel) {
    this.engine = this.full = shareUnknownMembers(new Engine(model));
    for (const t of model.tables) for (const c of t.columns) this.cols.set(`${t.name}\u0001${c.name}`.toLowerCase(), c);
  }
  /** Show the data as a role sees it, or every row when no role is given. */
  viewAs(filters?: { table: string; expression: string }[], user?: string) {
    // With a worker, the role is applied there, where the rows are.
    if (this.remote) { this.remote.reset({ viewAs: [filters, user] }); this.orders.clear(); return; }
    this.engine = filters ? shareUnknownMembers(this.full.secure(filters, user)) : this.full;
  }
  /** Work done away from the page while drawing, if a worker is there. */
  off<T>(op: string, args: unknown[], local: () => T): T { return this.remote ? this.remote.run(op, args, local) : local(); }
  query(...a: Parameters<Engine['query']>) { return this.off('query', a, () => this.engine.query(...a)); }
  scalar(...a: Parameters<Engine['scalar']>) { return this.off('scalar', a, () => this.engine.scalar(...a)); }
  table(...a: Parameters<Engine['table']>) { return this.off('table', a, () => this.engine.table(...a)); }
  col(r: ColumnRef): PbixColumn | undefined { return this.cols.get(pickKey(r).toLowerCase()); }

  private params = new Map<string, number>();
  /** In a field parameter table, the column holding 'Table'[Field] names; -1 when the table is not one. */
  paramColumn(table: string): number {
    let k = this.params.get(table);
    if (k === undefined) {
      const t = this.model.tables.find(x => x.name === table);
      k = t ? t.columns.findIndex(c => { if (c.type !== 'string' || t.rows > 200) return false; const d = c.data().dict; return d.length > 0 && d.every(v => typeof v === 'string' && /^'.+'\[.+\]$/.test(v)); }) : -1;
      this.params.set(table, k);
    }
    return k;
  }
  /** The field a name such as 'Sales'[Amount] stands for: a measure, or a column. */
  fieldNamed(name: string): FieldExpr | undefined {
    const m = /^'(.+)'\[(.+)\]$/.exec(name);
    if (!m) return undefined;
    const table = m[1].replace(/''/g, "'"), field = m[2].replace(/]]/g, ']');
    if (this.model.measures.some(x => x.name === field)) return { kind: 'measure', table, name: field };
    return this.col({ table, column: field }) ? { kind: 'column', table, name: field } : undefined;
  }

  /** The column a field groups by, if it does. */
  columnOf(f: FieldExpr): ColumnRef | undefined {
    if (f.kind === 'column') return { table: f.table, column: f.name };
    if (f.kind !== 'level') return undefined;
    if (f.column) {
      const r = this.model.relationships.find(r => r.fromTable === f.table && r.fromColumn === f.column && /^LocalDateTable_/.test(r.toTable));
      const h = r && this.model.hierarchies.find(h => h.table === r.toTable), l = h?.levels.find(l => l.name === f.level);
      return r && { table: r.toTable, column: l?.column ?? f.level };
    }
    const l = this.model.hierarchies.find(h => h.table === f.table && h.name === f.hierarchy)?.levels.find(l => l.name === f.level);
    return l && { table: f.table, column: l.column };
  }
  expressionOf(f: FieldExpr): string | undefined {
    if (f.kind === 'measure') return b(f.name);
    if (f.kind === 'agg') return AGG[f.fn] ? `${AGG[f.fn]}(${q(f.table)}${b(f.name)})` : undefined;
    return undefined;
  }
  /** The measure behind a formula when its format is worked out by a formula, here or in a calculation group. */
  dynamicFormat(expression: string): string | undefined {
    const name = /^\[((?:[^\]]|\]\])+)\]$/.exec(expression)?.[1]?.replace(/]]/g, ']');
    const m = name && this.model.measures.find(x => x.name === name);
    if (!m) return undefined;
    return m.formatExpression || this.model.calcGroups?.some(g => g.items.some(i => i.formatExpression)) ? m.name : undefined;
  }
  /** What a field holds, such as ImageUrl or WebUrl. */
  categoryOf(f: FieldExpr): string | undefined {
    if (f.kind === 'measure') return (this.model.measures.find(x => x.name === f.name) as { category?: string } | undefined)?.category;
    if (f.kind === 'agg' || f.kind === 'column') return this.col({ table: f.table, column: f.name })?.category;
    return undefined;
  }
  /** A formula for a rule's input; a plain column gives its one value on the row. */
  ruleExpression(f: FieldExpr): string | undefined {
    if (f.kind === 'column') return this.col({ table: f.table, column: f.name }) ? `SELECTEDVALUE(${q(f.table)}${b(f.name)})` : undefined;
    return this.expressionOf(f);
  }
  formatOf(f: FieldExpr): string | undefined {
    if (f.kind==='measure') {
      const measure=this.model.measures.find(m=>m.name===f.name);
      if (!measure || measure.format) return measure?.format;
      // Simple averages inherit a fractional source format; an integer
      // column alone must not force all its means to whole numbers.
      if (/^\s*AVERAGE\s*\(/i.test(measure.expression)) {
        try {
          const n=this.engine.node(measure.expression), arg=n.k==='call'&&n.fn==='AVERAGE'?n.args[0]:null;
          if (arg?.k==='col' && arg.table) {
            const fmt=this.col({table:arg.table,column:arg.name})?.format;
            if (fmt && /\.[0#]/.test(fmt)) return fmt;
          }
        } catch { /* Errors are reported by the query that evaluates this measure. */ }
      }
      return undefined;
    }
    if (f.kind === 'agg' && (f.fn === 2 || f.fn === 5)) return '#,0';
    const c = f.kind === 'agg' ? this.col({ table: f.table, column: f.name }) : undefined;
    return c?.format;
  }
  /** A column ordered by another, as months are by their number. */
  private orders = new Map<string, Map<string, Value>>();
  orderKey(r: ColumnRef): ((v: Value) => Value) | undefined {
    const c = this.col(r), s = c?.sortBy ? this.col({ table: r.table, column: c.sortBy }) : undefined;
    if (!c || !s) return undefined;
    let map = this.orders.get(pickKey(r));
    if (!map) { map = new Map(this.off('order', [r], () => this.orderPairs(r)).map(([v, k]) => [keyText(v), k])); this.orders.set(pickKey(r), map); }
    const m = map;
    return v => m.get(keyText(v)) ?? null;
  }
  /** Each value of a column with the value it is ordered by. */
  orderPairs(r: ColumnRef): [Value, Value][] {
    const c = this.col(r)!, s = this.col({ table: r.table, column: c.sortBy! })!, a = c.data(), o = s.data(), map = new Map<Value, Value>();
    for (let i = 0; i < a.codes.length; i++) if (a.codes[i] >= 0 && !map.has(a.dict[a.codes[i]])) map.set(a.dict[a.codes[i]], o.codes[i] < 0 ? null : o.dict[o.codes[i]]);
    return [...map];
  }
  sorter(r: ColumnRef): (x: Value, y: Value) => number {
    const k = this.orderKey(r);
    return k ? (x, y) => compare(k(x), k(y)) : compare;
  }

  /** Filters in force. `missed` counts those we could not apply: a visual under one must say so. */
  context(filters: Filter[], picks: Picks, base?: Ctx): { ctx: Ctx; after: Filter[]; missed: number } {
    if (this.remote) return this.off('context', [filters, picks, base], () => this.here(filters, picks, base));
    return this.here(filters, picks, base);
  }
  private here(filters: Filter[], picks: Picks, base?: Ctx): { ctx: Ctx; after: Filter[]; missed: number } {
    let ctx = base ? base.clone() : new Ctx();
    const after: Filter[] = [];
    let missed = 0;
    for (const [k, values] of picks) {
      const [table, column] = k.split('\u0001');
      try { ctx = this.engine.context([{ table, column, values }], ctx); } catch { missed++; }
    }
    // Rank candidates after applying ordinary restrictions, regardless
    // of the order in which the filter pane happened to serialize them.
    const parts = filters.flatMap(filterParts);
    parts.sort((a,b)=>Number(a.type==='TopN')-Number(b.type==='TopN'));
    for (const given of parts) {
      if (!given.where.length) continue;
      // The condition may test another column than the one shown, such as the key behind a name.
      const named = columnsIn(given.where.map(w => w.Condition)), real = named.map(x => fieldOf(x, given.from));
      if (new Set(real.map(x => JSON.stringify(this.columnOf(x)))).size > 1) { missed++; continue; }
      const f = real[0] && this.columnOf(real[0]) ? { ...given, field: real[0] } : given;
      const ref = this.columnOf(f.field);
      if (!ref) { if (this.expressionOf(f.field)) after.push(f); else missed++; continue; }
      const c = this.col(ref);
      if (!c) { missed++; continue; }
      try {
        const top = this.top(f, ctx);
        const tests = top ?? f.where.map(w => this.test(w.Condition, f));
        const d = c.data(), keep: Value[] = [];
        for (const v of [null, ...d.dict]) if (tests.every(t => t(v))) keep.push(v);
        ctx = this.engine.context([{ ...ref, values: keep }], ctx);
      } catch { missed++; }
    }
    return { ctx, after, missed };
  }

  /** "Top 10 products by sales". */
  private top(f: Filter, ctx: Ctx): ((v: Value) => boolean)[] | null {
    const sub = f.sub;
    if (f.type !== 'TopN') return null;
    if (!sub) throw new DaxError('unknown TopN filter');
    const ref = this.columnOf(f.field)!, expr = this.expressionOf(sub.by);
    if (!expr) throw new DaxError('unknown order');
    const r = this.engine.query([ref], [{ name: 'x', expression: expr }], ctx);
    if (r.errors[0] || r.truncated) throw new DaxError(r.errors[0] || 'incomplete TopN');
    r.rows.sort((x, y) => compare(x[1], y[1]) * (sub.desc ? -1 : 1));
    const last = r.rows[sub.n - 1]?.[1];
    const keep = new Set(r.rows.filter((x, i) => i < sub.n || compare(x[1], last) === 0).map(x => keyText(x[0])));
    return [v => keep.has(keyText(v))];
  }

  test(c: Json, f: Filter): (v: Value) => boolean {
    const value = (e: Json): Value => this.value(e, f.from);
    const same = (x: Value, y: Value) => (x === null || y === null ? x === y || (x === null && y === '') || (y === null && x === '') : typeof x === 'string' || typeof y === 'string' ? String(x).toLowerCase() === String(y).toLowerCase() : compare(x, y) === 0);
    if (!c) throw new DaxError('no condition');
    if (c.Not) { const t = this.test(c.Not.Expression, f); return v => !t(v); }
    if (c.And) { const x = this.test(c.And.Left, f), y = this.test(c.And.Right, f); return v => x(v) && y(v); }
    if (c.Or) { const x = this.test(c.Or.Left, f), y = this.test(c.Or.Right, f); return v => x(v) || y(v); }
    if (c.In) {
      if (c.In.Expressions?.length !== 1 || !c.In.Values) throw new DaxError('several columns');
      const list: Value[] = c.In.Values.map((r: Json) => value(r[0]));
      const keys = new Set(list.map(keyText));
      return v => keys.has(keyText(v)) || (v === null && keys.has(keyText(null)));
    }
    if (c.Comparison) {
      const w = value(c.Comparison.Right), k = c.Comparison.ComparisonKind;
      if (k === 0) return v => same(v, w);
      if (![1, 2, 3, 4].includes(k)) throw new DaxError('unknown comparison');
      return v => {
        if (v === null && typeof w !== 'number') return false;
        const x = compare(v ?? 0, w);
        return k === 1 ? x > 0 : k === 2 ? x >= 0 : k === 3 ? x < 0 : x <= 0;
      };
    }
    if (c.Between) { const lo = value(c.Between.LowerBound), hi = value(c.Between.UpperBound); return v => v !== null && compare(v, lo) >= 0 && compare(v, hi) <= 0; }
    if (c.Contains) { const w = String(value(c.Contains.Right)).toLowerCase(); return v => String(v ?? '').toLowerCase().includes(w); }
    if (c.StartsWith) { const w = String(value(c.StartsWith.Right)).toLowerCase(); return v => String(v ?? '').toLowerCase().startsWith(w); }
    throw new DaxError('unknown condition');
  }

  /** The dates a "last 12 months" filter keeps, worked out now. */
  bounds(f: Filter): [Value, Value] | undefined {
    return this.off('bounds', [f], () => this.span(f));
  }
  span(f: Filter): [Value, Value] | undefined {
    const c = f.where[0]?.Condition?.Between;
    try { return c ? [this.value(c.LowerBound, f.from), this.value(c.UpperBound, f.from)] : undefined; } catch { return undefined; }
  }

  private value(e: Json, from: Record<string, string> = {}): Value {
    if (e?.ScopedEval) {
      // "Relative to the last date": a total over the whole model, such as the latest date in the data.
      if (e.ScopedEval.Scope?.length) throw new DaxError('scoped value');
      const x = this.expressionOf(fieldOf(e.ScopedEval.Expression, from));
      if (!x) throw new DaxError('scoped value');
      const v = this.engine.scalar(x, new Ctx(), 5000);
      return v;
    }
    if (e?.Literal) {
      const v = literal(e.Literal.Value);
      return v instanceof Date ? new DateTime(v.getTime() / 86400000 + 25569) : v;
    }
    if (e?.DateSpan) {
      const v = this.value(e.DateSpan.Expression, from), u = e.DateSpan.TimeUnit;
      if (!(v instanceof DateTime)) return v;
      const d = v.date;
      if (u === 0) return DateTime.of(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
      // Weeks start on Sunday, as in Power BI.
      if (u === 1) return new DateTime(DateTime.of(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()).v - d.getUTCDay());
      if (u === 2) return DateTime.of(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
      if (u === 3) return DateTime.of(d.getUTCFullYear(), 1, 1);
      return v;
    }
    if (e?.Now) { const n = this.engine.now(); return new DateTime((n.getTime() - n.getTimezoneOffset() * 60000) / 86400000 + 25569); }
    if (e?.DateAdd) {
      const v = this.value(e.DateAdd.Expression, from), n = e.DateAdd.Amount, u = e.DateAdd.TimeUnit;
      if (!(v instanceof DateTime)) throw new DaxError('not a date');
      if (u === 0) return new DateTime(v.v + n);
      if (u === 1) return new DateTime(v.v + 7 * n);
      const d = v.date;
      if (u === 2 || u === 3) {
        const m = d.getUTCMonth() + (u === 3 ? 12 * n : n), end = new Date(Date.UTC(d.getUTCFullYear(), m + 1, 0)).getUTCDate();
        return DateTime.of(d.getUTCFullYear(), m + 1, Math.min(d.getUTCDate(), end));
      }
    }
    throw new DaxError('unknown value');
  }

  /** The preview and full XLSX use the same lexicographic order. DAX
   * comparison handles BLANK, and sorter() honors a model's SortByColumn. */
  sortTable(v: Visual, data: Pick<Data, 'groups'|'measures'|'rows'>) {
    const { groups, measures, rows } = data;
    const criteria: ((x: Value[], y: Value[])=>number)[] = [];
    const fields = Object.values(v.roles).flat();
    const byGroup = (i:number, sign=1) => {
      const cmp = this.sorter(groups[i].ref);
      criteria.push((x,y)=>sign*cmp(x[i],y[i]));
    };
    for (const order of v.sort) {
      const ref = this.columnOf(order.field), sign = order.desc ? -1 : 1;
      const index = ref ? groups.findIndex(g=>g.ref.table===ref.table && g.ref.column===ref.column) : -1;
      if (index >= 0) { byGroup(index,sign); continue; }
      const field = fields.find(p=>JSON.stringify(p.field)===JSON.stringify(order.field));
      const mi = field ? measures.findIndex(m=>m.label===field.label) : -1;
      if (mi >= 0) {
        const i = groups.length + mi;
        criteria.push((x,y)=>sign*compare(x[i],y[i]));
      }
    }
    // A tied measure (or tied primary group) is ordered by its displayed
    // grouping fields. Never depend on the model's physical row order.
    groups.forEach((_,i)=>byGroup(i));
    rows.sort((x,y)=>{
      for (const cmp of criteria) { const result=cmp(x,y); if (result) return result; }
      return 0;
    });
  }

  /** Data of a visual: the columns in `by`, then every measure in `roles`. */
  data(v: Visual, by: string[], roles: string[], ctx: Ctx, after: Filter[], opts: DataOptions = {}): Data & { missed: number; extra: Record<string, number> } {
    if (this.remote) return this.off('data', [v, by, roles, ctx, after, opts], () => this.compute(v, by, roles, ctx, after, opts));
    return this.compute(v, by, roles, ctx, after, opts);
  }
  /** Group enumeration can discard dates a measure brings back with ALL
   * or time intelligence. Use shifted contexts only for discovering missing
   * tuples. Each point is evaluated in the unmodified outer context, including
   * its series and every filter on the report. */
  private extendDateAxis(groups:Data['groups'], measures:QueryMeasure[], count:number, ctx:Ctx,
      res:QueryResult, max:number) {
    if (!ctx.cols.size || !count || res.truncated || !groups.some(g=>this.col(g.ref)?.type==='dateTime')) return;
    const engine=this.engine, deadline=performance.now()+this.ms;
    const dimensions=groups.map(g=>g.ref), used=new Set<string>();
    const key=(r:Value[])=>JSON.stringify(r.slice(0,groups.length));
    const visited=new Set(res.rows.map(key));
    const cols=dimensions.map(g=>engine.store.col(g.table,g.column));
    for (const m of measures.slice(0,count)) {
      let expr:Node;
      try {
        const measure=engine.measureOf(engine.node(m.expression));
        if(!measure)continue;
        expr=engine.node(measure.expression);
      } catch {continue;}
      if (expr.k!=='call'||expr.fn!=='CALCULATE')continue;
      const mods=expr.args.slice(1).filter(f=>{
        if(f?.k!=='call')return false;
        if(timeFilter.test(f.fn))return f.args[0]?.k==='col';
        return (f.fn==='ALL'||f.fn==='REMOVEFILTERS') && f.args.some(c=>c?.k==='col' && !!c.level);
      });
      if(!mods.length)continue;
      const signature=JSON.stringify(mods);
      if(used.has(signature))continue;
      used.add(signature);
      let candidates:QueryResult;
      try {
        const context=engine.calculate(mods,{ctx,frames:[],vars:null,depth:0});
        candidates=engine.query(dimensions,[],context,{ms:Math.max(1,deadline-performance.now()),max});
      } catch { continue; }
      if(candidates.truncated)res.truncated=true;
      for(const tuple of candidates.rows) {
        const id=key(tuple);
        if(visited.has(id))continue;
        if(res.rows.length>=max || performance.now()>deadline){res.truncated=true;return;}
        visited.add(id);
        const at=engine.context(dimensions.map((g,i)=>({...g,values:[tuple[i]]})),ctx);
        at.selected=ctx;
        at.scope=new Set(cols);
        const env={ctx:at,frames:[],vars:null,depth:0};
        const values=measures.map((q,i)=>{
          if(res.errors[i])return null;
          try {
            return q.formatOf?engine.formatOf(q.formatOf,env):engine.val(engine.node(q.expression),env);
          } catch (e) {
            if (!(e instanceof DaxError) && !(e instanceof RangeError)) throw e;
            res.errors[i]=e.message;
            return null;
          }
        });
        if(values.slice(0,count).some(x=>x!==null))res.rows.push([...tuple,...values]);
      }
    }
  }
  private compute(v: Visual, by: string[], roles: string[], ctx: Ctx, after: Filter[], opts: DataOptions = {}): Data & { missed: number; extra: Record<string, number> } {
    const groups: Data['groups'] = [], measures: Data['measures'] = [], exprs: { name: string; expression: string }[] = [];
    for (const r of by) {
      let list = (v.roles[r] ?? []).filter(p => this.columnOf(p.field));
      if (opts.levels !== undefined) list = list.slice(0, opts.levels);
      for (const p of list) { const ref = this.columnOf(p.field)!; const c = this.col(ref);
        groups.push({ label: p.label, ref, format: p.format ?? c?.format ?? (c?.type === 'int' ? '0' : undefined), category: c?.category }); }
    }
    const aliases: string[] = [];
    for (const r of roles) for (const p of v.roles[r] ?? []) {
      const expression = this.expressionOf(p.field);
      if (expression) { aliases.push(p.ref.slice(p.ref.indexOf(".")+1)); measures.push({ label: p.label, role: r, format: p.format ?? this.formatOf(p.field), category: this.categoryOf(p.field) }); exprs.push({ name: p.label, expression }); }
    }
    // Visual calculations come after the measures, worked out over the rows below.
    const calcs: { label: string; expression: string; role: string; format?: string }[] = [];
    for (const r of roles) for (const p of v.roles[r] ?? []) if (p.field.kind === 'calc') calcs.push({ role:r, format:p.format, label: p.label, expression: p.field.expression });
    let missed = 0;
    const extra = after.map(f => ({ f, expression: this.expressionOf(f.field) })).filter(x => x.expression);
    missed += after.length - extra.length;
    // Measures whose format is worked out row by row also bring their format along.
    const more: { key: string; expression: string; formatOf?: string }[] = [...(opts.extra ?? [])];
    measures.forEach((m, i) => { const name = this.dynamicFormat(exprs[i]!.expression); if (name) more.push({ key: `fmt:${i}`, expression: exprs[i]!.expression, formatOf: name }); });
    // Window functions span a whole matrix level. COLLAPSE must still
    // evaluate each parent independently, including non-additive ratios.
    const helpers: { name:string; index?:number; read:(r:Value[])=>Value }[] = [];
    if (v.type === 'pivotTable' && !v.roles.Columns?.length) {
      const next = v.roles.NextRow?.[0]?.field, child = next && this.columnOf(next);
      for (const calc of calcs) {
        const expand = /^\s*EXPAND\(\s*AVERAGE\(\[([^\]]+)\]\)\s*,\s*ROWS\s*\)\s*$/i.exec(calc.expression);
        const collapse = /\bCOLLAPSE\(\s*\[([^\]]+)\]\s*,\s*ROWS\s*\)/i.exec(calc.expression);
        const match = expand || collapse;
        if (!match || calc.expression.includes('"')) continue;
        const i = measures.findIndex((m,k) => [m.label,aliases[k]].some(x=>x.toLowerCase()===match[1].toLowerCase()));
        if (i < 0) continue;
        const expression = exprs[i].expression, name = '__pvAxis'+helpers.length;
        if (expand && child) {
          const index = more.length, at = groups.length + measures.length + extra.length + index;
          helpers.push({name,index,read:r=>r[at] ?? null});
          more.push({key:name,expression:`AVERAGEX(VALUES(${q(child.table)}${b(child.column)}), ${expression})`});
        } else if (collapse && groups.length) {
          const parent = groups.slice(0,-1).map(g=>g.ref);
          const query = this.engine.query(parent,[{name,expression}],ctx,{ms:this.ms});
          if (query.errors[0]) throw new DaxError(query.errors[0]);
          const id = (r:Value[]) => JSON.stringify(r.slice(0,parent.length).map(keyText));
          const totals = new Map(query.rows.map(r=>[id(r),r[parent.length]]));
          helpers.push({name,read:r=>totals.get(id(r)) ?? null});
        } else helpers.push({name,read:r=>r[groups.length+i] ?? null});
        calc.expression = calc.expression.replace(match[0], b(name));
      }
    }
    const queryMeasures = [...exprs, ...extra.map(x=>({ name:'f',expression:x.expression! })),
      ...more.map(x=>({ name:x.key, expression:x.expression, formatOf:x.formatOf, aside:true }))];
    const res = this.engine.query(groups.map(g=>g.ref),queryMeasures,ctx,
      { max:opts.max,ms:this.ms,keepEmpty:more.length>0 && !exprs.length });
    if(by.includes('Category') && !extra.length) this.extendDateAxis(groups,queryMeasures,exprs.length,ctx,res,opts.max??5000);
    measures.forEach((m, i) => { m.error = res.errors[i]; });
    let rows = res.rows;
    if (calcs.length) {
      const nm = measures.length, width = groups.length + nm;
      if (v.type === 'pivotTable' && !v.roles.Columns?.length) this.sortTable(v,{groups,measures,rows});
      const inputs = helpers.length ? rows.map(row => [...row.slice(0,width), ...helpers.map(h=>h.read(row))]) : rows;
      const done = visualCalcs(groups.map(g => g.label), [...measures, ...helpers.map(h=>({label:h.name}))].map(m => m.label), inputs, calcs, aliases);
      for (const h of helpers) if (h.index != null && res.errors[nm+extra.length+h.index]) throw new DaxError(res.errors[nm+extra.length+h.index]!);
      rows = rows.map((r, i) => [...r.slice(0, groups.length + nm), ...done.values[i]!, ...r.slice(groups.length + nm)]);
      calcs.forEach((c, k) => measures.push({ label: c.label, role: c.role, format:c.format, error: done.errors[k] }));
      res.errors.splice(nm, 0, ...done.errors);
    }
    const w = groups.length + measures.length;
    extra.forEach((x, i) => {
      try {
        if (res.errors[measures.length + i]) throw new DaxError('filter');
        const tests = x.f.where.map(c => this.test(c.Condition, x.f));
        rows = rows.filter(r => tests.every(t => t(r[w + i])));
      } catch { missed++; }
    });
    // A physical slice followed by sorting returns the wrong top rows.
    // Keep the full groups local to the worker until sorting is complete.
    let ranges: Data['ranges'];
    if (opts.tablePreview || opts.tableOrder) {
      if (opts.tablePreview && rows.length > opts.tablePreview) {
        ranges = {};
        for (let i=0;i<w+more.length;i++) {
          const index = i<w ? i : i+extra.length;
          let min=Infinity, max=-Infinity;
          for (const row of rows) {
            const raw=row[index], n=raw instanceof DateTime ? raw.v : raw;
            if (typeof n !== 'number' || !Number.isFinite(n)) continue;
            min=Math.min(min,n);
            max=Math.max(max,n);
          }
          if (min<=max) ranges[i]={min,max};
        }
      }
      this.sortTable(v,{groups,measures,rows});
      if (opts.tablePreview && rows.length > opts.tablePreview) { rows = rows.slice(0,opts.tablePreview); res.truncated = true; }
    }
    // Values for formatting rules stay at the end of each row, so sorting keeps them in step; an error leaves them blank.
    const at: Record<string, number> = {};
    more.forEach((x, i) => { at[x.key] = w + i; });
    const bad = more.map((_, i) => !!res.errors[measures.length + extra.length + i]);
    return { groups, measures, ...(ranges ? {ranges} : {}), rows: rows.map(r => more.length ? [...r.slice(0, w), ...more.map((_, i) => bad[i] ? null : r[w + extra.length + i])] : r.slice(0, w)), truncated: res.truncated, missed, extra: at };
  }
}

/** Split only conjunctive predicates. A multi-column OR, NOT or tuple must stay
 * intact so context() can flag it as unsupported instead of narrowing it. */
export function filterParts(filter: Filter): Filter[] {
  if (filter.type === 'TopN' || filter.sub || !filter.where.length) return [filter];
  const parts: Filter[] = [];
  function visit(condition: Json) {
    if (condition?.And) {
      visit(condition.And.Left);
      visit(condition.And.Right);
      return;
    }
    const fields = columnsIn(condition).map(x => fieldOf(x, filter.from));
    const field = fields[0] ?? filter.field;
    parts.push({ ...filter, field, where: [{ Condition: condition }] });
  }
  for (const w of filter.where) visit(w.Condition);
  return parts;
}

/** The columns a condition tests, wherever they are in it. */
function columnsIn(x: Json, out: Json[] = []): Json[] {
  if (!x || typeof x !== 'object') return out;
  if (x.Column || x.HierarchyLevel) { out.push(x); return out; }
  if (x.Aggregation || x.Measure || x.ScopedEval) return out;
  for (const v of Object.values(x)) columnsIn(v, out);
  return out;
}

const keyText = (v: Value): string => (v === null ? '' : v instanceof DateTime ? `d${Math.round(v.v * 86400)}` : typeof v === 'number' ? `n${v}` : typeof v === 'boolean' ? `b${v}` : `s${v.toLowerCase()}`);
