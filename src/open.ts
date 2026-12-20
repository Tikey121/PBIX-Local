// Opening a file in a worker: the columns are decoded there and sent back as plain arrays.
import { DateTime, type ColumnData, type Value } from 'daxlang';
import { Protected, readPbix, type PbixFile } from './file.js';
import { calendarMode } from './fill.js';

/** Cells decoded in the worker at most; bigger models are opened on the page. */
const BUDGET = 300e6;
/** Tables up to this many rows have their rows on the page too; bigger ones keep them in the worker only. */
const SMALL = 10000;

type Dict = Value[] | Float64Array | (Value | { dt: number })[];
interface PackedColumn { codes?: Int32Array; dict?: Dict; dates?: boolean; error?: string }
export type Packed = { file: PbixFile; cols: PackedColumn[] } | { big: true } | { error: string; locked?: boolean };

function packDict(dict: Value[]): { dict: Dict; dates?: boolean } {
  const some = dict.find(v => v !== null);
  if (some instanceof DateTime && dict.every(v => v === null || v instanceof DateTime)) return { dict: Float64Array.from(dict, v => (v === null ? NaN : (v as DateTime).v)), dates: true };
  if (dict.some(v => v instanceof DateTime)) return { dict: dict.map(v => (v instanceof DateTime ? { dt: v.v } : v)) };
  return { dict };
}

function unpackDict(c: PackedColumn): Value[] {
  if (c.dates) return Array.from(c.dict as Float64Array, v => (Number.isNaN(v) ? null : new DateTime(v)));
  return (c.dict as (Value | { dt: number })[]).map(v => (v !== null && typeof v === 'object' && 'dt' in v ? new DateTime(v.dt) : v as Value));
}

/** In the worker: read the file and decode every column, ready to post. The worker keeps its own copy, for formulas. */
function readView(bytes: Uint8Array, stored: boolean) {
  const file = readPbix(bytes);
  if (file.model) file.calendar = calendarMode(file.model, stored);
  return file;
}

export function packFile(bytes: Uint8Array, stored = false): { msg: Packed; file?: PbixFile } {
  let file: PbixFile;
  try { file = readView(bytes, stored); } catch (e) { return { msg: { error: (e as Error).message, locked: e instanceof Protected } }; }
  const tables = file.model?.tables ?? [];
  if (tables.reduce((n, t) => n + t.rows * t.columns.length, 0) > BUDGET) return { msg: { big: true } };
  const cols: PackedColumn[] = [];
  for (const t of tables) for (const c of t.columns) {
    try { const d = c.data(); cols.push({ codes: t.rows <= SMALL ? d.codes : undefined, ...packDict(d.dict) }); } catch (e) { cols.push({ error: (e as Error).message }); }
  }
  // Posted as a copy: the functions stay behind.
  const plain = { ...file, model: file.model && { ...file.model, tables: tables.map(t => ({ ...t, columns: t.columns.map(c => ({ ...c, data: undefined })) })) } } as unknown as PbixFile;
  return { msg: { file: plain, cols }, file };
}

/** On the page: put the decoded columns back. */
function unpack(p: { file: PbixFile; cols: PackedColumn[] }): PbixFile {
  let i = 0;
  for (const t of p.file.model?.tables ?? []) for (const c of t.columns) {
    const pc = p.cols[i++]!;
    let data: ColumnData | undefined;
    c.data = () => {
      if (pc.error) throw new Error(pc.error);
      if (data) return data;
      const dict = unpackDict(pc);
      // A big table's rows stay in the worker: only its values are here.
      return (data = pc.codes ? { codes: pc.codes, dict } : { dict, get codes(): Int32Array { throw new Error(`The rows of ${t.name} are in the worker`); } });
    };
  }
  return p.file;
}

/**
 * Reads the file in a worker when one is given, so the page stays responsive; on the page otherwise.
 * The worker is handed back when it keeps the file, to work out formulas.
 */
export function openFile(bytes: Uint8Array, worker?: () => Worker, stored = false): Promise<{ file: PbixFile; worker?: Worker }> {
  let w: Worker;
  try { if (!worker) throw 0; w = worker(); } catch { return Promise.resolve().then(() => ({ file: readView(bytes, stored) })); }
  return new Promise((resolve, reject) => {
    const here = () => { try { resolve({ file: readView(bytes, stored) }); } catch (e) { reject(e); } };
    w.onmessage = (e: MessageEvent<Packed>) => {
      w.onmessage = null;
      const m = e.data;
      if ('error' in m) { w.terminate(); reject(m.locked ? new Protected(m.error) : new Error(m.error)); }
      else if ('big' in m) { w.terminate(); here(); }
      else { w.onerror = null; resolve({ file: unpack(m), worker: m.file.model ? w : (w.terminate(), undefined) }); }
    };
    // A worker that cannot start: read on the page.
    w.onerror = ev => { ev.preventDefault?.(); w.terminate(); here(); };
    w.postMessage({ open: bytes, stored });
  });
}
