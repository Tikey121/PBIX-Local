import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { readModel } from '../src/model.js';
for (const f of process.argv.slice(2)) {
  const t0 = performance.now();
  try {
    const z = unzipSync(readFileSync(f), { filter: e => e.name === 'DataModel' });
    const m = readModel(z.DataModel);
    const t1 = performance.now();
    let cells = 0; const errs: string[] = [];
    for (const t of m.tables) for (const c of t.columns) try { cells += c.data().codes.length; } catch (e) { errs.push(`${t.name}.${c.name}: ${e}`); }
    console.log(f.split('/').at(-1), m.tables.length, 'tables', m.measures.length, 'measures', cells, 'cells', Math.round(t1 - t0), Math.round(performance.now() - t1), errs.slice(0, 3));
  } catch (e) { console.log(f.split('/').at(-1), 'FAIL', (e as Error).stack?.split('\n').slice(0, 4).join(' | ')); }
}
