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

/** Coordinates are local to the scrolling tree, independent of canvas zoom. */
export function connectTree(tree: HTMLElement, curved: boolean) {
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
      const first = (columns[k].querySelector('.pv-treebody')!.getBoundingClientRect().top - base.top)/scale;
      a.y = Math.max(first, Math.min(a.y, tree.clientHeight));
      for (const track of columns[k].querySelectorAll<HTMLElement>('.pv-treetrack')) {
        const b = pos(track);
        if (b.y < first || b.y > tree.clientHeight) continue;
        const path = document.createElementNS(ns, 'path'), mid = (a.right+b.left)/2;
        path.setAttribute('d', 'M'+a.right+' '+a.y+(curved ? ' C'+mid+' '+a.y+' '+mid+' '+b.y+' ' : ' L')+b.left+' '+b.y);
        if (track.closest('[aria-pressed=true]')) path.classList.add('pv-treeactive');
        svg.append(path);
      }
    }
  };
  for (const col of columns) col.querySelector('.pv-treebody')!.addEventListener('scroll', connect);
  requestAnimationFrame(connect);
}
