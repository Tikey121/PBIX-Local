import { readFileSync } from 'node:fs';
import { readPbix } from '../src/file.js';
import { Binding } from '../src/bind.js';
const p = readPbix(readFileSync(process.argv[2])), b = new Binding(p.model!);
for (const pg of p.report!.pages) if (pg.title === process.argv[3]) for (const v of pg.visuals) if (v.type === process.argv[4]) for (const f of [...pg.filters, ...v.filters]) if (f.where.length) { const r = b.columnOf(f.field); console.log(f.type, r ? JSON.stringify(r) : f.field, b.context([f], new Map()).missed, r && b.col(r) ? b.col(r)!.data().dict.slice(0, 5) : '', JSON.stringify(f.where.map(w => w.Condition)).slice(0, 300), b.engine.query([], [{ name: 'n', expression: "COUNTROWS('" + (r?.table ?? p.model!.tables[0].name) + "')" }], b.context([f], new Map()).ctx).rows[0]); }
