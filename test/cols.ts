import { readFileSync } from 'node:fs';
import { readPbix } from '../src/file.js';
const m = readPbix(readFileSync(process.argv[2])).model!;
for (const t of m.tables) if (!t.auto) for (const c of t.columns) { const d = c.data(); let b = 0; for (const x of d.codes) if (x < 0) b++; if (process.argv[3] ? t.name === process.argv[3] : b === t.rows && t.rows) console.log(t.name, t.rows, c.name, c.type, c.kind, 'blank', b, 'dict', d.dict.length, d.dict.slice(0, 4).map(String), d.codes.slice(0, 4)); }
