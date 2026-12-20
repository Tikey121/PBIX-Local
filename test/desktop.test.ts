import { expect, it } from 'vitest';
import { strToU8 } from 'fflate';
import { readReport } from '../src/report.js';
import { localNumber } from '../src/display.js';

it('uses group visibility in both saved layouts and bookmarks', () => {
  const group = (isHidden: boolean) => ({ singleVisualGroup:{ displayName:'Layer', isHidden } });
  const mark = (name:string, hidden:boolean) => ({
    name, explorationState:{ sections:{ main:{ visualContainers:{ layer:group(hidden) } } } }
  });
  const layout = {
    config:{bookmarks:[mark('Reveal', false),mark('Hide', true)]},
    sections:[{name:'main',displayName:'Main',visualContainers:[
      { config:{name:'layer',...group(true)} },
      { config:{name:'nested',parentGroupName:'layer',...group(false)} },
      { config:{name:'child',parentGroupName:'nested',singleVisual:{visualType:'card'}} },
    ]}]
  };
  const report=readReport(new Map([['Report/Layout',strToU8(JSON.stringify(layout))]]))!;
  expect(report.pages[0].visuals.map(v=>[v.id,v.hidden,v.group])).toEqual([
    ['layer',true,undefined],['nested',false,'layer'],['child',false,'nested']
  ]);
  expect(report.bookmarks.map(b=>b.display.get('main')?.get('layer'))).toEqual([true,false]);
});

it('formats numbers using the report locale without changing significant zeroes', () => {
  expect(localNumber('$1,234,567.20','ru')).toBe('$1\u00a0234\u00a0567,20');
  expect(localNumber('-3.50%','ru')).toBe('-3,50%');
  expect(localNumber('($1,235.70)','en')).toBe('($1,235.70)');
});
