// A model read without data (template, project): its calculated tables and columns worked out here.
import { Ctx, DateTime, Engine, type ColumnData, type ColumnType, type Value } from 'daxlang';
import type { PbixModel, PbixTable } from './model.js';

function encode(vals: Value[]): ColumnData {
  const dict: Value[] = [], seen = new Map<string, number>();
  const codes = Int32Array.from(vals, v => {
    if (v === null) return -1;
    const k = `${typeof v}${String(v)}`;
    let c = seen.get(k);
    if (c === undefined) { c = dict.length; seen.set(k, c); dict.push(v); }
    return c;
  });
  return { codes, dict };
}

function typeOf(vals: Value[]): ColumnType {
  const v = vals.find(x => x !== null);
  return typeof v === 'string' ? 'string' : typeof v === 'boolean' ? 'boolean' : typeof v === 'number' ? (vals.every(x => x === null || Number.isInteger(x)) ? 'int' : 'double') : v === undefined ? 'unknown' : 'dateTime';
}

/**
 * Re-evaluate local DAX calendars that use TODAY without refreshing any source.
 * A date key must cover exactly the saved rows, regardless of storage order.
 * Keep the cached table on any mismatch instead of guessing at relationships.
 */
export function calendarMode(model: PbixModel, stored: boolean): 'current' | 'stored' | 'unavailable' | undefined {
  const calendars = model.tables.filter(t => t.calculated && t.rows && t.expression &&
    /\bTODAY\s*\(/i.test(t.expression) && /\bCALENDAR\s*\(/i.test(t.expression));
  if (!calendars.length) return;
  if (stored) return 'stored';
  const updates: (() => void)[] = [];
  try {
    for (const t of calendars) {
      if (t.rows > 100000 || !t.columns.every(c => c.kind === 'data')) return 'unavailable';
      const result = new Engine(model).table(t.expression!, new Ctx(), 5000);
      if (result.rows.length !== t.rows) return 'unavailable';
      const names = result.columns.map(c => c.replace(/^.*\[(.*)\]$/, '$1').toLowerCase());
      const date = t.columns.find(c => c.name.toLowerCase() === 'date' && c.type === 'dateTime');
      const index = names.indexOf('date');
      if (!date || index < 0 || new Set(names).size !== names.length) return 'unavailable';
      const rows = new Map<number, Value[]>();
      for (const row of result.rows) {
        const d = row[index];
        if (!(d instanceof DateTime) || rows.has(d.v)) return 'unavailable';
        rows.set(d.v, row);
      }
      const { codes, dict } = date.data();
      if (new Set(codes).size !== t.rows) return 'unavailable';
      const ordered = Array.from(codes, code => {
        const v = dict[code];
        if (!(v instanceof DateTime) || !rows.has(v.v)) throw new Error('Calendar keys differ');
        return rows.get(v.v)!;
      });
      for (const c of t.columns) {
        const i = names.indexOf(c.name.toLowerCase());
        if (i < 0) return 'unavailable';
        if (c === date) continue;
        const values = ordered.map(row => row[i]);
        // Never replace a populated column with an unsupported/empty DAX result.
        if (values.every(v => v == null) && c.data().dict.length) return 'unavailable';
        const data = encode(values);
        updates.push(() => { c.data = () => data; });
      }
    }
  } catch { return 'unavailable'; }
  for (const apply of updates) apply();
  return 'current';
}

const empty = (t: PbixTable) => t.rows === 0 && t.columns.every(c => c.data().dict.length === 0);

/** Fills what formulas can give; true when every table of the model then has its data. */
export function fillCalculated(model: PbixModel): boolean {
  // A table may read another calculated one, so go round until nothing more fills.
  for (let pass = 0, more = true; more && pass < 8; pass++) {
    more = false;
    for (const t of model.tables) {
      if (!t.calculated || !t.expression || !empty(t)) continue;
      let r: { columns: string[]; rows: Value[][] };
      try { r = new Engine(model).table(t.expression, new Ctx()); } catch { continue; }
      const names = r.columns.map(c => c.replace(/^.*\[(.*)\]$/, '$1'));
      if (!t.columns.some(c => c.kind === 'data')) for (const n of names) t.columns.push({ name: n, table: t.name, type: 'unknown', summarizeBy: 1, kind: 'data', data: () => ({ codes: new Int32Array(0), dict: [] }) });
      for (const c of t.columns) {
        const i = names.indexOf(c.name);
        if (c.kind !== 'data' || i < 0) continue;
        const vals = r.rows.map(row => row[i] ?? null), data = encode(vals);
        if (c.type === 'unknown') c.type = typeOf(vals);
        c.data = () => data;
      }
      t.rows = r.rows.length;
      more = true;
    }
  }
  // Calculated columns, on tables that now have rows.
  for (const t of model.tables) for (const c of t.columns) {
    if (c.kind !== 'calculated' || !c.expression || !t.rows || c.data().dict.length) continue;
    try {
      const q = `'${t.name.replace(/'/g, "''")}'`, r = new Engine(model).table(`ADDCOLUMNS(${q}, "__pv", ${c.expression})`, new Ctx());
      if (r.rows.length !== t.rows) continue;
      const vals = r.rows.map(row => row[row.length - 1] ?? null), data = encode(vals);
      if (c.type === 'unknown') c.type = typeOf(vals);
      c.data = () => data;
    } catch { /* left empty */ }
  }
  return model.tables.every(t => t.auto || t.rows > 0 || !t.columns.length);
}
