import { readFileSync } from 'node:fs';
import { readPbix } from '../src/file.js';
const m = readPbix(readFileSync(process.argv[2])).model!; for (const r of m.relationships) console.log(`${r.fromTable}[${r.fromColumn}] ${r.fromMany ? '*' : 1}:${r.toMany ? '*' : 1} ${r.toTable}[${r.toColumn}] ${r.active ? '' : 'inactive'} ${r.both ? 'both' : ''}`);
