import { readFileSync, readdirSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { DateTime } from 'daxlang';
import { readModel } from '../src/model.js';
const D = '/Users/nicolasclaverie/dev/pbix-ref/pbixray/data/';
function csv(t: string) { const rows: (string|null)[][] = []; let row: (string|null)[] = [], i = 0; t = t.replace(/^﻿/, '');
  while (i < t.length) { let v: string|null = ''; if (t[i] === '"') { i++; for (;;) { if (t[i] === '"') { if (t[i+1] === '"') { v += '"'; i += 2; continue; } i++; break; } v += t[i++]; } } else { while (i < t.length && t[i] !== ',' && t[i] !== '\n' && t[i] !== '\r') v += t[i++]; if (v === '') v = null; }
    row.push(v); if (t[i] === ',') { i++; continue; } while (t[i] === '\r' || t[i] === '\n') i++; rows.push(row); row = []; } return rows; }
for (const [pbix, dir] of [['work.pbix', 'work/'], ['Adventure Works DW 2020.pbix','adventure-works-dw/']]) {
  const m = readModel(unzipSync(readFileSync(D + pbix), { filter: e => e.name === 'DataModel' }).DataModel);
  for (const f of readdirSync(D + dir).filter(f => f.endsWith('.csv'))) {
    const t = m.tables.find(t => t.name === f.slice(0, -4)); if (!t) { console.log('no table', f); continue; }
    const [head, ...rows] = csv(readFileSync(D + dir + f, 'utf8'));
    let bad = 0, n = 0; const ex: string[] = [];
    for (const [k, h] of head.entries()) { const c = t.columns.find(c => c.name === h); if (!c) { console.log('no col', f, h); continue; }
      const d = c.data();
      for (let i = 0; i < rows.length; i++) { n++; const e = rows[i][k], v = d.codes[i] < 0 ? null : d.dict[d.codes[i]];
        const same = e === null ? v === null || v === '' : v === null ? e === '' : v instanceof DateTime ? e.startsWith(String(v).slice(0,10)) : typeof v === 'number' ? Math.abs(Number(e) - v) < 1e-9 * Math.max(1, Math.abs(v)) : String(v) === e;
        if (!same) { bad++; if (ex.length < 3) ex.push(`${h}#${i} ${JSON.stringify(e)} vs ${JSON.stringify(v)}`); } } }
    console.log(pbix, t.name, rows.length === t.rows ? 'rows ok' : `ROWS ${rows.length} vs ${t.rows}`, n, 'cells', bad, 'bad', ex);
  }
}
