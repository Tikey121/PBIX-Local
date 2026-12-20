import { Ctx, Engine } from 'daxlang';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { Binding } from '../src/bind.js';
import { readPbix } from '../src/file.js';
import { readReport, type Filter, type Projection, type Visual } from '../src/report.js';
import { tableField, tableProjection } from '../src/tableVisual.js';
import { tableXlsx } from '../src/xlsx.js';
import { EN } from '../src/strings.js';

function binding() {
  const model = {tables:[{
    name:'T',
    columns:['Year','Name','Region','Amount'].map(name=>({name,sourceColumn:'['+name+']',type:'calculatedTableColumn',
      dataType:['Name','Region'].includes(name)?'string':'int64'})),
    partitions:[{source:{type:'calculated',expression:
      'DATATABLE("Year",INTEGER,"Name",STRING,"Region",STRING,"Amount",INTEGER,{{2026,"A","West",5},{2026,"A","East",22},{2027,"B","West",7},{2027,"C","West",7},{2027,"A","East",10},{0,"D","South",6},{BLANK(),"E","South",1}})'}}],
    measures:[{name:'Sales',expression:'SUM(T[Amount])'}]
  }]};
  const data=zipSync({'P.SemanticModel/model.bim':strToU8(JSON.stringify({model})),'P.Report/report.json':strToU8('{"sections":[]}')});
  return new Binding(readPbix(data).model!);
}
const col=(name:string):Projection=>({label:name,ref:'T.'+name,field:{kind:'column',name,table:'T'}});
const sales:Projection={label:'Sales',ref:'T.Sales',field:{kind:'measure',name:'Sales',table:'T'}};

describe('model-backed table exports',()=>{
  it('ranks within the selected subset even if TopN is serialized before a categorical filter',()=>{
    const b=binding();
    const condition=(Property:string)=>({Column:{Expression:{SourceRef:{Source:'t'}},Property}});
    const top:Filter={field:col('Name').field,type:'TopN',from:{t:'T'},sub:{by:sales.field,desc:true,n:1},
      where:[{Condition:{In:{Expressions:[condition('Name')],Table:{SourceRef:{Source:'sub'}}}}}]};
    const region:Filter={field:col('Region').field,type:'Categorical',from:{t:'T'},
      where:[{Condition:{In:{Expressions:[condition('Region')],Values:[[{Literal:{Value:"'West'"}}]]}}}]};
    for (const f of [[top,region],[region,top]]) {
      const {ctx,missed}=b.context(f,new Map());
      expect(missed).toBe(0);
      expect(b.query([{table:'T',column:'Name'}],[],ctx).rows).toEqual([['B'],['C']]);
    }
  });

  it('orders full and preview tables in the model, keeping the preview limit independent',()=>{
    const b=binding(),name=col('Name');
    const v={type:'tableEx',roles:{Values:[name,sales]},sort:[{field:name.field,desc:true}]} as unknown as Visual;
    const full=b.data(v,['Values'],['Values'],new Ctx(),[],{tableOrder:true});
    const head=b.data(v,['Values'],['Values'],new Ctx(),[],{tablePreview:2});
    expect(full.rows.map(r=>r[0])).toEqual(['E','D','C','B','A']);
    expect(full.rows.slice(0,2)).toEqual(head.rows);
    expect(full.truncated).toBe(false);
    expect(head.truncated).toBe(true);
  });

  it('retains SUM filter semantics for BLANK, zero, other keys, alternate results and ungrouped totals',()=>{
    const b=binding(), reference=new Engine(b.model);
    const measures=['T[Year]=SELECTEDVALUE(T[Year])','T[Year]=SELECTEDVALUE(T[Year],2026)',
      'T[Year]=SELECTEDVALUE(T[Amount])','T[Year]=SELECTEDVALUE(T[Year]),T[Name]=SELECTEDVALUE(T[Name])',
      'T[Name]=SELECTEDVALUE(T[Name]),REMOVEFILTERS(T[Year])'].map((test,i)=>({name:'M'+i,expression:'CALCULATE(SUM(T[Amount]),'+test+')'}));
    for (const columns of [[],['Year'],['Year','Name']]) {
      const group=columns.map(column=>({table:'T',column}));
      const expected=reference.query(group,measures,new Ctx());
      expect(expected.errors.every(x=>!x)).toBe(true);
      expect(b.query(group,measures,new Ctx()).rows).toEqual(expected.rows);
    }
  });

  it('uses query references to keep two date hierarchies together in Excel',async()=>{
    const b=binding(), fields=[col('Year'),col('Name'),col('Region'),col('Amount')];
    fields.forEach((x,i)=>{x.label=i%2?'Month':'Year'});
    const projection=tableProjection(fields,b);
    const labels=fields.map(x=>x.label);
    const wb=new ExcelJS.Workbook();
    const blob=await tableXlsx({
      data:{groups:fields.map((p,i)=>({label:p.label,ref:{table:'T',column:String(i)}})),measures:[],extra:{},rows:[[2024,1,2025,6]],truncated:false},
      order:labels,positions:projection.positions,refOf:(_,i)=>projection.refs[i],formatOf:()=>undefined,strings:EN,
      metadata:{source:'P',page:'A',visual:'Dates',filters:[],picks:[],truncated:false}
    });
    await wb.xlsx.load(await blob.arrayBuffer());
    const sheet=wb.worksheets[0];
    expect(sheet.getRow(1).values).toEqual([undefined,...labels]);
    expect(sheet.getRow(2).values).toEqual([undefined,2024,1,2025,6]);
  });

  it('keeps the author caption even when it is identical to the underlying column name',()=>{
    const field:Projection = {ref:'Min(T.Name)',field:{kind:'agg',fn:3,table:'T',name:'Name'},label:'Name'};
    expect(tableField(field,binding(),'ru').label).toBe('Первые Name');
    expect(tableField({...field,explicitLabel:true},binding(),'ru').label).toBe('Name');
  });

  it('reads the explicit legacy format before the cached format without changing a second projection',()=>{
    const sv={visualType:'tableEx',columnProperties:{s:{formatString:'0.0%'}},projections:{Values:[{queryRef:'s'},{queryRef:'t'}]}};
    const dataTransforms={selects:[{queryName:'s',format:'0.00',displayName:'Value'},{queryName:'t',format:'$#,0.00',displayName:'Value'}]};
    const layout={sections:[{name:'P',visualContainers:[{config:{name:'X',singleVisual:sv},dataTransforms:JSON.stringify(dataTransforms)}]}]};
    const report=readReport(new Map([['Report/Layout',strToU8(JSON.stringify(layout))]]));
    expect(report?.pages[0].visuals[0].roles.Values.map(p=>p.format)).toEqual(['0.0%','$#,0.00']);
  });
});
