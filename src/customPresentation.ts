import type { Data } from './bind.js';
import type { Field } from './custom.js';
import type { Visual } from './report.js';
import { show } from './charts.js';

export const isTextFilter=(v:Visual)=>/^textFilter[a-z0-9]*$/i.test(v.type) && !!v.roles.field?.length;

/** The old Text Filter API used a host-side applyJsonFilter call. Use the
 * viewer's own search and clear handlers so the filter survives Light export. */
export function formatTextFilter(box:HTMLElement,v:Visual,search:string,clear:string) {
  const field=box.querySelector<HTMLInputElement>('.pv-searchbox input');
  const submit=box.querySelector<HTMLButtonElement>('.pv-searchbox button');
  const form=field?.parentElement;
  if (!field || !submit || !form) return;
  const heading=v.roles.field[0]?.label ?? search;
  if (v.titleShown!==false && !box.parentElement?.querySelector(':scope > .pv-title')) {
    const title=document.createElement('div');
    title.textContent=heading;
    title.style.cssText='font:700 13.3333px/17px "Segoe UI",sans-serif;padding:0 0 5px;color:#252423';
    box.prepend(title);
    const parent=box.closest<HTMLElement>('.pv-v');
    if (parent) parent.style.paddingTop=Math.ceil((parseFloat(parent.style.borderRadius)||0)*(1-Math.SQRT1_2))+'px';
  }
  form.style.cssText='display:flex;flex-direction:row;width:calc(100% - 36px);height:38px;border:1px solid #252423;border-radius:0;position:relative';
  field.placeholder=search;
  field.setAttribute('aria-label',heading);
  field.style.cssText='padding:7px 10px;font:14px "Segoe UI",sans-serif;flex:1;min-width:0;border:0';
  submit.style.cssText='flex:none;padding:0 10px;display:grid;place-items:center;color:#666';
  submit.innerHTML='<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor"><circle cx="6.5" cy="6.5" r="4.5"/><path d="M10 10l4 4"/></svg>';
  const erase=document.createElement('button');
  erase.type='button';
  erase.title=clear;
  erase.setAttribute('aria-label',clear);
  erase.style.cssText='border:0;position:absolute;inset:0 -36px 0 auto;display:grid;place-items:center;width:34px;padding:0;color:#777';
  erase.innerHTML='<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 11l7-8h5l1 2-7 8H3z" fill="none" stroke="currentColor"/><path d="M6 7l3-4h5l1 2-3 4H7z" fill="currentColor"/></svg>';
  erase.addEventListener('click',()=>{field.value='';field.dispatchEvent(new Event('search'));});
  form.append(erase);
}

/** An image-only extension has no picture to draw if all projected values
 * point to remote files. Never upgrade HTTP or convert URLs to inline HTML. */
export function remotePictures(fields:Field[],allowed:Set<string>) {
  const source=fields.find(x=>/^imageurl$/i.test(x.role));
  if (!source?.values.length) return;
  const hosts=new Set<string>(), https=new Set<string>();
  for (const value of source.values) {
    if (value == null || value==='') continue;
    if (typeof value!=='string' || !/^https?:\/\//i.test(value)) return;
    try {
      const url=new URL(value);
      if (url.protocol==='https:') {
        if (allowed.has(url.host)) return;
        https.add(url.host);
      }
      hosts.add(url.host);
    } catch { return; }
  }
  return hosts.size ? {hosts:[...hosts],https:[...https]} : undefined;
}

/** A local grouped-bar table for a damaged extension with one additive
 * value per pair. Ambiguous cells and incompatible schemas keep the grid. */
export function barCells(data:Data) {
  if (data.groups.length!==2 || data.measures.length!==1 || data.measures[0].error || data.truncated || !data.rows.length) return;
  const columns=new Set<string>();
  const rows=new Map<string,Map<string,number>>();
  let max=0;
  for (const [category,group,value] of data.rows) {
    if (category==null || group==null || typeof value!=='number' || !Number.isFinite(value) || value<0) return;
    const name=show(category,data.groups[0].format),col=show(group,data.groups[1].format);
    const row=rows.get(name)??new Map<string,number>();
    if (row.has(col)) return;
    row.set(col,value);
    rows.set(name,row);
    columns.add(col);
    max=Math.max(max,value);
  }
  if (!max || rows.size>200 || columns.size>32) return;
  const total=(r:Map<string,number>)=>[...r.values()].reduce((sum,x)=>sum+x,0);
  return {columns:[...columns].sort((a,b)=>a.localeCompare(b)),rows:[...rows].sort((a,b)=>total(b[1])-total(a[1])),max};
}

export function barTable(data:Data,language:string) {
  const summary=barCells(data);
  if (!summary) return;
  const ru=language==='ru';
  const host=document.createElement('div');
  host.className='pv-bar-table';
  host.style.cssText='display:flex;flex-direction:column;height:100%;min-height:0;min-width:0;overflow:hidden;color:#242424;font:12px "Segoe UI",sans-serif';
  const measure=data.measures[0], caption=document.createElement('div');
  caption.textContent=measure.label+(ru?' по ':' by ')+data.groups[1].label+', '+data.groups[0].label;
  caption.style.cssText='line-height:18px;flex:none';
  const table=document.createElement('table');
  table.className='pv-table';
  table.style.cssText='flex:1;width:100%;min-width:'+(106+105*summary.columns.length)+'px;table-layout:fixed;border-collapse:collapse;font:inherit';
  const head=table.createTHead().insertRow();
  for (const [i,title] of [data.groups[0].label,...summary.columns].entries()) {
    const th=document.createElement('th');
    th.textContent=title;
    th.scope='col';
    th.style.cssText='text-align:left;font:inherit;background:#fff;color:#242424;border:0;border-bottom:1px solid #aaa;height:20px;padding:1px 5px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis';
    if (!i) th.style.width='110px';
    head.append(th);
  }
  const body=table.createTBody(),unit=summary.max>=1e6?1e6:summary.max>=1000?1000:1;
  const decimals=unit===1?0:1;
  const fmt=new Intl.NumberFormat(language,{maximumFractionDigits:decimals,minimumFractionDigits:decimals});
  const suffix=unit===1?'':unit===1e6?'M':'K';
  for (const [category,values] of summary.rows) {
    const row=body.insertRow();
    const name=document.createElement('th');
    name.scope='row';
    name.textContent=category;
    name.style.cssText='font:inherit;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#222;text-align:left;background:white;border:0;padding:2px 4px';
    row.append(name);
    for (const column of summary.columns) {
      const td=row.insertCell(),n=values.get(column);
      td.className='pv-num';
      td.style.cssText='height:24px;padding:0 4px;font:inherit;text-align:left;border:0;color:#242424;background:white;white-space:nowrap;overflow:hidden';
      if (n===undefined) continue;
      const extent=(n/summary.max*72).toFixed(3)+'%';
      td.style.backgroundImage='linear-gradient(#404040,#404040)';
      td.style.backgroundSize=extent+' calc(100% - 7px)';
      td.style.backgroundPosition='4px center';
      td.style.backgroundRepeat='no-repeat';
      td.style.textIndent='calc('+extent+' + 8px)';
      td.textContent=fmt.format(n/unit)+suffix;
      td.title=show(n,measure.format);
    }
  }
  const scroll=document.createElement('div');
  scroll.style.cssText='display:flex;min-height:0;flex:1;overflow:auto;scrollbar-width:thin';
  scroll.append(table);
  host.append(caption,scroll);
  return host;
}
/** Keep unapproved web image addresses outside the extension frame. The host
 * offers the opt-in before any browser request, even for mixed local/remote sets. */
export function withholdPictures(fields: Field[], allowed: ReadonlySet<string>) {
  const requested = new Set<string>();
  const empty = 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';
  for (const field of fields) {
    if (!/imageurl$/i.test(field.role)) continue;
    field.values=field.values.map(value=>{
      if (typeof value!=='string' || !/^https?:\/\//i.test(value)) return value;
      try {
        const url=new URL(value);
        if (url.protocol==='https:' && !url.username && !url.password) {
          if (allowed.has(url.host)) return value;
          requested.add(url.host);
        }
      } catch { /* The extension cannot use malformed image addresses. */ }
      return empty;
    });
  }
  return requested;
}
