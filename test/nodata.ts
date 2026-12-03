import { readFileSync } from 'node:fs';
import { readPbix } from '../src/file.js';
import { Binding } from '../src/bind.js';
import { slicerFilter } from '../src/report.js';
for (const f of process.argv.slice(2)) { let p; try { p = readPbix(readFileSync(f)); } catch { continue; } if (!p.model || !p.report) continue; const b = new Binding(p.model);
  for (const pg of p.report.pages) for (const v of pg.visuals) { if (v.hidden || /slicer|card|kpi|gauge/i.test(v.type) || !Object.keys(v.roles).length) continue; const fl = [...p.report.filters, ...pg.filters, ...pg.visuals.filter(x => /slicer/i.test(x.type)).map(slicerFilter).filter(x => !!x), ...v.filters];
    try { const { ctx, after } = b.context(fl as any, new Map()); const roles = Object.keys(v.roles).filter(r => r !== 'Tooltips'); const d = b.data(v, roles, roles, ctx, after, { max: 5, levels: 1 }); if (!d.rows.length) console.log(f.split('/').at(-1), '|', pg.title, v.type, JSON.stringify(v.roles).slice(0, 260), '\n    FILTERS', JSON.stringify(fl.filter(x => x.where.length).map(x => [x.field, x.where.map(w => w.Condition)])).slice(0, 700)); } catch {} } }
