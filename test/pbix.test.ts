// Runs on sample files when they are on this machine (they are not ours to publish), and on made-up ones always.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { DateTime } from 'daxlang';
import { describe, expect, it } from 'vitest';
import { Binding } from '../src/bind.js';
import { readPbix } from '../src/file.js';
import { readMashup, splitSection } from '../src/mashup.js';
import { literal } from '../src/report.js';

const DIRS = [(process.env.PBIX_SAMPLES || 'samples') + '/', (process.env.PBIX_REFERENCE || 'samples/reference') + '/'];
const files = DIRS.filter(existsSync).flatMap(d => readdirSync(d).filter(f => f.endsWith('.pbix')).map(f => d + f));
const find = (n: string) => files.find(f => f.endsWith(n))!;

const u16 = (s: string) => { const b = new Uint8Array(s.length * 2); for (let i = 0; i < s.length; i++) { b[2 * i] = s.charCodeAt(i) & 255; b[2 * i + 1] = s.charCodeAt(i) >> 8; } return b; };
const layout = { sections: [{ name: 'p', displayName: 'First', width: 100, height: 50, visualContainers: [{ x: 1, y: 2, width: 3, height: 4, config: JSON.stringify({ name: 'v', singleVisual: { visualType: 'card', projections: { Values: [{ queryRef: 'q' }] }, prototypeQuery: { From: [{ Name: 's', Entity: 'Sales' }], Select: [{ Measure: { Expression: { SourceRef: { Source: 's' } }, Property: 'Total' }, Name: 'q' }] } } }) }] }] };

describe('made-up files', () => {
  it('reads an old layout without a model', () => {
    const p = readPbix(zipSync({ 'Report/Layout': u16(JSON.stringify(layout)), Version: u16('1.0') }));
    expect(p.live).toBe(true);
    expect(p.report!.pages[0].title).toBe('First');
    expect(p.report!.pages[0].visuals[0].roles.Values[0].field).toEqual({ kind: 'measure', table: 'Sales', name: 'Total' });
  });
  it('reads a new layout', () => {
    const j = (x: unknown) => strToU8(JSON.stringify(x)), d = 'Report/definition/';
    const p = readPbix(zipSync({ [`${d}report.json`]: j({}), [`${d}pages/pages.json`]: j({ pageOrder: ['b', 'a'] }), [`${d}pages/a/page.json`]: j({ displayName: 'A' }), [`${d}pages/b/page.json`]: j({ displayName: 'B' }) }));
    expect(p.report!.pages.map(x => x.title)).toEqual(['B', 'A']);
  });
  it('refuses what is not a report', () => {
    expect(() => readPbix(strToU8('hello'))).toThrow();
    expect(() => readPbix(zipSync({ 'word/document.xml': strToU8('<a/>') }))).toThrow(/not a Power BI/);
  });
  it('keeps the pages when the model is damaged', () => {
    const p = readPbix(zipSync({ 'Report/Layout': u16(JSON.stringify(layout)), DataModel: new Uint8Array(500) }));
    expect(p.modelError).toBeTruthy();
    expect(p.report!.pages.length).toBe(1);
  });
  it('splits queries', () => expect(splitSection('section Section1;\r\nshared A = "x;y";\r\nshared #"B c" = let a = 1 // ;\r\n in a;')).toEqual([{ name: 'A', text: '"x;y"' }, { name: 'B c', text: 'let a = 1 // ;\r\n in a' }]));
  it('ignores a broken query part', () => expect(readMashup(new Uint8Array(20).fill(255))).toEqual([]));
  it('reads literals', () => expect([literal("'it''s'"), literal('12L'), literal('1.5D'), literal('null'), literal('true')]).toEqual(["it's", 12, 1.5, null, true]));
});

describe.skipIf(!files.length)('samples', () => {
  for (const f of files) it(`reads every column of ${f.split('/').at(-1)}`, () => {
    const p = readPbix(readFileSync(f));
    expect(p.modelError).toBeUndefined();
    for (const t of p.model?.tables ?? []) for (const c of t.columns) expect(c.data().codes.length).toBe(t.rows);
  });
  it.skipIf(!find('work.pbix') || !existsSync(DIRS[1] + 'work/'))('matches the CSV export of a sample, cell by cell', () => {
    const dir = `${DIRS[1]}work/`, m = readPbix(readFileSync(find('work.pbix'))).model!;
    let n = 0;
    for (const f of readdirSync(dir).filter(x => x.endsWith('.csv'))) {
      const t = m.tables.find(x => x.name === f.slice(0, -4))!, [head, ...rows] = csv(readFileSync(dir + f, 'utf8'));
      expect(rows.length).toBe(t.rows);
      head.forEach((h, k) => {
        const d = t.columns.find(c => c.name === h)!.data();
        rows.forEach((r, i) => {
          const v = d.codes[i] < 0 ? null : d.dict[d.codes[i]], w = r[k];
          const same = w === '' ? v === null || v === '' : v instanceof DateTime ? w.startsWith(String(v).slice(0, 10)) : typeof v === 'number' ? Math.abs(Number(w) - v) <= 1e-9 * Math.max(1, Math.abs(v)) : String(v) === w;
          if (!same) throw new Error(`${t.name}[${h}] row ${i}: ${w} but ${v}`);
          n++;
        });
      });
    }
    expect(n).toBeGreaterThan(2.6e6);
  });
  it.skipIf(!find('old-Customer-Profitability-Sample-PBIX.pbix'))('filters by the column a condition tests', () => {
    const p = readPbix(readFileSync(find('old-Customer-Profitability-Sample-PBIX.pbix'))), b = new Binding(p.model!);
    const f = p.report!.pages.flatMap(x => x.filters).find(x => x.field.kind === 'column' && x.field.name === 'Name' && JSON.stringify(x.where).includes('"ID"'));
    if (f) expect(b.context([f], new Map()).missed).toBe(0);
  });
  it.skipIf(!find('abc.pbix') || !find('Revenue Opportunities.pbix') || !find('old-schema17-DataTable.pbix'))('fails cleanly on damaged files', () => {
    let seed = 7;
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
    for (const f of [find('abc.pbix'), find('Revenue Opportunities.pbix'), find('old-schema17-DataTable.pbix')]) {
      const good = readFileSync(f);
      for (let k = 0; k < 60; k++) {
        let bad = new Uint8Array(good);
        if (k % 3 === 0) bad = bad.slice(0, rnd(bad.length)); else for (let j = 0; j <= k; j++) bad[rnd(bad.length)] = rnd(256);
        const t = performance.now();
        try { const p = readPbix(bad); for (const x of p.model?.tables ?? []) for (const c of x.columns) try { c.data(); } catch { /* refused */ } } catch (e) { expect(e).toBeInstanceOf(Error); }
        expect(performance.now() - t).toBeLessThan(20000);
      }
    }
  });
});

function csv(t: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [], v = '', q = false;
  t = t.replace(/^﻿/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { v += '"'; i++; } else q = false; } else v += c; } else if (c === '"') q = true;
    else if (c === ',') { row.push(v); v = ''; } else if (c === '\n') { row.push(v); out.push(row); row = []; v = ''; } else if (c !== '\r') v += c;
  }
  if (v || row.length) { row.push(v); out.push(row); }
  return out;
}
