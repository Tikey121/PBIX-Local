// XPress9 decompression, ported to TypeScript from Microsoft's C source (Xpress9DecLz77.c and
// Xpress9DecHuffman.c), Copyright (c) Microsoft Corporation, MIT licence. See NOTICE.

const MAGIC = 0x4e86d72a;
const MAX_CODE = 27;
const FILL = MAX_CODE + 1, ZERO_REPT = MAX_CODE + 2, PREV = MAX_CODE + 3, ROW_0 = MAX_CODE + 4, ROW_1 = MAX_CODE + 5;
const TABLE_SIZE = MAX_CODE + 6;
const SHORT_ALPHABET = 256 + ((24 + 4) << 4);
const LONG_ALPHABET = 256;
const MAX_LONG = LONG_ALPHABET - 24;
const ROOT = 12;

const fail = (why: string): never => { throw new Error(`XPress9: ${why}`); };

class Bits {
  pos = 0;
  constructor(readonly b: Uint8Array) {}
  /** Up to 25 bits, lowest first. */
  peek(n: number): number {
    const p = this.pos >>> 3, b = this.b;
    const w = (b[p]! | (b[p + 1]! << 8) | (b[p + 2]! << 16) | (b[p + 3]! << 24)) >>> (this.pos & 7);
    return w & ((1 << n) - 1);
  }
  take(n: number): number { const v = n ? this.peek(n) : 0; this.pos += n; return v; }
}

/** Canonical Huffman code, read from its lowest bit: a root table, then one bit at a time. */
interface Huff { root: Int32Array; first: Int32Array; base: Int32Array; count: Int32Array; symbols: Int32Array; max: number }

function build(lengths: Uint8Array, rootBits: number): Huff {
  const count = new Int32Array(64), symbols: number[] = [];
  let max = 0, used = 0;
  for (const l of lengths) if (l) { count[l]!++; used++; if (l > max) max = l; }
  if (!used) fail('empty code table');
  const first = new Int32Array(64), base = new Int32Array(64), offs = new Int32Array(64);
  let code = 0, n = 0, left = 1;
  for (let l = 1; l <= max; l++) {
    code <<= 1; left <<= 1;
    first[l] = code; base[l] = n; offs[l] = n;
    code += count[l]!; n += count[l]!; left -= count[l]!;
    if (left < 0) fail('oversubscribed code table');
  }
  const order = new Int32Array(used);
  for (let s = 0; s < lengths.length; s++) { const l = lengths[s]!; if (l) order[offs[l]!++] = s; }
  void symbols;
  const size = 1 << rootBits, root = new Int32Array(size).fill(-1);
  if (used === 1) { root.fill((order[0]! << 5) | lengths[order[0]!]!); return { root, first, base, count, symbols: order, max }; }
  if (left !== 0) fail('incomplete code table');
  for (let l = 1; l <= Math.min(max, rootBits); l++)
    for (let i = 0; i < count[l]!; i++) {
      let c = first[l]! + i, r = 0;
      for (let k = 0; k < l; k++) { r = (r << 1) | (c & 1); c >>= 1; }
      const entry = (order[base[l]! + i]! << 5) | l;
      for (let j = r; j < size; j += 1 << l) root[j] = entry;
    }
  return { root, first, base, count, symbols: order, max };
}

function symbol(h: Huff, bits: Bits, rootBits: number): number {
  const e = h.root[bits.peek(rootBits)]!;
  if (e >= 0) { bits.pos += e & 31; return e >> 5; }
  let code = 0;
  for (let l = 1; l <= h.max; l++) {
    code = (code << 1) | bits.take(1);
    const i = code - h.first[l]!;
    if (i >= 0 && i < h.count[l]!) return h.symbols[h.base[l]! + i]!;
  }
  return fail('bad code');
}

function lengthTable(bits: Bits, size: number): Uint8Array {
  const out = new Uint8Array(size), boundary = 16;
  const kind = bits.take(3);
  if (kind === 0) {
    const msb = 31 - Math.clz32(size), k = (1 << (msb + 1)) - size;
    for (let i = 0; i < size; i++) out[i] = i < k ? msb : msb + 1;
    return out;
  }
  if (kind !== 1) fail('unknown code table encoding');
  const small = new Uint8Array(TABLE_SIZE);
  let prev = 4;
  for (let i = 0; i < TABLE_SIZE; i++) {
    if (bits.take(1)) {
      let k = bits.take(3);
      if (k >= prev && ++k > 8) fail('bad small table');
      prev = k;
    }
    small[i] = prev;
  }
  const h = build(small, 8);
  prev = 8;
  for (let i = 0; i < size;) {
    const s = symbol(h, bits, 8);
    if (s <= MAX_CODE) { out[i++] = s; if (s) prev = s; }
    else if (s === FILL) { do out[i++] = 0; while ((i & (boundary - 1)) !== 0 && i < size); }
    else if (s === ZERO_REPT) {
      let k = bits.take(2), n = k + 5;
      if (k === 3) do { k = bits.take(3); n += k; } while (k === 7 && n < size);
      if (i + n > size) fail('bad zero run');
      i += n;
    } else if (s === PREV) out[i++] = prev;
    else if (s === ROW_0 || s === ROW_1) {
      if (i < boundary) fail('bad row reference');
      const v = out[i - boundary]! + (s === ROW_1 ? 1 : 0);
      if (v === 0 || v > MAX_CODE) fail('bad row reference');
      out[i++] = prev = v;
    } else fail('bad length symbol');
  }
  return out;
}

/**
 * Decompress one chunk into `out` at `at`. Earlier chunks of the same stream are already in `out`
 * from `start`, so matches may reach back into them. Returns the end position.
 */
export function xpress9(input: Uint8Array, out: Uint8Array, start: number, at: number, size: number): number {
  const end = at + size;
  if (end > out.length) fail('output too small');
  let from = 0;
  while (at < end) {
    if (from + 32 > input.length) fail('truncated header');
    const dv = new DataView(input.buffer, input.byteOffset + from, 32);
    if (dv.getUint32(0, true) !== MAGIC) fail('not a block');
    const orig = dv.getUint32(4, true), encodedBits = dv.getUint32(8, true), flags = dv.getUint32(12, true);
    const tableBits = flags & 0x1fff, mtfCount = ((flags >> 16) & 3) << 1;
    const ptrMin = ((flags >> 18) & 1) + 3, mtfMin = ((flags >> 19) & 1) + 2;
    const windowLog = ((flags >> 13) & 7) + 16;
    if (mtfCount > 4 || flags >>> 20) fail('bad flags');
    const bytes = (encodedBits + 7) >> 3;
    if (from + bytes > input.length || at + orig > end) fail('bad block size');
    const stop = at + orig;
    const bits = new Bits(input.subarray(from));
    bits.pos = 256;
    let last = 0, m0 = 0, m1 = 0, m2 = 0, m3 = 0;
    if (mtfCount) {
      last = bits.take(1);
      const m: number[] = [];
      for (let i = 0; i < mtfCount; i++) {
        const msb = bits.take(5);
        if (msb >= windowLog) fail('bad offset');
        m.push(bits.take(msb) + (1 << msb));
      }
      [m0, m1, m2 = 0, m3 = 0] = m as [number, number, number?, number?];
    }
    const hs = build(lengthTable(bits, SHORT_ALPHABET), ROOT);
    const hl = build(lengthTable(bits, LONG_ALPHABET), ROOT);
    if (bits.pos - 256 !== tableBits) fail('code table size mismatch');
    const root = hs.root;
    while (at < stop) {
      const e = root[bits.peek(ROOT)]!;
      let sym: number;
      if (e >= 0) { bits.pos += e & 31; sym = e >> 5; } else sym = symbol(hs, bits, ROOT);
      if (sym < 256) { out[at++] = sym; last = 0; continue; }
      sym -= 256;
      let len = sym & 15;
      sym >>= 4;
      if (len === 15) {
        len = symbol(hl, bits, ROOT);
        if (len >= MAX_LONG) { const n = len - MAX_LONG; len = bits.take(n) + (1 << n) + MAX_LONG - 1; }
        len += 15;
      }
      let offset: number;
      if (sym < mtfCount) {
        len += mtfMin;
        const k = sym + (last ? 1 : 0);
        if (k >= mtfCount) fail('bad repeat');
        if (k === 0) offset = m0;
        else if (k === 1) { offset = m1; m1 = m0; }
        else if (k === 2) { offset = m2; m2 = m1; m1 = m0; }
        else { offset = m3; m3 = m2; m2 = m1; m1 = m0; }
        m0 = offset;
      } else {
        len += ptrMin;
        const n = sym - mtfCount;
        offset = bits.take(n) + 2 ** n;
        m3 = m2; m2 = m1; m1 = m0; m0 = offset;
      }
      last = 1;
      let src = at - offset;
      if (src < start || at + len > stop) fail('bad match');
      if (offset >= len && len > 24) { out.copyWithin(at, src, src + len); at += len; }
      else for (const to = at + len; at < to;) out[at++] = out[src++]!;
    }
    if (bits.pos !== encodedBits) fail('block size mismatch');
    from += bytes;
  }
  return at;
}
