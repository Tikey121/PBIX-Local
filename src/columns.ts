// VertiPaq column storage: dictionaries (.dictionary) and row data (.idf with .idfmeta).
// Layout learned from pbixray (MIT) and [MS-XLDM]. See NOTICE.

/** Row id of a BLANK; the first real value is one above. */
const NULL_ID = 2, FIRST_ID = 3;

class Reader {
  pos = 0;
  readonly dv: DataView;
  constructor(readonly b: Uint8Array) { this.dv = new DataView(b.buffer, b.byteOffset, b.byteLength); }
  u8() { return this.dv.getUint8(this.pos++); }
  u32() { const v = this.dv.getUint32(this.pos, true); this.pos += 4; return v; }
  i32() { const v = this.dv.getInt32(this.pos, true); this.pos += 4; return v; }
  u64() { const l = this.u32(); return l + this.u32() * 2 ** 32; }
  i64() { const v = this.dv.getBigInt64(this.pos, true); this.pos += 8; return Number(v); }
  f64() { const v = this.dv.getFloat64(this.pos, true); this.pos += 8; return v; }
  bytes(n: number) {
    if (n < 0 || this.pos + n > this.b.length) throw new Error('A column is cut short.');
    const v = this.b.subarray(this.pos, this.pos + n); this.pos += n; return v;
  }
  expect(s: string) {
    for (const c of s) if (this.u8() !== c.charCodeAt(0)) throw new Error(`A column is not laid out as expected (${s.replace(/\0/g, '')}).`);
  }
  mark(...v: number[]) { for (const c of v) if (this.u8() !== c) throw new Error('A dictionary is not laid out as expected.'); }
}

export interface Dictionary { kind: 'string' | 'number'; values: (string | number)[] }

export function readDictionary(b: Uint8Array): Dictionary {
  const r = new Reader(b), type = r.i32();
  r.pos += 24;
  if (type === 0 || type === 1) {
    const n = r.u64(), size = r.u32(), values: number[] = [];
    if (n * size > b.length) throw new Error('A dictionary is cut short.');
    for (let i = 0; i < n; i++) values.push(size === 4 ? r.i32() : type === 1 ? r.f64() : r.i64());
    return { kind: 'number', values };
  }
  if (type !== 2) throw new Error('A dictionary is of an unknown kind.');
  r.pos += 8 + 1 + 8;
  const pageCount = r.u64();
  type Page = { packed: false; text: string } | { packed: true; bits: number; general: boolean; charset: number; lengths: Uint8Array; data: Uint8Array };
  const pages: Page[] = [];
  for (let i = 0; i < pageCount; i++) {
    r.pos += 8 + 1 + 8 + 8;
    const packed = r.u8();
    r.mark(0xdd, 0xcc, 0xbb, 0xaa);
    if (!packed) {
      r.pos += 8;
      const used = r.u64(), alloc = r.u64(), all = r.bytes(alloc);
      pages.push({ packed: false, text: new TextDecoder('utf-16le').decode(all.subarray(0, used * 2)) });
    } else {
      const bits = r.u32(), set = r.u32(), len = r.u64();
      const charset = set === 0xaba91 ? r.u8() : 0;
      r.pos += 4;
      const lengths = r.bytes(128);
      r.pos += 8;
      pages.push({ packed: true, bits, general: set === 0xaba92, charset, lengths, data: r.bytes(len) });
    }
    r.mark(0xcd, 0xab, 0xcd, 0xab);
  }
  const n = r.u64();
  if (r.u32() !== 8) throw new Error('A dictionary is not laid out as expected.');
  const offsets: number[][] = pages.map(() => []);
  for (let i = 0; i < n; i++) { const o = r.u32(), p = r.u32(); offsets[p]?.push(o); }
  const values: string[] = [];
  pages.forEach((p, i) => {
    if (!p.packed) { const s = p.text.split('\0'); s.pop(); for (const v of s) values.push(v); }
    else unpackStrings(p, offsets[i], values);
  });
  return { kind: 'string', values };
}

/** Huffman coded strings. The code reads 16-bit words, high byte first. */
function unpackStrings(p: { bits: number; general: boolean; charset: number; lengths: Uint8Array; data: Uint8Array }, offsets: number[], out: string[]) {
  const len = new Uint8Array(256), count = new Int32Array(17);
  for (let i = 0; i < 128; i++) { len[2 * i] = p.lengths[i] & 15; len[2 * i + 1] = p.lengths[i] >> 4; }
  let max = 0;
  for (const l of len) if (l) { count[l]++; if (l > max) max = l; }
  const first = new Int32Array(17), base = new Int32Array(17);
  let code = 0, n = 0;
  for (let l = 1; l <= 16; l++) { code <<= 1; first[l] = code; base[l] = n; code += count[l]; n += count[l]; }
  const order = new Int32Array(n), next = base.slice();
  for (let s = 0; s < 256; s++) if (len[s]) order[next[len[s]]++] = s;
  const d = p.data, bytes: number[] = [], utf16 = new TextDecoder('utf-16le');
  offsets.forEach((start, i) => {
    const stop = i + 1 < offsets.length ? offsets[i + 1] : p.bits;
    bytes.length = 0;
    for (let at = start; at < stop;) {
      let c = 0, l = 0, sym = -1;
      while (l < max) {
        c = (c << 1) | ((d[(at >> 3) ^ 1] >> (7 - (at & 7))) & 1);
        at++; l++;
        const k = c - first[l];
        if (k >= 0 && k < count[l]) { sym = order[base[l] + k]; break; }
      }
      if (sym < 0) break;
      bytes.push(sym);
    }
    if (p.general) out.push(utf16.decode(new Uint8Array(bytes.length & 1 ? bytes.slice(0, -1) : bytes)));
    else {
      let s = '';
      for (const b of bytes) s += String.fromCharCode((p.charset << 8) | b);
      out.push(s);
    }
  });
}

export interface Segment { rows: number; min: number; nulls: boolean; width: number; packed: number }

const WIDTHS: Record<number, number> = { 12: 12, 16: 16, 21: 21, 32: 32 };
const widthOf = (cls: number) => { const n = cls - 703030; return n >= 1 && n <= 10 ? n : WIDTHS[n] ?? 0; };

export function readIdfMeta(b: Uint8Array): Segment[] {
  const r = new Reader(b), out: Segment[] = [];
  r.expect('<1:CP\0');
  const n = r.u64();
  const cs = (sub: boolean): Segment => {
    r.expect('<1:CS\0');
    const s: Segment = { rows: r.u64(), min: 0, nulls: false, width: 0, packed: 0 };
    r.pos += 8;
    if (!sub) {
      const cls = r.u32(), subCls = r.u32();
      s.width = widthOf(cls);
      if (cls === 703066) { r.pos += 25; s.width = widthOf(subCls); }
      r.pos += 4;
      r.expect('<1:SS\0');
      r.pos += 8;
      s.min = r.u32();
      r.pos += 4 + 4 + 8;
      r.pos += 8;
      s.nulls = r.u8() !== 0;
      r.pos += 16;
      r.expect('SS:1>\0');
    }
    if (r.u8()) s.packed = cs(true).rows;
    r.expect('CS:1>\0');
    return s;
  };
  for (let i = 0; i < n; i++) out.push(cs(false));
  return out;
}

/** Row ids, shifted so that 0 is the first dictionary value and BLANK is -1. */
export function readIdf(b: Uint8Array, segs: Segment[], out: Int32Array, at: number): number {
  const r = new Reader(b);
  for (const seg of segs) {
    const runs = r.u64(), runAt = r.pos;
    r.bytes(runs * 8);
    const words = r.u64(), subAt = r.pos;
    r.bytes(words * 8);
    const base = (seg.nulls ? NULL_ID : seg.min) - FIRST_ID;
    const per = seg.width ? Math.floor(64 / seg.width) : 0;
    const end = at + seg.rows;
    let bit = 0;
    for (let i = 0; i < runs && at < end; i++) {
      const value = r.dv.getUint32(runAt + i * 8, true);
      const n = Math.min(r.dv.getUint32(runAt + i * 8 + 4, true), end - at);
      if (value + bit !== 0xffffffff) { out.fill(value - FIRST_ID, at, at + n); at += n; continue; }
      if (!per) out.fill(base, at, at + n);
      else for (let k = 0; k < n; k++) {
        const q = bit + k, word = Math.floor(q / per), shift = (q - word * per) * seg.width, o = subAt + word * 8;
        out[at + k] = word < words ? base + pick(r.dv, o, shift, seg.width) : base;
      }
      at += n; bit += n;
    }
    if (at < end) { out.fill(-1, at, end); at = end; }
  }
  return at;
}

function pick(dv: DataView, o: number, shift: number, width: number): number {
  const mask = width === 32 ? 0xffffffff : 2 ** width - 1;
  const lo = dv.getUint32(o, true), hi = dv.getUint32(o + 4, true);
  let v: number;
  if (shift >= 32) v = hi >>> (shift - 32);
  else if (shift + width <= 32) v = lo >>> shift;
  else v = (lo >>> shift) | (shift ? hi << (32 - shift) : 0);
  return (v & mask) >>> 0;
}
