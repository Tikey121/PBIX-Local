// A read-only reader for the metadata.sqlitedb inside a data model: whole tables, no SQL.
export type Cell = null | number | string | Uint8Array;
export type Row = Record<string, Cell>;

const MAX_DEPTH = 40;

export class Sqlite {
  private readonly page: number;
  private readonly usable: number;
  private readonly dv: DataView;
  private readonly text: TextDecoder;
  private readonly tables = new Map<string, { root: number; columns: string[]; rowid: number }>();

  constructor(private readonly b: Uint8Array) {
    if (new TextDecoder().decode(b.subarray(0, 15)) !== 'SQLite format 3') throw new Error('The model description is not readable.');
    this.dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const p = this.dv.getUint16(16);
    if (p !== 1 && p < 512) throw new Error('The model description is damaged.');
    this.page = p === 1 ? 65536 : p;
    this.usable = this.page - b[20]!;
    this.text = new TextDecoder(['utf-8', 'utf-8', 'utf-16le', 'utf-16be'][this.dv.getUint32(56)] ?? 'utf-8');
    for (const [, r] of this.rows(1)) {
      if (r[0] !== 'table' || typeof r[4] !== 'string') continue;
      const { columns, rowid } = parseColumns(r[4]);
      this.tables.set(String(r[1]).toLowerCase(), { root: Number(r[3]), columns, rowid });
    }
  }

  has(name: string): boolean { return this.tables.has(name.toLowerCase()); }

  table(name: string): Row[] {
    const t = this.tables.get(name.toLowerCase());
    if (!t) return [];
    const out: Row[] = [];
    for (const [id, cells] of this.rows(t.root)) {
      const row: Row = {};
      t.columns.forEach((c, i) => { row[c] = i === t.rowid && cells[i] == null ? id : cells[i] ?? null; });
      out.push(row);
    }
    return out;
  }

  private varint(o: number): [number, number] {
    let v = 0;
    for (let i = 0; i < 8; i++) {
      const c = this.b[o + i]!;
      v = v * 128 + (c & 0x7f);
      if (c < 0x80) return [v, o + i + 1];
    }
    return [v * 256 + this.b[o + 8]!, o + 9];
  }

  private *rows(root: number, depth = 0, seen = new Set<number>()): Generator<[number, Cell[]]> {
    const base = (root - 1) * this.page;
    if (depth > MAX_DEPTH || seen.has(root) || root < 1 || base + this.page > this.b.length) throw new Error('The model description is damaged.');
    seen.add(root);
    const h = base + (root === 1 ? 100 : 0), type = this.b[h], n = this.dv.getUint16(h + 3);
    if (type === 5) {
      for (let i = 0; i < n; i++) yield* this.rows(this.dv.getUint32(base + this.dv.getUint16(h + 12 + i * 2)), depth + 1, seen);
      yield* this.rows(this.dv.getUint32(h + 8), depth + 1, seen);
    } else if (type === 13) {
      for (let i = 0; i < n; i++) {
        let o = base + this.dv.getUint16(h + 8 + i * 2), size: number, id: number;
        [size, o] = this.varint(o);
        [id, o] = this.varint(o);
        yield [id, this.record(this.payload(o, size))];
      }
    } else throw new Error('The model description is damaged.');
  }

  private payload(o: number, size: number): Uint8Array {
    const max = this.usable - 35;
    if (size <= max) return this.b.subarray(o, o + size);
    if (size > this.b.length || size < 0) throw new Error('The model description is damaged.');
    const min = Math.floor(((this.usable - 12) * 32) / 255) - 23;
    const k = min + ((size - min) % (this.usable - 4)), local = k <= max ? k : min;
    const out = new Uint8Array(size);
    out.set(this.b.subarray(o, o + local));
    let at = local, next = this.dv.getUint32(o + local);
    while (at < size && next) {
      const p = (next - 1) * this.page, take = Math.min(this.usable - 4, size - at);
      out.set(this.b.subarray(p + 4, p + 4 + take), at);
      at += take;
      next = this.dv.getUint32(p);
    }
    return out;
  }

  private record(p: Uint8Array): Cell[] {
    const dv = new DataView(p.buffer, p.byteOffset, p.byteLength);
    const vi = (o: number): [number, number] => {
      let v = 0;
      for (let i = 0; i < 9; i++) { const c = p[o + i]!; v = v * 128 + (c & 0x7f); if (c < 0x80) return [v, o + i + 1]; }
      return [v, o + 9];
    };
    let [head, o] = vi(0);
    let at = head;
    const out: Cell[] = [];
    while (o < head) {
      let t: number;
      [t, o] = vi(o);
      if (t === 0) out.push(null);
      else if (t === 8 || t === 9) out.push(t - 8);
      else if (t === 7) { out.push(dv.getFloat64(at)); at += 8; }
      else if (t < 7) {
        const n = [0, 1, 2, 3, 4, 6, 8][t]!;
        let v = dv.getInt8(at);
        for (let i = 1; i < n; i++) v = v * 256 + p[at + i]!;
        out.push(v); at += n;
      } else {
        const n = (t - (t & 1 ? 13 : 12)) / 2, s = p.subarray(at, at + n);
        out.push(t & 1 ? this.text.decode(s) : s); at += n;
      }
    }
    return out;
  }
}

function parseColumns(sql: string): { columns: string[]; rowid: number } {
  const body = sql.slice(sql.indexOf('(') + 1, sql.lastIndexOf(')'));
  const parts: string[] = [];
  let depth = 0, cur = '', quote = '';
  for (const c of body) {
    if (quote) { if (c === quote) quote = ''; } else if (c === '"' || c === "'" || c === '`') quote = c;
    else if (c === '[') quote = ']';
    else if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ',' && !depth) { parts.push(cur); cur = ''; continue; }
    cur += c;
  }
  parts.push(cur);
  const columns: string[] = [];
  let rowid = -1;
  for (const part of parts.map(p => p.trim())) {
    if (!part || /^(primary|unique|check|foreign|constraint)\b/i.test(part)) continue;
    const m = /^(?:\[([^\]]+)\]|"([^"]+)"|`([^`]+)`|'([^']+)'|([^\s]+))/.exec(part)!;
    if (/\binteger\b.*\bprimary\s+key\b/i.test(part)) rowid = columns.length;
    columns.push(m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5]!);
  }
  // These tables declare a key on ID in a way SQLite takes as an alias of the row id.
  if (rowid < 0) rowid = columns.indexOf('ID');
  return { columns, rowid };
}
