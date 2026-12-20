import { DateTime } from 'daxlang';
import type { Data } from './bind.js';
import { show, svg, toNum, type BarOptions } from './charts.js';
import { lit, type Json, type Visual } from './report.js';

export function schedule(d: Data, groups: string[]) {
  const index = (role: string) => {
    const m = d.measures.findIndex(f => f.role === role);
    return m < 0 ? groups.indexOf(role) : d.groups.length + m;
  };
  const task = index('Task'), category = index('Category'), start = index('StartDate'), end = index('EndDate'), progress = index('Progress');
  const ids = new Map<string, number>();
  return d.rows.flatMap(row => {
    const key = show(row[task] ?? null);
    if (!ids.has(key)) ids.set(key, ids.size);
    const from = toNum(row[start] ?? null), to = toNum(row[end] ?? null) ?? from;
    if (from === null || to === null || to < from) return [];
    const ratio = toNum(row[progress] ?? null);
    return [{ task: key, id: ids.get(key)!, category: show(row[category] ?? null), from, to,
      progress: ratio === null ? null : Math.min(1, Math.max(0, ratio)) }];
  });
}

export function gantt(v: Visual, rows: ReturnType<typeof schedule>, width: number, height: number, colors: string[], picker: BarOptions) {
  const prop = (group: string, key: string) => lit(v.objects[group]?.[0]?.properties?.[key]);
  const categories = [...new Set(rows.map(r => r.category).filter(Boolean))];
  const byCategory = prop('row', 'colorByCategory') !== false && categories.length > 0;
  const progress = v.roles.Progress?.[0];
  const custom = v.objects.columnWidth?.find((item: Json) => item.selector?.metadata === progress?.ref);
  const taskWidth = Math.min(360, Math.max(100, Number(prop('columnHeaders', 'defaultColumnWidth')) || 205));
  const pctWidth = progress ? Math.min(200, Math.max(70, Number(lit(custom?.properties?.value)) || 90)) : 0;
  const left = taskWidth + pctWidth, legend = byCategory ? 30 : 0, top = legend + 39;
  const w = Math.max(width, left + 285, categories.length * 126);
  const step = Math.max(28, Math.min(58, (height - top - 4) / rows.length)), h = top + rows.length * step;
  const from = Math.min(...rows.map(r => r.from)), to = Math.max(from + 1, ...rows.map(r => r.to));
  const x = (day: number) => left + 12 + (w - left - 67) * (day - from) / (to - from);
  const chart = svg('svg', { width: w, height: h, class: 'pv-gantt', fill: 'currentColor', 'font-size': 14 });
  const label = (x: number, y: number, text: string, max: number) => {
    const n = Math.max(2, Math.floor(max / 8));
    return svg('text', { x, y }, text.length > n ? text.slice(0, n - 1) + '…' : text, svg('title', {}, text));
  };
  if (byCategory) categories.forEach((c, i) => {
    const at = i * w / categories.length;
    chart.append(svg('circle', { cx: at + 12, cy: 15, r: 6, fill: colors[i % colors.length] }), label(at + 24, 20, c, w / categories.length - 26));
  });
  chart.append(svg('rect', { x: 0, y: legend, width: w, height: 39, opacity: .06 }),
    label(8, top - 14, v.roles.Task?.[0]?.label ?? '', taskWidth - 12));
  if (progress) chart.append(label(taskWidth + 5, top - 14, progress.label, pctWidth - 10));
  const ticks = Math.max(1, Math.min(Math.ceil(to - from), Math.floor((w - left - 60) / 95)));
  const date = (day: number) => show(new DateTime(day), 'dd mmm yyyy');
  for (let i = 0; i <= ticks; i++) {
    const day = from + (to - from) * i / ticks;
    const pos = x(day);
    if (i < ticks && i % 2 === 0 && prop('axis', 'shadingShow') === true)
      chart.append(svg('rect', { x: pos, y: top, width: (w - left - 67) / ticks, height: h - top, opacity: .04 }));
    if (prop('axis', 'gridlineShow') !== false) chart.append(svg('path', { d: 'M' + pos + ' ' + top + 'V' + h, stroke: 'currentColor', opacity: .14 }));
    chart.append(svg('text', { x: i ? pos : pos + 19, y: top - 14, 'font-size': 12, 'text-anchor': 'middle' }, date(day)));
  }
  rows.forEach((r, i) => {
    const y = top + step * (i + .5), bar = Math.min(27, step * .6), start = x(r.from), span = x(r.to) - start;
    const color = colors[(byCategory ? Math.max(0, categories.indexOf(r.category)) : 0) % colors.length];
    const pct = r.progress === null ? '' : show(r.progress, '0%');
    const g = svg('g', { 'data-task': i, class: 'pv-click', opacity: picker.picked?.size && !picker.picked.has(r.id) ? .35 : 1 },
      svg('title', {}, [r.task, r.category, date(r.from), span ? date(r.to) : '', pct].filter(Boolean).join(' · ')),
      svg('rect', { x: 0, y: y - step / 2, width: w, height: step, fill: 'transparent' }),
      svg('path', { d: 'M0 ' + (y + step / 2) + 'H' + w, stroke: 'currentColor', opacity: .12 }),
      label(8, y + 5, r.task, taskWidth - 12));
    if (progress) g.append(label(taskWidth + 9, y + 5, pct, pctWidth - 12));
    if (!span) g.append(svg('rect', { x: start - 7, y: y - 7, width: 14, height: 14, transform: 'rotate(45 ' + start + ' ' + y + ')', fill: color }));
    else {
      g.append(svg('rect', { x: start, y: y - bar / 2, width: span, height: bar, fill: color, opacity: .32 }));
      g.append(svg('rect', { x: start, y: y - bar / 2, width: span * (r.progress ?? 1), height: bar, fill: color }));
    }
    if (pct && prop('labels', 'show') === true) g.append(label(start + span + 12, y + 5, pct, 42));
    g.addEventListener('click', () => picker.onPick?.(r.id));
    chart.append(g);
  });
  const wrap = document.createElement('div');
  wrap.className = 'pv-scroll';
  wrap.append(chart);
  return wrap;
}
