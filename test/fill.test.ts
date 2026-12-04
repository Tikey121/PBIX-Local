import { describe, expect, it } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { Ctx, Engine } from 'daxlang';
import { readPbix } from '../src/file.js';

const col = (name: string, dataType: string) => ({ name, dataType, type: 'calculatedTableColumn', sourceColumn: `[${name}]` });
const bim = {
  model: {
    tables: [
      { name: 'Shop', columns: [col('Id', 'int64'), col('Shop', 'string')], partitions: [{ name: 'Shop', source: { type: 'calculated', expression: 'DATATABLE("Id", INTEGER, "Shop", STRING, {{1, "Quay"}, {2, "Hill"}})' } }] },
      {
        name: 'Sale', columns: [col('Id', 'int64'), col('Amount', 'double'), { name: 'Double', dataType: 'double', type: 'calculated', expression: '[Amount] * 2' }],
        partitions: [{ name: 'Sale', source: { type: 'calculated', expression: 'DATATABLE("Id", INTEGER, "Amount", DOUBLE, {{1, 10}, {1, 5}, {2, 7}})' } }],
        measures: [{ name: 'Total', expression: 'SUM(Sale[Amount])' }],
      },
      { name: 'Days', partitions: [{ name: 'Days', source: { type: 'calculated', expression: 'CALENDAR(DATE(2026, 1, 1), DATE(2026, 1, 31))' } }] },
    ],
    relationships: [{ name: 'r', fromTable: 'Sale', fromColumn: 'Id', toTable: 'Shop', toColumn: 'Id' }],
  },
};
const project = (model: object) => zipSync({ 'P/P.SemanticModel/model.bim': strToU8(JSON.stringify(model)), 'P/P.Report/report.json': strToU8('{"sections":[]}') });

describe('a project without data', () => {
  it('works out its calculated tables and columns', () => {
    const f = readPbix(project(bim));
    expect(f.noData).toBeUndefined();
    expect(f.model!.tables.map(t => t.rows)).toEqual([2, 3, 31]);
    const e = new Engine(f.model!);
    expect(e.table('SUMMARIZECOLUMNS(Shop[Shop], "t", [Total])', new Ctx()).rows).toEqual([['Quay', 15], ['Hill', 7]]);
    expect(e.scalar('SUM(Sale[Double])', new Ctx())).toBe(44);
  });
  it('still says so when a table comes from a query', () => {
    const m = structuredClone(bim);
    (m.model.tables as object[]).push({ name: 'Web', columns: [{ name: 'X', dataType: 'string' }], partitions: [{ name: 'Web', source: { type: 'm', expression: 'let a = 1 in a' } }] });
    expect(readPbix(project(m)).noData).toBe('project');
  });
});
