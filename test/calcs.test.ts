import { describe, expect, it } from 'vitest';
import { visualCalcs } from '../src/calcs.js';

describe('visual calculations', () => {
  const rows = [['Jan', 10], ['Feb', 20], ['Mar', 30], ['Apr', 40]];
  const run = (expression: string) => visualCalcs(['Month'], ['Sales'], rows, [{ label: 'x', expression }]);
  it('RUNNINGSUM', () => expect(run('RUNNINGSUM([Sales])').values.map(v => v[0])).toEqual([10, 30, 60, 100]));
  it('MOVINGAVERAGE', () => expect(run('MOVINGAVERAGE([Sales], 2)').values.map(v => v[0])).toEqual([10, 15, 25, 35]));
  it('PREVIOUS', () => expect(run('[Sales] - PREVIOUS([Sales])').values.map(v => v[0])).toEqual([10, 10, 10, 10]));
  it('FIRST and LAST', () => expect(run('LAST([Sales]) - FIRST([Sales])').values.map(v => v[0])).toEqual([30, 30, 30, 30]));
  it('uses an earlier calculation', () => {
    const r = visualCalcs(['Month'], ['Sales'], rows, [{ label: 'Run', expression: 'RUNNINGSUM([Sales])' }, { label: 'Share', expression: 'DIVIDE([Run], LAST([Run]))' }]);
    expect(r.values.map(v => v[1])).toEqual([0.1, 0.3, 0.6, 1]);
  });
});
