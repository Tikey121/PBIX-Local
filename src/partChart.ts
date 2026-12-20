import { scaleFormatter, show, svg, type BarOptions } from './charts.js';
import { chartStyle } from './formatVisual.js';
import { lit, paintOf, type Json, type Report, type Visual } from './report.js';

export interface Part {
  label: string;
  amount: number;
  color: string;
  index: number;
  children?: {label:string; amount:number}[];
}
export interface PartOptions extends Pick<BarOptions, 'onPick' | 'picked'> {
  width: number;
  height: number;
  format?: string;
  language: string;
  report: Report;
  visual: Visual;
  palette: string[];
}
interface Box { x:number; y:number; w:number; h:number }

const scalar=(x:Json)=>x && typeof x==='object' ? lit(x):x;
function number(x:Json, fallback:number) {
  const n=Number(scalar(x));
  return Number.isFinite(n) ? n : fallback;
}
const fontSize=(x:Json,fallback:number)=>Math.max(5,Math.min(96,number(x,fallback)*4/3));
const isFluent=(o:PartOptions)=>/^Fluent2/i.test(o.report.baseTheme??'');
const style=(o:PartOptions,key:string)=>chartStyle(o.visual,o.report.styleThemes,key);

let context:CanvasRenderingContext2D|null;
function measure(s:string, size:number, bold=false) {
  if (typeof document==='undefined') return s.length*size*.53;
  context ??= document.createElement('canvas').getContext('2d');
  if (!context) return s.length*size*.53;
  context.font=(bold?'700 ':'400 ')+size+'px "Segoe UI",sans-serif';
  return context.measureText(s).width;
}
function fit(s:string, width:number, size:number, bold=false) {
  if (measure(s,size,bold)<=width) return s;
  if (width < measure('…',size,bold)) return '';
  const chars=Array.from(s);
  let low=0, high=chars.length;
  while (low+1<high) {
    const mid=Math.floor((low+high)/2);
    if (measure(chars.slice(0,mid).join('')+'…',size,bold)<=width) low=mid;
    else high=mid;
  }
  return chars.slice(0,low).join('')+'…';
}

function label(text:string, x:number, y:number, size:number, fill:string, anchor='start', bold=false) {
  const el=svg('text',{x,y,'text-anchor':anchor,fill,'font-size':size,'font-weight':bold?700:400,'font-family':'Segoe UI, sans-serif'},text);
  return el;
}

function group(o:PartOptions,p:Part,interactive=true) {
  const g=svg('g');
  const selected=!!o.picked?.has(p.index);
  if (o.picked?.size && !selected) g.classList.add('pv-off');
  if (o.onPick && interactive) {
    g.classList.add('pv-click');
    g.dataset.i=String(p.index);
    g.setAttribute('tabindex','0');
    g.setAttribute('role','button');
    g.setAttribute('aria-label',p.label);
    g.setAttribute('aria-pressed',String(selected));
    g.addEventListener('click',()=>o.onPick!(p.index));
    g.addEventListener('keydown',event=>{
      if(event.key==='Enter' || event.key===' ') {event.preventDefault();o.onPick!(p.index);}
    });
  }
  return g;
}

function legend(root:SVGElement,parts:Part[],o:PartOptions):Box {
  const box={x:0,y:0,w:o.width,h:o.height};
  const cfg=style(o,'legend'), fluent=isFluent(o), tree=o.visual.type==='treemap';
  if (scalar(cfg.show)===false || (tree && !fluent && !scalar(cfg.show)) || o.width<100 || o.height<65) return box;
  const position=String(scalar(cfg.position) ?? (tree?'Bottom':'RightCenter')).toLowerCase();
  const vertical=/left|right/.test(position), centered=position.includes('center');
  const size=fontSize(cfg.fontSize,fluent ? 10.5:10), color=paintOf(cfg.labelColor,o.palette) ?? (fluent?'#616161':'#666');
  const row=size+12, bullet=9.5+size*.2, gap=row*.2;
  const widths=parts.map(p=>measure(p.label,size)+1+gap+bullet);
  const extent=vertical ? Math.min(Math.round(o.width*.30),Math.round(Math.max(...widths)+gap)) : Math.ceil(size+16);
  if (vertical) {box.w-=extent;if (position.startsWith('left')) box.x+=extent;}
  else {box.h-=extent;if (position.startsWith('top')) box.y+=extent;}
  let x=vertical ? (box.x?0:box.w) : centered ? Math.max(0,(box.w-widths.reduce((a,b)=>a+b,0))/2):0;
  let y=vertical ? (centered?Math.max(0,(o.height-parts.length*row)/2):0) : (box.y?0:box.h);
  for(const [i,p] of parts.entries()){
    if (vertical && y+row>o.height+1) break;
    const limit=vertical ? extent : o.width-x;
    const text=fit(p.label,limit-bullet-gap-(size>=13?3:0),size);
    if (!text) break;
    const g=group(o,p), cy=y+(vertical?row:extent)/2;
    const t=label(text,x+bullet+1,cy+size*.36,size,color);
    t.dataset.categoryIndex=String(p.index);
    g.append(svg('circle',{cx:x+bullet/2,cy:cy+.5,r:fluent && !tree ? 4 : 5,fill:p.color}),t);
    root.append(g);
    if(vertical) y+=row;
    else x+=widths[i]+1;
  }
  return box;
}

/** Squarified treemap rows, preserving the input order while balancing the
 * worst aspect ratio in each row against the golden ratio. */
export function squarify(amounts:number[],box:Box):Box[] {
  const sum=amounts.reduce((a,b)=>a+b,0);
  if (!(sum>0 && box.w>0 && box.h>0)) return [];
  const area=amounts.map(n=>n*box.w*box.h/sum);
  const golden=(1+Math.sqrt(5))/2, result:Box[]=[];
  let {x,y,w,h}=box;
  for (let i=0;i<area.length;) {
    const column=w>=h, edge=column?h:w;
    let j=i+1, total=area[i];
    const badness=(a:number,small:number)=>{
      const ideal=(a/edge)**2/golden;
      return Math.max(area[i]/ideal,ideal/small);
    };
    while(j<area.length && badness(total+area[j],area[j])<=badness(total,area[j-1])) total+=area[j++];
    const breadth=total/edge;
    let at=0;
    for (;i<j;i++) {
      const length=area[i]/breadth;
      result.push(column ? {x,y:y+at,w:breadth,h:length} : {x:x+at,y,w:length,h:breadth});
      at+=length;
    }
    if (column){x+=breadth;w-=breadth;}
    else {y+=breadth;h-=breadth;}
  }
  return result;
}

export function treemapParts(parts:Part[],area:number) {
  const total=parts.reduce((sum,p)=>sum+p.amount,0);
  // Tiny leaves do not participate in the layout of the visible groups.
  const minimum=total*9/Math.max(1,area);
  return parts.map(p=>{
    if (!p.children) return p;
    const children=p.children.filter(c=>c.amount>=minimum).sort((a,b)=>b.amount-a.amount);
    return {...p,children,amount:children.reduce((sum,c)=>sum+c.amount,0)};
  }).filter(p=>p.amount>=minimum && p.amount>0).sort((a,b)=>b.amount-a.amount);
}

function tree(root:SVGElement,parts:Part[],o:PartOptions) {
  const box=legend(root,parts,o);
  const groups=treemapParts(parts,box.w*box.h);
  const bounds=squarify(groups.map(p=>p.amount),box);
  const categories=style(o,'categoryLabels'), labels=style(o,'labels');
  const major=fontSize(categories.fontSize,isFluent(o)?10.5:o.report.baseTheme ? 10 : 9);
  const minor=fontSize(labels.fontSize,9);
  const boldMajor=/bold/i.test(String(scalar(categories.fontFamily))), boldMinor=/bold/i.test(String(scalar(labels.fontFamily)));
  const topColor=paintOf(categories.color,o.palette)??'#fff', childColor=paintOf(labels.color,o.palette)??'#fff';
  const max=groups.reduce((high,g)=>g.children ? g.children.reduce((m,c)=>Math.max(m,c.amount),high):Math.max(high,g.amount),0);
  const numberText=scaleFormatter(max,o.format,o.language,number(labels.labelDisplayUnits,0));
  const values=scalar(labels.show)===true;
  const cover=(rect:Box,fill:string,caption:string,stroke:number)=>
    svg('rect',{x:rect.x,y:rect.y,width:rect.w,height:rect.h,fill,stroke:'#fff','stroke-width':stroke},svg('title',{},caption));
  for (const [i,p] of groups.entries()) {
    const b=bounds[i]; if (!b) continue;
    const g=group(o,p);
    if (!p.children) g.append(cover(b,p.color,p.label+'\n'+show(p.amount,o.format),1.5));
    const available=b.w-10;
    const top=scalar(categories.show)!==false && b.h>=major*1.45 && b.w>major+8 ?
      fit(p.label,Math.min(available,b.w*.85),major,boldMajor):'';
    if(p.children){
      const children=squarify(p.children.map(x=>x.amount),b);
      for (const [j,child] of p.children.entries()) {
        const q=children[j];
        const leaf=cover(q,p.color,p.label+' · '+child.label+'\n'+show(child.amount,o.format),1);
        leaf.setAttribute('stroke-opacity','.35');
        g.append(leaf);
        if (q.h<Math.ceil(minor*1.33)+6 || q.w<28 || (top && q.y+q.h-b.y<major+minor+12)) continue;
        const caption=child.label+(values ? ' '+numberText(child.amount,number(labels.labelPrecision,0)):'');
        const text=fit(caption,q.w-10,minor,boldMinor);
        if (text) {
          const t=label(text,q.x+5,q.y+q.h-5,minor,childColor,'start',boldMinor);
          if (values) t.dataset.labelIndex=String(p.index);
          g.append(t);
        }
      }
      const outline=cover(b,'none',p.label+'\n'+show(p.amount,o.format),1.5);
      outline.setAttribute('pointer-events','none');
      g.append(outline);
    } else if (values && b.h>major+minor+12) {
      const text=numberText(p.amount,number(labels.labelPrecision,0));
      if (measure(text,minor,boldMinor)<b.w-10) {
        const t=label(text,b.x+5,b.y+b.h-5,minor,childColor,'start',boldMinor);
        t.dataset.labelIndex=String(p.index);g.append(t);
      }
    }
    if (top) {
      const t=label(top,b.x+5,b.y+major+4,major,topColor,'start',boldMajor);
      t.dataset.categoryIndex=String(p.index);g.append(t);
    }
    root.append(g);
  }
}

/** The bars are centered on the maximum. Conversion measures the first
 * and last stage, even when the first is not the widest. */
export function funnelBoxes(values:number[],box:Box):Box[] {
  const largest=Math.max(...values);
  if (!(largest>0)) return [];
  const step=box.h/(values.length-.1);
  return values.map((value,i)=>{
    const w=box.w*value/largest;
    return {x:box.x+(box.w-w)/2,y:box.y+i*step,w,h:step*.9};
  });
}

function funnel(root:SVGElement,parts:Part[],o:PartOptions) {
  const {width:w,height:h}=o;
  const labels=style(o,'labels'), percent=style(o,'percentBarLabel'), axis=style(o,'categoryAxis');
  const fluent=isFluent(o), base=fluent?10.5:9;
  const size=fontSize(labels.fontSize,base), cat=fontSize(axis.fontSize,base), pct=fontSize(percent.fontSize,base);
  const labelColor=paintOf(labels.color,o.palette)??'#fff';
  const sideColor=paintOf(axis.labelColor,o.palette)??(fluent?'#616161':'#666');
  const percentColor=paintOf(percent.color,o.palette)??sideColor;
  const left=scalar(axis.show)===false ? 0:Math.min(w*.42,Math.max(...parts.map(p=>measure(p.label,cat)))+16);
  const numbers=scaleFormatter(Math.max(...parts.map(p=>p.amount)),o.format,o.language,number(labels.labelDisplayUnits,0));
  const bars=parts.length>1 && scalar(percent.show)!==false && h>parts.length*10+6*pct;
  const pad=bars?3*pct+4.5:4;
  const boxes=funnelBoxes(parts.map(p=>p.amount),{x:left,y:pad,w:Math.max(1,w-left-5),h:Math.max(1,h-2*pad)});
  for (const [i,b] of boxes.entries()) {
    const p=parts[i],g=group(o,p), middle=b.y+b.h/2;
    g.append(svg('rect',{x:b.x,y:b.y,width:b.w,height:b.h,fill:p.color},svg('title',{},p.label+'\n'+show(p.amount,o.format))));
    if(left && b.h>cat) {
      const caption=label(fit(p.label,left-7,cat),0,middle+cat*.32,cat,sideColor);
      caption.dataset.categoryIndex=String(p.index);
      g.append(caption);
    }
    if(scalar(labels.show)!==false && b.h>size) {
      const text=numbers(p.amount,number(labels.labelPrecision,0));
      const room=measure(text,size)+6;
      const inside=room<b.w;
      if (inside || b.x+b.w+room<w) {
        const t=label(text,inside ? b.x+b.w/2:b.x+b.w+4,middle+size*.38,size,inside?labelColor:sideColor,inside?'middle':'start');
        t.dataset.labelIndex=String(p.index);
        g.append(t);
      }
    }
    if(bars && (i===0 || i===parts.length-1)){
      const y=i?h-pad+17:pad-17;
      const stroke={stroke:'#bdbdbd','stroke-width':1};
      g.append(svg('line',{x1:b.x,y1:y,x2:b.x+b.w,y2:y,...stroke}));
      for(const x of [b.x,b.x+b.w])g.append(svg('line',{x1:x,y1:y-8.5,x2:x,y2:y+8.5,...stroke}));
      const share=new Intl.NumberFormat(o.language,{maximumFractionDigits:Math.min(10,Math.max(0,number(percent.precision,1)))}).format(100*p.amount/parts[0].amount);
      g.append(label(share+'%',b.x+b.w/2,i?h-6:pct+2,pct,percentColor,'middle'));
    }
    root.append(g);
  }
}

const turn=Math.PI*2;
export function pieRadius(width:number,height:number,external:boolean) {
  const short=Math.min(width,height);
  if (short<=0) return 0;
  if (!external) return short*.4;
  // Reserve room for connectors, with more margin on near-square plots.
  const ratio=width/height;
  const allowance=(.37+.35*Math.exp(-3*(ratio-1)))/(ratio*ratio);
  return Math.max(0,Math.min(height/(2.5+allowance),short*.4));
}
export function sector(start:number,end:number,r:number,inner:number) {
  const point=(radius:number,a:number)=>[radius*Math.sin(a),-radius*Math.cos(a)].map(v=>Number(v.toFixed(4))).join(' ');
  const large=end-start>Math.PI ? 1:0;
  const arc=(radius:number,reverse:boolean)=>{
    const command='A'+radius+' '+radius+' 0 ';
    const last=reverse ? start : end;
    if (end-start>=turn-1e-9) {
      const half=command+(reverse?'0 0 ':'0 1 ');
      return half+point(radius,start+Math.PI)+half+point(radius,last);
    }
    return command+large+(reverse?' 0 ':' 1 ')+point(radius,last);
  };
  return 'M'+point(r,start)+arc(r,false)+(inner>0?'L'+point(inner,end)+arc(inner,true):'L0 0')+'Z';
}

interface PieLabel { angle:number; side:number; x:number; y:number; rows:string[]; width:number; height:number }
function pieLabel(start:number,end:number,r:number,w:number,h:number,size:number,first:string,second:string,placed:PieLabel[]) {
  const line=Math.round(size*1.33), combined=[first,second].filter(Boolean).join(' ');
  const anchors=[.5,.25,.75].map(frac=>{
    const angle=start+frac*(end-start), side=Math.sin(angle)<0?-1:1;
    const x=1.125*r*Math.sin(angle)+side*16;
    const y=-1.125*r*Math.cos(angle);
    return {angle,side,x,y,room:w/2-Math.abs(x)};
  });
  const candidates=(count:number)=>{
    const positions=count===1 ? anchors : [...anchors].sort((a,b)=>b.room-a.room);
    for(const anchor of positions) {
      const {y,room,side}=anchor;
      // Keep small sectors' leaders on the same side of the vertical axis.
      if (side!==anchors[0].side && end-start<Math.PI/2) continue;
      const rows=count===1?[combined]:[first,second];
      const width=Math.max(...rows.map(t=>measure(t,size))),height=line*count;
      const margin = count===2 ? size*1.3 : size*.5;
      if (width+margin>room || Math.abs(y)+height/2>h/2) continue;
      if (placed.some(prev=>prev.side===side && Math.abs(prev.y-y)<(height+prev.height)/2+1)) continue;
      return { ...anchor,width,height,rows };
    }
  };
  const best=candidates(1) ?? (first && second && measure(first,size)<w*.24 ? candidates(2) : undefined);
  if (best) return best;
  // Fit both parts into the remaining line when two full rows would collide.
  for(const anchor of [...anchors].filter(a=>a.side===anchors[0].side).sort((a,b)=>b.room-a.room)) {
    const {room,y,side}=anchor;
    if (room<size*2 || Math.abs(y)+line/2>h/2 || placed.some(prev=>prev.side===side && Math.abs(prev.y-y)<(line+prev.height)/2)) continue;
    const tail=measure(second,size);
    let shown=fit(combined,room,size);
    if (first && second && room>tail+size*1.6) shown=fit(first,room-tail-size-4,size)+' '+second;
    else if (first && second && room>=4*size) {
      const tail=fit(second.slice(1,-1),room/2-size*.7,size);
      const value=fit(first,room/2-2,size);
      if (tail && value) shown=value+' ('+tail+')';
    }
    if(shown)return {...anchor,width:measure(shown,size),height:line,rows:[shown]};
  }
}

function pie(root:SVGElement,input:Part[],o:PartOptions) {
  const box=legend(root,input,o);
  const parts=input.filter(p=>p.amount>0);
  if (!parts.length) return;
  const donut=o.visual.type==='donutChart', fluent=isFluent(o), labels=style(o,'labels');
  const outside=scalar(labels.show)!==false && box.w>100 && box.h>60;
  const r=pieRadius(box.w,box.h,outside);
  if(!(r>0))return;
  const inner=donut ? Math.min(.95,Math.max(.05,number(style(o,'donut').innerRadiusRatio,fluent?80:60)/100))*r:0;
  const size=fontSize(labels.fontSize,fluent?9.5:9);
  const wildcard=o.visual.objects.labels?.find((entry:Json)=>entry.selector?.data?.[0]?.dataViewWildcard)?.properties;
  const labelColor=paintOf(wildcard?.color ?? labels.color,o.palette) ?? (fluent?'#616161':'#777');
  const lineColor=fluent?'#242424':'#777777';
  const sum=parts.reduce((n,p)=>n+p.amount,0),max=Math.max(...parts.map(p=>p.amount));
  const lang=o.language, units=number(labels.labelDisplayUnits,0);
  const unformatted=!o.format && max<1000 && !units && !labels.labelPrecision ? new Intl.NumberFormat(lang,{maximumSignificantDigits:15}) : undefined;
  const amount=scaleFormatter(max,o.format,lang,units);
  const pct=new Intl.NumberFormat(lang,{maximumFractionDigits:Math.min(10,Math.max(0,number(labels.percentageLabelPrecision,2)))});
  const styleName=String(scalar(labels.labelStyle) ?? 'Data value, percent of total').toLowerCase();
  const layer=svg('g',{transform:'translate('+(box.x+box.w/2)+' '+(box.y+box.h/2)+')'});
  root.append(layer);
  const placed:PieLabel[]=[];
  let start=0;
  for (const p of parts) {
    const share=p.amount/sum,end=start+turn*share,g=group(o,p);
    const tip=p.label+'\n'+show(p.amount,o.format)+' ('+(share*100).toFixed(1)+'%)';
    const path=svg('path',{d:sector(start,end,r,inner),fill:p.color,class:'pv-slice'},svg('title',{},tip));
    path.style.strokeWidth=fluent?'2px':'0px';
    g.append(path);
    if(outside){
      const quantity=unformatted?.format(p.amount) ?? amount(p.amount,number(labels.labelPrecision,0));
      const first=[styleName.includes('categor')?p.label:'',styleName.includes('value')?quantity:''].filter(Boolean).join(' ');
      const percentage=pct.format(share*100)+'%';
      const second=styleName.includes('percent') ? first ? '('+percentage+')' : percentage : '';
      const out=pieLabel(start,end,r,box.w,box.h,size,first,second,placed);
      if (out) {
        placed.push(out);
        const point=(n:number)=>[n*r*Math.sin(out.angle),-n*r*Math.cos(out.angle)].join(',');
        const points=point(1.025)+' '+point(1.125)+' '+(out.x-out.side*4)+','+out.y;
        g.append(svg('polyline',{points,fill:'none',stroke:lineColor,'stroke-width':.6,'stroke-opacity':.7}));
        const t=label('',out.x,out.y,size,labelColor,out.side===1?'start':'end');
        t.dataset.labelIndex=String(p.index);
        for(const [i,str] of out.rows.entries()){
          const y=out.y-out.height/2+(i+.5)*out.height/out.rows.length+size*.36;
          t.append(svg('tspan',{x:out.x,y},(i?' ':'')+str));
        }
        g.append(t);
      }
    }
    layer.append(g);start=end;
  }
  if (donut && fluent && inner>18) {
    const total=scaleFormatter(sum,o.format,lang)(sum,0);
    const size=Math.min(28,inner*1.7*28/Math.max(1,measure(total,28,true)));
    const callout=label(total,0,size*.36,size,'#242424','middle');
    callout.style.fontWeight='600';
    callout.classList.add('pv-big');
    layer.append(callout);
  }
}

/** Render proportion charts at the logical canvas resolution. */
export function partChart(input:Part[], options:PartOptions) {
  const {width,height,visual}=options;
  const root=svg('svg',{viewBox:'0 0 '+width+' '+height,width,height,role:'img',class:'pv-svg'});
  const parts=input.filter(p=>Number.isFinite(p.amount) && p.amount>0);
  if (!parts.length || width<=0 || height<=0) return root;
  if (visual.type==='treemap') tree(root,parts,options);
  else if (visual.type==='funnel') funnel(root,parts,options);
  else pie(root,input.filter(p=>Number.isFinite(p.amount)),options);
  return root;
}
