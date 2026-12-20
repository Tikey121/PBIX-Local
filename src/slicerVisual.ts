import { DateTime, compare, type Value } from 'daxlang';
import { show } from './charts.js';
import { localNumber } from './display.js';
import { lit, paintOf, type Visual } from './report.js';
import { stateProperties, withOpacity } from './decor.js';
import { fontFor, visualStyle } from './formatVisual.js';

/** Match individual font, spacing and color settings from the slicer visual. */
export function styleSlicer(v:Visual,wrap:HTMLElement,head:HTMLElement,palette:string[],fluent:boolean) {
  const header=visualStyle(v,'header'), items=visualStyle(v,'items'),slider=visualStyle(v,'slider');
  const mode=String(lit(visualStyle(v,'data').mode)??'');
  const range=['Before','After','Between'].includes(mode);
  const h=range&&v.h<140?12:Number(lit(header.textSize) ?? 12)*4/3;
  const size=Number(lit(items.textSize) ?? 10)*4/3;
  const padding=Math.max(0,Number(lit(items.padding)??4));
  wrap.style.setProperty('--item-font',size+'px');
  wrap.style.setProperty('--item-space',padding+'px');
  wrap.style.setProperty('--item-color',paintOf(items.fontColor,palette)??(fluent?'#242424':'#605e5c'));
  wrap.style.setProperty('--range-color',paintOf(slider.color,palette)??(fluent?'#242424':palette[0]));
  fontFor(wrap,lit(items.fontFamily));
  head.style.fontSize=h+'px';
  head.style.lineHeight='1.1';
  head.style.padding='0 8px 2px';
  head.style.backgroundColor=paintOf(header.background,palette)??'';
  wrap.style.gap='0';
  if(!head.textContent) {
    wrap.style.position='relative';
    Object.assign(head.style,{position:'absolute',right:'0',top:'0',zIndex:'1',padding:'0'});
  }
  head.style.fontWeight=fluent?'600':'400';
  head.style.color=paintOf(header.fontColor,palette)??'#242424';
  if(!fluent) head.style.fontFamily='Bahnschrift,"Segoe UI",sans-serif';
  fontFor(head,lit(header.fontFamily));
  if(lit(header.bold))head.style.fontWeight='700';
  if(lit(header.italic))head.style.fontStyle='italic';
  if(lit(items.bold))wrap.style.fontWeight='700';
  if(lit(items.italic))wrap.style.fontStyle='italic';
}

const positive=(val:unknown,def:number)=>typeof val==='number'&&Number.isFinite(val)&&val>=0?val:def;

/** Resolve grid settings per button slicer. Historical horizontal slicers
 * populate columns from top to bottom. Advanced slicers default to rows. */
export function slicerGrid(v:Visual,count:number,width:number,height:number) {
  const layout=visualStyle(v,'layout'),advanced=v.type==='advancedSlicerVisual';
  const orientation=Number(lit(layout.orientation));
  const defaultColumns=orientation===1?1:orientation===2||v.roles?.Label?.length?count:3;
  // For a vertical button strip maxTiles is a limit along the column.
  // It must not create that many columns in a narrow visual.
  const vertical=advanced && orientation===1;
  const gridColumns=Math.max(1,Math.floor(positive(lit(layout.columnCount??(vertical?undefined:layout.maxTiles)),defaultColumns)));
  const rows=Math.max(1,Math.min(count,Math.floor(advanced?
    positive(lit(layout.rowCount??(vertical?layout.maxTiles:undefined)),Math.ceil(count/gridColumns)):Math.round(height/96))));
  const columns=Math.max(1,Math.min(count,Math.floor(advanced?
    gridColumns:Math.min(Math.ceil(count/rows),Math.max(1,width/54)))));
  const gap=positive(lit(layout.cellPadding),8);
  return {rows,columns,rowGap:positive(lit(layout.rowPadding),gap),columnGap:positive(lit(layout.columnPadding),gap)};
}

/** Keep the native select and button elements for keyboard access in both
 * the viewer and exported HTML, while reproducing the authored appearance. */
export function styleSlicerBody(v:Visual,wrap:HTMLElement,palette:string[],fluent:boolean) {
  const items=visualStyle(v,'items'),general=visualStyle(v,'general');
  const sel=wrap.querySelector('select'),row=wrap.querySelector<HTMLElement>('.pv-tiles');
  if(sel) {
    if(v.type==='listSlicer')return;
    const size=positive(lit(items.textSize),10)*4/3;
    const inset=fluent?0:5;
    const room=wrap.clientHeight-(wrap.querySelector('.pv-slicehead')?.clientHeight??0);
    const margin=Math.max(0,Math.min(inset,room-size-8));
    Object.assign(sel.style,{borderRadius:fluent?'4px':'0',borderColor:fluent?'#d1d1d1':'#e6e6e6',
      minHeight:Math.ceil(size+3)+'px',height:Math.round(size*1.32+9)+'px',width:'calc(100% - '+inset*2+'px)',
      padding:'1px 4px',margin:margin+'px '+inset+'px 0'});
    return;
  }
  if(!row)return;
  const advanced=v.type==='advancedSlicerVisual';
  const buttons=Array.from(row.querySelectorAll('button'));
  const height=row.clientHeight||v.h, width=row.clientWidth||v.w;
  const {columns,rows,rowGap,columnGap}=slicerGrid(v,buttons.length,width,height);
  const line=positive(lit(general.outlineWeight),1);
  const extra=Math.min(3,positive(lit(items.padding),1));
  const gap=2*(line+extra);
  row.style.gap=advanced?rowGap+'px '+columnGap+'px':gap+'px';
  if(!advanced){
    row.style.padding=(gap/2+1)+'px '+Math.min(width/10,20+gap/2)+'px';
    row.style.gridAutoFlow='column';
    row.style.gridTemplateRows='repeat('+rows+',minmax(0,1fr))';
    row.style.gridAutoColumns='minmax(54px,1fr)';
  }else{
    row.style.gridAutoRows='minmax(24px,1fr)';
      const layout=visualStyle(v,'layout');
      if(lit(layout.rowCount) || (lit(layout.orientation)===1 && lit(layout.maxTiles))){
      const tileHeight=Math.max(24,Math.floor((height-(rows-1)*rowGap)/rows));
      row.style.gridAutoRows=tileHeight+'px';
    }
  }
  row.style.gridTemplateColumns='repeat('+columns+',minmax(0,1fr))';
  // Desktop paints every tile selected when the saved view is an
  // inverted (all values except …) selection with no exclusions.
  const inverted=lit(visualStyle(v,'data').isInvertedSelectionMode)===true
    && !!row.querySelector('.pv-all-tile[aria-pressed=true]');
  for(const el of buttons){
    const all=el.classList.contains('pv-all-tile');
    const selected=inverted || el.getAttribute('aria-pressed')==='true'&&!all;
    if(!advanced){
      const normal=paintOf(items.background,palette)??'#fff';
      const fg=paintOf(items.fontColor,palette)??'#605e5c';
      const border=lit(items.outlineStyle)===0?0:line;
      Object.assign(el.style,{background:selected?'#333':normal,color:selected?'#fff':fg,
        padding:'0 8px',lineHeight:'1.32',fontWeight:'inherit',fontFamily:'inherit',
        border:border+'px solid '+(paintOf(general.outlineColor,palette)??'#c8c6c4')});
      continue;
    }
    const state=all?'series:selectall':selected?'selection:selected':'interaction:rest';
    const props=(k:string)=>stateProperties(v.objects?.[k],state);
    const value=props('value'),fill=props('fillCustom'),outline=props('outline');
    const size=positive(lit(value.fontSize),fluent?10.5:12)*4/3;
    const radius=positive(lit(props('shapeCustomRectangle').rectangleRoundedCurve),4);
    const weight=lit(outline.show)===false?0:positive(lit(outline.weight),1);
    const align=String(lit(value.horizontalAlignment)??(fluent?'center':'left'));
    const pick=(k:string)=>v.objects?.[k]?.find((entry:{selector?:{id?:string}})=>entry.selector?.id==='selection:selected')?.properties;
    const bg=selected?paintOf(pick('fillCustom')?.fillColor,palette)??(fluent?'#0a5599':'#333'):paintOf(fill.fillColor,palette)??'#fff';
    Object.assign(el.style,{background:lit(fill.show)===false?'transparent':withOpacity(bg,fill.transparency),
      color:selected?paintOf(pick('value')?.fontColor,palette)??'#fff':paintOf(value.fontColor,palette)??(fluent?'#242424':'#252423'),
      borderRadius:radius+'px',border:weight+'px solid '+(paintOf(outline.lineColor,palette)??(fluent?'#d1d1d1':'#b3b0ad')),
      textAlign:align,fontSize:size+'px',fontWeight:lit(value.bold)?'700':fluent?'600':'400',lineHeight:'1.32',padding:'0 12px'});
    fontFor(el,lit(value.fontFamily));
    const text=el.querySelector('span');
    if(text)Object.assign(text.style,{width:'100%',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:lit(value.textWrap)===true?'normal':'nowrap'});
  }
}

export function slicerValue(x:Value,fmt?:string,language?:string) {
  if(x===null)return language==='ru'?'(Пусто)':'(Blank)';
  if(x instanceof DateTime && language==='ru')return show(x,'dd.mm.yyyy');
  return typeof x==='number'?localNumber(show(x,fmt),language):show(x,fmt);
}

export function rangeControl(values:Value[],active:Value[],mode:string,date:boolean,name:string,fromText:string,toText:string,
    label:(x:Value)=>string,set:(values:Value[])=>void,showSlider:boolean) {
  const wrap=document.createElement('div');
  wrap.className='pv-range-control';
  const inputs=document.createElement('div'),tracks=document.createElement('div');
  inputs.className='pv-rangebox'; tracks.className='pv-range-tracks';
  const ends=[values[0],values.at(-1)!];
  const chosen=[active[0]??ends[0],active.at(-1)??ends[1]];
  const iso=(v:Value)=>v instanceof DateTime?String(v).slice(0,10):String(v);
  const index=(v:Value)=>Math.max(0,values.findIndex(x=>compare(x,v)===0));
  const fields:HTMLInputElement[]=[], handles:HTMLInputElement[]=[];
  const update=()=>{
    const a=Number(handles[0].value), z=Number(handles[1].value);
    const max=Math.max(1,values.length-1);
    tracks.style.setProperty('--from',a/max*100+'%');
    tracks.style.setProperty('--to',z/max*100+'%');
    handles[0].style.zIndex=a===max?'2':'0';
    handles.forEach((handle,i)=>handle.setAttribute('aria-valuetext',label(values[i?z:a])));
  };
  const apply=()=>{
    if(!fields.every(f=>f.value && (f.disabled||f.validity.valid)))return;
    const [a,z]=fields.map(f=>date?DateTime.of(...f.value.split('-').map(Number) as [number,number,number]):Number(f.value));
    if(compare(a,z)>0){fields.forEach((f,j)=>{f.value=iso(chosen[j]);});return;}
    set(values.filter(x=>compare(x,a)>=0&&compare(x,z)<=0));
  };
  [fromText,toText].forEach((text,i)=>{
    const field=document.createElement('input'), track=document.createElement('input');
    field.className='pv-range';
    field.type=date?'date':'number';
    field.min=iso(ends[0]);field.max=iso(ends[1]);field.step=date?'1':'any';
    field.value=iso(chosen[i]);
    field.disabled=i===0?mode==='Before':mode==='After';
    field.setAttribute('aria-label',name+': '+text);
    field.onchange=apply;
    inputs.append(field);
    track.type='range';track.min='0';track.max=String(values.length-1);track.step='1';
    track.value=String(index(chosen[i]));
    track.setAttribute('aria-label',name+': '+text);
    if(!field.disabled)tracks.append(track);
    fields.push(field);handles.push(track);
    track.oninput=()=>{
      if(Number(handles[0].value)>Number(handles[1].value))track.value=handles[1-i].value;
      field.value=iso(values[Number(track.value)]);
      update();
    };
    track.onchange=apply;
  });
  update();
  wrap.append(inputs);
  if(showSlider&&values.length>1)wrap.append(tracks);
  return wrap;
}

/** Numeric input slicers support exact matches, inequalities and inclusive ranges. */
export function numberTest(text:string) {
  const n='([+-]?(?:\\d+(?:[.,]\\d*)?|[.,]\\d+))';
  const range=new RegExp('^'+n+'\\s*(?:\\.\\.|[-–])\\s*'+n+'$').exec(text.trim());
  const num=(s:string)=>Number(s.replace(',','.'));
  if(range)return (x:number)=>x>=num(range[1])&&x<=num(range[2]);
  const m=new RegExp('^(<=|>=|<>|!=|=|>|<)?\\s*'+n+'$').exec(text.trim());
  if(!m)return;
  const a=num(m[2]);
  return (x:number)=>m[1]==='>'?x>a:m[1]==='<'?x<a:m[1]==='>='?x>=a:m[1]==='<='?x<=a:m[1]==='!='||m[1]==='<>'?x!==a:x===a;
}

export function describePeriod(where:unknown,ru:boolean) {
  const offsets=[...JSON.stringify(where??[]).matchAll(/"Amount":(-?\d+),"TimeUnit":(\d)/g)]
    .map(m=>({amount:Number(m[1]),unit:Number(m[2])})).filter(x=>x.amount&&!(x.unit===0&&x.amount===1));
  const longest=offsets.reduce<typeof offsets[number]|undefined>((a,b)=>!a||Math.abs(b.amount)>Math.abs(a.amount)?b:a,undefined);
  if(!longest)return;
  const n=Math.abs(longest.amount),past=longest.amount<0;
  const shifted=offsets.find(o=>o!==longest&&o.unit===longest.unit&&o.amount>0);
  if(!ru){
    const unit=['day','week','month','year'][longest.unit]??'period';
    return (past?'Last ':'Next ')+n+' '+unit+(n===1?'':'s')+(shifted?', offset by '+shifted.amount+' '+unit+(shifted.amount===1?'':'s'):'');
  }
  const unit=['дн.','нед.','мес.','г.'][longest.unit]??'';
  const singular=['день','неделю','месяц','год'][longest.unit];
  const adjective=n!==1?(past?'последние':'следующие'):longest.unit===1?(past?'последнюю':'следующую'):(past?'последний':'следующий');
  const offset=shifted?', смещение на '+shifted.amount+' '+(shifted.amount===1?singular:unit):'';
  return 'За '+adjective+' '+(n===1?singular:n+' '+unit)+offset+(JSON.stringify(where).includes('ScopedEval')?' с последней даты':'');
}

export function periodLabel(value:Value,fmt?:string,lang?:string){
  if(value instanceof DateTime && lang==='ru' && /^dd-mmm-yy$/i.test(fmt??'')) {
    const date=value.date;
    const month='янв фев мар апр май июн июл авг сен окт ноя дек'.split(' ')[date.getUTCMonth()];
    return String(date.getUTCDate()).padStart(2,'0')+'-'+month+'-'+String(date.getUTCFullYear()).slice(-2);
  }
  return slicerValue(value,fmt,lang);
}
