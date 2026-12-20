import { DateTime, type Column, type Relationship, type Value } from 'daxlang';
import { expect, it } from 'vitest';
import { Binding } from '../src/bind.js';
import type { PbixModel } from '../src/model.js';

function column(name:string, dict:Value[], codes=dict.map((_,i)=>i)):Column {
  const type = dict[0] instanceof DateTime ? 'dateTime' : typeof dict[0] === 'string' ? 'string' : 'int';
  return {name,type,data:()=>({dict,codes:Int32Array.from(codes)})};
}
function table(name:string,...columns:Column[]) {
  return {name,columns,rows:columns[0].data().codes.length};
}
function link(fromTable:string,toTable:string,key:string,both=false,fromMany=true):Relationship {
  return {fromTable,fromColumn:key,toTable,toColumn:key,both,fromMany,toMany:false,active:true};
}
function sample(tables:ReturnType<typeof table>[],relationships:Relationship[]=[]) {
  return new Binding({tables,relationships,measures:[]} as unknown as PbixModel);
}

it('ranks every label against its own filtered population, retaining skip ties and role boundaries', () => {
  const sales = table('Sales',
    column('Item',['A','B','C','D'],[0,1,2,3,0,1,2,3]),
    column('Market',['East','West'],[0,0,0,0,1,1,1,1]),
    column('Qty',[10,5,2,20,30],[0,0,1,2,1,2,3,4]));
  const b = new Binding({
    tables:[sales], relationships:[],
    measures:[
      {table:'Sales',name:'Units',expression:'SUM(Sales[Qty])'},
      {table:'Sales',name:'Position',expression:'RANKX(ALL(Sales[Item]),[Units])'},
    ],
  } as unknown as PbixModel);
  const scores = (value:string) => {
    const context = b.engine.context([{table:'Sales',column:'Market',values:[value]}]);
    const res = b.engine.query([{table:'Sales',column:'Item'}],[{name:'rank',expression:'[Position]'}],context);
    expect(res.errors.some(Boolean)).toBe(false);
    return Object.fromEntries(res.rows);
  };
  expect(scores('East')).toEqual({A:1,B:1,C:3,D:4});
  expect(scores('West')).toEqual({A:3,B:4,C:2,D:1});
  b.viewAs([{table:'Sales',expression:'Sales[Item] <> "D"'}]);
  expect(scores('West')).toEqual({A:2,B:3,C:1});
  expect(scores('East')).toEqual({A:1,B:1,C:3});
});

it('keeps customers without returns when ALLEXCEPT retains the customer key in a row transition',()=>{
  const b=sample([
    table('Sales',column('OrderID',[1,2,3,4]),column('Customer',[1,2,3],[0,1,0,2]),column('DayID',[1,2],[0,0,1,1])),
    table('Returns',column('OrderID',[2,4])),
  ],[link('Returns','Sales','OrderID',true)]);
  const expression='CALCULATE(DISTINCTCOUNT(Sales[Customer]), FILTER(Sales, Sales[DayID] = CALCULATE(MIN(Sales[DayID]), ALLEXCEPT(Sales, Sales[Customer]))))';
  expect(b.scalar(expression)).toBe(3);
  const day=(n:number)=>b.engine.context([{table:'Sales',column:'DayID',values:[n]}]);
  expect(b.scalar(expression,day(1))).toBe(2);
  expect(b.scalar(expression,day(2))).toBe(1);
  expect(b.scalar(expression,b.engine.context([{table:'Returns',column:'OrderID',values:[2]}]))).toBe(1);
});

it('propagates unknown members past the first lookup and keeps explicit filters selective',()=>{
  const b=sample([
    table('Sales',column('DayID',[1,2,99],[0,2,2,1]),column('Region',['East','West'],[0,0,1,1])),
    table('Days',column('DayID',[1,2]),column('Period',[1,2])),
    table('Periods',column('Period',[1,2,3,4,5])),
  ],[link('Sales','Days','DayID'),link('Days','Periods','Period')]);
  const counts='SUMMARIZE(Sales,Sales[Region],"N",COUNTROWS(Sales))';
  expect(b.table(counts).rows).toEqual([['East',2],['West',2]]);
  const selected=(v:Value)=>b.engine.context([{table:'Periods',column:'Period',values:[v]}]);
  expect(b.table(counts,selected(1)).rows).toEqual([['East',1]]);
  expect(b.table(counts,selected(null)).rows).toEqual([['East',1],['West',1]]);
  b.viewAs([{table:'Days',expression:'Days[Period]=1'}]);
  expect(b.table(counts).rows).toEqual([['East',1]]);
  expect(b.table(counts,selected(null)).rows).toEqual([]);
});

it('shares a virtual blank with a bidirectional one-to-one lookup',()=>{
  const b=sample([
    table('Sales',column('Key',[1,3])),
    table('Customers',column('Key',[1,2])),
    table('Profiles',column('Key',[1,2])),
  ],[link('Sales','Customers','Key'),link('Customers','Profiles','Key',true,false)]);
  const sum='COUNTROWS(FILTER(Sales,Sales[Key]>0))';
  const selected=(v:Value)=>b.engine.context([{table:'Profiles',column:'Key',values:[v]}]);
  expect(b.scalar(sum)).toBe(2);
  expect(b.scalar(sum,selected(null))).toBe(1);
  expect(b.scalar(sum,selected(1))).toBe(1);
  expect(b.scalar(sum,selected(2))).toBeNull();
});

it('shifts all stored days of complete sparse months, without widening partial months or roles',()=>{
  const dates=[DateTime.of(2023,2,1),DateTime.of(2024,1,2),DateTime.of(2024,1,8),
    DateTime.of(2024,1,10),DateTime.of(2024,2,2),DateTime.of(2024,2,4),DateTime.of(2024,1,30)];
  const b=sample([table('Days',column('Day',dates,[0,1,2,3,4,5]),column('Visible',[0,1],[0,1,0,1,1,1]))]);
  const selection=(...values:DateTime[])=>b.engine.context([{table:'Days',column:'Day',values}]);
  const prior='DATEADD(Days[Day],-1,MONTH)';
  const feb=()=>selection(dates[4],dates[5]);
  expect(b.table(prior,feb()).rows).toEqual([[dates[1]],[dates[2]],[dates[3]]]);
  expect(b.table(prior,selection(dates[4])).rows).toEqual([[dates[1]]]);
  expect(b.table('SAMEPERIODLASTYEAR(Days[Day])',feb()).rows).toEqual([[dates[0]]]);
  expect(b.table('DATEADD(Days[Day],-2,DAY)',feb()).rows).toEqual([[dates[4]]]);
  b.viewAs([{table:'Days',expression:'Days[Visible]=1'}]);
  expect(b.table(prior,feb()).rows).toEqual([[dates[1]],[dates[3]]]);
  expect(b.table('SAMEPERIODLASTYEAR(Days[Day])',feb()).rows).toEqual([]);
});

it('preserves the outer selection in ALLSELECTED for scalar and table results',()=>{
  const b=sample([table('Sales',column('Region',['A','B','C']),column('Amount',[2,3,7]))]);
  const selection=b.engine.context([{table:'Sales',column:'Region',values:['A','C']}]);
  const total='CALCULATE(SUM(Sales[Amount]),ALLSELECTED(Sales[Region]))';
  expect(b.scalar(total,selection)).toBe(9);
  expect(b.table('ALLSELECTED(Sales[Region])',selection).rows).toEqual([['A'],['C']]);
  expect(b.query([{table:'Sales',column:'Region'}],[{name:'Total',expression:total}],selection).rows)
    .toEqual([['A',9],['C',9]]);
  expect(selection.selected).toBeUndefined();
  expect(b.scalar(total)).toBe(12);
  expect(b.scalar('CALCULATE(SUM(Sales[Amount]),ALL(Sales))',selection)).toBe(12);
});

it('rounds a declared Currency at the measure boundary independently of its display format',()=>{
  const b=new Binding({tables:[table('Sales',column('Amount',[2,3]))],relationships:[],measures:[
    {table:'Sales',name:'Price',expression:'2 / 3',currency:true},
    {table:'Sales',name:'Negative',expression:'-2 / 3',currency:true},
    {table:'Sales',name:'Formatted',expression:'2 / 3',format:'$0.00'},
    {table:'Sales',name:'Unassigned',expression:''},
  ]} as unknown as PbixModel);
  expect(b.scalar('[Price]')).toBe(0.6667);
  expect(b.scalar('[Negative]')).toBe(-0.6667);
  expect(b.scalar('[Price] * 3')).toBeCloseTo(2.0001,12);
  expect(b.scalar('[Formatted]')).toBe(2/3);
  expect(b.scalar('[Unassigned]')).toBeNull();
  expect(()=>b.scalar('[Never defined]')).toThrow();
});

it('uses the model culture and explicit locale for FORMAT, including minutes and literal digits',()=>{
  const b=new Binding({culture:'es-AR',tables:[],relationships:[],measures:[]} as unknown as PbixModel);
  expect(b.scalar('FORMAT(1.072,"0.0%")')).toBe('107,2%');
  expect(b.scalar('FORMAT(1050.2,"#,##0.00")')).toBe('1.050,20');
  expect(b.scalar('FORMAT(1050.2,"#,##0.00","en-US")')).toBe('1,050.20');
  expect(b.scalar('FORMAT(10.34,"#,##0.1","en-GB")')).toBe('10.1');
  expect(b.scalar('FORMAT(DATE(2024,11,20)+TIME(15,6,0),"MMM DD, YYYY HH:MM AM/PM")')).toBe('Nov 20, 2024 03:06 PM');
  expect(b.scalar('UPPER(BLANK())')).toBeNull();
  expect(b.scalar('LOWER("ABC")')).toBe('abc');
});

it('reuses only invariant iterator aggregates and respects filters, row expressions and security roles',()=>{
  const b=sample([table('Events',column('Rank',[1,2,3],[0,1,2,1]),column('Peak',[1,2],[0,0,1,1]),
    column('Score',[3,4,5,6]),column('Name',['A','B'],[0,0,1,1]))]);
  const expr='CALCULATE(MIN(Events[Score]),Events[Rank]=Events[Peak])';
  const selected=(v:string)=>b.engine.context([{table:'Events',column:'Name',values:[v]}]);
  expect(b.scalar(expr)).toBe(3);
  expect(b.scalar(expr,selected('B'))).toBe(6);
  expect(b.scalar('COUNTROWS(FILTER(Events,Events[Score]=MAX(Events[Score])))')).toBe(1);
  expect(b.scalar('SUMX(Events,SELECTEDVALUE(Events[Name],Events[Score]))')).toBe(18);
  expect(b.scalar('SUMX(Events,CALCULATE(MIN(Events[Score])))')).toBe(18);
  b.viewAs([{table:'Events',expression:'Events[Name]="B"'}]);
  expect(b.scalar(expr)).toBe(6);
  expect(b.scalar(expr,selected('A'))).toBeNull();
  b.viewAs();
  expect(b.scalar(expr)).toBe(3);
});

it('keeps tied TOPN values in dictionary order unless a further order is specified',()=>{
  const b=sample([table('Sales',column('Item',['C','B','A'],[2,0,1]),column('Score',[2,3],[1,0,1]))]);
  const ranked='TOPN(1,VALUES(Sales[Item]),CALCULATE(SUM(Sales[Score])),DESC)';
  expect(b.scalar('CONCATENATEX('+ranked+',Sales[Item],",")')).toBe('B,A');
  expect(b.scalar('CONCATENATEX('+ranked+',Sales[Item],",",Sales[Item],ASC)')).toBe('A,B');
  expect(b.table('TOPN(1,VALUES(Sales[Item]),CALCULATE(SUM(Sales[Score])),DESC,Sales[Item],DESC)').rows).toEqual([['B']]);
  expect(b.table('TOPN(1,VALUES(Sales[Item]),CALCULATE(SUM(Sales[Score])),ASC)').rows).toEqual([['C']]);
});

it('distinguishes a selected text value from the numeric fallback in a strict variant comparison',()=>{
  const b=sample([table('States',column('State',['North','0']))]);
  const selected=(v:string)=>b.engine.context([{table:'States',column:'State',values:[v]}]);
  const variant='SELECTEDVALUE(States[State],0)';
  expect(b.scalar(variant+'==0')).toBe(true);
  expect(b.scalar(variant+'==0',selected('North'))).toBe(false);
  expect(b.scalar('0=='+variant,selected('0'))).toBe(false);
  expect(b.scalar(variant+'=="north"',selected('North'))).toBe(true);
  expect(()=>b.scalar('CALCULATE(COUNTROWS(States),States[State]=0)')).toThrow();
});

it('rejects oversized CONTAINSSTRING input without limiting ordinary strings',()=>{
  const b=sample([table('Items',column('Text',['a'.repeat(2**21-1)]))]);
  expect(b.scalar('CONTAINSSTRING(SELECTEDVALUE(Items[Text]),"z")')).toBe(false);
  expect(()=>b.scalar('CONTAINSSTRING(SELECTEDVALUE(Items[Text]) & "a","z")')).toThrow(/2097151/);
  expect(b.scalar('LEN(SELECTEDVALUE(Items[Text]) & "a")')).toBe(2**21);
  expect(b.scalar('CONTAINSSTRING("Apple","a?pl*")')).toBe(true);
});
