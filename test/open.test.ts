import { readFileSync, existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Engine, Ctx } from 'daxlang';
import { packFile } from '../src/open.js';
import { readPbix } from '../src/file.js';

const F = '/Users/nicolasclaverie/dev/pbix-corpus/AdventureWorks Sales.pbix';

describe.skipIf(!existsSync(F))('opening in a worker', () => {
  it('gives back the same tables and numbers', async () => {
    const bytes = new Uint8Array(readFileSync(F));
    const { msg, transfer } = packFile(bytes);
    // What the worker posts must survive a structured clone.
    const back = structuredClone(msg, { transfer });
    expect('file' in back).toBe(true);
    // Rebuild through the public path with a fake worker.
    const { openFile } = await import('../src/open.js');
    const fake = () => ({ set onmessage(f: (e: { data: unknown }) => void) { queueMicrotask(() => f({ data: structuredClone(packFile(bytes).msg) })); }, onerror: null, postMessage() {}, terminate() {} }) as unknown as Worker;
    const got = await openFile(bytes, fake), ref = readPbix(bytes);
    const q = 'SUMX(\'Sales\', \'Sales\'[Sales Amount])';
    expect(new Engine(got.model!).scalar(q, new Ctx())).toEqual(new Engine(ref.model!).scalar(q, new Ctx()));
    const dt = (m: typeof got) => m.model!.tables.find(t => t.name === 'Date')!.columns.find(c => c.type === 'dateTime')!.data().dict.slice(0, 3).map(String);
    expect(dt(got)).toEqual(dt(ref));
  });
});
