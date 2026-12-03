// The DataModel part: XPress9 chunks holding an Analysis Services backup (ABF), i.e. a list of files.
// Layout learned from pbixray (MIT). See NOTICE.
import { xpress9 } from './xpress9.js';

const utf16 = new TextDecoder('utf-16le');
const u32 = (b: Uint8Array, o: number) => new DataView(b.buffer, b.byteOffset + o, 4).getUint32(0, true);
const u64 = (b: Uint8Array, o: number) => u32(b, o) + u32(b, o + 4) * 2 ** 32;

const threadsOf = (a: number, b: number) => a * b;

/** Refuse models that would not fit in a browser tab. */
export const MAX_MODEL = 1.5e9;

export function inflateModel(data: Uint8Array): Uint8Array {
  const sig = utf16.decode(data.subarray(0, 102));
  if (sig.includes('STREAM_STORAGE_SIGNATURE')) return data;
  type Chunk = { at: number; packed: number; size: number };
  const groups: Chunk[][] = [];
  let pos = 102;
  const chunk = (): Chunk => {
    if (pos + 8 > data.length) throw new Error('The data model is cut short.');
    const size = u32(data, pos), packed = u32(data, pos + 4), at = pos + 8;
    pos = at + packed;
    if (pos > data.length) throw new Error('The data model is cut short.');
    return { at, packed, size };
  };
  if (sig.includes('using XPress9')) {
    const g: Chunk[] = [];
    while (pos < data.length) g.push(chunk());
    groups.push(g);
  } else if (sig.includes('multithreaded XPrs9')) {
    const [main, prefix, prefixThreads, mainThreads] = [0, 8, 16, 24].map(o => u64(data, pos + o)) as [number, number, number, number];
    pos += 40;
    if (threadsOf(main, mainThreads) + threadsOf(prefix, prefixThreads) > data.length) throw new Error('The data model is damaged.');
    for (const [threads, per] of [[prefixThreads, prefix], [mainThreads, main]] as const)
      for (let t = 0; t < threads; t++) {
        const g: Chunk[] = [];
        for (let c = 0; c < per; c++) g.push(chunk());
        groups.push(g);
      }
  } else throw new Error('This data model uses a compression we do not know.');
  const total = groups.flat().reduce((n, c) => n + c.size, 0);
  if (total > MAX_MODEL || total > Math.max(64e6, data.length * 300)) throw new Error('This data model is too large to open here.');
  const out = new Uint8Array(total);
  let at = 0;
  for (const g of groups) {
    const start = at;
    for (const c of g) at = xpress9(data.subarray(c.at, c.at + c.packed), out, start, at, c.size);
  }
  return out;
}

const tag = (xml: string, name: string) => {
  const m = new RegExp(`<${name}>([^<]*)</${name}>`).exec(xml);
  return m ? m[1]!.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&') : '';
};

/** The files of the backup, by their bare file name. */
export function abfFiles(abf: Uint8Array): Map<string, Uint8Array> {
  const header = utf16.decode(abf.subarray(72, 0x1000)).replace(/\0+$/, '');
  const errorCode = tag(header, 'ErrorCode') === 'true';
  const packed = tag(header, 'ApplyCompression') === 'true';
  if (tag(header, 'EncryptionFlag') === 'true') throw new Error('This data model is encrypted.');
  const at = Number(tag(header, 'm_cbOffsetHeader')), size = Number(tag(header, 'DataSize'));
  const dirBytes = abf.subarray(at, at + size);
  const dir = (dirBytes[1] === 0 || dirBytes[0] === 0xff ? utf16 : new TextDecoder()).decode(dirBytes);
  const entries = [...dir.matchAll(/<BackupFile>([\s\S]*?)<\/BackupFile>/g)].map(m => ({
    path: tag(m[1]!, 'Path'), size: Number(tag(m[1]!, 'Size')), at: Number(tag(m[1]!, 'm_cbOffsetHeader')),
  }));
  const logEntry = entries.at(-1);
  if (!logEntry) throw new Error('The data model has no files.');
  const log = utf16.decode(abf.subarray(logEntry.at, logEntry.at + logEntry.size - (errorCode ? 4 : 0)));
  const byPath = new Map(entries.map(e => [e.path, e]));
  const out = new Map<string, Uint8Array>();
  for (const m of log.matchAll(/<BackupFile>([\s\S]*?)<\/BackupFile>/g)) {
    const e = byPath.get(tag(m[1]!, 'StoragePath'));
    if (!e) continue;
    const name = tag(m[1]!, 'Path').split('\\').at(-1)!;
    if (e.at + e.size > abf.length) throw new Error('The data model is damaged.');
    const raw = abf.subarray(e.at, e.at + e.size - (errorCode ? 4 : 0));
    if (!out.has(name)) out.set(name, packed ? xpress8(raw, Number(tag(m[1]!, 'Size'))) : raw);
  }
  return out;
}

/** Plain LZ77 ([MS-XCA] 2.4) in chunks, each led by its size and packed size. */
export function xpress8(b: Uint8Array, size: number): Uint8Array {
  const bad = (): never => { throw new Error('A part of the data model is damaged.'); };
  if (size > MAX_MODEL) bad();
  const out = new Uint8Array(size), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let pos = 0, at = 0;
  while (at < size && pos + 4 <= b.length) {
    const full = dv.getUint16(pos, true), packed = dv.getUint16(pos + 2, true);
    pos += 4;
    const inEnd = pos + packed, end = at + full, start = at;
    if (inEnd > b.length || end > size || !full) bad();
    if (full === packed) { out.set(b.subarray(pos, inEnd), at); pos = inEnd; at = end; continue; }
    let flags = 0, left = 0, half = -1;
    while (at < end) {
      if (!left) { flags = dv.getUint32(pos, true); pos += 4; left = 32; }
      left--;
      if (!((flags >>> left) & 1)) { out[at++] = b[pos++]; continue; }
      const m = dv.getUint16(pos, true);
      pos += 2;
      let len = m & 7;
      if (len === 7) {
        if (half < 0) { half = pos; len = b[pos++] & 15; } else { len = b[half] >> 4; half = -1; }
        if (len === 15) {
          len = b[pos++];
          if (len === 255) {
            len = dv.getUint16(pos, true); pos += 2;
            if (!len) { len = dv.getUint32(pos, true); pos += 4; }
            if (len < 22) bad();
            len -= 22;
          }
          len += 15;
        }
        len += 7;
      }
      len += 3;
      let src = at - (m >> 3) - 1;
      if (src < start || at + len > end) bad();
      while (len--) out[at++] = out[src++];
    }
    pos = inEnd;
  }
  if (at !== size) bad();
  return out;
}
