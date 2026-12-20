import type { Value } from 'daxlang';
import type { Binding, Picks } from './bind.js';
import { show } from './charts.js';
import { localNumber } from './display.js';
import { fieldOf, filtersOf, lit, type Filter, type Json, type Visual } from './report.js';

interface Trend { series: Value; start: number; end: number; change: number }
type Summary = Record<string, Value>;

const numeric = (x: Value): x is number => typeof x === 'number' && Number.isFinite(x);

/** Estimate continuous growth periods in annual data. This is a local
 * piecewise linear fit, not Power BI's proprietary trend extractor. Use
 * shared endpoints and penalize unnecessary segments with the BIC. */
export function growthTrend(rows: Value[][]): Trend | undefined {
  const series = new Map<Value, [number, number][]>();
  for (const [year,name,y] of rows) {
    if (!numeric(year) || !numeric(y) || name == null) continue;
    if (!series.has(name)) series.set(name,[]);
    series.get(name)!.push([year,y]);
  }
  let best: Trend | undefined;
  for (const [name,values] of series) {
    const n = values.length;
    // Bound the work for large hierarchies. Avoid treating gaps as trends.
    if (n < 4 || n > 240) continue;
    values.sort((a,b)=>a[0]-b[0]);
    if (values.some(([x],i)=>i>0 && x!==values[i-1][0]+1)) continue;
    const sum=[0], squares=[0], product=[0];
    for (let i=0; i<n; i++) {
      const y=values[i][1]-values[0][1];
      sum.push(sum[i]+y);
      squares.push(squares[i]+y*y);
      product.push(product[i]+y*i);
    }
    const fit=(a:number,b:number)=>{
      const count=b-a+1, y=sum[b+1]-sum[a];
      const yy=squares[b+1]-squares[a]-y*y/count;
      const xy=product[b+1]-product[a]-(a+b)*y/2;
      const xx=count*(count*count-1)/12;
      const error=Math.max(0,yy-xy*xy/xx);
      return { error, growth:xy>0 && yy>0 && error<=yy*0.1 };
    };
    const gap=Math.max(2,Math.round(Math.sqrt(n))-1);
    let score=Infinity, breaks:number[]=[];
    const consider=(sse:number,points:number[])=>{
      const bic=n*Math.log(Math.max(sse/n,Number.EPSILON))+(2+3*points.length)*Math.log(n);
      if (bic<score) { score=bic; breaks=points; }
    };
    consider(fit(0,n-1).error,[]);
    for (let a=gap;a<n-gap;a++) {
      const first=fit(0,a).error;
      consider(first+fit(a,n-1).error,[a]);
      for (let b=a+gap;b<n-gap;b++) consider(first+fit(a,b).error+fit(b,n-1).error,[a,b]);
    }
    let start=0;
    for (const end of [...breaks,n-1]) {
      const change=values[end][1]-values[start][1];
      if (change>0 && fit(start,end).growth && (!best || end-start>best.end-best.start)) {
        best={series:name,start:values[start][0],end:values[end][0],change};
      }
      start=end;
    }
  }
  return best;
}

/** Summary output roles correspond to the identifiers in the PBIX
 * narrative's author-supplied conditional text runs. */
export function narrativeSummary(algorithm:string, rows:Value[][], initial:number): Summary | undefined {
  const result = (offset:number, values:Summary) => ({ TemplateIdColumnRole:initial+offset,...values });
  if (algorithm==='TrendSummary') {
    const t=growthTrend(rows);
    return t && result(1,{V1:t.series,V2:t.change,V4:t.start,V5:t.end});
  }
  if (algorithm==='HighPointLowPointSummary' || algorithm==='LargestCategorySummary') {
    const groups = rows.filter((r):r is [Value,number]=>r[0]!=null && numeric(r[1])).sort((a,b)=>b[1]-a[1]);
    if (groups.length < 2) return;
    const highest=groups[0], lowest=groups.at(-1)!;
    if (algorithm==='LargestCategorySummary') {
      const total=groups.reduce((sum,r)=>sum+r[1],0);
      if (total>0 && lowest[1]>=0 && highest[1]>groups[1][1]) return result(2,{V1:highest[0],V2:highest[1]/total});
    } else if (lowest[1]>0 && highest[1]>lowest[1]) {
      return result(1,{V1:highest[1],V2:highest[0],V3:lowest[1],V4:lowest[0],V5:highest[1]/lowest[1]-1});
    }
  }
  if (algorithm==='TopRightHandCornerSummary') {
    // Independent extrema include items missing a value on the other axis.
    const maximum=(col:number)=>rows.filter(r=>r[0]!=null && r[1]!=null && numeric(r[col]))
      .sort((a,b)=>Number(b[col])-Number(a[col]))[0];
    const x=maximum(2), y=maximum(3);
    if (!x || !y) return;
    return result(1+(x[0]===y[0]?0:2)+(x[1]===y[1]?0:1),{
      V1:x[0],V2:x[2],V3:y[3],V4:x[1],V5:x[0],V6:y[0],V7:x[1],V8:y[1],
    });
  }
  if (algorithm==='RegionWithMostPointsSummary') {
    const points=rows.filter((r):r is [Value,Value,number,number]=>numeric(r[2]) && numeric(r[3]));
    if (points.length<2) return;
    const x=points.reduce((a,p)=>a+p[2],0)/points.length;
    const y=points.reduce((a,p)=>a+p[3],0)/points.length;
    const counts=[0,0,0,0];
    for (const p of points) counts[p[2]<x ? p[3]<y ? 0 : 1 : p[3]<y ? 3 : 2]++;
    const max=Math.max(...counts);
    if (counts.indexOf(max)===counts.lastIndexOf(max)) return result(1+counts.indexOf(max),{V1:x,V2:y});
  }
}

const roles: Record<string, [string[],string[]]> = {
  HighPointLowPointSummary:[['PrimarySeriesColumnRole'],['PrimaryValueColumnRole']],
  LargestCategorySummary:[['PrimarySeriesColumnRole'],['PrimaryValueColumnRole']],
  TrendSummary:[['DateHierarchyRole','SeriesColumnRole'],['ValueColumnRole']],
  TopRightHandCornerSummary:[['PrimarySeriesColumnRole','SecondarySeriesColumnRole'],['PrimaryValueColumnRole','SecondaryValueColumnRole']],
  RegionWithMostPointsSummary:[['PrimarySeriesColumnRole','SecondarySeriesColumnRole'],['PrimaryValueColumnRole','SecondaryValueColumnRole']],
};

function calculate(binding:Binding, q:Json, ctx:Json, filters:Filter[], picks:Picks): Summary | undefined {
  const transform=q.Transform.at(-1), algorithm=transform?.Algorithm;
  if (!Object.hasOwn(roles,algorithm)) return;
  const params=Object.fromEntries((transform.Input?.Parameters ?? []).map((x:Json)=>[x.Name,lit(x)]));
  if (algorithm==='TrendSummary' && (params.trendType!=='Longest' || params.timeGranularity!=='Year')) return;
  const from=Object.fromEntries((q.From ?? []).map((x:Json)=>[x.Name,x.Entity]));
  const cols=q.Transform[0]?.Input?.Table?.Columns;
  if (!Array.isArray(cols)) return;
  const field=(name:string)=>fieldOf(cols.find((c:Json)=>c.Role===name)?.Expression,from);
  const [dims,metrics]=roles[algorithm];
  const groups=dims.flatMap(k=>binding.columnOf(field(k)) ?? []);
  const measures=metrics.flatMap(name=>{
    const expression=binding.expressionOf(field(name));
    return expression ? [{name,expression}] : [];
  });
  if (groups.length!==dims.length || measures.length!==metrics.length || !numeric(params.initialTemplateId)) return;
  const scoped=binding.context([...filters,...filtersOf(ctx?.filterContext)],picks);
  if (scoped.missed || scoped.after.length) return;
  const result=binding.query(groups,measures,scoped.ctx,{max:5000,ms:5000});
  if (result.truncated || result.errors.some(Boolean)) return;
  return narrativeSummary(algorithm,result.rows,params.initialTemplateId);
}

export function narrativeValues(v:Visual,binding:Binding,filters:Filter[],picks:Picks,language:string): Map<string,string> {
  const results=new Map<string,string>(), cache=new Map<string,Summary|undefined>();
  for (const item of v.objects?.values ?? []) {
    const input=item?.properties?.expr;
    if (input?.propertyDefinitionKind!=='ExprContext') continue;
    const column=input.value?.expr?.Aggregation?.Expression?.Column;
    const q=column?.Expression?.Subquery?.Query;
    if (!Array.isArray(q?.Transform) || !q.Transform.length) continue;
    const key=JSON.stringify([q,input.context]);
    if (!cache.has(key)) cache.set(key,calculate(binding,q,input.context,filters,picks));
    const result=cache.get(key), id=item.selector?.id;
    if (!result || typeof id!=='string' || !Object.hasOwn(result,column.Property)) continue;
    const value=result[column.Property], format=lit(item.properties.formatString);
    const formatted=column.Property==='TemplateIdColumnRole' || format==='yyyy' || typeof value!=='number'
      ? String(value ?? '') : typeof format==='string' ? localNumber(show(value,format),language)
      : new Intl.NumberFormat(language,{maximumFractionDigits:2}).format(value);
    results.set(id,formatted);
  }
  return results;
}
