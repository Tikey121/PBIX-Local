import { readFileSync, existsSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import type { PbixModel } from '../src/model.js';
import { askModel, termsOf } from '../src/qna.js';
import { readPbix } from '../src/file.js';

describe('Q&A terms', () => {
  it('reads synonyms and their weights', () => {
    const t = termsOf(JSON.stringify({ Version: '3.1.0', Entities: {
      emp: { Definition: { Binding: { ConceptualEntity: 'Employee' } }, Terms: [{ employee: { State: 'Generated' } }, { worker: { State: 'Suggested', Weight: 0.491 } }, { gone: { State: 'Deleted' } }] },
      'emp.name': { Binding: { ConceptualEntity: 'Employee', ConceptualProperty: 'Name' }, Terms: [{ 'full name': {} }] },
    } }));
    expect(t).toEqual([
      { table: 'Employee', name: undefined, term: 'employee', weight: 1 },
      { table: 'Employee', name: undefined, term: 'worker', weight: 0.491 },
      { table: 'Employee', name: 'Name', term: 'full name', weight: 1 },
    ]);
    expect(termsOf('<LinguisticMetadata />')).toEqual([]);
  });
});

const F = (process.env.PBIX_SAMPLES || 'samples') + '/supply-chain.pbix';
describe.skipIf(!existsSync(F))('Q&A questions', () => {
  let m: PbixModel;
  beforeAll(() => { m = readPbix(new Uint8Array(readFileSync(F))).model!; });
  const roles = (q: string) => { const v = askModel(m, q)!; return [v.type, Object.fromEntries(Object.entries(v.roles).filter(([, l]) => l.length).map(([k, l]) => [k, l.map(p => p.label)])), v.filters.map(f => f.type)]; };
  it('reads a measure by a column', () => { expect(roles('% on backorder by region')).toEqual(['clusteredBarChart', { Category: ['Region'], Y: ['% on backorder'] }, []]); });
  it('turns a value into a filter', () => { expect(roles('backorder in Midwest by plant')).toEqual(['clusteredBarChart', { Category: ['Plant'], Y: ['% on backorder'] }, ['Categorical']]); });
  it('takes top N with the measure after by', () => { expect(roles('top 3 plants by % on backorder')).toEqual(['clusteredBarChart', { Category: ['Plant'], Y: ['% on backorder'] }, ['TopN']]); });
  it('draws the chart asked for', () => { expect(roles('% on backorder by month as line chart')[0]).toBe('lineChart'); });
  it('lists a column named alone', () => { expect(roles('shipment type')).toEqual(['tableEx', { Values: ['Shipment Type'] }, []]); });
});
