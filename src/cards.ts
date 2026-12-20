import type { Value } from 'daxlang';
import { compare, show, svg, toNum } from './charts.js';
import type { Binding, Data } from './bind.js';
import { lit, paintOf, fieldOf, type Visual } from './report.js';
import { fontFor, visualStyle } from './formatVisual.js';
import { callout, localNumber } from './display.js';

function div(c:string, text?:string) {
  const node=document.createElement('div');
  node.className=c;
  if (text!=null) node.textContent=text;
  return node;
}

export function cardValue(v:Visual,x:Value,f?:string,lang?:string) {
  const labels=visualStyle(v,'labels');
  if (v.type==='multiRowCard') return typeof x==='number'?localNumber(show(x,f),lang):show(x,f);
  const units=Number(lit(labels.labelDisplayUnits)??0);
  // A literal currency affix in a compact card may not fit at the
  // chosen font size. Keep the unabridged value in the accessible title.
  if (!units && typeof x==='number' && f && /"\p{Sc}"/u.test(f) && Math.abs(x)>=1000 &&
      v.w < (Number(lit(labels.fontSize))||24)*6)
    return callout(x,undefined,lang,Math.abs(x)<1e6?1000:undefined);
  return callout(x,f,lang,units,Number(lit(labels.labelPrecision)));
}

type Dataset=Data & {extra:Record<string,number>};
type Format=(i:number,row:Value[])=>string|undefined;
interface Presentation {
  w:number; h:number; lang?:string; colors:string[]; fmt:Format;
  color:(row:Value[])=>string|undefined;
  picture:(url:string)=>HTMLElement;
}
export function legacyCards(v:Visual,d:Dataset,o:Presentation){
  const {colors,w,h,lang}=o;
  const multi=v.type==='multiRowCard', deck=div(multi?'pv-cards pv-multicard':'pv-cards pv-single');
  const labels=visualStyle(v,multi?'dataLabels':'labels'), category=visualStyle(v,'categoryLabels'), card=visualStyle(v,'card');
  const showCategory=lit(category.show)!==false;
  const px=Number(lit(labels.fontSize)??(multi?10:24))*4/3;
  const captionSize=Number(lit(category.fontSize)??(multi?9:12))*4/3;
  const family=lit(labels.fontFamily),standard=!multi&&(!family||/wf_standard-font/i.test(String(family)));
  if (multi && lit(card.barShow)!==false) {
    const accent=paintOf(card.barColor,colors)??'#cccccc';
    deck.style.borderLeft=Math.max(0,Number(lit(card.barWeight)??3))+'px solid '+accent;
    deck.style.paddingLeft=Number(lit(card.cardPadding)??10)+'px';
  }
  const draw=(row:HTMLElement,r:Value[],x:Value,f:string|undefined,name:string,error?:string)=>{
    const cell=div('pv-card'), caption=div('pv-label',name);
    caption.style.fontSize=captionSize+'px';
    caption.style.color=paintOf(category.color,colors)??(multi?'#a6a6a6':'#605e5c');
    fontFor(caption,lit(category.fontFamily));
    const label=error?'—':cardValue(v,x,f,lang);
    const n=div('pv-value',label);
    n.title=error??(typeof x==='number'?localNumber(show(x,f),lang):label);
    const size=multi?px:Math.min(px,Math.max(10,(h-(showCategory?captionSize*1.33+4:0))/(standard?1.04:1.31)));
    n.style.fontSize=size+'px';
    n.style.color=o.color(r)??paintOf(labels.color,colors)??(multi?'#333333':'#000000');
    if(standard){
      n.style.fontFamily='Bahnschrift,"Segoe UI",sans-serif';
      n.style.lineHeight='1.06';
    }else fontFor(n,family);
    if(typeof x==='string'&&lit(visualStyle(v,'wordWrap').show)!==false&&h>=size*2.2&&w<.52*size*label.length)
      n.style.whiteSpace='normal';
    const title=visualStyle(v,'cardTitle');
    const isTitle=multi&&typeof x==='string'&&!!title.fontSize&&d.measures.length<=1;
    if(isTitle){
      n.style.fontSize=Number(lit(title.fontSize))*4/3+'px';
      fontFor(n,lit(title.fontFamily));
      n.style.color=paintOf(title.color,colors)??n.style.color;
    }
    cell.append(n);
    if(showCategory&&name&&!isTitle)cell.append(caption);
    row.append(cell);
  };
  for(const r of d.rows.length ? d.rows : [Array<Value>(d.groups.length+d.measures.length).fill(null)]){
    const row=div('pv-cardrow');
    for(const [i,g] of d.groups.entries()){
      const x=r[i];
      if(typeof x==='string' && (/^https:\/\/\S+\.(png|jpe?g|gif|webp|svg|bmp)(\?\S*)?$/i.test(x)||g.category==='ImageUrl'&&/^https:\/\//i.test(x))) {
        row.append(o.picture(x));
      } else if(!d.measures.length)draw(row,r,x,g.format,g.label);
      else row.append(div('pv-cardname',show(x,g.format)));
    }
    d.measures.forEach((m,i)=>draw(row,r,r[d.groups.length+i],o.fmt(i,r),m.label,m.error));
    deck.append(row);
  }
  return deck;
}

function property(v:Visual,key:string,ref:string) {
  const props=visualStyle(v,key);
  for (const item of v.objects[key]??[]) if(item.selector?.metadata===ref)Object.assign(props,item.properties);
  return props;
}

/** Reference labels and icons may be DAX measures, specific to a single tile. */
export function cardExtras(v:Visual,b:Binding){
  const list:{key:string;expression:string}[]=[];
  for(const [i,p] of (v.roles.Data??[]).entries()) for(const [obj,attr] of [['image','imageData'],['referenceLabel','value'],['referenceLabelDetail','detailValue']]){
    const e=property(v,obj,p.ref)[attr]?.expr;
    if (!e)continue;
    const expression=b.expressionOf(fieldOf(e));
    if(expression)list.push({key:attr+':'+i,expression});
  }
  return list;
}
function spark(values:(number|null)[],color:string){
  const s=svg('svg',{viewBox:'0 0 200 36',preserveAspectRatio:'none',class:'pv-spark','aria-hidden':'true'});
  const nums=values.filter((v):v is number=>v!=null);
  if(nums.length<2)return s;
  const min=Math.min(...nums),max=Math.max(...nums);
  const xy=values.flatMap((v,i)=>v===null?[]:[[2+i*196/(values.length-1),33-(v-min)/(max-min||1)*30]]);
  const points=xy.map(pair=>pair.join(',')).join(' ');
  s.append(svg('polygon',{points:'2,35 '+points+' 198,35',fill:color,opacity:.09}),svg('polyline',{points,stroke:color,fill:'none','stroke-width':1.5}));
  if(values.length<36)for(const [cx,cy] of xy)s.append(svg('circle',{cx,cy,r:1.8,fill:color}));
  return s;
}

export function modernCards(v:Visual,d:Dataset,trends:Data|undefined,b:Binding,o:Presentation){
  const deck=div('pv-modern-cards'), by=d.groups.length, data=v.roles.Data??[], layout=visualStyle(v,'layout');
  const multiples=visualStyle(v,'smallMultiplesLayout'), refLayout=visualStyle(v,'referenceLabelLayout');
  const rows=[...d.rows];
  if(by)rows.sort((a,b)=>compare(a[0],b[0]));
  const across=by&&Number(lit(multiples.orientation))===2;
  const count=Math.max(1,across?Number(lit(multiples.columnCount)??rows.length):1);
  deck.style.gridTemplateColumns='repeat('+count+',minmax(0,1fr))';
  const height=(o.h-16*(Math.ceil(rows.length/count)-1))/Math.ceil(rows.length/count);
  deck.style.gridAutoRows=Math.max(65,height)+'px';
  for(const r of rows){
    const group=div(across?'pv-tileset pv-tileset-row':'pv-tileset');
    if(by)group.append(div('pv-tilename',show(r[0],d.groups[0].format)));
    const trend=trends?.rows.filter(row=>!by||compare(r[0],row[0])===0).sort((a,b)=>compare(a[by],b[by]));
    const grid=div('pv-tilesgrid');
    const vertical=Number(lit(layout.orientation))===1;
    const maxColumns=Math.max(1,Number(lit(layout.columnCount)??d.measures.length));
    const auto=lit(layout.autoGrid)!==false;
    const cols=vertical ? 1 : Math.max(1,Math.min(maxColumns,auto?Math.floor(o.w/count/115):maxColumns));
    grid.style.gridTemplateColumns='repeat('+cols+',minmax(0,1fr))';
    grid.style.gridAutoRows='minmax(55px,1fr)';
    for(const [i,m] of d.measures.entries()){
      const ref=data[i]?.ref??'';
      const tile=div('pv-modern-tile'), top=div('pv-tiletop');
      const extra=(attr:string)=>r[d.extra[attr+':'+i]];
      const img=extra('imageData');
      if(typeof img==='string'&&/^data:image\/(svg\+xml|png|jpeg|gif|webp)[;,]/i.test(img)){
        const icon=document.createElement('img');
        icon.alt='';icon.src=img.replace(/^data:image\/svg\+xml;utf8,/i,'data:image/svg+xml,');
        top.append(icon);
      }
      const main=div('pv-card');
      const cap=property(v,'label',ref),val=property(v,'value',ref);
      if(lit(cap.show)!==false)main.append(div('pv-label',m.label));
      const value=r[by+i];
      const label=div('pv-value',m.error?'—':callout(value,o.fmt(i,r),o.lang,Number(lit(val.labelDisplayUnits)),Number(lit(val.labelPrecision))));
      if(lit(val.fontSize))label.style.fontSize=Number(lit(val.fontSize))*4/3+'px';
      label.title=m.error??(typeof value==='number'?localNumber(show(value,o.fmt(i,r)),o.lang):show(value,o.fmt(i,r)));
      main.append(label);
      top.append(main);
      const target=property(v,'referenceLabel',ref), detail=property(v,'referenceLabelDetail',ref);
      if(extra('value')!=null){
        const refField=fieldOf(target.value?.expr);
        const refBox=div('pv-tile-reference');
        refBox.append(div('pv-ref-name','name' in refField?refField.name:''));
        const allValues=d.rows.map(row=>toNum(row[d.extra['value:'+i]]??null)??0);
        const max=Math.max(...allValues.map(Math.abs));
        const refUnit=Number(lit(target.labelDisplayUnits)) || (max>=1e4&&max<1e6 ? 1000 : undefined);
        refBox.append(div('pv-ref-value',callout(extra('value'),b.formatOf(refField),o.lang,refUnit,Number(lit(target.labelPrecision)))));
        if(lit(detail.show)!==false && extra('detailValue')!=null) {
          const detailField=fieldOf(detail.detailValue?.expr);
          refBox.append(div('pv-ref-detail',callout(extra('detailValue'),b.formatOf(detailField),o.lang)));
        }
        if(lit(refLayout.position)==='right')top.append(refBox);else tile.append(refBox);
      }
      tile.prepend(top);
      if(trend?.length&&trends){
        tile.classList.add('pv-with-spark');
        tile.append(spark(trend.map(q=>toNum(q[trends.groups.length+i]??null)),o.colors[i%o.colors.length]));
      }
      grid.append(tile);
    }
    if(trend?.length&&Number(lit(layout.calloutSize))<90)deck.classList.add('pv-smalltiles');
    group.append(grid);deck.append(group);
  }
  return deck;
}
