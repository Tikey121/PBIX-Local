import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { readPbix } from '../src/file.js';

const dir = 'examples/Harbor Bakery';
const sample = Object.fromEntries(readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter(f => f.isFile()).map(f => [join(f.parentPath, f.name).replaceAll('\\', '/'), new Uint8Array(readFileSync(join(f.parentPath, f.name)))]));
const read = (files: typeof sample) => readPbix(zipSync(files));
const pbir = dir + '/Harbor Bakery.Report/definition.pbir';
const ref = (path: string) => strToU8(JSON.stringify({ datasetReference: { byPath: { path } } }));

it('opens a nested PBIP archive, including Windows path separators', () => {
  const paths = { ...sample, [pbir]: ref('..\\Harbor Bakery.SemanticModel') };
  const file = read(Object.fromEntries(Object.entries(paths).map(([k, v]) => [k.replaceAll('/', '\\'), v])));
  expect(file.report?.pages.map(p => p.title)).toEqual(['Overview', 'Stores']);
  expect(file.model?.tables.find(t => t.name === 'Sales')?.rows).toBe(576);
});

it('rejects a missing reference, multiple projects and a project pointer without its files', () => {
  expect(() => read({ ...sample, [pbir]: ref('../NotHere.SemanticModel') })).toThrow(/Missing/);
  expect(() => read({ ...sample, 'second.pbip': strToU8('{}') })).toThrow(/one PBIP/);
  expect(() => read({ 'one.pbip': sample[dir + '/Harbor Bakery.pbip'] })).toThrow(/Missing/);
});

it('never substitutes a nearby model for a connection-only report', () => {
  const file = read({ ...sample, [pbir]: strToU8('{"datasetReference":{"byConnection":{}}}') });
  expect(file.live).toBe(true);
  expect(file.model).toBeUndefined();
});
