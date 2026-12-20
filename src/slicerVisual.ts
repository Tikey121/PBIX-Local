import { DateTime, compare, type Value } from 'daxlang';
import { show } from './charts.js';
import { localNumber } from './display.js';
import { lit, paintOf, type Visual } from './report.js';
import { fontFor, visualStyle } from './formatVisual.js';

/** Match individual font, spacing and color settings from the slicer visual. */
export function styleSlicer(v:Visual,wrap:HTMLElement,head:HTMLElement,palette:string[],fluent:boolean) {
  const header=visualStyle(v,'header'), items=visualStyle(v,'items'),slider=visualStyle(v,'slider');
  const mode=String(lit(visualStyle(v,'data').mode)??'');
  const range=['Before','After','Between'].includes(mode);
  const h=range&&v.h<140?12:Number(lit(header.textSize) ?? 12)*4/3;
  const size=Number(lit(items.textSize) ?? (fluent || mode==='Dropdown' ? 10 : 12))*4/3;
  const padding=Math.max(0,Number(lit(items.padding)??4));
  wrap.style.setProperty('--item-font',size+'px');
  wrap.style.setProperty('--item-space',padding+'px');
  wrap.style.setProperty('--item-color',paintOf(items.fontColor,palette)??'#252423');
  wrap.style.setProperty('--range-color',paintOf(slider.color,palette)??(fluent?'#242424':palette[0]));
  fontFor(wrap,lit(items.fontFamily));
  head.style.fontSize=h+'px';
  head.style.lineHeight='1.15';
  head.style.fontWeight=fluent?'600':'400';
  head.style.color=paintOf(header.fontColor,palette)??'#242424';
  if(!fluent) head.style.fontFamily='Bahnschrift,"Segoe UI",sans-serif';
  fontFor(head,lit(header.fontFamily));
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
