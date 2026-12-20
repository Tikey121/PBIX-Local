import { DateTime } from 'daxlang';
import { expect, it } from 'vitest';
import { schedule } from '../src/gantt.js';

const group = (label: string) => ({ label, ref: { table: 'Plan', column: label } });
const measure = (role: string) => ({ label: role, role });

it('maps Gantt measures by role, preserves milestones and ignores invalid intervals', () => {
  const rows = schedule({
    groups: ['Task', 'Category'].map(group),
    measures: ['Progress', 'EndDate', 'StartDate'].map(measure),
    rows: [
      ['Start', 'Planning', 1, null, new DateTime(45663)],
      ['Missing', 'Planning', 0, new DateTime(45665), null],
      ['Build', 'Dev', .25, new DateTime(45690), new DateTime(45670)],
      ['Impossible', 'Dev', 0, new DateTime(45670), new DateTime(45680)],
    ], truncated: false,
  }, ['Task', 'Category']);
  expect(rows).toEqual([
    { task: 'Start', category: 'Planning', id: 0, from: 45663, to: 45663, progress: 1 },
    { task: 'Build', category: 'Dev', id: 2, from: 45670, to: 45690, progress: .25 },
  ]);
});

it('accepts raw dates and keeps duplicate task names in the same selection', () => {
  const groups = ['Task', 'StartDate', 'EndDate'];
  const rows = schedule({ groups: groups.map(group), measures: [], rows: [['Work', 1, 2], ['Work', 3, 4]], truncated: false }, groups);
  expect(rows.map(r => [r.from, r.to, r.id, r.progress])).toEqual([[1, 2, 0, null], [3, 4, 0, null]]);
});
