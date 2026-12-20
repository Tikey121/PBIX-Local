import { readFileSync, existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Engine, Ctx } from 'daxlang';
import { openFile, packFile } from '../src/open.js';
import { readPbix } from '../src/file.js';
import { Binding } from '../src/bind.js';
import { Need, Remote } from '../src/remote.js';
import { tableCsv, tableRows } from '../src/rows.js';

const F = (process.env.PBIX_SAMPLES || 'samples') + '/adventure-works.pbix';

/** worker.ts run in this thread, behind a fake Worker. */
async function fakeWorker(): Promise<() => Worker> {
  const page: { onmessage: ((e: { data: unknown }) => void) | null } = { onmessage: null };
  const inner = { onmessage: null as ((e: { data: unknown }) => void) | null, postMessage: (m: unknown) => setTimeout(() => page.onmessage?.({ data: structuredClone(m) }), 0) };
  (globalThis as { self?: unknown }).self = inner;
  await import('../src/worker.js');
  const w = { set onmessage(f: ((e: { data: unknown }) => void) | null) { page.onmessage = f; }, onerror: null, terminate() {}, postMessage: (m: unknown) => setTimeout(() => inner.onmessage!({ data: structuredClone(m) }), 0) };
  return () => w as unknown as Worker;
}

describe.skipIf(!existsSync(F))('opening in a worker', () => {
  const bytes = () => new Uint8Array(readFileSync(F));
  it('posts something that survives a structured clone', () => {
    expect('file' in structuredClone(packFile(bytes()).msg)).toBe(true);
  });
  it('gives back the same tables, numbers and visual data', async () => {
    const input = bytes();
    const { file: got, worker } = await openFile(input, await fakeWorker()), ref = readPbix(input);
    const dt = (m: typeof got) => m.model!.tables.find(t => t.name === 'Date')!.columns.find(c => c.type === 'dateTime')!.data().dict.slice(0, 3).map(String);
    expect(dt(got)).toEqual(dt(ref));
    // Each visual of the first page, worked out in the worker and here.
    const here = new Binding(ref.model!), b = new Binding(got.model!), r = new Remote(worker!, () => b.engine);
    b.remote = r;
    const ask = async <T>(f: () => T): Promise<T> => {
      for (;;) { r.drawing = true; try { return f(); } catch (e) { if (!(e instanceof Need)) throw e; await e.wait; } finally { r.drawing = false; } }
    };
    const q = "SUMX('Sales', 'Sales'[Sales Amount])";
    expect(await ask(() => b.scalar(q, new Ctx()))).toEqual(new Engine(ref.model!).scalar(q, new Ctx()));
    // Big tables keep their rows in the worker only; the Data tab asks for them.
    const sales = got.model!.tables.find(t => t.name === 'Sales')!;
    expect(() => sales.columns[0]!.data().codes).toThrow(/in the worker/);
    expect(await ask(() => b.off('rows', ['Sales', 0, true, 0, 5], () => []))).toEqual(tableRows(ref.model!, 'Sales', 0, true, 0, 5));
    expect((await ask(() => b.off('sizes', [], () => ({}))) as Record<string, number>).Sales).toBe(sales.rows);
    expect((await ask(() => b.off('csv', ['Product'], () => ''))) as string).toBe(tableCsv(ref.model!, 'Product'));
    let n = 0;
    for (const v of got.report!.pages[0]!.visuals) {
      const roles = Object.keys(v.roles);
      if (!roles.length) continue;
      const filters = [...got.report!.filters, ...got.report!.pages[0]!.filters, ...v.filters];
      const c = await ask(() => b.context(filters, new Map())), c0 = here.context(filters, new Map());
      expect(c.missed).toBe(c0.missed);
      const d = await ask(() => b.data(v, roles, roles, c.ctx, c.after)), d0 = here.data(v, roles, roles, c0.ctx, c0.after);
      expect(d.rows.map(x => x.map(String))).toEqual(d0.rows.map(x => x.map(String)));
      n++;
    }
    expect(n).toBeGreaterThan(2);
    r.destroy();
  }, 60000);
});
