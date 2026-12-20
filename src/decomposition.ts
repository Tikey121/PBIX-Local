import { compare, DateTime, DaxError, type Ctx, type Value } from 'daxlang';
import type { Binding } from './bind.js';
import { toNum } from './charts.js';
import { lit, type Json, type Projection, type Visual } from './report.js';

export interface TreeStep { ref: string; selected?: Value; ai?: 'MaxSplit' | 'MinSplit' }
interface Level { field: Projection; rows: Value[][]; step: TreeStep }

/** Pinned absolute AI levels are instructions to split the current context.
 * The saved identity is only the result for the slicers at authoring time. */
export function treeLevels(v: Visual, b: Binding, expr: string, context: Ctx, manual?: TreeStep[]) {
  const remaining = (v.roles.ExplainBy ?? []).filter(f => b.columnOf(f.field));
  const expansion = v.expansion?.[0];
  const levels: Level[] = [];
  let parent = expansion?.root, ctx = context, cut = false;
  const absolute = lit(v.objects.analysis?.[0]?.properties?.aiMode) !== 'relative';
  const saved: Json[] = expansion?.levels ?? [];
  const active = remaining.filter(f => f.active);
  const order = saved.length ? saved : active.map(f => ({ queryRefs: [f.ref] }));
  const pinned = order.filter(l => l.isPinned || !l.isCollapsed || active.some(f => f.ref === l.queryRefs?.[0]));
  const count = manual?.length ?? pinned.length;
  for (let k = 0; k < count && remaining.length; k++) {
    const info = pinned[k]?.AIInformation;
    const ai = manual ? manual[k].ai : absolute && info && !info.disabled && ['MaxSplit', 'MinSplit'].includes(info.method) ? info.method : undefined;
    const ref = manual ? manual[k].ref : pinned[k]?.queryRefs?.[0];
    // Leave headroom for other worker queries within one render.
    const candidates = ai && !manual && remaining.length * count <= 32 ? remaining : remaining.filter(f => f.ref === ref);
    const dir = ai ? ai === 'MinSplit' ? -1 : 1 : v.sort[0]?.desc === false ? -1 : 1;
    let best: Level | undefined;
    for (const field of candidates) {
      const result = b.query([b.columnOf(field.field)!], [{ name: 'v', expression: expr }], ctx, { max: 2000 });
      if (result.errors[0]) throw new DaxError(result.errors[0]);
      cut ||= result.truncated;
      const rows = result.rows.filter(r => r[1] !== null).sort((a,b) => dir * ((toNum(b[1]) ?? 0) - (toNum(a[1]) ?? 0)));
      if (!rows.length || (best && dir * compare(best.rows[0][1], rows[0][1]) >= 0)) continue;
      best = { field, rows, step: { ref: field.ref, ai } };
    }
    if (!best) break;
    levels.push(best);
    remaining.splice(remaining.indexOf(best.field), 1);
    parent = parent?.children?.find((c: Json) => c.isToggled);
    const raw = lit(parent?.identityValues?.[0]);
    const selected = manual ? manual[k].selected : k + 1 < count && ai ? best.rows[0][0] :
      raw instanceof Date ? new DateTime(raw.getTime() / 86400000 + 25569) : raw;
    if (selected === undefined || !best.rows.some(r => compare(selected, r[0]) === 0)) break;
    best.step.selected = selected;
    ctx = b.engine.context([{ ...b.columnOf(best.field.field)!, values: [selected] }], ctx);
  }
  return { levels, cut };
}

export interface TreeMetrics { width:number; gap:number; step:number; visible:number; paged:boolean }

export function treeMetrics(v:Visual):TreeMetrics {
  const properties=v.objects.tree?.[0]?.properties, bar=v.objects.dataBars?.[0]?.properties;
  const dense=lit(properties?.density)==='dense', effective=Number(lit(properties?.effectiveBarsPerLevel));
  const width=Math.max(70,Math.min(520,Math.round(1.3*Number(lit(bar?.dataBarWidthPercent)??100))));
  return {width,gap:dense?32:50,step:dense?48:62,
    visible:Math.max(1,Math.min(100,effective || Number(lit(properties?.barsPerLevel)??10))),paged:effective>0};
}

/** Align each set of children with its selected parent, shifting the group
 * just enough to keep the last row inside the available scrolling region. */
export function treePositions(height:number,metrics:TreeMetrics,columns:{rows:number;selected:number}[]) {
  const {step,visible}=metrics;
  const root=height/2+5;
  let center=root;
  return columns.map(({rows,selected})=>{
    const count=Math.min(rows,visible);
    const first=Math.max(56,Math.min(center-(count-1)*step/2, height-count*step-27));
    center=metrics.paged ? root : first+step*Math.min(Math.max(0,selected),count-1);
    return first;
  });
}

/** Coordinates are local to the scrolling tree, independent of canvas zoom. */
export function connectTree(tree: HTMLElement, curved: boolean, metrics:TreeMetrics) {
  tree.style.setProperty('--tree-width',metrics.width+'px');
  tree.style.setProperty('--tree-space',metrics.gap+'px');
  tree.style.setProperty('--tree-step',metrics.step+'px');
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  tree.prepend(svg);
  const columns = Array.from(tree.querySelectorAll<HTMLElement>('.pv-treecol'));
  const connect = () => {
    svg.replaceChildren();
    svg.setAttribute('width', String(columns.at(-1)!.offsetLeft + columns.at(-1)!.offsetWidth));
    const base = tree.getBoundingClientRect();
    const scale = base.width / tree.offsetWidth || 1;
    const pos = (track: HTMLElement) => {
      const rect = track.getBoundingClientRect();
      return { left: (rect.left-base.left)/scale + tree.scrollLeft, right: (rect.right-base.left)/scale + tree.scrollLeft,
        y: (rect.top+rect.height/2-base.top)/scale };
    };
    for (let k = 1; k < columns.length; k++) {
      const origin = columns[k-1].querySelector<HTMLElement>('.pv-treenode[aria-pressed=true] .pv-treetrack');
      if (!origin) continue;
      const a = pos(origin);
      const body=columns[k].querySelector<HTMLElement>('.pv-treebody')!;
      const first=(body.getBoundingClientRect().top-base.top)/scale;
      const bottom=first+body.clientHeight;
      a.y = Math.max(56, Math.min(a.y, tree.clientHeight));
      for (const track of columns[k].querySelectorAll<HTMLElement>('.pv-treetrack')) {
        const b = pos(track);
        if (b.y < first || (b.y > bottom && metrics.paged)) continue;
        const path = document.createElementNS(ns, 'path'), mid = (a.right+b.left)/2;
        path.setAttribute('d', 'M'+a.right+' '+a.y+(curved ? ' C'+mid+' '+a.y+' '+mid+' '+b.y+' ' : ' L')+b.left+' '+b.y);
        if (track.closest('[aria-pressed=true]')) path.classList.add('pv-treeactive');
        if (track.closest('.pv-tree-suggested')) path.classList.add('pv-tree-suggested-link');
        svg.append(path);
      }
    }
  };
  for (const col of columns) col.querySelector('.pv-treebody')!.addEventListener('scroll', connect);
  requestAnimationFrame(()=>{
    if (!tree.isConnected || !svg.isConnected || !tree.clientHeight) return;
    const bodies=columns.map(c=>c.querySelector<HTMLElement>('.pv-treebody')!);
    const positions=treePositions(tree.clientHeight,metrics,bodies.map(body=>({
      rows:body.children.length,selected:[...body.children].findIndex(row=>row.querySelector('[aria-pressed=true]'))
    })));
    bodies.forEach((body,i)=>{
      body.style.marginTop=Math.max(0,positions[i]-56)+'px';
      if(metrics.paged && body.children.length>metrics.visible) {
        body.style.maxHeight=metrics.step*metrics.visible-2+'px';
        const more=document.createElement('button');
        more.className='pv-tree-more';
        more.type='button';
        more.textContent='⌄';
        more.setAttribute('aria-label',columns[i].querySelector('.pv-treeheading')?.textContent??'⌄');
        more.onclick=()=>{body.scrollTop=body.scrollTop+body.clientHeight>=body.scrollHeight-2?0:body.scrollTop+metrics.step*metrics.visible;};
        body.after(more);
      }
    });
    connect();
  });
}
