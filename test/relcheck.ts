import { readFileSync } from 'node:fs';
import { Engine } from 'daxlang';
import { readPbix } from '../src/file.js';
for (const f of process.argv.slice(2)) { const m = readPbix(readFileSync(f)).model; if (!m) continue; const e = new Engine(m); for (const r of e.store.rels) if (!r.many2many) { const n = r.rowMap.filter(x => x === r.to.rows).length; if (n > r.from.rows * 0.05) console.log(f.split('/').at(-1), r.from.name, r.fromCol.name, r.fromCol.def.type, '->', r.to.name, r.toCol.name, r.toCol.def.type, n, 'of', r.from.rows, r.fromCol.dict.slice(0, 3).map(String), r.toCol.dict.slice(0, 3).map(String)); } }
