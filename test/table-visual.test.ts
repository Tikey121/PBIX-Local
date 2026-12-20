import { Ctx } from 'daxlang';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { Binding } from '../src/bind.js';
import { readPbix } from '../src/file.js';
import { savedExpansion } from '../src/formatVisual.js';
import { readReport, type Projection, type Visual } from '../src/report.js';
import { dataBar, matrixColumnLayout, savedColumnWidth, tableLayout, tableNumber } from '../src/tableVisual.js';

const col = (name: string): Projection => ({ ref:'T.'+name, label:name, field:{kind:'column',table:'T',name} });
const calc = (name:string,expression:string):Projection => ({ ref:name, label:name, field:{kind:'calc',name,expression} });
const amount: Projection = { ref:'T.Unit total',label:'Units',field:{kind:'measure',name:'Units',table:'T'} };
const lit = (Value:string) => ({expr:{Literal:{Value}}});
const visual = (change: Partial<Visual> = {}):Visual => ({
  id:'grid', type:'pivotTable', x:0, y:0, w:600, h:340, z:0, hidden:false, sort:[], filters:[], objects:{}, container:{},
  roles:{Rows:[col('Year'),col('Month')],Values:[amount]}, ...change
});

function testBinding() {
  const model = { tables:[{
    name:'T',
    columns:['Year','Month','Rank','Count'].map(name=>({
      name,dataType:name==='Month'?'string':'int64',sourceColumn:'['+name+']',type:'calculatedTableColumn',
      sortByColumn:name==='Month'?'Rank':undefined
    })),
    partitions:[{source:{type:'calculated',expression:
      'DATATABLE("Year",INTEGER,"Month",STRING,"Rank",INTEGER,"Count",INTEGER,{{2026,"April",4,9},{2025,"May",5,7},{2026,"March",3,3},{2025,"June",6,9}})'}}],
    measures:[{name:'Units',expression:'SUM(T[Count])'}]
  }] };
  const project = zipSync({
    'P.SemanticModel/model.bim':strToU8(JSON.stringify({model})),
    'P.Report/report.json':strToU8('{"sections":[]}')
  });
  return new Binding(readPbix(project).model!);
}

describe('table ordering and visual calculations',()=>{
  it('orders before limiting the worker response and matches full Excel order on ties, filters and sort-by columns',()=>{
    const b=testBinding(), year=col('Year'),month=col('Month');
    const v=visual({type:'tableEx',roles:{Values:[year,month,amount]},sort:[{field:amount.field,desc:true}]});
    const ctx=new Ctx();
    const full=b.data(v,['Values'],['Values'],ctx,[]);
    b.sortTable(v,full);
    expect(full.rows.map(r=>r.slice(0,3))).toEqual([[2025,'June',9],[2026,'April',9],[2025,'May',7],[2026,'March',3]]);
    const preview=b.data(v,['Values'],['Values'],ctx,[],{tablePreview:2});
    expect(preview.rows).toEqual(full.rows.slice(0,2));
    expect(preview.truncated).toBe(true);
    expect(preview.ranges?.[2]).toEqual({min:3,max:9});
    const filtered=b.engine.context([{table:'T',column:'Year',values:[2026]}],ctx);
    const saved={...v,sort:[{field:month.field,desc:false}]};
    expect(b.data(saved,['Values'],['Values'],filtered,[],{tablePreview:1}).rows[0]?.[1]).toBe('March');
  });
  it('sorts BLANK and reversed group keys consistently with the model',()=>{
    const b=testBinding(), month=col('Month');
    const v=visual({sort:[{field:month.field,desc:false}]});
    const d=b.data(v,['Rows'],['Values'],new Ctx(),[]);
    d.rows.push([2026,null,2]);
    b.sortTable(v,d);
    expect(d.rows.map(r=>r[1])).toEqual([null,'March','April','May','June']);
    v.sort[0].desc=true;
    b.sortTable(v,d);
    expect(d.rows.map(r=>r[1])).toEqual(['June','May','April','March',null]);
  });
  it('runs PREVIOUS and MOVINGAVERAGE across branches but divides each row by its own parent',()=>{
    const b=testBinding(), v=visual();
    v.roles.Values.push(calc('Delta','[Unit total]-PREVIOUS([Unit total])'),calc('Mean','MOVINGAVERAGE([Unit total],2)'),
      calc('Running','RUNNINGSUM([Unit total])'),calc('Share','DIVIDE([Unit total],COLLAPSE([Unit total],ROWS))'),
      calc('Children','EXPAND(AVERAGE([Unit total]),ROWS)'));
    const d=b.data(v,['Rows'],['Values'],new Ctx(),[]);
    expect(d.measures.map(m=>m.error)).toEqual(Array(6).fill(undefined));
    expect(d.rows.map(r=>r.slice(0,8))).toEqual([
      [2025,'May',7,7,7,7,7/16,7],[2025,'June',9,2,8,16,9/16,9],
      [2026,'March',3,-6,6,19,3/12,3],[2026,'April',9,6,6,28,9/12,9]
    ]);
    const total=b.data({...v,roles:{...v.roles,Rows:[],NextRow:[col('Year')]}},[],['Values'],new Ctx(),[]);
    expect(total.rows[0]?.slice(0,6)).toEqual([28,28,28,28,1,14]);
  });
});

describe('Desktop table layout',()=>{
  it('uses scope-specific widths for blank members, values and totals before plain widths',()=>{
    const widths=(value:string,selector:object)=>({properties:{value:lit(value)},selector});
    const scope=(Value:string)=>({scopeId:{Comparison:{ComparisonKind:0,Right:{Literal:{Value}}}}});
    const v=visual({roles:{Columns:[col('Month')],Values:[amount]},objects:{columnWidth:[
      widths('121D',{metadata:amount.ref}),widths('4D',{metadata:amount.ref,data:[scope('null')]}),
      widths('73D',{data:[scope("'March'")]}),widths('97D',{metadata:amount.ref,data:[{total:[{}]}]})
    ]}});
    const c={field:amount,label:amount.label};
    expect(savedColumnWidth(v,{...c,member:null})).toBe(4);
    expect(savedColumnWidth(v,{...c,member:'March'})).toBe(73);
    expect(savedColumnWidth(v,{...c,member:'April'})).toBe(121);
    expect(savedColumnWidth(v,{...c,total:true})).toBe(97);
  });
  it('restores legacy expanded levels and honors explicit collapsed and subtotal settings',()=>{
    const v=visual({objects:{subTotals:[{properties:{rowSubtotals:lit('false')}}]}});
    v.roles.Rows.forEach(p=>{p.active=true});
    expect(savedExpansion(v,[2025])).toBe(true);
    expect(tableLayout(v).totalRow).toBe(false);
    v.expansion=[{roles:['Rows'],levels:[{isCollapsed:true}],root:{}}];
    expect(savedExpansion(v,[2025])).toBe(false);
    v.objects.general=[{properties:{layout:lit("'Tabular'")}}];
    expect(tableLayout(v).stepped).toBe(false);
  });
  it('expands one column member and retains its sibling, filtered child order and subtotal',()=>{
    const b=testBinding(), v=visual({roles:{Columns:[col('Year')],Values:[amount]}});
    const base=b.data(v,['Columns'],['Values'],new Ctx(),[]);
    const details=b.data({...v,roles:{...v.roles,Columns:[col('Year'),col('Month')]}},['Columns'],['Values'],new Ctx(),[]);
    const plan=matrixColumnLayout({...base,details},[2025,2026],member=>member===2025,'Total',true,b.sorter(details.groups[1].ref));
    expect(plan.groups.map(x=>x.count)).toEqual([3,1]);
    expect(plan.slots.map(x=>x.label)).toEqual(['2025 / May','2025 / June','2025','2026']);
    expect(plan.slots[2].subtotal).toBe(true);
    expect(plan.truncated).toBe(false);
  });
  it('preserves the report caption when an old projected field has no explicit display name',()=>{
    const sv={visualType:'tableEx',prototypeQuery:{Select:[{Name:'n',Aggregation:{Function:1,Expression:{Column:{Expression:{SourceRef:{Entity:'T'}},Property:'Price'}}}}]},projections:{Values:[{queryRef:'n'}]}};
    const layout={sections:[{name:'test',visualContainers:[{config:{name:'T',singleVisual:sv},dataTransforms:{selects:[{queryName:'n',displayName:'Unit price'}]}}]}]};
    const r=readReport(new Map([['Report/Layout',strToU8(JSON.stringify(layout))]]));
    expect(r?.pages[0].visuals[0].roles.Values[0].label).toBe('Unit price');
  });
  it('respects precision, localization and shared positive/negative bar axes',()=>{
    expect(tableNumber(0.356,'0.00%',{labelPrecision:lit('0L')},'ru')).toBe('36%');
    expect(tableNumber(10502.1,'#,0.00',{},'ru')).toBe('10\u00a0502,10');
    expect(dataBar(-5,{min:-10,max:30},false,'red','black')).toContain('red 12.5% 25%');
    expect(dataBar(15,{min:-10,max:30},true,'blue','black')).toContain('blue 25% 62.5%');
  });
});
