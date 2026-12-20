import type { Feature, FeatureCollection } from 'geojson';
import { decodeText, lit, paintOf, type Visual, type Report, type Json } from './report.js';
import { gradientColor, gradientOf, gradientTheme } from './rules.js';
import { visualStyle } from './formatVisual.js';
import { svg } from './charts.js';
import type { Spot } from './map.js';

/** Keys in the model may be names, postal abbreviations, or geographic IDs. */
export function mapKeys(f:Feature): string[] {
  const keys=[f.id,...Object.values(f.properties??{})].flatMap(value=>
    typeof value==='string'||typeof value==='number'?[String(value).trim().toLowerCase()]:[]);
  return [...new Set(keys.filter(Boolean))];
}

const resources = new WeakMap<Uint8Array,Promise<FeatureCollection>>();
async function decode(bytes:Uint8Array): Promise<FeatureCollection> {
  const json=JSON.parse(decodeText(bytes).replace(/^\ufeff/,''));
  if(json.type==='FeatureCollection'&&Array.isArray(json.features))return json;
  if(json.type==='Feature')return {type:'FeatureCollection',features:[json]};
  if(json.type!=='Topology'||!json.objects)throw new Error('Unsupported map geometry');
  const {feature}=await import('topojson-client');
  const features:Feature[]=[];
  for(const name of Object.keys(json.objects)) {
    const part=feature(json,json.objects[name]) as unknown as FeatureCollection|Feature;
    if(part.type==='FeatureCollection')features.push(...part.features);
    else features.push(part);
  }
  return {type:'FeatureCollection',features};
}

export function mapSource(v:Visual){
  const shape=visualStyle(v,'shape'),map=shape.map?.geoJson;
  const resource=map?.content?.expr?.ResourcePackageItem?.ItemName ?? map?.content?.ResourcePackageItem?.ItemName;
  const name=resource??lit(map?.name)??map?.name;
  return typeof name==='string'?name.toLowerCase().replace(/\.json$/i,''):undefined;
}

export function mapGradient(v:Visual,report:Report,palette:string[],values:number[]) {
  const rule=v.objects?.dataPoint?.find((e:Json)=>e.properties?.fillRule)?.properties.fillRule;
  if(!values.length||!rule)return;
  const min=Math.min(...values),max=Math.max(...values);
  const property=gradientTheme({FillRule:{Input:{},FillRule:rule}},report);
  return gradientOf(property,()=>({value:min,min,max}),palette);
}

// Series may have a separate palette attached to the first category of
// each legend group. Match these compound selectors in projection order.
export function shapeSeries(v:Visual,spots:Spot[],palette:string[]) {
  const ordered=[...spots].sort((a,b)=>(a.place??'').localeCompare(b.place??'','en'));
  const groups=[...new Set(ordered.flatMap(p=>p.series?[p.series]:[]))];
  const category=v.roles.Category?.[0]?.field,series=v.roles.Series?.[0]?.field;
  const explicit=new Map<string,string>();
  if(category?.kind==='column'&&series?.kind==='column'){
    for(const item of v.objects.dataPoint??[]){
      const match=item.selector?.data?.[0]?.scopeId?.And;
      const first=match?.Left?.Comparison,other=match?.Right?.Comparison;
      if(first?.ComparisonKind!==0||other?.ComparisonKind!==0||
        first.Left?.Column?.Property!==category.name||other.Left?.Column?.Property!==series.name)continue;
      const key=String(lit(other.Right)), place=String(lit(first.Right));
      const color=paintOf(item.properties?.fill,palette);
      if(color&&ordered.some(s=>s.place===place&&s.series===key))explicit.set(key,color);
    }
  }
  const colors=new Map<string,string>();
  let next=0;
  for(const key of groups){
    const chosen=explicit.size?explicit.get(key):ordered.find(x=>x.series===key&&x.fill)?.fill;
    colors.set(key,chosen??palette[next++%palette.length]??'#118dff');
  }
  return colors;
}

export async function embeddedMap(v:Visual,report:Report,spots:Spot[],w:number,h:number,palette:string[],onPick?:(place:string)=>void) {
  const name=mapSource(v);
  const data=name && report.shapeMaps?.get(name);
  if(!data)return;
  if(!resources.has(data))resources.set(data,decode(data));
  const [fc,d3]=await Promise.all([resources.get(data)!,import('d3-geo')]);
  const type=lit(visualStyle(v,'shape').projectionEnum);
  const usa=/^usa\.states/.test(name);
  const projection=type==='albersUsa'&&usa?d3.geoAlbersUsa():
    type==='equirectangular'?d3.geoEquirectangular():
    type==='orthographic'?d3.geoOrthographic():d3.geoMercator();
  const defaults=visualStyle(v,'defaultColors');
  const line=paintOf(defaults.borderColor,palette)??(/^Fluent/i.test(report.baseTheme??'')?'#616161':/^CY1[678]/i.test(report.baseTheme??'')?'#888888':'#605e5c');
  const stroke=Number(lit(defaults.borderThickness)??1)/2;
  const empty=paintOf(defaults.defaultColor,palette)??'#c8c6c4';
  const drawAll=lit(defaults.defaultShow)!==false;
  const colors=shapeSeries(v,spots,palette);
  const legend=colors.size>1&&lit(visualStyle(v,'legend').show)!==false;
  const height=Math.max(1,h-(legend?28:0));
  const root=svg('svg',{viewBox:`0 0 ${w} ${h}`,width:w,height:h,role:'img',class:'pv-svg pv-map pv-shape-map'});
  const entries=new Map(spots.filter(s=>s.place).map(s=>[s.place!.trim().toLowerCase(),s]));
  const gradient=mapGradient(v,report,palette,spots.flatMap(s=>s.color==null?[]:[s.color]));
  projection.fitExtent([[.05*w,.05*height],[.95*w,.95*height]],fc);
  const path=d3.geoPath(projection);
  for(const f of fc.features){
    const spot=mapKeys(f).map(k=>entries.get(k)).find(Boolean);
    if(!spot&&!drawAll)continue;
    const d=path(f);
    if(!d||/NaN|Infinity/.test(d))continue;
    const fill=spot?.series?colors.get(spot.series):spot?.color!=null&&gradient?
      gradientColor(gradient,spot.color):spot?.fill;
    const shape=svg('path',{d,fill:fill??(spot?palette[0]:empty),stroke:line,'stroke-width':stroke,'stroke-linejoin':'round'});
    if(spot){
      shape.append(svg('title',{},spot.tip));
      if(onPick && spot.place) {
        shape.classList.add('pv-click');
        shape.addEventListener('click',()=>onPick(spot.place!));
      }
    }
    root.append(shape);
  }
  if(legend){
    let x=2;
    for(const [key,color] of colors){
      root.append(svg('circle',{cx:x+6,cy:h-13,r:5,fill:color}),svg('text',{x:x+15,y:h-8,fill:'#616161','font-size':14},key));
      x+=key.length*7+22;
    }
  }
  return root;
}
