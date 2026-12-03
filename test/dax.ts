import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { Engine } from 'daxlang';
import { readModel } from '../src/model.js';
const errs = new Map<string, string[]>(); let ok = 0, n = 0, blank = 0, slow: string[] = [];
for (const f of process.argv.slice(2)) { let m; try { m = readModel(unzipSync(readFileSync(f), { filter: e => e.name === 'DataModel' }).DataModel); } catch { continue; }
  const t0 = performance.now(); let e; try { e = new Engine(m); } catch (x) { console.log(f, 'ENGINE', x); continue; }
  for (const x of m.measures) { n++; const t = performance.now(); try { const v = e.scalar(`[${x.name.replace(/]/g, ']]')}]`); ok++; if (v === null) blank++; } catch (er) { const k = (er as Error).message; (errs.get(k) ?? errs.set(k, []).get(k)!).push(f.split('/').at(-1) + ' ' + x.name); if (!(er as Error).constructor.name.match(/Dax|Unsupp/)) console.log((er as Error).stack?.slice(0, 300)); }
    const ms = performance.now() - t; if (ms > 1000) slow.push(`${x.name} ${Math.round(ms)}`); }
  console.log(f.split('/').at(-1), Math.round(performance.now() - t0), 'ms');
}
console.log({ n, ok, blank }, slow); for (const [k, v] of errs) console.log(v.length, k, '|', v.slice(0, 2).join('; '));
