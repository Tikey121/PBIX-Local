import { DateTime, parseFunction, type Column, type ColumnData, type ColumnType, type Measure, type Model, type Relationship, type Table, type Value } from 'daxlang';
import { abfFiles, inflateModel } from './abf.js';
import { readDictionary, readIdf, readIdfMeta } from './columns.js';
import { Sqlite, type Cell, type Row } from './sqlite.js';
import { termsOf, type Term } from './qna.js';

const TYPES: Record<number, ColumnType> = { 2: 'string', 6: 'int', 8: 'double', 9: 'dateTime', 10: 'decimal', 11: 'boolean', 17: 'binary' };

export interface PbixColumn extends Column { table: string; rowIdentity?: string; description?: string; category?: string; summarizeBy: number; kind: 'data' | 'calculated' }
export interface PbixTable extends Table { columns: PbixColumn[]; description?: string; auto: boolean; expression?: string; query?: string; mode: 'import' | 'directQuery' | 'other' }
export interface Hierarchy { table: string; name: string; levels: { name: string; column: string }[] }
export interface Role { name: string; filters: { table: string; expression: string }[] }
export interface PbixModel extends Model { culture?: string; tables: PbixTable[]; hierarchies: Hierarchy[]; expressions: { name: string; text: string }[]; roles: Role[]; terms?: Term[] }

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const opt = (v: unknown) => (typeof v === 'string' && v ? v : undefined);

export function readModel(dataModel: Uint8Array): PbixModel {
  const files = abfFiles(inflateModel(dataModel));
  const meta = files.get('metadata.sqlitedb');
  if (!meta) throw new Error('This data model has no description we can read.');
  const db = new Sqlite(meta);
  const byId = (name: string) => new Map(db.table(name).map(r => [r.ID as number, r]));
  const tables = byId('Table'), columns = byId('Column'), colStorage = byId('ColumnStorage'), dictStorage = byId('DictionaryStorage');
  const storageFile = byId('StorageFile'), partStorage = byId('PartitionStorage');
  const fileName = (id: unknown) => str(storageFile.get(id as number)?.FileName);
  const idfs = new Map<number, Row[]>();
  for (const r of db.table('ColumnPartitionStorage')) {
    const k = r.ColumnStorageID as number;
    idfs.set(k, [...(idfs.get(k) ?? []), r]);
  }
  const order = (r: Row) => Number(partStorage.get(r.PartitionStorageID as number)?.StoragePosition ?? 0);
  for (const l of idfs.values()) l.sort((a, b) => order(a) - order(b));
  const colName = (c?: Row) => str(c?.ExplicitName) || str(c?.InferredName);
  const typeOf = (c: Row): ColumnType => {
    const e = Number(c.ExplicitDataType ?? 1);
    return TYPES[e === 1 || e === 19 ? Number(c.InferredDataType ?? e) : e] ?? 'unknown';
  };
  const need = (name: string) => {
    const f = files.get(name);
    if (!f) throw new Error('A part of this table is missing from the file.');
    return f;
  };

  const partitions = db.table('Partition');
  const outTables: PbixTable[] = [];
  for (const t of tables.values()) {
    if (Number(t.SystemFlags ?? 0) & 1) continue;
    const name = str(t.Name);
    const cols = [...columns.values()].filter(c => c.TableID === t.ID && [1, 2, 4].includes(Number(c.Type ?? c.BindingType ?? 1)));
    let rows = 0;
    const segsOf = (c: Row) => (idfs.get(c.ColumnStorageID as number) ?? []).map(p => {
      const f = fileName(p.StorageFileID);
      return { file: f, segs: files.has(`${f}meta`) ? readIdfMeta(need(`${f}meta`)) : [] };
    });
    // The row number column, which every table has, gives the count even when nothing else is stored.
    for (const c of columns.values()) {
      if (c.TableID !== t.ID) continue;
      rows = Math.max(rows, segsOf(c).reduce((n, p) => n + p.segs.reduce((m, s) => m + s.rows, 0), 0));
    }
    if (rows > 1e8) throw new Error('A table is too large to open here.');
    const read = (c: Row, type: ColumnType): ColumnData => {
      const codes = new Int32Array(rows).fill(-1);
      const parts = segsOf(c).filter(p => files.has(p.file));
      const ds = dictStorage.get(colStorage.get(c.ColumnStorageID as number)?.DictionaryStorageID as number);
      const dictFile = ds ? fileName(ds.StorageFileID) : '';
      let at = 0;
      if (parts.reduce((n, p) => n + p.segs.reduce((m, s) => m + s.rows, 0), 0) > rows) throw new Error('A column has more rows than its table.');
      for (const p of parts) at = readIdf(need(p.file), p.segs, codes, at);
      if (dictFile && files.has(dictFile)) {
        const raw = readDictionary(need(dictFile)).values;
        for (let i = 0; i < codes.length; i++) if (codes[i] < 0 || codes[i] >= raw.length) codes[i] = -1;
        return { codes, dict: raw.map(v => convert(v, type)) };
      }
      const magnitude = Number(ds?.Magnitude ?? 0);
      if (!ds || !magnitude || !parts.length) return { codes: codes.fill(-1), dict: [] };
      const base = Number(ds.BaseId ?? 0), seen = new Map<number, number>(), dict: Value[] = [];
      for (let i = 0; i < codes.length; i++) {
        const id = codes[i];
        if (id === -1) continue;
        let k = seen.get(id);
        if (k === undefined) { k = dict.length; seen.set(id, k); dict.push(convert((id + 3 + base) / magnitude, type)); }
        codes[i] = k;
      }
      return { codes, dict };
    };
    const parts = partitions.filter(p => p.TableID === t.ID);
    const keyColumn = cols.find(c=>c.IsKey);
    const kind = Number(parts[0]?.Type ?? 0), mode = Number(parts[0]?.Mode ?? 0);
    outTables.push({
      name, rows,
      hidden: !!t.IsHidden,
      auto: /^(LocalDateTable|DateTableTemplate)_[0-9a-f-]{36}$/i.test(name),
      isDate: str(t.DataCategory) === 'Time',
      dateColumn: colName(cols.find(c => c.IsKey && typeOf(c) === 'dateTime')) || undefined,
      description: opt(t.Description),
      calculated: kind === 2,
      expression: kind === 2 ? opt(parts[0]?.QueryDefinition) : undefined,
      query: kind === 4 ? opt(parts[0]?.QueryDefinition) : undefined,
      mode: mode === 1 ? 'directQuery' : mode === 0 || mode === 2 ? 'import' : 'other',
      columns: cols.sort((a, b) => Number(a.DisplayOrdinal ?? 0) - Number(b.DisplayOrdinal ?? 0)).map(c => {
        const type = typeOf(c);
        let cache: ColumnData | undefined;
        return {
          name: colName(c), table: name, type,
          hidden: !!c.IsHidden,
          format: opt(c.FormatString),
          description: opt(c.Description),
          category: opt(c.DataCategory),
          // A lookup label can represent several entities with the same
          // caption. Keep the key private to the grouping query.
          rowIdentity: c.IsDefaultLabel && keyColumn && keyColumn !== c ? colName(keyColumn) : undefined,
          summarizeBy: Number(c.SummarizeBy ?? 1),
          kind: Number(c.Type ?? c.BindingType) === 2 ? 'calculated' as const : 'data' as const,
          expression: opt(c.Expression),
          sortBy: c.SortByColumnID ? colName(columns.get(c.SortByColumnID as number)) || undefined : undefined,
          data: () => (cache ??= read(c, type)),
        };
      }),
    });
  }

  const tname = (id: unknown) => str(tables.get(id as number)?.Name);
  const known = new Set(outTables.map(t => t.name));
  const rels: Relationship[] = db.table('Relationship').map(r => ({
    fromTable: tname(r.FromTableID ?? r.FromEndTableID),
    fromColumn: colName(columns.get((r.FromColumnID ?? r.FromEndColumnID) as number)),
    toTable: tname(r.ToTableID ?? r.ToEndTableID),
    toColumn: colName(columns.get((r.ToColumnID ?? r.ToEndColumnID) as number)),
    active: !!r.IsActive,
    fromMany: Number(r.FromCardinality ?? r.FromEndCardinality) === 2,
    toMany: Number(r.ToCardinality ?? r.ToEndCardinality) === 2,
    both: Number(r.CrossFilteringBehavior) === 2,
  })).filter(r => known.has(r.fromTable) && known.has(r.toTable));
  // Formats worked out by a formula, for measures (object type 8) and calculation items.
  const fsd = db.table('FormatStringDefinition');
  const fmtById = new Map(fsd.map(f => [f.ID, opt(f.Expression)])), fmtOf = (id: unknown, objectId: unknown, type: number) => (id ? fmtById.get(id as Cell) : undefined) ?? opt(fsd.find(f => f.ObjectID === (objectId as typeof f.ObjectID) && Number(f.ObjectType) === type)?.Expression);
  const measures: Measure[] = db.table('Measure').map(m => ({
    name: str(m.Name), table: tname(m.TableID), expression: str(m.Expression), currency: Number(m.DataType) === 10 || undefined, format: opt(m.FormatString), hidden: !!m.IsHidden, category: opt(m.DataCategory),
    formatExpression: fmtOf(m.FormatStringDefinitionID, m.ID, 8),
  }));
  const items = db.table('CalculationItem');
  const calcGroups = db.table('CalculationGroup').flatMap(g => {
    const t = outTables.find(x => x.name === tname(g.TableID)), col = t?.columns.find(c => c.kind === 'data' && c.type === 'string' && !/^Ordinal$/i.test(c.name)) ?? t?.columns.find(c => c.type === 'string');
    if (!t || !col) return [];
    return [{ table: t.name, column: col.name, precedence: Number(g.Precedence ?? 0), items: items.filter(i => i.CalculationGroupID === g.ID).sort((a, b) => Number(a.Ordinal ?? 0) - Number(b.Ordinal ?? 0)).map(i => ({ name: str(i.Name), expression: str(i.Expression), formatExpression: fmtOf(i.FormatStringDefinitionID, i.ID, 47), ordinal: Number(i.Ordinal ?? 0) })) }];
  });
  const levels = db.table('Level');
  const hierarchies = db.table('Hierarchy').filter(h => known.has(tname(h.TableID))).map(h => ({
    table: tname(h.TableID), name: str(h.Name),
    levels: levels.filter(l => l.HierarchyID === h.ID).sort((a, b) => Number(a.Ordinal ?? a.Index) - Number(b.Ordinal ?? b.Index)).map(l => ({ name: str(l.Name), column: colName(columns.get(l.ColumnID as number)) })),
  }));
  const perms = db.table('TablePermission');
  const roles = db.table('Role').map(r => ({
    name: str(r.Name),
    filters: perms.filter(p => p.RoleID === r.ID && p.FilterExpression).map(p => ({ table: tname(p.TableID), expression: str(p.FilterExpression) })),
  }));
  return {
    culture: opt(db.table('Model')[0]?.Culture),
    tables: outTables, measures, relationships: rels, hierarchies, roles, calcGroups,
    functions: db.table('Function').map(f => parseFunction(str(f.Name), str(f.Expression))),
    expressions: db.table('Expression').map(e => ({ name: str(e.Name), text: str(e.Expression) })),
    // Words Power BI's Q&A takes for tables and fields.
    terms: db.table('LinguisticMetadata').flatMap(r => termsOf(r.Content)),
  };
}

function convert(v: string | number, type: ColumnType): Value {
  if (typeof v === 'string') return v;
  if (type === 'dateTime') return new DateTime(v);
  if (type === 'decimal') return v / 10000;
  if (type === 'boolean') return v !== 0;
  return v;
}
