import { DateTime, type Value } from 'daxlang';
import { expect, it } from 'vitest';
import { Binding } from '../src/bind.js';
import type { PbixModel } from '../src/model.js';

function sample(auto = true) {
  const days = [DateTime.of(2021,5,1),DateTime.of(2021,6,1),DateTime.of(2021,7,1)];
  const column = (name:string,type:string,dict:Value[],codes=dict.map((_,i)=>i)) => ({
    name,type,data:()=>({dict,codes:Int32Array.from(codes)}),
  });
  const rel = (fromTable:string,toTable:string)=>({fromTable,fromColumn:'Date',toTable,toColumn:'Date',active:true,fromMany:true,toMany:false,both:false});
  const b = new Binding({
    tables: [
      { name:'LocalDateTable_auto',auto,rows:3,columns:[column('Date','dateTime',days),column('Month','string',['May','June','July'])] },
      { name:'Calendar',rows:3,columns:[column('Date','dateTime',days)] },
      { name:'Sales',rows:6,columns:[
        column('Date','dateTime',days,[0,0,1,1,2,2]),
        column('Owner','string',['Alice','Bob'],[0,1,0,1,0,1]),
        column('Amount','int',[10,15,20,25,30,35]),
      ] },
    ], hierarchies:[], relationships:[rel('Calendar','LocalDateTable_auto'),rel('Sales','Calendar')],
    measures:[{table:'Sales',name:'Sales Total',expression:'SUM(Sales[Amount])'},
      {table:'Sales',name:'Prior',expression:"CALCULATE([Sales Total],PREVIOUSMONTH('Calendar'[Date]))"},
      {table:'Sales',name:'Owner constrained',expression:'CALCULATE([Sales Total], ALL(Calendar[Date].[Month]), FILTER(Sales, Sales[Owner] = "Alice"))'},
      {table:'Sales',name:'All months',expression:"CALCULATE([Sales Total],ALL('Calendar'[Date].[Month]))"}],
  } as unknown as PbixModel);
  return b;
}

const june = {table:'LocalDateTable_auto',column:'Month',values:['June']};
const previous = "CALCULATE([Sales Total],PREVIOUSMONTH('Calendar'[Date]))";

it('shifts the selected automatic hierarchy without clearing other slicers', () => {
  const b=sample();
  const ctx=b.engine.context([june,{table:'Sales',column:'Owner',values:['Alice']}]);
  expect(b.scalar('[Sales Total]',ctx)).toBe(20);
  expect(b.scalar(previous,ctx)).toBe(10);
  expect(b.scalar("CALCULATE([Sales Total],NEXTMONTH('Calendar'[Date]))",ctx)).toBe(30);
  expect(b.scalar("CALCULATE([Sales Total],DATEADD('Calendar'[Date],-1,MONTH))",ctx)).toBe(10);
  expect(b.scalar("CALCULATE([Sales Total],KEEPFILTERS(PREVIOUSMONTH('Calendar'[Date])))",ctx)).toBeNull();
  expect(b.scalar('[Sales Total]',ctx)).toBe(20);
});

it('preserves explicit filters, role restrictions and ordinary lookup tables', () => {
  const b=sample();
  const ctx=b.engine.context([june]);
  expect(b.scalar(previous,ctx)).toBe(25);
  expect(b.scalar("CALCULATE([Sales Total],PREVIOUSMONTH('Calendar'[Date]),'LocalDateTable_auto'[Month]=\"June\")",ctx)).toBeNull();
  b.viewAs([{table:'Sales',expression:'Sales[Owner]="Bob"'}]);
  expect(b.scalar(previous,b.engine.context([june]))).toBe(15);
  b.viewAs([{table:'LocalDateTable_auto',expression:"'LocalDateTable_auto'[Month]=\"June\""}]);
  expect(b.scalar(previous,b.engine.context([june]))).toBeNull();
  const other=sample(false);
  expect(other.scalar(previous,other.engine.context([june]))).toBeNull();
});

it('enumerates previous-period points without widening the current series or other slicers', () => {
  const b=sample();
  const ctx=b.engine.context([june,{table:'Sales',column:'Owner',values:['Alice']}]);
  const make=(table:string,labels:string[])=>({
    type:'lineChart',roles:{
      Category:[{field:{kind:'column',table,name:'Date'},label:'Date',ref:'Date'}],
      Y:labels.map(name=>({field:{kind:'measure',table:'Sales',name},label:name,ref:name})),
    }
  } as unknown as import('../src/report.js').Visual);
  const both=b.data(make('Sales',['Sales Total','Prior']),['Category'],['Y'],ctx,[]);
  expect(both.rows.map(r=>[String(r[0]),...r.slice(1)]).sort()).toEqual([
    ['2021-05-01',null,10],['2021-06-01',20,null],
  ]);
  const full=b.data(make('Calendar',['All months']),['Category'],['Y'],ctx,[]);
  expect(full.rows.map(r=>r[1]).sort()).toEqual([10,20,30]);
  const mixed=b.data(make('Calendar',['Sales Total','All months']),['Category'],['Y'],ctx,[]);
  expect(mixed.rows.map(r=>[String(r[0]),...r.slice(1)]).sort()).toEqual([
    ['2021-05-01',null,10],['2021-06-01',20,20],['2021-07-01',null,30]
  ]);
  const restricted=b.data(make('Calendar',['Owner constrained']),['Category'],['Y'],b.engine.context([june]),[]);
  expect(restricted.rows.map(r=>r[1])).toEqual([20]);
  const legend=make('Sales',['Sales Total','Prior']);
  legend.roles.Series=[{ref:'Owner',label:'Owner',field:{kind:'column',table:'Sales',name:'Owner'}}];
  const split=b.data(legend,['Category','Series'],['Y'],ctx,[]);
  expect(split.rows.map(r=>[String(r[0]),...r.slice(1)]).sort()).toEqual([
    ['2021-05-01','Alice',null,10],['2021-06-01','Alice',20,null],
  ]);
  expect(b.scalar('[Sales Total]',ctx)).toBe(20);
});
