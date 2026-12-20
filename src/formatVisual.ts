import { DateTime, type Value } from 'daxlang';
import { lit, paintOf, type Json, type Visual } from './report.js';

/** A report may use Power BI font aliases, rather than an installed font family. */
export function fontFor(el: HTMLElement, family: unknown) {
  if (typeof family !== 'string') return;
  if (/segoe/i.test(family)) el.style.fontFamily = '"Segoe UI", Arial, sans-serif';
  else if (/^[a-z0-9 '",_-]+$/i.test(family)) el.style.fontFamily = family;
  if (/semibold/i.test(family)) el.style.fontWeight = '600';
  else if (/bold/i.test(family)) el.style.fontWeight = '700';
  else if (/light/i.test(family)) el.style.fontWeight = '300';
  else if (/normal|regular/i.test(family)) el.style.fontWeight = '400';
}

export function visualStyle(v: Visual, key: string, series?: string): Json {
  const out: Json = {};
  for (const entry of v.objects?.[key] ?? []) {
    const selector = entry.selector;
    if (!selector || selector.id === 'default') Object.assign(out, entry.properties);
  }
  if (series !== undefined) for (const entry of v.objects?.[key] ?? []) {
    const col = entry.selector?.data?.[0]?.scopeId?.Comparison;
    if (col && String(lit(col.Right)) === series) Object.assign(out, entry.properties);
  }
  return out;
}

/** Levels give a default state. A toggled child reverses it, even for a collapsed branch. */
export function savedExpansion(v: Visual, path: Value[]) {
  const rows = v.expansion?.find((e: Json) => e.roles?.includes('Rows'));
  if (!rows) return lit(visualStyle(v, 'rowHeaders').stepped) === false;
  let node = rows.root;
  for (const value of path) {
    node = node?.children?.find((child: Json) => {
      const id = lit(child.identityValues?.[0]);
      return id instanceof Date && value instanceof DateTime ? id.getTime() === value.date.getTime() : id === value;
    });
  }
  const level = rows.levels?.[path.length - 1];
  return !!level && (level.isCollapsed !== true) !== !!node?.isToggled;
}

export function styleMatrix(v: Visual, table: HTMLTableElement, palette: string[]) {
  const head = visualStyle(v,'columnHeaders'), values = visualStyle(v,'values');
  const color = paintOf(head.fontColor, palette), back = paintOf(head.backColor, palette);
  const size = Number(lit(head.fontSize));
  for (const th of table.querySelectorAll<HTMLTableCellElement>('thead th')) {
    if (color) th.style.color = color;
    if (back) th.style.backgroundColor = back;
    if (size > 0) th.style.fontSize = Math.max(10, Math.min(size * 4/3, 19)) + 'px';
    fontFor(th, lit(head.fontFamily));
  }
  const first = paintOf(values.backColorPrimary, palette), second = paintOf(values.backColorSecondary, palette);
  if (first) table.style.setProperty('--pv-row-first', first);
  if (second) table.style.setProperty('--pv-row-second', second);
  if (lit(values.bandedRowHeaders) === true) table.classList.add('pv-banded-head');
  const grid = visualStyle(v,'grid');
  const gap = Number(lit(grid.rowPadding));
  if (gap >= 0) table.style.setProperty('--pv-matrix-pad', Math.min(12,gap+1)+'px');
}
