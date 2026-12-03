import { readFileSync } from 'node:fs';
import { readPbix } from '../src/file.js';
import { Binding } from '../src/bind.js';
import { slicerFilter } from '../src/report.js';
const why = new Map<string, number>(), ex = new Map<string, string>();
for (const f of process.argv.slice(2)) { let p; try { p = readPbix(readFileSync(f)); } catch { continue; } if (!p.model || !p.report) continue; const b = new Binding(p.model);
  const seen = new Set<string>();
  for (const pg of p.report.pages) for (const x of [...p.report.filters, ...pg.filters, ...pg.visuals.flatMap(v => v.filters), ...pg.visuals.filter(v => /slicer/i.test(v.type)).map(slicerFilter).filter(x => x)]) { const j = JSON.stringify(x); if (seen.has(j)) continue; seen.add(j); if (!x!.where.length) continue;
    if (b.context([x!], new Map()).missed) { const ref = b.columnOf(x!.field); let m = x!.type + ' ' + x!.field.kind + (ref ? b.col(ref) ? '' : ' NOCOL' : ' noref'); try { if (ref) x!.where.forEach(w => b.test(w.Condition, x!)); } catch (e) { m += ' ' + (e as Error).message; } why.set(m, (why.get(m) ?? 0) + 1); ex.set(m, f.split('/').at(-1) + ' ' + j.slice(0, 700)); } }
}
for (const [k, n] of why) console.log(n, k, '\n   ', ex.get(k));
