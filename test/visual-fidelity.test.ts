import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { Binding } from '../src/bind.js';
import { readPbix } from '../src/file.js';
import { calendarMode } from '../src/fill.js';
import { show } from '../src/charts.js';
import { savedExpansion } from '../src/formatVisual.js';
import type { Visual } from '../src/report.js';

function model(tables: object[], relationships: object[] = []) {
  return readPbix(zipSync({
    'Sample.SemanticModel/model.bim': strToU8(JSON.stringify({model:{tables,relationships}})),
    'Sample.Report/report.json': strToU8('{"sections":[]}'),
  })).model!;
}

describe('report fidelity', () => {
  it('prefers the named built-in theme over base styles and a map resource', () => {
    const report = readPbix(zipSync({
      'Report/Layout': strToU8(JSON.stringify({ config: { themeCollection: { customTheme:{name:'Title'} } },
        sections:[{name:'Page', config:{objects:{background:[{properties:{
          color:{solid:{color:{expr:{ThemeDataColor:{ColorId:2,Percent:0}}}}},
          image:{image:{url:{expr:{ResourcePackageItem:{ItemName:'back.png'}}}, scaling:{expr:{Literal:{Value:"'Fit'"}}}}},
        }}]}}}] })),
      'Report/StaticResources/SharedResources/BaseThemes/Base.json':strToU8('{"dataColors":["#994433"]}'),
      'Report/StaticResources/RegisteredResources/map.topo.json':strToU8('{}'),
      'Report/StaticResources/SharedResources/BuiltInThemes/Title.json':strToU8('{"dataColors":["#DF9933"]}'),
    })).report!;
    expect(report.theme).toEqual(['#DF9933']);
    expect(report.pages[0].background).toBe('#DF9933');
    expect(report.pages[0].backdrop).toEqual({name:'back.png',sizing:'fit',opacity:1});
  });

  it('retains blank foreign keys in an expanded fact filter through a 1:1 lookup', () => {
    const table = (name: string, body: string) => ({
      name, columns: [{ name:'Id', dataType:'int64', type:'calculatedTableColumn', sourceColumn:'[Id]' }],
      partitions: [{source:{type:'calculated',expression:'DATATABLE("Id", INTEGER, {'+body+'})'}}],
    });
    const m = model([table('Facts','{BLANK()},{1},{2},{BLANK()}'),table('Codes','{1},{2}'),table('Names','{1},{2}')], [
      {fromTable:'Facts',fromColumn:'Id',toTable:'Codes',toColumn:'Id'},
      {fromTable:'Codes',fromColumn:'Id',toTable:'Names',toColumn:'Id',fromCardinality:'one',toCardinality:'one',crossFilteringBehavior:'bothDirections'},
    ]);
    const b = new Binding(m);
    expect(b.scalar('CALCULATE(COUNTROWS(Facts), FILTER(Facts, ISBLANK(Facts[Id])))')).toBe(2);
    expect(b.scalar('CALCULATE(COUNTROWS(Facts), Names[Id] = 1)')).toBe(1);
    expect(b.scalar('CALCULATE(COUNTROWS(Facts), ISBLANK(Names[Id]))')).toBe(2);
    expect(b.scalar('COUNTROWS(Facts)')).toBe(4);
  });

  it('refreshes TODAY only when all date keys still align and keeps a snapshot option', () => {
    const m = model([{
      name:'Days',partitions:[{source:{type:'calculated',expression:'ADDCOLUMNS(CALENDAR(DATE(2020,1,1),DATE(2020,1,3)), "Offset", 99)'}}],
    }]);
    const t=m.tables[0];
    const col=t.columns.find(c=>c.name==='Offset')!;
    t.expression='ADDCOLUMNS(CALENDAR(DATE(2020,1,1),DATE(2020,1,3)), "Offset", DATEDIFF(TODAY(),[Date],MONTH))';
    expect(calendarMode(m,true)).toBe('stored');
    expect(col.data().dict).toEqual([99]);
    expect(calendarMode(m,false)).toBe('current');
    const updated=col.data();
    expect(updated.dict[0]).toBeTypeOf('number');
    expect(updated.dict[0]).not.toBe(99);
    t.expression=t.expression.replaceAll('2020','2018');
    expect(calendarMode(m,false)).toBe('unavailable');
    expect(col.data()).toBe(updated);
  });

  it('handles optional decimal places on million-scale currency', () => {
    const format = '\\$#,0.###############;(\\$#,0.###############);\\$#,0.###############';
    expect(show(9927599,format)).toBe('$9,927,599');
    expect(show(856382.63,format)).toBe('$856,382.63');
    expect(show(6579805.46153846,format)).toBe('$6,579,805.4615');
    expect(show(-1234567,format)).toBe('($1,234,567)');
    expect(show(12.3,'0.00')).toBe('12.30');
  });

  it('applies the saved matrix level and its toggled exceptions', () => {
    const rows = {roles:['Rows'],levels:[{isCollapsed:false}],root:{ children:[{
      isToggled:true, identityValues:[{Literal:{Value:"'East'"}}],
    }]}};
    const v={expansion:[rows]} as unknown as Visual;
    expect(savedExpansion(v,['North'])).toBe(true);
    expect(savedExpansion(v,['East'])).toBe(false);
    rows.levels[0].isCollapsed=true;
    expect(savedExpansion(v,['North'])).toBe(false);
    expect(savedExpansion(v,['East'])).toBe(true);
  });
});
