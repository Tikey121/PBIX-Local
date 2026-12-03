// Power Query text: the DataMashup part ([MS-QDEFF]) of older files.
import { unzipSync } from 'fflate';

export interface MQuery { name: string; text: string }

export function readMashup(b: Uint8Array): MQuery[] {
  if (b.length < 8) return [];
  const n = new DataView(b.buffer, b.byteOffset + 4, 4).getUint32(0, true);
  if (8 + n > b.length) return [];
  const z = unzipSync(b.subarray(8, 8 + n), { filter: f => /section1\.m$/i.test(f.name) && f.originalSize < 2e7 });
  const part = Object.values(z)[0];
  return part ? splitSection(new TextDecoder().decode(part).replace(/^﻿/, '')) : [];
}

/** The `shared name = ...;` members. */
export function splitSection(s: string): MQuery[] {
  const out: MQuery[] = [], re = /"(?:[^"]|"")*"|\/\/[^\n]*|\/\*[\s\S]*?\*\/|;/g;
  let from = 0;
  const add = (t: string) => {
    const m = /(?:^|\n|\r|\])\s*shared\s+(#"(?:[^"]|"")*"|[^\s=]+)\s*=\s*([\s\S]*)$/.exec(t);
    if (m) out.push({ name: m[1].startsWith('#"') ? m[1].slice(2, -1).replace(/""/g, '"') : m[1], text: m[2].trim() });
  };
  for (let m; (m = re.exec(s));) if (m[0] === ';') { add(s.slice(from, m.index)); from = m.index + 1; }
  add(s.slice(from));
  return out;
}
