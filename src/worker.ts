// The worker that reads a file, then works out the formulas the page asks for (see open.ts, remote.ts).
import { DaxError } from 'daxlang';
import { Binding } from './bind.js';
import type { PbixFile } from './file.js';
import { keyInfluencers } from './influencers.js';
import { packFile } from './open.js';
import { csvPart, tableCsv, tableRows, tableSizes } from './rows.js';
import { fromPlain, toPlain } from './remote.js';

interface Call { call: number; gen: number; op: string; args: unknown[] }
const scope = self as unknown as { onmessage: (e: MessageEvent) => void; postMessage(m: unknown): void };
let file: PbixFile | undefined, bind: Binding | undefined, oldest = 0, busy = false, roleError = '';
const queue: (Call | { viewAs: [{ table: string; expression: string }[] | undefined, string | undefined] })[] = [];

const ops: Record<string, (b: Binding, a: any[]) => unknown> = {
  data: (b, a) => b.data(a[0], a[1], a[2], a[3], a[4], a[5]),
  context: (b, a) => b.context(a[0], a[1], a[2]),
  query: (b, a) => b.engine.query(a[0], a[1], a[2], a[3]),
  scalar: (b, a) => b.engine.scalar(a[0], a[1], a[2]),
  table: (b, a) => b.engine.table(a[0], a[1], a[2]),
  influencers: (b, a) => keyInfluencers(b, a[0], a[1], a[2], a[3], a[4]),
  order: (b, a) => b.orderPairs(a[0]),
  bounds: (b, a) => b.span(a[0]),
  rows: (b, a) => tableRows(b.engine.model, a[0], a[1], a[2], a[3], a[4]),
  sizes: b => tableSizes(b.engine.model),
  csv: (b, a) => tableCsv(b.engine.model, a[0]),
  csvPart: (b, a) => csvPart(b.engine.model, a[0], a[1], a[2]),
  role: () => roleError,
};

function step() {
  busy = false;
  const m = queue.shift();
  if (!m) return;
  if ('viewAs' in m) {
    roleError = '';
    bind ??= Object.assign(new Binding(file!.model!), { ms: 12000 });
    try { bind.viewAs(...m.viewAs); } catch (e) { roleError = (e as Error).message; bind.viewAs(); }
  }
  else if (m.gen < oldest) scope.postMessage({ id: m.call, cancelled: true });
  else {
    try {
      bind ??= Object.assign(new Binding(file!.model!), { ms: 12000 });
      const e = bind.engine, v = ops[m.op]!(bind, fromPlain(m.args, e) as unknown[]);
      scope.postMessage({ id: m.call, value: toPlain(v, e) });
    } catch (e) { scope.postMessage({ id: m.call, failed: (e as Error).message, dax: e instanceof DaxError || e instanceof RangeError }); }
  }
  // One at a time, so that a cancel sent meanwhile is seen before the next.
  if (queue.length) { busy = true; setTimeout(step, 0); }
}

scope.onmessage = e => {
  const m = e.data;
  if (m.open) { const r = packFile(m.open, m.stored); file = r.file; scope.postMessage(r.msg); return; }
  if (m.cancel !== undefined) { oldest = m.cancel; return; }
  queue.push(m);
  if (!busy) { busy = true; setTimeout(step, 0); }
};
