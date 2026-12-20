import { lit, paintOf, themeProperties, type Json, type Report, type Visual } from './report.js';
import { fontFor } from './formatVisual.js';
import { presetOf, stateProperties } from './decor.js';

const scalar = (x:Json) => x && typeof x === 'object' ? lit(x) : x;
const number = (x:Json, fallback:number) => Number.isFinite(Number(scalar(x))) ? Math.max(0,Number(scalar(x))) : fallback;
const automatic = /(?:Chart|Map)$|^(treemap|funnel|gauge|map|kpi)$/;
const implicitOff = /^(card|cardVisual|multiRowCard|slicer|pivotTable|table|tableEx|decompositionTreeVisual|keyDriversVisual|qnaVisual|aiNarratives)$/;

export function titleParts(v:Visual, ru:boolean) {
  const list=(roles:string[])=>roles.flatMap(role=>{
    const fields=v.roles[role]??[];
    const active=fields.filter(f=>f.active);
    const displayed=active.length && (role==='Category'||role==='Group') ? active : fields;
    return displayed.map(({field,label})=>{
      if(field.kind!=='agg')return label;
      // Power BI omits a redundant aggregation on measures such as
      // Average Temperature, but localizes generated aggregate names.
      const fn=['Sum','Average','Count','Min','Max','Count','Median','Standard deviation','Variance'][field.fn];
      if (!fn || label!==fn+' of '+field.name) return label;
      if (field.name.toLowerCase().startsWith(fn.toLowerCase()+' ')) return field.name;
      const translated=['Сумма','Среднее значение','Количество','Минимум','Максимум','Количество','Медиана','Стандартное отклонение','Дисперсия'];
      return ru?translated[field.fn]+' '+field.name:label;
    });
  });
  const join=(names:string[])=>names.length<2 ? (names[0]??'') : names.slice(0,-1).join(', ')+(ru?' и ':' and ')+names.at(-1);
  const splitX=v.type==='scatterChart'&&v.roles.X?.[0]?.field.kind==='column';
  const measures=v.type==='kpi'?['Indicator','Goal']:v.type==='gauge'?['Y','TargetValue','Tooltips']:
    v.type==='scatterChart'?(splitX?['Y','Size','Tooltips']:['X','Y','Size','Tooltips']):['Y','Y2','Values','Size','Value','X','Tooltips'];
  const groupRoles=v.type==='kpi'?['TrendLine']:['Category','Group','Details','Series','Rows','Axis','Location','CategoryOrMeasure','Breakdown','Play'];
  if(splitX)groupRoles.push('X');
  const unique=(a:string[])=>[...new Set(a.filter(Boolean))];
  const values=splitX?list(measures):unique(list(measures));
  const categories=unique(list(groupRoles));
  const main=values.length?join(values):join(categories);
  const by=categories.length&&values.length?(ru?'по ':'by ')+join(categories):'';
  return { main,by };
}

/** Render titles outside the chart. The content area is measured after layout
 * so wrapping, themed borders and the report author's padding are respected. */
export function visualHeading(box:HTMLElement,v:Visual,report:Report,palette:string[],language?:string) {
  const props=(k:string)=>({...themeProperties(report.styleThemes,v.type,k,presetOf(v)),...stateProperties(v.container?.[k])});
  const title=props('title'), subtitle=props('subTitle'), pad=props('padding');
  const fluent=/^fluent/i.test(report.baseTheme??'');
  const modern=fluent && !/^(cardVisual|slicer|advancedSlicerVisual|azureMap)$/.test(v.type);
  const radius=parseFloat(box.style.borderRadius)||0;
  const inset=modern?0:Math.ceil(radius*(1-Math.SQRT1_2));
  const edge=modern?16:5+inset;
  const input=v.type==='textSlicer'||v.type==='listSlicer'||/^textFilter/i.test(v.type);
  const show=v.titleShown ?? scalar(title.show) ?? (!implicitOff.test(v.type)||!!v.titleExpr);
  const buttonSlicer=v.type==='advancedSlicerVisual';
  const field=(v.roles.Values??[]).map(value=>value.label).join(', ');
  const auto=buttonSlicer?{main:v.roles.Label?.length?v.roles.Label[0].label+(language==='ru'?' по ':' by ')+field:field,by:''}:input?{main:(v.roles.Values??Object.values(v.roles)[0])?.[0]?.label??'',by:''}:automatic.test(v.type) ? titleParts(v,!!language?.startsWith('ru')) : {main:'',by:''};
  const separate=fluent && scalar(subtitle.show)!==false;
  const text=show ? (v.titleExpr?' ':v.title ?? [auto.main,!separate&&auto.by].filter(Boolean).join(' ')) : undefined;
  const sub=show&&scalar(subtitle.show)!==false ? (scalar(subtitle.text)??(separate?(v.title?[auto.main,auto.by].filter(Boolean).join(' '):auto.by):'')) : '';
  const flush=fluent&&/^(advancedSlicerVisual|cardVisual|slicer)$/.test(v.type);
  const top=number(pad.top,flush?0:text||sub?modern?14:inset:edge);
  const side=flush?0:edge;
  box.style.padding=[top,number(pad.right,side),number(pad.bottom,side),number(pad.left,side)].map(x=>x+'px').join(' ');
  box.style.fontFamily='"Segoe UI", Arial, sans-serif';
  function line(label:string,style:Json,secondary:boolean) {
    const e=document.createElement('div');
    e.className=secondary?'pv-subtitle':'pv-title';
    e.textContent=label;
    const typography=Object.assign({},...(report.styleThemes??[]).map(t=>t.textClasses?.title));
    const legacy=/^CY1[678]/i.test(report.baseTheme??'');
    const px=number(style.fontSize,secondary?12:fluent?15:legacy?10:buttonSlicer?14:typography.fontSize??14)*4/3;
    const family=scalar(style.fontFamily)??(buttonSlicer&&fluent?'Segoe UI Semibold':secondary||legacy?'Segoe UI':typography.fontFace??'wf_standard-font');
    const standard=/wf_standard-font|^DIN$/i.test(family);
    e.style.fontWeight=scalar(style.bold)?'700':'400';
    if(standard)e.style.fontFamily='Bahnschrift,"Segoe UI",sans-serif';
    else fontFor(e,family);
    if (scalar(style.italic))e.style.fontStyle='italic';
    if (scalar(style.underline))e.style.textDecoration='underline';
    e.style.fontSize=px+'px';
    e.style.color=paintOf(style.fontColor,palette)??(secondary?'#616161':fluent?'#242424':legacy?'#c8c8c8':typography.color??'#252423');
    e.style.backgroundColor=paintOf(style.background,palette)??'';
    const align=String(scalar(style.alignment)??scalar(title.alignment)??'left').toLowerCase();
    if(['center','right','left'].includes(align))e.style.textAlign=align;
    const lineHeight=standard? Math.round(px*(/[а-яё]/i.test(label)?1.16:1.04)):Math.round(Math.round(px)*1.32);
    e.style.lineHeight=lineHeight+'px';
    const spacing=buttonSlicer?props('spacing'):{};
    e.style.paddingBottom=number(spacing.spaceBelowTitle??spacing.verticalSpacing,!secondary&&sub?2:modern?16:5)+'px';
    if(scalar(style.titleWrap)===true || scalar(style.wrap)===true) e.style.whiteSpace='normal';
    box.append(e);
  }
  if(text)line(text,title,false);
  if(typeof sub==='string' && sub)line(sub,subtitle,true);
  return text;
}
