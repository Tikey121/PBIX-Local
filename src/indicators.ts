import { svg, toNum } from './charts.js';
import { lit, paintOf, type Json, type Visual } from './report.js';
import { colorOf, type Lookup } from './rules.js';
import { fontFor, visualStyle } from './formatVisual.js';
import { callout, displayUnit, localNumber } from './display.js';
import type { Data } from './bind.js';

interface Size { w:number; h:number; lang?:string; colors:string[]; fluent:boolean }
const numeric=(e:Json)=>{const x=lit(e);return typeof x==='number'?x:undefined};
const px=(e:Json,initial:number)=>Math.max(6,Number(lit(e))||initial)*4/3;

export function gaugeRange(y:number|null,format?:string,min?:number|null,max?:number|null) {
  const lo=min??Math.min(0,(y??0)*2);
  const hi=max??(format?.includes('%') && (y??0)<=1 ? 1 : Math.max(0,(y??0)*2));
  return {lo,hi:hi>lo?hi:lo+1};
}

export function drawGauge(v:Visual,d:Data,o:Size,lookup:Lookup) {
  const {w,h,lang,colors,fluent}=o;
  const value=(role:string)=>toNum(d.rows[0]?.[d.measures.findIndex(m=>m.role===role)]??null);
  const format=(role:string)=>d.measures.find(m=>m.role===role)?.format;
  const y=value('Y'),f=format('Y');
  const axis=visualStyle(v,'axis'), points=visualStyle(v,'dataPoint'), labels=visualStyle(v,'labels');
  const target=visualStyle(v,'target'),main=visualStyle(v,'calloutValue');
  const {lo,hi}=gaugeRange(y,f,value('MinValue')??numeric(axis.min),value('MaxValue')??numeric(axis.max));
  const goal=value('TargetValue')??numeric(axis.target);
  const ratio=(x:number)=>Math.max(0,Math.min(1,(x-lo)/(hi-lo)));
  const color=colorOf(points.fill,lookup,colors)??colors[0];
  const textColor=paintOf(labels.color,colors)??(fluent?'#616161':'#777777');
  const labelSize=px(labels.fontSize,fluent?12.6:12);
  const showLabels=lit(labels.show)!==false;
  const units=displayUnit(Math.max(Math.abs(hi),Math.abs(lo)),numeric(labels.labelDisplayUnits));
  const minimum=callout(lo,f,lang,units,numeric(labels.labelPrecision)), maximum=callout(hi,f,lang,units,numeric(labels.labelPrecision));
  const showGoal=goal!=null&&goal>=lo&&goal<=hi;
  const labelGoal=showGoal&&lit(target.show)!==false;
  const root=svg('svg',{viewBox:`0 0 ${w} ${h}`,width:w,height:h,role:'img',class:'pv-svg'});
  const edge=(s:string)=>Math.round(s.length*labelSize*.52)+11;
  const sides=showLabels && w>2*h+edge(minimum)+edge(maximum);
  const left=sides?edge(minimum):0,right=sides?edge(maximum):0;
  const reserved=showLabels&&!sides?Math.ceil(labelSize*1.33)+10:5;
  const head=labelGoal&&Math.abs(ratio(goal)-.5)<.2?24:0;
  const radius=Math.max(1,Math.min((w-left-right)/2,h-reserved-head));
  const cx=(w+left-right)/2,cy=head+(h-head-reserved+radius)/2;
  const at=(p:number,r:number)=>[cx-r*Math.cos(p*Math.PI),cy-r*Math.sin(p*Math.PI)];
  const arc=(p:number,stroke:string)=>{
    const r=radius*.85;
    const path='M'+at(0,r).join(' ')+'A'+r+' '+r+' 0 0 1 '+at(p,r).join(' ');
    root.append(svg('path',{d:path,stroke,'stroke-width':radius*.3,fill:'none'}));
  };
  arc(1,fluent?'#c8c6c4':'#eaeaea');
  if(y!=null&&ratio(y)>0)arc(ratio(y),color);
  const text=(x:number,y:number,size:number,fill:string,anchor:string,label:string)=>{
    const el=svg('text',{x,y,'font-size':size,fill,'text-anchor':anchor},label);
    root.append(el);
    return el;
  };
  if(showGoal){
    const p=ratio(goal);
    root.append(svg('path',{d:'M'+at(p,radius*.7).join(' ')+'L'+at(p,radius).join(' '),stroke:paintOf(points.target,colors)??colors[1],'stroke-width':2}));
    if(labelGoal){
      const [x,z]=at(p,radius+5);
      const fmt=value('TargetValue')==null?undefined:format('TargetValue');
      const label=callout(goal,fmt,lang,numeric(target.labelDisplayUnits)??units,numeric(target.labelPrecision));
      const size=px(target.fontSize,fluent?12.6:12);
      const end=p>.5?Math.min(w-edge(label),x):Math.max(edge(label),x);
      text(end,Math.max(size,z+size*.25),size,paintOf(target.color,colors)??textColor,p>.5?'start':'end',label);
    }
  }
  if(showLabels) {
    const z=sides?cy-1:cy+labelSize+4;
    text(sides?cx-radius-5:cx-radius,z,labelSize,textColor,sides?'end':'start',minimum);
    text(sides?cx+radius+5:cx+radius,z,labelSize,textColor,sides?'start':'end',maximum);
  }
  if(lit(main.show)!==false&&y!==null){
    const label=callout(y,f,lang,numeric(main.labelDisplayUnits)??units,numeric(main.labelPrecision));
    const size=Math.min(px(main.fontSize,fluent?43.5:36.5),radius*1.25/Math.max(1,label.length*.49),radius*.5);
    const mainText=text(cx,cy-radius*.12,size,paintOf(main.color,colors)??textColor,'middle',label);
    mainText.classList.add('pv-big');
    mainText.style.fill=paintOf(main.color,colors)??textColor;
    mainText.style.fontWeight='300';
    mainText.style.fontFamily='"Segoe UI Light","Segoe UI",sans-serif';
  }
  return root;
}

/** A KPI uses an axis-free area plot beneath the last indicator. */
export function drawKpi(v:Visual, trend:Data, o:Size) {
  const {w,h,lang,colors,fluent}=o;
  const indicator=visualStyle(v,'indicator'),status=visualStyle(v,'status'),goals=visualStyle(v,'goals');
  const idx=trend.measures.findIndex(x=>x.role==='Indicator'), gi=trend.measures.findIndex(x=>x.role==='Goal');
  const offset=trend.groups.length;
  const series=trend.rows.map(r=>toNum(r[offset+idx]??null));
  const last=trend.rows.filter((_,i)=>series[i]!==null).at(-1);
  const value=last && toNum(last[offset+idx]);
  if(!last||value==null)return;
  const target=gi<0?null:toNum(last[offset+gi]??null);
  const lowerIsBetter=['LowIsGood','Negative'].includes(String(lit(status.direction)));
  const good=target!=null && (lowerIsBetter?value<=target:value>=target);
  const color=target==null?'#616161':paintOf(good?status.goodColor:status.badColor,colors)??(good?(fluent?'#9fd89f':'#107c10'):'#a4262c');
  const outer=document.createElement('div');
  outer.className='pv-card pv-kpi';
  const points=series.filter((n):n is number=>n!=null);
  if(points.length>1&&lit(visualStyle(v,'trendline').show)!==false){
    const lo=Math.min(...points),hi=Math.max(...points);
    const trace=series.flatMap((x,i)=>x===null?[]:[(i*w/(series.length-1)).toFixed(2)+','+(h-(x-lo)*h/(hi-lo||1)).toFixed(2)]).join(' ');
    outer.append(svg('svg',{viewBox:`0 0 ${w} ${h}`,width:w,height:h,role:'presentation',class:'pv-back','aria-hidden':'true'},
      svg('polygon',{points:'0,'+h+' '+trace+' '+w+','+h,fill:color})));
  }
  outer.style.padding='5px 8px';
  const align=String(lit(indicator.horizontalAlignment)??'center').toLowerCase();
  const valign=String(lit(indicator.verticalAlignment)??'middle').toLowerCase();
  outer.style.textAlign=align==='left'?'left':align==='right'?'right':'center';
  outer.style.justifyContent=valign==='top'?'flex-start':valign==='bottom'?'flex-end':'center';
  const n=document.createElement('div');
  n.className='pv-value';
  n.textContent=callout(value,trend.measures[idx]?.format,lang,numeric(indicator.indicatorDisplayUnits)??1,numeric(indicator.indicatorPrecision));
  n.style.fontSize=Math.min(px(indicator.fontSize,fluent?21:30),h*.55)+'px';
  n.style.color=target!==null?color:'#242424';
  n.style.lineHeight='1.28';
  fontFor(n,lit(indicator.fontFamily));
  if(target!=null&&lit(status.show)!==false) {
    const sign=document.createElement('span');
    sign.textContent=good?'✓':'!';
    sign.setAttribute('aria-hidden','true');
    sign.style.cssText='font-size:.5em;vertical-align:middle;margin-left:3px';
    n.append(sign);
  }
  outer.append(n);
  if(target!=null&&lit(goals.show)!==false){
    const sub=document.createElement('div');
    sub.className='pv-label';
    sub.style.cssText='color:#252423;opacity:1;line-height:1.3';
    sub.style.fontSize=px(goals.fontSize,fluent?12.6:10)+'px';
    fontFor(sub,lit(goals.goalFontFamily));
    const named=lit(goals.goalText)??(lang==='ru'?'Цель':'Goal');
    const percent=target?(lowerIsBetter?target-value:value-target)*100/Math.abs(target):null;
    const delta=percent!=null && lit(goals.showDistance)!==false?' ('+(percent>=0?'+':'')+localNumber(String(Number(percent.toFixed(2))),lang)+'%)':'';
    sub.textContent=named+': '+callout(target,trend.measures[gi].format,lang,numeric(goals.goalDisplayUnits)??1,numeric(goals.goalPrecision))+delta;
    outer.append(sub);
  }
  return outer;
}
