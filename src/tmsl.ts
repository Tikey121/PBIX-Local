// A model described without its data: TMSL (a template's DataModelSchema, a project's model.bim)
// and TMDL (a project's definition folder). Tables come out with no rows.
import { parseFunction, type ColumnType, type Value } from 'daxlang';
import type { Hierarchy, PbixColumn, PbixModel, PbixTable, Role } from './model.js';
import { termsOf } from './qna.js';

type J = any;
const TYPES: Record<string, ColumnType> = { string: 'string', int64: 'int', double: 'double', dateTime: 'dateTime', decimal: 'decimal', boolean: 'boolean', binary: 'binary' };
const text = (x: unknown): string | undefined => (Array.isArray(x) ? x.join('\n') : typeof x === 'string' ? x : undefined);
const empty = () => ({ codes: new Int32Array(0), dict: [] });

export function modelFromTmsl(doc: J): PbixModel {
  const m = doc?.model ?? doc;
  if (!Array.isArray(m?.tables)) throw new Error('This model description is not readable.');
  const tables: PbixTable[] = m.tables.map((t: J): PbixTable => {
    const part = (t.partitions ?? [])[0]?.source ?? {};
    return {
      name: t.name, rows: 0, hidden: !!t.isHidden, auto: /^(LocalDateTable|DateTableTemplate)_/.test(t.name), isDate: t.dataCategory === 'Time',
      calculated: part.type === 'calculated', description: text(t.description),
      expression: part.type === 'calculated' ? text(part.expression) : undefined,
      query: part.type === 'm' ? text(part.expression) : undefined,
      mode: part.type === 'm' && (t.partitions?.[0]?.mode === 'directQuery') ? 'directQuery' : 'import',
      columns: (t.columns ?? []).filter((c: J) => c.type !== 'rowNumber').map((c: J): PbixColumn => ({
        name: c.name, table: t.name, type: TYPES[c.dataType] ?? 'unknown', hidden: !!c.isHidden, format: c.formatString, description: text(c.description),
        category: c.dataCategory, summarizeBy: 1, kind: c.type === 'calculated' ? 'calculated' : 'data', expression: text(c.expression), sortBy: c.sortByColumn, data: empty,
      })),
    };
  });
  // A calculation group's table holds its items, though no data is stored for it.
  for (const t of m.tables as J[]) {
    const items: J[] = t.calculationGroup?.calculationItems ?? [], out = tables.find(x => x.name === t.name);
    if (!items.length || !out) continue;
    const sorted = items.map((x, i) => ({ name: String(x.name), ord: Number(x.ordinal ?? i) })).sort((a, b) => a.ord - b.ord);
    out.rows = sorted.length;
    for (const c of out.columns) {
      const vals: Value[] = c.type === "string" ? sorted.map(x => x.name) : sorted.map(x => x.ord);
      const data = { codes: Int32Array.from(vals, (_, i) => i), dict: vals };
      c.data = () => data;
    }
  }
  const card = (x: unknown) => x === 'many';
  return {
    tables,
    terms: (m.cultures ?? []).flatMap((c: J) => { const x = c?.linguisticMetadata?.content; return termsOf(typeof x === 'string' ? x : x ? JSON.stringify(x) : ''); }),
    measures: m.tables.flatMap((t: J) => (t.measures ?? []).map((x: J) => ({ name: x.name, table: t.name, expression: text(x.expression) ?? '', format: x.formatString, hidden: !!x.isHidden, category: x.dataCategory, formatExpression: text(x.formatStringDefinition?.expression) }))),
    calcGroups: m.tables.filter((t: J) => t.calculationGroup).flatMap((t: J) => {
      const col = tables.find(x => x.name === t.name)?.columns.find(c => c.type === 'string');
      if (!col) return [];
      return [{ table: t.name, column: col.name, precedence: Number(t.calculationGroup.precedence ?? 0), items: (t.calculationGroup.calculationItems ?? []).map((x: J, i: number) => ({ name: x.name, expression: text(x.expression) ?? '', formatExpression: text(x.formatStringDefinition?.expression), ordinal: x.ordinal ?? i })) }];
    }),
    relationships: (m.relationships ?? []).map((r: J) => ({
      fromTable: r.fromTable, fromColumn: r.fromColumn, toTable: r.toTable, toColumn: r.toColumn, active: r.isActive !== false,
      fromMany: r.fromCardinality === undefined ? true : card(r.fromCardinality), toMany: card(r.toCardinality), both: r.crossFilteringBehavior === 'bothDirections',
    })),
    hierarchies: m.tables.flatMap((t: J) => (t.hierarchies ?? []).map((h: J): Hierarchy => ({ table: t.name, name: h.name, levels: (h.levels ?? []).map((l: J) => ({ name: l.name, column: l.column })) }))),
    expressions: (m.expressions ?? []).map((e: J) => ({ name: e.name, text: text(e.expression) ?? '' })),
    functions: (m.functions ?? []).map((f: J) => parseFunction(f.name, text(f.expression) ?? '')),
    roles: (m.roles ?? []).map((r: J): Role => ({ name: r.name, filters: (r.tablePermissions ?? []).filter((p: J) => p.filterExpression).map((p: J) => ({ table: p.name, expression: text(p.filterExpression)! })) })),
  };
}

/** TMDL: a folder of indented files. Turned into the TMSL shape, then read as above. */
export function modelFromTmdl(files: Map<string, string>): PbixModel {
  const model: J = { tables: [], relationships: [], roles: [], expressions: [] };
  for (const [path, src] of files) {
    if (!/\.tmdl$/i.test(path)) continue;
    for (const obj of parseTmdl(src)) {
      if (obj.kind === 'table') model.tables.push(tableOf(obj));
      else if (obj.kind === 'relationship') model.relationships.push({ fromTable: split(obj.props.fromColumn)[0], fromColumn: split(obj.props.fromColumn)[1], toTable: split(obj.props.toColumn)[0], toColumn: split(obj.props.toColumn)[1], isActive: obj.props.isActive !== 'false', crossFilteringBehavior: obj.props.crossFilteringBehavior, fromCardinality: obj.props.fromCardinality ?? 'many', toCardinality: obj.props.toCardinality ?? 'one' });
      else if (obj.kind === 'expression') model.expressions.push({ name: obj.name, expression: obj.value });
      else if (obj.kind === 'cultureInfo' || obj.kind === 'culture') for (const c of obj.children) { if (c.kind === 'linguisticMetadata' && c.value) (model.cultures ??= []).push({ name: obj.name, linguisticMetadata: { content: c.value } }); }
      else if (obj.kind === 'function') (model.functions ??= []).push({ name: obj.name, expression: obj.value ?? '' });
      else if (obj.kind === 'role') model.roles.push({ name: obj.name, tablePermissions: obj.children.filter(c => c.kind === 'tablePermission').map(c => ({ name: c.name, filterExpression: c.value })) });
    }
  }
  return modelFromTmsl({ model });
}

interface Obj { kind: string; name: string; value?: string; props: Record<string, string>; children: Obj[] }
const unq = (s: string) => s.trim().replace(/^'(.*)'$/s, (_, x) => x.replace(/''/g, "'"));
/** 'Table Name'.'Column' or Table.Column. */
function split(s = ''): [string, string] {
  const m = /^('(?:[^']|'')*'|[^.]+)\.(.+)$/.exec(s.trim());
  return m ? [unq(m[1]), unq(m[2])] : ['', s];
}
function tableOf(t: Obj): J {
  const ch = (k: string) => t.children.filter(c => c.kind === k);
  return {
    name: t.name, isHidden: 'isHidden' in t.props, dataCategory: t.props.dataCategory,
    columns: ch('column').map(c => ({ name: c.name, dataType: c.props.dataType, isHidden: 'isHidden' in c.props, formatString: c.props.formatString, sortByColumn: c.props.sortByColumn && unq(c.props.sortByColumn), type: c.value ? 'calculated' : undefined, expression: c.value, dataCategory: c.props.dataCategory })),
    measures: ch('measure').map(c => ({ name: c.name, expression: c.value, formatString: c.props.formatString, dataCategory: c.props.dataCategory, isHidden: 'isHidden' in c.props, formatStringDefinition: c.props.formatStringDefinition ? { expression: c.props.formatStringDefinition } : undefined })),
    calculationGroup: calcGroupOf(t),
    hierarchies: ch('hierarchy').map(h => ({ name: h.name, levels: h.children.filter(l => l.kind === 'level').map(l => ({ name: l.name, column: unq(l.props.column ?? l.name) })) })),
    partitions: ch('partition').map(p => ({ mode: p.props.mode, source: { type: /=\s*calculated/.test(p.value ?? '') || p.props.kind === 'calculated' ? 'calculated' : p.props.kind ?? 'm', expression: p.props.source ?? p.value } })),
  };
}

function calcGroupOf(t: Obj): J {
  const g = t.children.find(c => c.kind === 'calculationGroup');
  if (!g && !('calculationGroup' in t.props)) return undefined;
  const items = (g ?? t).children.filter(c => c.kind === 'calculationItem');
  return { precedence: Number((g ?? t).props.precedence ?? 0), calculationItems: items.map((c, i) => ({ name: c.name, expression: c.value ?? '', ordinal: c.props.ordinal !== undefined ? Number(c.props.ordinal) : i, formatStringDefinition: c.props.formatStringDefinition ? { expression: c.props.formatStringDefinition } : undefined })) };
}

/** Objects by indentation: `kind Name` or `kind Name = expression`, then `prop: value` lines and child objects. */
export function parseTmdl(src: string): Obj[] {
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  const depth = (l: string) => { let d = 0; for (const c of l) { if (c === '\t') d++; else break; } return d; };
  const out: Obj[] = [], stack: { obj: Obj; d: number }[] = [];
  const head = /^(table|column|measure|partition|relationship|hierarchy|level|expression|role|tablePermission|calculationGroup|calculationItem|function|annotation|changedProperty|cultureInfo|culture|perspective|ref|model|database|dataSource|variation|linguisticMetadata)(?:\s+((?:'(?:[^']|'')*'|[^=\n])*?))?\s*(?:=\s*(.*))?$/;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i], line = raw.trim();
    if (!line || line.startsWith('///') || line.startsWith('//')) continue;
    const d = depth(raw), m = head.exec(line);
    while (stack.length && stack.at(-1)!.d >= d) stack.pop();
    if (m) {
      const obj: Obj = { kind: m[1], name: unq(m[2] ?? ''), props: {}, children: [] };
      // The value goes on below when the line ends with = or ```.
      let v = m[3] ?? '';
      const block = (end: (l: string) => boolean) => { const body: string[] = []; while (i + 1 < lines.length && !end(lines[i + 1])) body.push(lines[++i]); return body; };
      if (v.trim() === '```') { v = block(l => l.trim() === '```').map(l => l.replace(/^\t+/, '')).join('\n'); i++; }
      // A formula on the lines below sits deeper than the object's own properties.
      else if (m[3] !== undefined && v.trim() === '') v = block(l => l.trim() !== '' && depth(l) <= d + 1).map(l => l.replace(/^\t+/, '')).join('\n').trim();
      if (m[3] !== undefined) obj.value = v.trim();
      if (stack.length) stack.at(-1)!.obj.children.push(obj); else out.push(obj);
      stack.push({ obj, d });
      continue;
    }
    const p = /^(\w+)\s*(?::\s*(.*)|=\s*(.*))?$/.exec(line);
    if (p && stack.length) {
      let v = p[2] ?? p[3] ?? '';
      if (p[3] !== undefined && v.trim() === '' || v.trim() === '```') {
        const body: string[] = [], fenced = v.trim() === '```';
        while (i + 1 < lines.length && (fenced ? lines[i + 1].trim() !== '```' : lines[i + 1].trim() === '' || depth(lines[i + 1]) > d)) body.push(lines[++i]);
        if (fenced) i++;
        v = body.map(l => l.replace(/^\t+/, '')).join('\n').trim();
      }
      stack.at(-1)!.obj.props[p[1]] = v.trim();
    }
  }
  return out;
}
