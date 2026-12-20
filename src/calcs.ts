// Visual calculations: formulas over the rows a visual shows, run on a small model made of those rows.
import { Ctx, Engine, parseFunction, type Column, type Model, type Value } from 'daxlang';

const T = '__V';
const win = (from: string, to: string) => `WINDOW(${from}, ${to}, '${T}', ORDERBY('${T}'[__i]))`;
// The visual-calculation functions, as user functions over the rows in their order.
const FUNCTIONS = [
  parseFunction('RUNNINGSUM', `(x : EXPR) => SUMX(${win('1, ABS', '0, REL')}, x)`),
  parseFunction('MOVINGAVERAGE', `(x : EXPR, n : VAL) => AVERAGEX(${win('-(n - 1), REL', '0, REL')}, x)`),
  parseFunction('PREVIOUS', `(x : EXPR) => MAXX(OFFSET(-1, '${T}', ORDERBY('${T}'[__i])), x)`),
  parseFunction('NEXT', `(x : EXPR) => MAXX(OFFSET(1, '${T}', ORDERBY('${T}'[__i])), x)`),
  parseFunction('FIRST', `(x : EXPR) => MAXX(INDEX(1, '${T}', ORDERBY('${T}'[__i])), x)`),
  parseFunction('LAST', `(x : EXPR) => MAXX(INDEX(-1, '${T}', ORDERBY('${T}'[__i])), x)`),
  parseFunction('COLLAPSEALL', `(x : EXPR) => SUMX('${T}', x)`),
];

function column(name: string, vals: Value[]): Column {
  const dict: Value[] = [], seen = new Map<string, number>();
  const codes = Int32Array.from(vals, v => { if (v === null) return -1; const k = `${typeof v}${String(v)}`; let c = seen.get(k); if (c === undefined) { c = dict.length; seen.set(k, c); dict.push(v); } return c; });
  const data = { codes, dict };
  return { name, type: typeof vals.find(v => v !== null) === 'string' ? 'string' : 'double', data: () => data };
}

/** Each calculation worked out on each row: `rows` start with the group values, then the measures. */
export function visualCalcs(groups: string[], measures: string[], rows: Value[][], calcs: { label: string; expression: string }[], aliases: string[] = []): { values: Value[][]; errors: (string | undefined)[] } {
  const names = [...groups, ...measures], cols: Column[] = [column('__i', rows.map((_, i) => i))];
  names.forEach((n, k) => cols.push(column(n, rows.map(r => r[k] ?? null))));
  // Renaming a measure can leave the original query reference in visual DAX.
  const taken = new Set(cols.map(c => c.name.toLowerCase()));
  aliases.forEach((alias, k) => {
    if (!alias || taken.has(alias.toLowerCase())) return;
    taken.add(alias.toLowerCase());
    cols.push(column(alias, rows.map(r => r[groups.length + k] ?? null)));
  });
  const model: Model = { tables: [{ name: T, rows: rows.length, columns: cols }], measures: [], relationships: [], functions: FUNCTIONS };
  const errors: (string | undefined)[] = calcs.map(() => undefined);
  const values = rows.map(() => calcs.map(() => null as Value));
  // Earlier calculations can be used by later ones, as columns.
  calcs.forEach((c, k) => {
    try {
      const r = new Engine(model).table(`ADDCOLUMNS('${T}', "__x", ${c.expression})`, new Ctx());
      const at = r.columns.length - 1, iAt = r.columns.findIndex(x => /\[__i\]$/.test(x));
      for (const row of r.rows) values[row[iAt] as number]![k] = row[at] ?? null;
      model.tables[0]!.columns.push(column(c.label, values.map(v => v[k]!)));
    } catch (e) { errors[k] = (e as Error).message; }
  });
  return { values, errors };
}
