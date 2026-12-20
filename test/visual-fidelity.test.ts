import { describe,expect,it } from 'vitest';
import { Ctx } from 'daxlang';
import { Binding } from '../src/bind.js';
import { callout } from '../src/display.js';
import { groupedInfluence } from '../src/influencers.js';
import { gaugeRange } from '../src/indicators.js';
import { mapGradient,mapKeys,mapSource } from '../src/shapeMap.js';
import { gradientColor } from '../src/rules.js';
import { numberTest } from '../src/slicerVisual.js';
import { treeMetrics,treePositions } from '../src/decomposition.js';
import { titleParts } from '../src/visualHeading.js';
import type { Visual,Report } from '../src/report.js';
import type { PbixModel } from '../src/model.js';

const prop=(Value:string)=>({expr:{Literal:{Value}}});
const color=(value:string)=>prop("'"+value+"'");

describe('model-driven display units',()=>{
  it('keeps monetary units, percent precision, negative sections and language',()=>{
    expect(callout(22051952.35,'\\$#,0','ru')).toBe('$22 млн');
    expect(callout(-1235000,'\\$#,0.00;(\\$#,0.00);\\$#,0.00','en')).toBe('($1.24M)');
    expect(callout(2429971.84,'\\$#,0','ru',1000,0)).toBe('$2\u00a0430 тыс.');
    expect(callout(97.81643,'0.00%','ru')).toBe('9781,64%');
    expect(callout(0.24,'0%','ru',undefined,1)).toBe('24%');
    expect(callout(7868,'#,0','ru',undefined,1)).toBe('7\u00a0868');
    expect(callout(15000,'#,0','ru',1)).toBe('15\u00a0000');
  });
  it('uses explicit end points, including a 100-unit percentage gauge',()=>{
    expect(gaugeRange(97.81,'0.00%',0,100)).toEqual({lo:0,hi:100});
    expect(gaugeRange(.8,'0.0%')).toEqual({lo:0,hi:1});
    expect(gaugeRange(-3)).toEqual({lo:-6,hi:0});
    expect(gaugeRange(0)).toEqual({lo:0,hi:1});
  });
  it('generates titles for active hierarchy levels only',()=>{
    const field=(label:string,active?:boolean)=>({field:{kind:'column'},label,active});
    const v={type:'treemap',roles:{Group:[field('Region',true),field('State')],Values:[field('Units')]}} as unknown as Visual;
    expect(titleParts(v,true)).toEqual({main:'Units',by:'по Region'});
    v.roles.Group[1].active=true;
    expect(titleParts(v,false)).toEqual({main:'Units',by:'by Region and State'});
  });
});

it('reads map resources and applies an authored three-stop gradient',()=>{
  const v={objects:{shape:[{properties:{map:{geoJson:{content:{expr:{ResourcePackageItem:{ItemName:'Local.Topo.JSON'}}}}}}}],
    dataPoint:[{properties:{fillRule:{linearGradient3:{min:{color:color('#ff0000')},mid:{color:color('#ffff00'),value:prop('4D')},max:{color:color('#00ff00')}}}}}]}} as unknown as Visual;
  expect(mapSource(v)).toBe('local.topo');
  expect(mapKeys({type:'Feature',id:'US-WA',properties:{name:'Washington',abbreviation:'WA'},geometry:{type:'Point',coordinates:[0,0]}})).toEqual(['us-wa','washington','wa']);
  const gradient=mapGradient(v,{} as Report,[],[0,5,10])!;
  expect(gradientColor(gradient,4)).toBe('rgb(255,255,0)');
});

it('evaluates numeric slicer expressions without executing input',()=>{
  expect(numberTest('-10 – 4,5')?.(4.5)).toBe(true);
  expect(numberTest('>= 2.5')?.(2)).toBe(false);
  expect(numberTest('< -2')?.(-10)).toBe(true);
  expect(numberTest('10')?.(100)).toBe(false);
  expect(numberTest('javascript:alert(1)')).toBeUndefined();
});

it('aligns tree levels under the selected path and fits dense nodes',()=>{
  const metrics=treeMetrics({objects:{tree:[{properties:{density:color('dense'),barsPerLevel:prop('4L')}}]}} as unknown as Visual);
  expect(treePositions(319,metrics,[{rows:1,selected:0},{rows:1,selected:0},{rows:12,selected:-1}])).toEqual([164.5,164.5,92.5]);
  expect(treePositions(418,{...metrics,paged:true,step:62},[{rows:1,selected:0},{rows:5,selected:0},{rows:4,selected:-1}])).toEqual([214,121,121]);
});

it('uses one observation per grouping combination for measures',()=>{
  const rows=Array.from({length:48},(_,i)=>[i%2?'Large':'Small',i%2?120:80]);
  const result=groupedInfluence(rows,['Market'],'Orders');
  expect(result.list[0]).toMatchObject({field:'Market',value:'Large',score:40,rest:80,count:24});
  expect(result.lower?.[0].score).toBe(-40);
});

it('resolves a local extension column before the global measure with the same name',()=>{
  const b=new Binding({tables:[],relationships:[],measures:[{name:'Value2',table:'Other',expression:'99'}]} as unknown as PbixModel);
  expect(b.scalar('SUMX(ADDCOLUMNS({1,2},"Value2",[Value]+2),[Value2])',new Ctx())).toBe(7);
  expect(b.scalar('[Value2]',new Ctx())).toBe(99);
});
