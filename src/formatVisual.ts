import { DateTime, type Value } from 'daxlang';
import { themeProperties, lit, type Json, type Visual } from './report.js';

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
  if (!rows) {
    const head = visualStyle(v,'rowHeaders');
    // Legacy matrices without expansionStates store the visible levels
    // on their projections. An inactive ancestor indicates a drill path.
    return lit(head.stepped) === false || lit(visualStyle(v,'general').layout) === 'Tabular' ||
      (!!v.roles.Rows && v.roles.Rows.length > path.length && v.roles.Rows.slice(0,path.length+1).every(p=>p.active === true));
  }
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

/** In cartesian charts a series can be styled by measure metadata or by
 * its legend member. Theme values are primitives, visual properties are
 * Literal expressions, and structured fills remain available to paintOf. */
export function chartStyle(v: Visual, themes: Json[] | undefined, key: string, series?: string, ref?: string): Json {
  const preset = lit(v.container?.stylePreset?.[0]?.properties?.name);
  const defaults = themeProperties(themes, v.type, key, (typeof preset === 'string' && preset) || '*');
  const props = { ...defaults, ...visualStyle(v, key) };
  if (series !== undefined || ref) {
    const entries = v.objects?.[key] ?? [];
    for (const entry of entries) {
      const selector = entry.selector;
      if (ref && selector?.metadata === ref && !selector.data) Object.assign(props, entry.properties);
    }
    for (const entry of entries) {
      const selector = entry.selector;
      const value = lit(selector?.data?.[0]?.scopeId?.Comparison?.Right);
      if (value !== undefined && String(value) === series && (!selector.metadata || selector.metadata === ref)) Object.assign(props, entry.properties);
    }
  }
  for (const k of Object.keys(props)) {
    const value = lit(props[k]);
    if (value !== undefined) props[k] = value;
  }
  return props;
}
