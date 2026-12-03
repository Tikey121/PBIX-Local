import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { Engine } from 'daxlang';
import { readModel } from '../src/model.js';
const m = readModel(unzipSync(readFileSync(process.argv[2]), { filter: e => e.name === 'DataModel' }).DataModel); const e = new Engine(m);
for (const x of process.argv.slice(3)) { let t = performance.now(); try { console.log(x, e.scalar(x)); } catch (er) { console.log(x, (er as Error).message); } console.log(Math.round(performance.now() - t), 'ms'); t = performance.now(); try { e.scalar(x); } catch {} console.log('again', Math.round(performance.now() - t)); }
