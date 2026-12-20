// Rows of a model table for the Data tab, wherever the rows are: on the page or in the worker.
import { compare, type Model, type Table, type Value } from 'daxlang';

const orders = new WeakMap<object, Map<string, Int32Array>>();

function tableOf(model: Model, name: string): Table {
  const t = model.tables.find(x => x.name === name);
  if (!t) throw new Error(`There is no table ${name}`);
  return t;
}

/** Row order by one column: its distinct values sorted once, then rows counted into place. */
function orderOf(t: Table, k: number, desc: boolean): Int32Array {
  const { codes, dict } = t.columns[k]!.data(), key = `${k}${desc ? 'd' : 'a'}`;
  let byTable = orders.get(codes);
  if (!byTable) orders.set(codes, (byTable = new Map()));
  const hit = byTable.get(key);
  if (hit) return hit;
  const rank = new Int32Array(dict.length + 1);
  dict.map((_, i) => i).sort((x, y) => compare(dict[x]!, dict[y]!)).forEach((c, i) => { rank[c + 1] = i + 1; });
  const out = Int32Array.from({ length: t.rows }, (_, i) => i).sort((x, y) => (rank[codes[x]! + 1]! - rank[codes[y]! + 1]!) * (desc ? -1 : 1) || x - y);
  byTable.set(key, out);
  return out;
}

/** Rows `first` to `last` of a table, sorted by column `sort` when it is not -1. */
export function tableRows(model: Model, name: string, sort: number, desc: boolean, first: number, last: number): Value[][] {
  const t = tableOf(model, name), data = t.columns.map(c => c.data()), order = sort >= 0 ? orderOf(t, sort, desc) : undefined, out: Value[][] = [];
  for (let r = Math.max(0, first); r < Math.min(t.rows, last); r++) {
    const row = order ? order[r]! : r;
    out.push(data.map(d => { const c = d.codes[row]!; return c < 0 ? null : d.dict[c]!; }));
  }
  return out;
}

/** Row counts, for the list of tables. */
export const tableSizes = (model: Model): Record<string, number> => Object.fromEntries(model.tables.map(t => [t.name, t.rows]));

/** The whole table as CSV text, with a byte order mark for spreadsheets. */
export function tableCsv(model: Model, name: string): string {
  const t = tableOf(model, name), data = t.columns.map(c => c.data());
  const quote = (x: string) => (/[",\r\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x);
  const texts = data.map(d => ['', ...d.dict.map(x => quote(typeof x === 'number' ? String(x) : x === null ? '' : String(x)))]);
  const parts: string[] = ['﻿', `${t.columns.map(c => quote(c.name)).join(',')}\r\n`];
  let buf: string[] = [];
  for (let r = 0; r < t.rows; r++) {
    buf.push(texts.map((x, k) => x[data[k]!.codes[r]! + 1]).join(','));
    if (buf.length === 5000) { parts.push(`${buf.join('\r\n')}\r\n`); buf = []; }
  }
  if (buf.length) parts.push(`${buf.join('\r\n')}\r\n`);
  return parts.join('');
}

export function csvPart(model: Model, name: string, first: number, count: number) {
  const table = tableOf(model, name);
  const quote = (x: unknown) => {
    const s = x == null ? '' : String(x);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const lines = first ? [] : ['\uFEFF' + table.columns.map(c => quote(c.name)).join(',')];
  for (const row of tableRows(model, name, -1, false, first, first + count)) lines.push(row.map(quote).join(','));
  return { total: table.rows, text: lines.join('\r\n') + '\r\n' };
}
