import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { readModel } from '../src/model.js';
const m = readModel(unzipSync(readFileSync(process.argv[2]), { filter: e => e.name === 'DataModel' }).DataModel);
for (const x of m.measures) if (x.name.match(new RegExp(process.argv[3]))) console.log(x.table, x.name, '::', x.expression);
