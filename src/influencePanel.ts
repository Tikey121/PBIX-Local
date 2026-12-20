import type { Influence, Influencers } from './influencers.js';
import { callout, localNumber } from './display.js';
import { svg } from './charts.js';

function node<K extends keyof HTMLElementTagNameMap>(tag:K, cls:string, label?:string) {
  const el=document.createElement(tag);
  el.className=cls;
  if(label)el.textContent=label;
  return el;
}

/** Local statistics only. Let the reader inspect the comparison groups
 * instead of presenting a learned model or a causal interpretation. */
export function influencePanel(res:Influencers, colors:string[], lang?:string) {
  const ru=lang==='ru', pct=res.kind==='share', target=res.target.trim();
  const format=(v:number)=>localNumber(String(Number((pct?v*100:v).toFixed(2))),lang)+(pct?'%':'');
  const label=(v:number)=>pct?localNumber(v.toFixed(2),lang)+'x':callout(Math.abs(v),'#,0.##',lang,Math.abs(v)>1000?1000:1);
  const wrap=node('div','pv-influence'), buttons=node('div','pv-ki-tabs');
  wrap.style.setProperty('--pv-accent',colors[0]);
  const main=node('button','',ru?'Ключевые факторы влияния':'Key influencers');
  const segment=node('button','',ru?'Основные сегменты':'Top segments');
  const hint=node('span','pv-ki-help',ru?'Локальный анализ':'Local analysis');
  hint.tabIndex=0;
  hint.title=ru?'Сравнение групп в отфильтрованных данных. Оценки могут отличаться от модели Power BI.':'Group comparisons in the filtered data. Estimates can differ from Power BI.';
  hint.setAttribute('aria-label',hint.title);
  buttons.append(main,segment,hint);
  const question=node('div','pv-ki-question',pct?(ru?'Что вызывает у '+target+' значение':'What influences '+target+' to be'):(ru?'Что влияет на поле '+target+' следующим образом:':'What influences '+target+' to'));
  const direction=node('select','pv-select');
  direction.setAttribute('aria-label',target);
  if(pct)direction.append(new Option(res.targetValue??target,'up'));
  else {
    direction.append(new Option(ru?'Увеличение':'Increase','up'));
    if(res.lower)direction.append(new Option(ru?'Уменьшение':'Decrease','down'));
  }
  question.append(direction);
  const body=node('div','pv-ki');
  const left=node('div','pv-kilist'), right=node('div','pv-kidetail');
  const header=node('div','pv-ki-header');
  body.append(left,right);
  wrap.append(buttons,question,body);
  if(res.sampled)hint.textContent+=' · '+(ru?'выборка':'sample');
  let segmentMode=false;
  const groupName=(x:Influence)=> x.step!==undefined ?
    x.field+(ru?' увеличивается на ':' increases by ')+localNumber(String(Number(x.step.toFixed(2))),lang) : x.field+' — '+x.value;
  function select(x:Influence,btn:HTMLElement){
    for(const n of left.querySelectorAll('button'))n.setAttribute('aria-pressed',String(n===btn));
    const parts=res.detail.get(x.field)??[];
    right.replaceChildren();
    const desc=node('p','pv-ki-caption',groupName(x)+'. '+(x.step!==undefined?(ru?'Среднее':'Average'):(ru?'Среднее без этой группы':'Average excluding this group'))+': '+format(x.rest));
    right.append(desc);
    const chart=node('div','pv-ki-bars');
    const check=node('input','');check.type='checkbox';
    const toggle=node('label','pv-ki-check');
    toggle.append(check,ru?'Только значимые группы':'Significant groups only');
    const repaint=()=>{
      const candidates=[...res.list,...(res.lower??[])];
      const bars=parts.filter(p=>!check.checked||candidates.some(t=>t.field===x.field&&t.value===p.label)).slice(0,24);
      chart.replaceChildren();
      if(!bars.length)return;
      const w=Math.max(220,right.clientWidth-18), h=Math.max(150,right.clientHeight-desc.offsetHeight-48);
      const plot=svg('svg',{class:'pv-svg',viewBox:`0 0 ${w} ${h}`,width:w,height:h,role:'img','aria-label':target});
      const lo=Math.min(0,...bars.map(p=>p.value),x.rest), hi=Math.max(0,...bars.map(p=>p.value),x.rest);
      const y=(v:number)=>8+(hi-v)/(hi-lo||1)*(h-78);
      const band=(w-55)/bars.length;
      for(let i=0;i<=4;i++){
        const value=lo+(hi-lo)*i/4;
        const text=pct?format(value):callout(value,'0.#',lang,hi>=1000?1000:1);
        plot.append(svg('text',{x:44,y:y(value)+4,'text-anchor':'end',fill:'#605e5c','font-size':11},text));
      }
      bars.forEach((p,i)=>{
        const cx=50+(i+.5)*band;
        const color=p.label===x.value?colors[0]:colors[1]??'#12239e';
        const col=svg('rect',{x:cx-band*.36,y:Math.min(y(0),y(p.value)),width:band*.72,height:Math.abs(y(p.value)-y(0)),fill:color});
        col.append(svg('title',{},p.label+' · '+format(p.value)));plot.append(col);
        const turn=p.label.length*6>band;
        const limit=turn?9:Math.max(3,Math.floor(band/6));
        plot.append(svg('text',{x:cx,y:h-57,transform:turn?`rotate(-36 ${cx} ${h-57})`:'','text-anchor':turn?'end':'middle',fill:'#605e5c','font-size':10},p.label.length>limit?p.label.slice(0,limit-1)+'…':p.label));
      });
      plot.append(svg('line',{x1:48,x2:w-3,y1:y(x.rest),y2:y(x.rest),stroke:colors[2]??'#d99','stroke-dasharray':'4 4'}));
      plot.append(svg('text',{x:w/2,y:h-5,'text-anchor':'middle','font-size':11},x.field.length>35?x.field.slice(0,34)+'…':x.field));
      chart.append(plot);
    };
    right.append(chart,toggle);
    check.onchange=repaint;
    requestAnimationFrame(()=>{if(chart.isConnected)repaint();});
  }
  function draw(){
    const down=direction.value==='down';
    main.setAttribute('aria-pressed',String(!segmentMode));segment.setAttribute('aria-pressed',String(segmentMode));
    const items=down?res.lower??[]:res.list;
    header.replaceChildren(node('span','',ru?'Когда…':'When…'),node('span','',
      segmentMode?(ru?'Размер группы':'Group size'):pct?(ru?'Вероятность увеличивается в':'Likelihood increases by'):
        (ru?'Среднее значение '+target+(down?' уменьшается на':' увеличивается на'):target+(down?' decreases by':' increases by'))));
    left.replaceChildren(header);
    right.replaceChildren();
    if (!items.length)left.append(node('p','pv-small',ru?'Выделяющихся групп нет.':'No group stands out.'));
    const list=segmentMode?[...items].sort((a,b)=>b.count-a.count):items;
    const top=Math.max(...list.map(x=>segmentMode?x.count:Math.abs(x.score)),1e-8);
    for(const x of list){
      const btn=node('button','pv-kiitem');
      const value=segmentMode?x.count:Math.abs(x.score);
      const title=node('span','',groupName(x));
      const mark=node('span','pv-ki-score',segmentMode?x.count.toLocaleString(lang):label(x.score));
      const line=node('span','pv-ki-line');
      line.style.width=(9+33*value/top)+'%';
      btn.type='button';btn.append(title,line,mark);
      btn.onclick=()=>select(x,btn);
      left.append(btn);
    }
    if(list[0])select(list[0],left.querySelector('button')!);
  }
  main.onclick=()=>{segmentMode=false;draw();};
  segment.onclick=()=>{segmentMode=true;draw();};
  direction.onchange=draw;
  draw();
  return wrap;
}
