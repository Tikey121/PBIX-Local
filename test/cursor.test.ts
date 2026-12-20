import { expect, it } from 'vitest';
import { Binding } from '../src/bind.js';
import { Ctx } from 'daxlang';
import type { PbixModel } from '../src/model.js';

it('handles inclusive and exclusive DAX cursors in the current row context', () => {
  const b = new Binding({ tables: [], relationships: [], measures: [] } as unknown as PbixModel);
  const value = (s:string) => b.scalar(s, new Ctx());
  expect(value('SUMX(FILTER({1,2,3}, ISONORAFTER([Value], 2, DESC)), [Value])')).toBe(3);
  expect(value('ISAFTER(3,3)')).toBe(false);
  expect(value('ISONORAFTER(3,3,ASC,2,3,DESC)')).toBe(true);
  expect(value('ISONORAFTER(2,3,ASC,2,3,DESC)')).toBe(false);
});

it('resolves the saved measure reference after a display-name change', async () => {
  const { visualCalcs } = await import('../src/calcs.js');
  const result = visualCalcs([], ['Units'], [[2], [4], [9]], [
    { label:'Share', expression:'DIVIDE([Total Units], COLLAPSEALL([Total Units], ROWS))' },
    { label:'Mean', expression:'MOVINGAVERAGE([Total Units], 2)' }
  ], ['Total Units']);
  expect(result.errors).toEqual([undefined, undefined]);
  expect(result.values).toEqual([[2/15,2],[4/15,3],[9/15,6.5]]);
});

it('uses explicit visual calculation formats in the grid and export dataset', () => {
  const b = new Binding({ tables: [], relationships: [], measures: [] } as unknown as PbixModel);
  const v = { type:'tableEx', roles:{ Values:[
    { ref:'select', label:'Share', field:{kind:'calc', name:'Share', expression:'0.25'}, format:'0.00%' }
  ] } } as unknown as import('../src/report.js').Visual;
  const d = b.data(v,[],['Values'],new Ctx(),[]);
  expect(d.measures[0].format).toBe('0.00%');
});
