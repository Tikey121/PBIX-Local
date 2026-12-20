// Formatting rules: colours by gradient or by condition, data bars, icons, values picked by a formula.
import { compare, DateTime, type Value } from 'daxlang';
import { fieldOf, lit, themeColor, type FieldExpr, type Json } from './report.js';

/** An expression a rule reads, as the formula that works it out per row. */
export interface Input { key: string; field: FieldExpr; ref?: string }

/** The inputs a property's rule needs: a measure, an aggregation, or a field of the visual. */
export function inputsOf(prop: Json, out: Input[] = []): Input[] {
  if (!prop || typeof prop !== 'object') return out;
  const add = (e: Json) => {
    if (e?.SelectRef) { out.push({ key: `sel:${e.SelectRef.ExpressionName}`, field: { kind: 'other' }, ref: e.SelectRef.ExpressionName }); return; }
    const f = fieldOf(e);
    if (f.kind === 'measure' || f.kind === 'agg' || f.kind === 'column') out.push({ key: JSON.stringify(f), field: f });
  };
  if (prop.FillRule?.Input) add(prop.FillRule.Input);
  if (prop.Measure || prop.Aggregation) add(prop);
  for (const c of prop.Conditional?.Cases ?? []) for (const side of ['Left', 'Right']) { const x = c.Condition?.Comparison?.[side]; if (x?.Measure || x?.Aggregation || x?.SelectRef || x?.Column) add(x); }
  for (const v of Object.values(prop)) if (v && typeof v === 'object') inputsOf(v, out);
  return out.filter((x, i) => out.findIndex(y => y.key === x.key) === i);
}

export type Lookup = (input: Input | Json) => { value: Value; min: number; max: number } | undefined;

const num = (v: Value) => (typeof v === 'number' ? v : v instanceof DateTime ? v.v : null);
function hex(c: string, palette: string[]): string | undefined {
  if (/^#[0-9a-f]{3,8}$/i.test(c)) return c;
  if (c === 'minColor') return '#f8696b';
  if (c === 'maxColor') return '#63be7b';
  if (c === 'midColor') return '#ffeb84';
  void palette;
  return undefined;
}
const mix = (a: string, b: string, t: number) => {
  const p = (c: string) => [1, 3, 5].map(i => parseInt(c.length === 4 ? c[Math.ceil(i / 2)].repeat(2) : c.slice(i, i + 2), 16));
  const x = p(a), y = p(b);
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * Math.max(0, Math.min(1, t)))).join(',')})`;
};

export interface GradientStop { color: string; value: number }

/** The legend and the bar colours must use the very same stops and domain. */
export function gradientOf(property: Json, look: Lookup, palette: string[]): GradientStop[] | undefined {
  const e = property?.solid?.color?.expr ?? property?.solid?.color ?? property?.expr ?? property;
  const rule = e?.FillRule?.FillRule;
  const g = rule?.linearGradient2 ?? rule?.linearGradient3;
  if (!g) return;
  const got = look(e.FillRule.Input);
  if (!got) return;
  const stop = (s: Json, fallback: number): GradientStop => {
    const raw = lit(s?.value);
    return { color: colorOf(s?.color, look, palette) ?? '#ffffff', value: typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback };
  };
  const lo = stop(g.min, got.min), hi = stop(g.max, got.max);
  return rule.linearGradient3 ? [lo, stop(g.mid, (lo.value + hi.value) / 2), hi] : [lo, hi];
}

export function gradientColor(stops: GradientStop[], x: number) {
  const i = stops.length === 3 && x > stops[1].value ? 1 : 0;
  const a = stops[i], b = stops[i + 1];
  return mix(a.color, b.color, (x - a.value) / (b.value - a.value || 1));
}

interface ColorTheme {
  baseTheme?: string;
  styleThemes?: Json[];
}

/** DAX conditional formatting measures may return a named theme slot. */
function namedThemeColor(name: string, report?: ColorTheme) {
  if (!report) return;
  for (const theme of [...(report.styleThemes ?? [])].reverse()) {
    const c = Object.hasOwn(theme, name) ? theme[name] : undefined;
    if (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)) return c;
  }
  if (!/^Fluent2/i.test(report.baseTheme ?? '')) return;
  const defaults: Record<string, string> = { good: '#9FD89F', neutral: '#FDCFB4', bad: '#EEACB2', foregroundNeutralTertiary: '#BDBDBD' };
  if (Object.hasOwn(defaults, name)) return defaults[name];
}

/** A colour from a rule: a literal, a theme colour, a gradient over a value, cases, or a measure that returns one. */
export function colorOf(c: Json, look: Lookup, palette: string[], report?: ColorTheme): string | undefined {
  const e = c?.solid?.color?.expr ?? c?.solid?.color ?? c?.expr ?? c;
  if (!e) return undefined;
  if (e.Literal) {
    const v = lit({ Literal: e.Literal });
    return typeof v === 'string' ? hex(v, palette) : undefined;
  }
  if (e.ThemeDataColor) return themeColor(e.ThemeDataColor, palette);
  if (e.FillRule) {
    const got = look(e.FillRule.Input);
    const x = got && num(got.value);
    if (x == null) return;
    const stops = gradientOf(e, look, palette);
    return stops && gradientColor(stops, x);
  }
  if (e.Conditional) {
    for (const k of e.Conditional.Cases ?? []) if (holds(k.Condition, look)) return colorOf(k.Value, look, palette, report);
    return e.Conditional.DefaultValue ? colorOf(e.Conditional.DefaultValue, look, palette, report) : undefined;
  }
  const got = (e.Measure || e.Aggregation) && look(e);
  if (got && typeof got.value === 'string')
    return hex(got.value, palette) ?? namedThemeColor(got.value, report) ?? (CSS_NAMES.has(got.value.toLowerCase()) ? got.value : undefined);
  return undefined;
}
const CSS_NAMES = new Set(['red', 'green', 'blue', 'orange', 'yellow', 'black', 'white', 'gray', 'grey', 'purple', 'pink', 'brown', 'transparent']);

/** A value from a rule: the icon of the first case that holds, say. */
export function valueOf(e: Json, look: Lookup): Value | undefined {
  if (!e) return undefined;
  if (e.Literal) { const v = lit({ Literal: e.Literal }); return v instanceof Date ? null : v; }
  if (e.Conditional) { for (const k of e.Conditional.Cases ?? []) if (holds(k.Condition, look)) return valueOf(k.Value, look); return e.Conditional.DefaultValue ? valueOf(e.Conditional.DefaultValue, look) : undefined; }
  const got = look(e);
  return got?.value;
}

function holds(c: Json, look: Lookup): boolean {
  if (!c) return false;
  if (c.And) return holds(c.And.Left, look) && holds(c.And.Right, look);
  if (c.Or) return holds(c.Or.Left, look) || holds(c.Or.Right, look);
  if (c.Not) return !holds(c.Not.Expression, look);
  const k = c.Comparison;
  if (!k) return false;
  const side = (x: Json): Value | undefined => {
    if (x?.Literal) { const v = lit({ Literal: x.Literal }); return v instanceof Date ? new DateTime(v.getTime() / 86400000 + 25569) : v; }
    if (x?.RangePercent) {
      // A percent of the way between the lowest and the highest value.
      const g = look(k.Left), p = Number(x.RangePercent.Percent ?? 0);
      return g ? g.min + (g.max - g.min) * p : undefined;
    }
    return look(x)?.value;
  };
  const a = side(k.Left), b = side(k.Right);
  if (a === undefined || b === undefined || a === null || b === null) return false;
  const d = compare(a, b);
  return [d === 0, d > 0, d >= 0, d < 0, d <= 0][k.ComparisonKind] ?? false;
}

/** Icons by name, drawn as small symbols: the shape from the name, the colour from its level. */
export function iconOf(name: Value | undefined): { ch: string; color: string; } | undefined {
  if (typeof name !== 'string' || !name) return undefined;
  const n = name.replace(/^Shape/, '');
  const level = /High|Up|Green|Full|Check/.test(n) ? 2 : /Medium|Mid|Right|Yellow|Half|Exclamation|ThreeQuarter/.test(n) ? 1 : /Low|Down|Red|Empty|Quarter|X$|Cross/.test(n) ? 0 : 1;
  const color = /Gray|Grey/.test(n) ? '#999' : ['#d64550', '#e8b400', '#20a060'][level];
  if (/SignalBar/.test(n)) { const bars = /Full/.test(n) ? 4 : /ThreeQuarter|ThreeBar/.test(n) ? 3 : /Half|TwoBar/.test(n) ? 2 : /Quarter|OneBar/.test(n) ? 1 : 0; return { ch: '▮'.repeat(bars) + '▯'.repeat(4 - bars), color: '#444' }; }
  if (/Star/.test(n)) return { ch: /Empty/.test(n) ? '☆' : '★', color: '#e8b400' };
  if (/Flag/.test(n)) return { ch: '⚑', color };
  if (/Arrow|Triangle/.test(n)) return { ch: ['▼', '▶', '▲'][/Up|High/.test(n) ? 2 : /Down|Low/.test(n) ? 0 : 1], color };
  if (/Symbol|Check|Exclamation|X$|Cross/.test(n)) return { ch: ['✖', '!', '✔'][level], color };
  if (/Sign|Diamond/.test(n)) return { ch: ['◆', '▲', '●'][level], color };
  return { ch: '●', color };
}

/** A key that names an input the same way inputsOf does. */
export function keyOf(e: Json): string {
  return e?.SelectRef ? `sel:${e.SelectRef.ExpressionName}` : JSON.stringify(fieldOf(e));
}

/** Resolve symbolic gradient stops against the active themes without changing
 * the stored expression. Apply this once per rule, not once per row. */
export function gradientTheme(property: Json, report?: ColorTheme): Json {
  const e = property?.solid?.color?.expr ?? property?.solid?.color ?? property?.expr ?? property;
  const fill = e?.FillRule,
    rule = fill?.FillRule;
  const key = rule?.linearGradient3 ? 'linearGradient3' : 'linearGradient2';
  const gradient = rule?.[key];
  if (!gradient) return property;
  const fluent = /^Fluent2/i.test(report?.baseTheme ?? '');
  const colors: Record<string, string> = fluent ? { minColor: '#FCE4D6', midColor: '#FAFAFA', maxColor: '#D4EDFC' } : {};
  for (const theme of report?.styleThemes ?? []) {
    for (const [name, prop] of [
      ['minColor', 'minimum'],
      ['midColor', 'center'],
      ['maxColor', 'maximum'],
    ]) {
      if (typeof theme?.[prop] === 'string' && /^#[0-9a-f]{6}$/i.test(theme[prop])) colors[name] = theme[prop];
    }
  }
  const out = { ...gradient };
  for (const k of ['min', 'mid', 'max']) {
    const token = lit(gradient[k]?.color);
    if (typeof token !== 'string' || !Object.hasOwn(colors, token)) continue;
    out[k] = { ...gradient[k], color: { Literal: { Value: "'" + colors[token] + "'" } } };
  }
  const expr = { ...e, FillRule: { ...fill, FillRule: { ...rule, [key]: out } } };
  if (property?.solid?.color) {
    const { solid } = property;
    return { ...property, solid: { ...solid, color: solid.color.expr ? { ...solid.color, expr } : expr } };
  }
  return property?.expr ? { ...property, expr } : expr;
}
