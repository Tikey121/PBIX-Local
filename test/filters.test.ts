import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { Binding, filterParts, pickKey } from '../src/bind.js';
import { readPbix } from '../src/file.js';
import type { Filter, Json } from '../src/report.js';
import { filterText } from '../src/xlsx.js';

const fields = ['Location', 'Risk Score'];
const model = { tables: [{
  name: 'Risk',
  columns: fields.map(name => ({ name, dataType: 'string', type: 'calculatedTableColumn', sourceColumn: '[' + name + ']' })),
  partitions: [{ name: 'Risk', source: { type: 'calculated',
    expression: 'DATATABLE("Location", STRING, "Risk Score", STRING, {{"France","High"},{"France","Low"},{"UK","High"}})',
  } }],
}] };
const project = zipSync({
  'P.SemanticModel/model.bim': strToU8(JSON.stringify({ model })),
  'P.Report/report.json': strToU8('{"sections":[]}'),
});
const binding = new Binding(readPbix(project).model!);
const refs = fields.map(column => ({ table: 'Risk', column }));
const condition = (Property: string, value: string) => ({ In: {
  Expressions: [{ Column: { Expression: { SourceRef: { Source: 'r' } }, Property } }],
  Values: [[{ Literal: { Value: "'" + value + "'" } }]],
} });
const filter = (...conditions: Json[]): Filter => ({
  type: 'Advanced', field: { kind: 'column', table: 'Risk', name: 'Location' },
  from: { r: 'Risk' }, where: conditions.map(Condition => ({ Condition })),
});
const Left = condition('Location', 'France'), Right = condition('Risk Score', 'High');
const both = { And: { Left, Right } };
const result = (filters: Filter[]) => {
  const { ctx, missed } = binding.context(filters, new Map());
  expect(missed).toBe(0);
  return binding.query(refs, [], ctx).rows;
};

describe('table filter context', () => {
  it('applies both columns for AND, separate predicates and separate filters', () => {
    for (const filters of [[filter(both)], [filter(Left, Right)], [filter(Left), filter(Right)]]) {
      expect(result(filters)).toEqual([['France', 'High']]);
    }
    expect(filterParts(filter(both)).map(filterText)).toEqual(["Risk[Location]: IN ['France']", "Risk[Risk Score]: IN ['High']"]);
  });
  it('intersects nested conditions with picks and preserves a single-column OR', () => {
    const either = { Or: { Left, Right: condition('Location', 'UK') } };
    expect(result([filter({ And: { Left: either, Right: both } })])).toEqual([['France', 'High']]);
    const { ctx, missed } = binding.context([filter(both)], new Map([[pickKey(refs[0]), ['UK']]]));
    expect(missed).toBe(0);
    expect(binding.query(refs, [], ctx).rows).toEqual([]);
  });
  it('flags unsupported multi-column predicates, missing columns and unknown operators', () => {
    const or = { Or: { Left, Right } };
    for (const c of [or, { Not: { Expression: both } }, condition('Missing', 'X'), { Unsupported: {} }]) {
      expect(binding.context([filter(c)], new Map()).missed).toBeGreaterThan(0);
    }
  });
});
