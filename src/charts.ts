import type { Extent, WaterfallStep, AxisScale, NumberStyle, ScaleBounds } from './axisLayout.js';
import { bands, pointScale, chartNumber, chartUnit, dateTicks, linearScale, lineLabelIndices, logScale, ribbons, smoothLine, splitScale, stackValue, tickStep } from './axisLayout.js';

// Charts as SVG, drawn to a box in pixels.
import type { GradientStop } from './rules.js';
import { compare, DateTime, format, text, type Value } from 'daxlang';

export const PALETTE = ['#118DFF', '#12239E', '#E66C37', '#6B007B', '#E044A7', '#744EC2', '#D9B300', '#D64550'];
const NS = 'http://www.w3.org/2000/svg';
type Attrs = Record<string, string | number>;
export function svg(tag: string, a: Attrs = {}, ...kids: (Node | string)[]): SVGElement {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(a)) e.setAttribute(k, typeof v === 'number' ? String(Math.round(v * 100) / 100) : v);
  e.append(...kids);
  return e;
}
export interface ChartData { labels: string[]; series: Series[]; w: number; h: number; legend?: boolean }
export const toNum = (v: Value): number | null => (v === null || typeof v === 'string' ? null : typeof v === 'boolean' ? Number(v) : v instanceof DateTime ? v.v : Number.isFinite(v) ? v : null);

/** A short number: 1.2K, 3.4M. */
export function short(n: number, f?: string): string {
  if (f && /%/.test(f)) return format(n, /\.0/.test(f) ? '0.0%' : '0%');
  const a = Math.abs(n), sign = f && /[$€£¥]/.exec(f)?.[0] && /^[^#0]*[$€£¥]/.test(f.replace(/["\\]/g, '')) ? /[$€£¥]/.exec(f)![0] : '';
  const cut = (x: number, s: string) => `${n < 0 ? '-' : ''}${sign}${Number((a / x).toPrecision(3))}${s}`;
  if (a >= 1e12) return cut(1e12, 'T');
  if (a >= 1e9) return cut(1e9, 'bn');
  if (a >= 1e6) return cut(1e6, 'M');
  if (a >= 1e4) return cut(1e3, 'K');
  return sign + String(Number(n.toFixed(2)));
}
export function show(v: Value, f?: string): string {
  if (v === null) return '';
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return Number.isNaN(v) ? 'NaN' : v > 0 ? 'Infinity' : '-Infinity';
    if (f) {
      // Very long optional fractions can make the library's decimal shift
      // produce a second exponent. Retain fixed places and trim insignificant #.
      if (f.includes('####')) {
        const places = Math.max(0, 15 - String(Math.trunc(Math.abs(v))).length);
        const limit = /[$€£¥]/.test(f) ? Math.min(4, places) : places;
        f = f.replace(/\.(0*)(#{4,})/g, (_, zeros: string, digits: string) => {
          const fraction = zeros + digits.slice(0, Math.max(0, limit - zeros.length));
          return fraction ? '.' + fraction : '';
        });
      }
      const result = format(v, f);
      if (!result.includes('NaN')) return result;
    }
    return Number.isInteger(v) ? v.toLocaleString('en-US') : v.toLocaleString('en-US', { maximumFractionDigits: 2 });
  }
  if (v instanceof DateTime && f) { const day = Math.abs(v.v - Math.round(v.v)) < 1e-9 && /^(G|General Date)$/i.test(f); return format(v, day ? 'Short Date' : f.replace(/^G$/, 'General Date')); }
  return typeof v === 'boolean' ? (v ? 'True' : 'False') : text(v);
}

const textW = (s: string, size = 11) => { let w = 0; for (const c of s) w += c.charCodeAt(0) > 0x2e80 ? size : size * 0.55; return w; };
const tip = (t: string) => svg('title', {}, t);

interface AxisStyle extends ScaleBounds, NumberStyle {
  bold?: boolean;
  italic?: boolean;
  color?: string;
  size?: number;
  grid?: boolean;
  gridColor?: string;
  gridWidth?: number;
  gridStyle?: string;
}
interface LegendStyle {
  position?: string;
  color?: string;
  size?: number;
  title?: string;
  lineIcons?: boolean;
}
export interface Series {
  name: string;
  values: (number | null)[];
  color: string;
  format?: string;
  /** Values in the active cross-highlight. */
  hl?: (number | null)[];
  /** Per-point colour rules. */
  colors?: (string | undefined)[];
  line?: boolean;
  second?: boolean;
  stepped?: boolean;
  dash?: string;
  marker?: boolean;
  strokeWidth?: number;
  smooth?: boolean;
  shade?: boolean;
  segmentGradient?: boolean;
  border?: string;
  markerShape?: string;
  markerSize?: number;
  join?: string;
  opacity?: number;
  labelStyle?: NumberStyle & { show?: boolean; position?: string; size?: number; color?: string; background?: boolean };
  error?: { percent: number; shade?: boolean; opacity: number };
}
export type Stack = 'none' | 'stacked' | 'full';
export interface AxisTitle {
  text: string;
  size: number;
  color?: string;
  bold?: boolean;
}
export interface RefLine {
  value?: number;
  color: string;
  pattern?: string;
  width?: number;
  label?: string;
  labelColor?: string;
  right?: boolean;
  under?: boolean;
  second?: boolean;
  /** Trend or prediction per category, optionally with a confidence band. */
  values?: (number | null)[];
  band?: { lo: (number | null)[]; hi: (number | null)[] };
}
export interface BarOptions {
  horizontal?: boolean;
  stack?: Stack;
  area?: boolean;
  onPick?: (i: number) => void;
  picked?: Set<number>;
  labels?: boolean;
  refs?: RefLine[];
  logarithmic?: boolean;
  hideValues?: boolean;
  hideCategory?: boolean;
  totalLabels?: boolean;
  categoryGroups?: string[];
  categoryTiers?: string[][];
  categoryTitle?: AxisTitle;
  valueTitle?: AxisTitle;
  gradient?: { stops: GradientStop[]; format?: string; below?: boolean };
  language?: string;
  precision?: number;
  displayUnits?: number;
  fluent?: boolean;
  hidePrimaryTicks?: boolean;
  hideSecondaryTicks?: boolean;
  hideScroll?: boolean;
  scroll?: ((value: number) => void)[];
  legendStyle?: LegendStyle;
  valueAxis?: AxisStyle;
  categoryAxis?: AxisStyle;
  secondaryAxis?: AxisStyle;
  secondaryTitle?: AxisTitle;
  separate?: boolean;
  scalar?: { values: number[]; date: boolean; calendar?: boolean };
  preferredWidth?: number;
  maxMargin?: number;
  padding?: number;
  initialEnd?: boolean;
  ribbon?: boolean;
  totalStyle?: NumberStyle;
  compact?: boolean;
  referenceDates?: {
    value: number;
    color: string;
    label?: string;
    labelColor?: string;
    right: boolean;
    shade?: string;
    opacity: number;
    after: boolean;
    shadeOpacity: number;
  }[];
}
const limit = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const fontCss = (size: number, color = '#605E5C') => 'font-size:' + size + 'px;fill:' + color;

function marker(shape: string | undefined, x: number, y: number, radius: number, color: string, opacity: number, title?: string) {
  const fill = { fill: color, 'fill-opacity': opacity };
  const r = radius;
  const node = (() => {
    switch (shape?.toLowerCase()) {
      case 'square':
        return svg('rect', { x: x - r, y: y - r, width: 2 * r, height: 2 * r, ...fill });
      case 'diamond':
        return svg('path', { d: `M${x - r},${y}l${r},${-r} ${r},${r} ${-r},${r}Z`, ...fill });
      case 'triangle':
        return svg('path', { d: `M${x},${y - r}l${r},${2 * r} ${-2 * r},0Z`, ...fill });
      case 'longdash':
      case 'dash':
        return svg('rect', { x: x - r, y: y - 1, width: r * 2, height: 2, ...fill });
      default:
        return svg('circle', { cx: x, cy: y, r, ...fill });
    }
  })();
  if (title) node.append(tip(title));
  return node;
}

/** Draw legend entries before reserving the remaining area for the plot.
 * Legend positions in PBIX refer to chart edges, not to plot edges. */
function frame(c: ChartData, o: BarOptions) {
  const root = svg('svg', { viewBox: `0 0 ${c.w} ${c.h}`, width: c.w, height: c.h, role: 'img', class: 'pv-svg' });
  let left = 0,
    top = 0,
    width = c.w,
    height = c.h;
  if (c.legend && c.series.length && c.w > 68 && c.h > 42) {
    const legend = o.legendStyle ?? {},
      pos = legend.position || 'Top';
    const size = legend.size ?? 12,
      color = legend.color ?? '#252423';
    const row = Math.ceil(size + (/^(Left|Right)/i.test(pos) ? 12 : 16)),
      r = 5;
    const side = /^(Left|Right)/i.test(pos);
    const entries = c.series.map((s, i) => ({ series: s as Series | undefined, index: i, text: s.name }));
    if (legend.title) entries.unshift({ series: undefined, index: -1, text: legend.title });
    const allowance = side ? Math.max(42, c.w * 0.33) : Math.min(c.w - 8, Math.max(115, c.w * 0.38));
    const items = entries.map(({ series: s, index, text }) => {
      const inset = s ? (legend.lineIcons && s.line ? 26 : r * 2 + 3) : 0;
      const label = fitLabel(text, allowance - inset - 6, size);
      const w = labelWidth(label, size) + inset + (s ? 6 : 11);
      return { s, index, text, label, w, inset };
    });
    const panel = svg('g', { class: 'pv-chart-legend' });
    const append = (item: (typeof items)[number], x: number, y: number) => {
      const { s, index, text, label, inset } = item;
      if (s) {
        if (legend.lineIcons && s.line) panel.append(svg('line', { x1: x, y1: y, x2: x + 21, y2: y, stroke: s.color, 'stroke-width': 2 }));
        panel.append(marker(s.marker ? s.markerShape : undefined, x + (inset > 20 ? 10 : r), y, r, s.color, 1));
      }
      panel.append(
        svg(
          'text',
          {
            x: x + inset,
            y: y + 0.34 * size,
            class: 'pv-t',
            style: fontCss(size, color) + (s ? '' : ';font-weight:600'),
            ...(s ? { 'data-series-index': index } : {}),
          },
          label,
          tip(text)
        )
      );
    };
    if (side) {
      const w = Math.min(allowance, Math.max(...items.map(item => item.w))) + 4;
      const h = Math.min(c.h, items.length * row);
      const x = /^Left/i.test(pos) ? 0 : c.w - w + 3;
      const y = /Center/i.test(pos) ? (c.h - h) / 2 : 0;
      items.forEach((item, i) => {
        if ((i + 0.8) * row <= h) append(item, x, y + row * (i + 0.5));
      });
      if (!x) left += w;
      width -= w;
    } else if (items.length > 6 && items.reduce((w, item) => w + item.w, 0) > c.w) {
      const count = Math.max(1, Math.floor((c.w - 31) / (size * 6)));
      const step = (c.w - 31) / count;
      const bottom = /^Bottom/i.test(pos),
        cy = (bottom ? c.h - row : 0) + row / 2;
      const render = (start: number) => {
        panel.replaceChildren();
        for (const [j, item] of items.slice(start, start + count).entries()) {
          append({ ...item, label: fitLabel(item.text, step - item.inset, size) }, 16 + j * step, cy);
        }
        for (const dir of [-1, 1]) {
          if (dir < 0 ? start === 0 : start + count >= items.length) continue;
          const x = dir > 0 ? c.w - 8 : 8;
          const button = svg(
            'g',
            { role: 'button', tabindex: 0, 'aria-label': dir > 0 ? '→' : '←', style: 'cursor:pointer' },
            svg('rect', { x: x - 8, y: cy - 11, width: 16, height: 22, fill: 'transparent' }),
            svg('path', { d: `M${x - dir * 3} ${cy - 5}l${dir * 5} 5l${-dir * 5} 5Z`, fill: color })
          );
          const move = () => render(limit(start + dir * count, 0, items.length - count));
          button.addEventListener('click', move);
          button.addEventListener('keydown', e => {
            if (e.key === ' ' || e.key === 'Enter') {
              e.preventDefault();
              move();
            }
          });
          panel.append(button);
        }
      };
      render(0);
      if (!bottom) top += row;
      height -= row;
    } else {
      const lines: (typeof items)[] = [[]];
      let used = 0;
      for (const item of items) {
        if (used + item.w > c.w && used) {
          if (lines.length >= (c.h > 220 ? 2 : 1)) break;
          lines.push([]);
          used = 0;
        }
        lines.at(-1)!.push(item);
        used += item.w;
      }
      const h = row * lines.length + 1;
      const lower = /^Bottom/i.test(pos);
      lines.forEach((line, j) => {
        const spare = c.w - line.reduce((n, item) => n + item.w, 0);
        let x = Math.max(0, /Center/i.test(pos) ? spare / 2 : /Right/i.test(pos) ? spare : 0);
        for (const item of line) {
          append(item, x, (lower ? c.h - h : 0) + (j + 0.5) * row);
          x += item.w;
        }
      });
      if (!lower) top += h;
      height -= h;
    }
    root.append(panel);
  }
  const plot = svg('g', { transform: `translate(${left} ${top})` });
  root.append(plot);
  return { root, plot, width: Math.max(2, width), height: Math.max(2, height) };
}

function gridLine(x1: number, y1: number, x2: number, y2: number, style: AxisStyle) {
  const stroke = style.gridColor ?? '#EDEBE9';
  const dash = style.gridStyle?.toLowerCase();
  return svg('line', {
    x1,
    y1,
    x2,
    y2,
    stroke,
    'stroke-width': style.gridWidth ?? 1,
    'stroke-dasharray': dash === 'solid' ? 'none' : dash === 'dashed' ? '5 3' : '2 3',
  });
}

function extent(series: Series[], stacked: boolean, full: boolean, zero = true): [number, number] {
  let lo = zero ? 0 : Infinity,
    hi = zero ? 0 : -Infinity;
  const value = stackValue(series, full);
  for (let i = 0; i < (series[0]?.values.length ?? 0); i++) {
    let high = 0,
      low = 0;
    for (const s of series) {
      const v = value(s, i);
      if (v == null) continue;
      if (stacked) {
        if (v < 0) low += v;
        else high += v;
      } else {
        const error = Math.abs(v) * (s.error?.percent ?? 0);
        lo = Math.min(lo, v - error);
        hi = Math.max(hi, v + error);
      }
    }
    if (stacked) {
      lo = Math.min(lo, low);
      hi = Math.max(hi, high);
    }
  }
  return lo <= hi ? [lo, hi] : [0, 1];
}

/** Domain shared by the cells of a small-multiples chart. */
export function seriesExtent(c: ChartData, o: BarOptions): [number, number] {
  const bars = c.series.filter(s => !s.line);
  return extent(bars.length ? bars : c.series.filter(s => !s.second), !!bars.length && o.stack !== 'none', o.stack === 'full');
}

/** Reserve fixed axes and legends while only the visible category bands are
 * drawn. The in-report scrollbar keeps category indices aligned with picks
 * and with the screen-only workbook, even after wheel or keyboard scrolling. */
function scrollBands(
  root: SVGElement,
  x: number,
  y: number,
  length: number,
  vertical: boolean,
  count: number,
  visible: number,
  end: boolean,
  draw: (first: number) => void,
  group?: ((value: number) => void)[],
  hidden = false
) {
  const max = Math.max(0, count - visible);
  let first = end ? max : 0;
  draw(first);
  if (!max || length < 10) return;
  const g = svg('g', {
    role: 'scrollbar',
    tabindex: 0,
    'aria-valuemin': 0,
    'aria-valuemax': max,
    'aria-orientation': vertical ? 'vertical' : 'horizontal',
    transform: `translate(${x} ${y})`,
    style: 'touch-action:none;cursor:pointer',
  });
  const thumb = Math.min(length, Math.max(12, (length * visible) / count));
  const slider = (w: number, color: string) => svg('rect', { x: 0, y: 0, width: vertical ? 8 : w, height: vertical ? w : 8, fill: color, rx: 4 });
  const handle = slider(thumb, '#B3B3B3');
  g.append(slider(length, '#F3F2F1'), handle);
  if (!hidden) root.append(g);
  const update = () => {
    handle.setAttribute(vertical ? 'y' : 'x', String(((length - thumb) * first) / max));
    g.setAttribute('aria-valuenow', String(first));
  };
  const set = (i: number) => {
    const next = limit(Math.round(i), 0, max);
    if (next === first) return false;
    first = next;
    draw(first);
    update();
    return true;
  };
  if (group) group.push(set);
  const move = (i: number) => {
    if (!group) return set(i);
    const before = first;
    for (const f of group) f(i);
    return first !== before;
  };
  update();
  root.addEventListener(
    'wheel',
    e => {
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (!e.ctrlKey && delta && move(first + Math.sign(delta) * Math.max(1, Math.min(3, Math.round(visible / 3))))) e.preventDefault();
    },
    { passive: false }
  );
  g.addEventListener('keydown', e => {
    const i: Record<string, number> = {
      Home: 0,
      End: max,
      ArrowUp: first - 1,
      ArrowDown: first + 1,
      ArrowLeft: first - 1,
      ArrowRight: first + 1,
      PageUp: first - visible,
      PageDown: first + visible,
    };
    if (Object.hasOwn(i, e.key)) {
      move(i[e.key]);
      e.preventDefault();
    }
  });
  const coord = (e: PointerEvent) => {
    const bounds = g.getBoundingClientRect();
    return length * (vertical ? (e.clientY - bounds.top) / (bounds.height || 1) : (e.clientX - bounds.left) / (bounds.width || 1));
  };
  let offset = 0;
  const drag = (e: PointerEvent) => move((max * (coord(e) - offset)) / (length - thumb || 1));
  g.addEventListener('pointerdown', e => {
    offset = e.target === handle ? coord(e) - ((length - thumb) * first) / max : thumb / 2;
    g.setPointerCapture(e.pointerId);
    drag(e);
  });
  g.addEventListener('pointermove', e => {
    if (g.hasPointerCapture(e.pointerId)) drag(e);
  });
}

const displayScales = [
  { unit: 1e12, en: 'T', ru: ' трлн' },
  { unit: 1e9, en: 'bn', ru: ' млрд' },
  { unit: 1e6, en: 'M', ru: ' млн' },
  { unit: 1e3, en: 'K', ru: ' тыс.' },
];

/** Use one magnitude across the whole scale, including the zero tick. */
export function scaleFormatter(max: number, format: string | undefined, language = 'en', units?: number) {
  const ru = /^ru/i.test(language),
    percent = format?.includes('%');
  const scale = percent ? undefined : displayScales.find(s => (units ? s.unit === units : max >= s.unit));
  const suffix = scale ? (ru ? scale.ru : scale.en) : percent ? '%' : '';
  const currency = format?.match(/[$€£¥]/)?.[0] ?? '';
  const formats = new Map<number, Intl.NumberFormat>();
  return (value: number, places?: number) => {
    const n = (value * (percent ? 100 : 1)) / (scale?.unit ?? 1);
    const abs = Math.abs(n);
    // An automatically scaled small bar should not read as zero when another
    // category sets a much larger unit for the whole chart.
    const auto = scale && abs >= 10 ? 0 : abs && abs < 0.1 ? 1 - Math.floor(Math.log10(abs)) : 2;
    const digits = Math.max(0, Math.min(12, Math.round(places ?? auto)));
    if (!formats.has(digits)) formats.set(digits, new Intl.NumberFormat(ru ? 'ru-RU' : 'en-US', { useGrouping: false, maximumFractionDigits: digits }));
    const number = formats.get(digits)!.format(abs);
    return (n < 0 && number !== '0' ? '-' : '') + currency + number + suffix;
  };
}

// SVG nodes have not been mounted yet. Measure the intended font independently.
let ruler: CanvasRenderingContext2D | null;
function labelWidth(text: string, size: number) {
  if (typeof document === 'undefined') return textW(text, size);
  ruler ??= document.createElement('canvas').getContext('2d');
  if (!ruler) return textW(text, size);
  ruler.font = size + 'px "Segoe UI", system-ui, sans-serif';
  return Math.ceil(ruler.measureText(text).width);
}

function fitLabel(text: string, room: number, size: number) {
  if (labelWidth(text, size) <= room) return text;
  const chars = Array.from(text);
  let lo = 0,
    hi = chars.length;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (labelWidth(chars.slice(0, mid).join('') + '…', size) <= room) lo = mid;
    else hi = mid;
  }
  return lo ? chars.slice(0, lo).join('').trimEnd() + '…' : '';
}

let gradientId = 0;
function gradientLegend(root: SVGElement, c: ChartData, o: BarOptions, y: number, extent: number): number {
  if (!o.gradient || c.w < 85 || c.h < 68) return 0;
  const compact = c.h < 145;
  const size = compact ? 10 : o.fluent ? 14 : c.w < 500 ? 13.3333 : 12;
  const { stops, format } = o.gradient,
    min = stops[0].value,
    max = stops.at(-1)!.value;
  if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max) return 0;
  const number = o.fluent
    ? chartNumber(Math.max(Math.abs(min), Math.abs(max)), format, o.language, { precision: 2 })
    : scaleFormatter(Math.max(extent, Math.abs(min), Math.abs(max)), format, o.language);
  let digits = 2;
  while (digits < 8 && number(min, digits) === number(max, digits)) digits++;
  const left = number(min, digits),
    right = number(max, digits);
  const id = 'pv-scale-' + ++gradientId;
  const ramp = svg(
    'linearGradient',
    { id },
    ...stops.map(s => svg('stop', { offset: Math.max(0, Math.min(1, (s.value - min) / (max - min))), 'stop-color': s.color }))
  );
  const label = (text: string) => svg('text', { class: 'pv-t', style: fontCss(size), y: y + size + 1 }, text);
  const first = label(left),
    last = label(right);
  const swatch = svg('rect', { y: y + 1, height: compact ? 12 : size * 1.5, fill: 'url(#' + id + ')' });
  const group = svg('g', { class: 'pv-gradient-legend' }, ramp, first, swatch, last);
  root.append(group);
  const x = labelWidth(left, size) + 5;
  const w = Math.min(size * 6, c.w - x - labelWidth(right, size) - 6);
  if (w < 16) {
    group.remove();
    return 0;
  }
  swatch.setAttribute('x', String(x));
  swatch.setAttribute('width', String(w));
  first.setAttribute('x', '1');
  last.setAttribute('x', String(x + w + 4));
  if (stops.length === 3 && !compact) {
    const middle = x + (w * (stops[1].value - min)) / (max - min);
    group.append(
      svg('line', { x1: middle, x2: middle, y1: y + 1, y2: y + size * 1.6, stroke: '#737373' }),
      svg('text', { x: middle, y: y + size * 2.6, class: 'pv-t', style: fontCss(size), 'text-anchor': 'middle' }, number(stops[1].value, digits))
    );
    return size * 3 + 3;
  }
  return compact ? 16 : size + 16;
}

function axisCaption(root: SVGElement, title: AxisTitle | undefined, x: number, y: number, room: number, vertical = false) {
  if (!title || room < 24) return;
  const width = labelWidth(title.text, title.size);
  const compress = width > room - 3 && width * 0.88 <= room - 3;
  root.append(
    svg(
      'text',
      {
        ...(compress ? { textLength: room - 3, lengthAdjust: 'spacingAndGlyphs' } : {}),
        class: 'pv-t pv-axis-title',
        x,
        y,
        'text-anchor': 'middle',
        style: 'font-size:' + title.size + 'px' + (title.color ? ';fill:' + title.color : '') + (title.bold ? ';font-weight:700' : ''),
        ...(vertical ? { transform: 'rotate(-90 ' + x + ' ' + y + ')' } : {}),
      },
      compress ? title.text : fitLabel(title.text, room - 3, title.size),
      tip(title.text)
    )
  );
}

/** Columns, bars, lines, areas and their mixtures. */
export function axisChart(source: ChartData, o: BarOptions): SVGElement {
  const { root, plot, width, height } = frame(source, o);
  const c = { ...source, w: width, h: height },
    n = c.labels.length;
  if (!n || c.w < 8 || c.h < 8) return root;
  const category = o.categoryAxis ?? {},
    primary = o.valueAxis ?? {},
    secondary = o.secondaryAxis ?? {};
  const compact = !!o.compact || c.h < (o.horizontal ? 145 : 100);
  const categorySize = compact && !o.fluent ? Math.min(category.size ?? 11, 11) : (category.size ?? 12);
  const valueSize = compact && !o.fluent ? Math.min(primary.size ?? 11, 11) : (primary.size ?? 12);
  const value2Size = secondary.size ?? valueSize;
  const axisFont = (size: number, style: AxisStyle) =>
    fontCss(size, style.color) + (style.bold ? ';font-weight:700' : '') + (style.italic ? ';font-style:italic' : '');
  const catFont = axisFont(categorySize, category);
  const valFont = axisFont(valueSize, primary);
  const bars = c.series.filter(s => !s.line),
    lines = c.series.filter(s => s.line);
  const stack = o.stack ?? 'none',
    full = stack === 'full';
  const value = stackValue(bars, full);
  const main = bars.length ? bars : lines.filter(s => !s.second),
    other = lines.filter(s => s.second);
  const fmt = full ? '0%' : main.find(s => s.format)?.format;
  const log = !!o.logarithmic && !bars.length && main.every(s => s.values.every(v => v == null || v > 0));
  const [low, high] = extent(main, !!bars.length && stack !== 'none', full, !log);
  let lo = low,
    hi = high;
  const secondBounds = extent(other, false, false);
  const secondMin = extent(other, false, false, false)[0];
  if (secondMin > secondBounds[1] * 0.6) secondBounds[0] = secondMin;
  const separate = other.length > 0 && splitScale([lo, hi], secondBounds, fmt, other[0]?.format, o.separate);
  if (bars.length && lines.length && !separate) {
    const [a, b] = extent(lines, false, false);
    lo = Math.min(lo, a);
    hi = Math.max(hi, b);
  }
  if ((!bars.length || (o.area && (stack === 'none' || bars.length === 1))) && !log) {
    const [a, b] = extent(main, false, false, false);
    if (a > 0 && b > a && a > b * 0.2) lo = a;
    if (b < 0 && b > a && b < a * 0.6) hi = b + (b - a) * 0.1;
  }
  for (const r of o.refs ?? [])
    if (!r.second && r.band)
      for (const v of [...r.band.lo, ...r.band.hi]) {
        if (v != null) {
          lo = lo < 0 ? Math.min(lo, v) : lo;
          hi = Math.max(hi, v);
        }
      }
  for (const r of o.refs ?? [])
    if (!r.second && r.value != null) {
      lo = Math.min(lo, r.value);
      hi = Math.max(hi, r.value);
    }
  const magnitude = Math.max(Math.abs(lo), Math.abs(hi));
  const domain = Math.max(1, Math.ceil(magnitude / tickStep(magnitude, 6)) * tickStep(magnitude, 6));
  const below = o.gradient?.below;
  const legendSpace = gradientLegend(plot, c, o, below ? c.h - (o.gradient?.stops.length === 3 ? 44 : 24) : 2, domain);
  const top = below || !legendSpace ? (compact ? 1 : 8) : legendSpace + 6;
  const bottom = c.h - (below ? legendSpace : 0);
  const roomForTitles = c.w >= 145 && (o.horizontal ? c.h >= 68 : bottom - top >= 90);
  const titleFor = (title?: AxisTitle) => (title && roomForTitles ? (compact ? { ...title, size: Math.min(title.size, c.h < 100 ? 10 : 11) } : title) : undefined);
  const categoryTitle = o.scalar && (c.h < 120 || o.compact) ? undefined : titleFor(o.categoryTitle),
    valueTitle = titleFor(o.valueTitle);
  const secondaryTitle = separate ? titleFor(o.secondaryTitle) : undefined;
  const catSpace = categoryTitle ? categoryTitle.size + (compact ? 5 : o.horizontal ? 7 : 5) : 0;
  const valSpace = valueTitle ? valueTitle.size + (compact ? 3 : 7) : 0;
  const secSpace = secondaryTitle ? secondaryTitle.size + (compact ? 3 : 7) : 0;
  const unitForTicks = (max: number, f: string | undefined, axis: AxisStyle, scale: AxisScale) => {
    const units = axis.units || (log || (max < 10000 && scale.step < 1000) ? 1 : chartUnit(max, f));
    return chartNumber(max, f, o.language, { ...axis, units, group: log || (units === 1 && Math.abs(max) >= 1000) }, log ? 1 : scale.step);
  };
  const labeler = (s: Series) => {
    const style = s.labelStyle;
    const max = s.second && separate ? Math.max(...secondBounds.map(Math.abs)) : domain;
    const denseColumns = !!o.scalar && !o.scalar.date && !s.line && n >= 20;
    const units = style?.units || o.displayUnits || (max < 10000 && !denseColumns ? 1 : chartUnit(max, s.format));
    const auto =
      units === 1
        ? undefined
        : (denseColumns && max / units < 10) || (!o.fluent && ((lines.length && bars.length) || (o.scalar?.calendar && max / units < 100) || (!o.horizontal && max / units < 10)))
          ? 1
          : o.fluent && stack === 'none' && lines.length && bars.length
            ? 1
            : units === 1000 && max / units >= 10
              ? 0
              : o.fluent && !o.horizontal && (s.line || o.area || o.ribbon) && (!bars.length || stack === 'none' || o.compact || o.area)
                ? 1
                : max / units >= 10
                  ? 0
                  : o.compact || (o.horizontal && c.w < 500)
                    ? 1
                    : 2;
    const precision = style?.precision ?? o.precision ?? auto;
    const format = chartNumber(max, s.format, o.language, { units, precision });
    return { format, size: compact && !o.fluent ? Math.min(style?.size ?? 10, 10) : (style?.size ?? 12) };
  };
  const dataLabels = new Map(c.series.map(s => [s, labeler(s)]));
  const hasLabels = (s: Series) => s.labelStyle?.show ?? o.labels;
  const placed: { x: number; y: number; w: number; h: number }[] = [];
  function appendLabel(
    group: SVGElement,
    s: Series,
    i: number,
    text: string,
    x: number,
    y: number,
    anchor: 'start' | 'middle' | 'end',
    inside: boolean,
    limitWidth = Infinity
  ) {
    const size = dataLabels.get(s)!.size;
    const labelW = labelWidth(text, size);
    if (labelW > limitWidth || y - size + 2 < top - 2 || y + 3 > bottom + 1) return;
    const left = x - (anchor === 'start' ? 0 : anchor === 'end' ? labelW : labelW / 2);
    if (left < -0.5 || left + labelW > c.w + 0.5) return;
    if (!o.horizontal) {
      if (placed.some(r => left < r.x + r.w + 0.5 && left + labelW + 0.5 > r.x && y - size < r.y && y > r.y - r.h)) return;
      placed.push({ x: left, y, w: labelW, h: size });
    }
    const bg = s.labelStyle?.background;
    if (bg) group.append(svg('rect', { x: left - 2, y: y - size, width: labelW + 4, height: size + 4, rx: 2, fill: '#fff', 'fill-opacity': 0.75 }));
    group.append(
      svg(
        'text',
        {
          'data-label-index': i,
          'data-label-series': c.series.indexOf(s),
          'text-anchor': anchor,
          class: 'pv-t',
          x,
          y,
          style: fontCss(size, s.labelStyle?.color ?? (inside && !bg ? '#fff' : '#605E5C')),
        },
        text
      )
    );
    return true;
  }
  if (o.horizontal) {
    const axis = (o.hideValues ? 2 : compact ? 15 : valueSize + 12) + valSpace;
    const plotHeight = Math.max(1, bottom - top - axis);
    const cluster = stack === 'none' ? bars.length : 1;
    const step = Math.min(plotHeight, Math.max(o.preferredWidth ?? 20, categorySize + 5, cluster * 9));
    const row = bands(plotHeight, n, step, o.padding ?? 0.2, o.fluent ? 0.15 : 0.3);
    const scroll = row.shown < n;
    const usable = c.w - (scroll ? 10 : 0);
    const cap = o.compact
      ? Math.min(118, c.w * 0.56)
      : Math.max(n <= 2 && o.gradient ? usable * 0.4 : 0, usable * (o.maxMargin ?? 0.32) + (o.fluent ? 0 : o.maxMargin && o.maxMargin > 0.3 ? 12 : 7));
    const categoryWidth = o.hideCategory
      ? 0
      : Math.min(cap, Math.max(0, ...c.labels.map(l => labelWidth(l, categorySize))) + (c.labels.some(Boolean) ? (o.fluent ? 18 : 14) : 0));
    const lw = categoryWidth + catSpace;
    const outside = (s: Series) => (stack === 'none' || bars.length === 1) && !/^inside|^center/i.test(s.labelStyle?.position ?? '');
    let pos = 0,
      neg = 0;
    for (const s of bars)
      if (hasLabels(s) && outside(s)) {
        const { format, size } = dataLabels.get(s)!;
        for (const v of s.values)
          if (v != null) {
            const w = labelWidth(format(v), size) + 9;
            if (v < 0) neg = Math.max(neg, w);
            else pos = Math.max(pos, w);
          }
      }
    const labelsFit = neg + pos + lw < usable - 12;
    if (!labelsFit) neg = pos = 0;
    const target = limit(Math.floor((usable - lw - pos * 0.45 - neg * 0.45) / 103), 1.6, 8);
    const bounds = { ...primary };
    if (bounds.start != null && bounds.start > 0 && bounds.end == null && hi > bounds.start && !full) {
      bounds.end = hi;
    } else if (bounds.end == null && hi > 0 && lo === 0 && !full && !o.hideValues && target >= 3 && !o.fluent) {
      const step = tickStep(hi - lo, target * 2);
      bounds.end = Math.ceil(hi / step) * step;
    }
    const scale = linearScale([lo, hi], target, bounds, full);
    const tick = unitForTicks(Math.max(Math.abs(scale.lo), Math.abs(scale.hi)), fmt, primary, scale);
    const tickL = o.hideValues ? 0 : labelWidth(tick(scale.lo), valueSize) / 2 + 2;
    const tickR = o.hideValues ? 0 : labelWidth(tick(scale.hi), valueSize) / 2 + 3;
    const usableRange = Math.max(1, usable - lw - neg - pos);
    // An explicit minimum can put the zero baseline outside the plot.
    // Do not reserve a label gutter for that clipped part of the axis.
    const before = Math.max(0, neg - usableRange * limit(scale.fraction(lo), 0, 1));
    const after = Math.max(0, pos - usableRange * (1 - limit(scale.fraction(hi), 0, 1)));
    const x0 = Math.max(lw + before + 2, tickL);
    const right = o.fluent && o.hideValues && !o.compact ? after * 0.65 : after;
    const x1 = Math.max(x0 + 1, usable - Math.max(right, tickR, 3));
    const X = (v: number) => x0 + limit(scale.fraction(v), 0, 1) * (x1 - x0);
    const y1 = top + plotHeight;
    let tickEnd = -Infinity;
    if (!o.hideValues)
      for (const k of primary.invert ? [...scale.ticks].reverse() : scale.ticks) {
        const label = tick(k),
          half = labelWidth(label, valueSize) / 2,
          x = X(k);
        if (x - half < tickEnd || x + half > c.w || x - half < 0) continue;
        tickEnd = x + half + 4;
        if (primary.grid !== false) plot.append(gridLine(x, top, x, y1, primary));
        plot.append(svg('text', { x, y: y1 + (compact ? 10 : 14), class: 'pv-t', style: valFont, 'text-anchor': 'middle' }, label));
      }
    if (categoryTitle) {
      const room = bottom - top;
      const size = Math.max(9, Math.min(categoryTitle.size, (categoryTitle.size * (room - 4)) / Math.max(1, labelWidth(categoryTitle.text, categoryTitle.size))));
      const captionHeight = Math.min(room, Math.max(plotHeight, labelWidth(categoryTitle.text, size) + 4));
      axisCaption(plot, { ...categoryTitle, size }, catSpace - (compact ? 4 : 6), top + captionHeight / 2, captionHeight, true);
    }
    axisCaption(plot, valueTitle, (x0 + x1) / 2, bottom - 4, x1 - x0);
    for (const ref of o.refs ?? [])
      if (ref.value != null && ref.value >= scale.lo && ref.value <= scale.hi) {
        const x = X(ref.value);
        plot.append(
          svg(
            'line',
            { x1: x, x2: x, y1: top, y2: y1, stroke: ref.color, 'stroke-width': ref.width ?? 1.5, ...(ref.pattern ? { 'stroke-dasharray': ref.pattern } : {}) },
            tip(ref.label ?? '')
          )
        );
        if (ref.label) plot.append(svg('text', { x: x + 3, y: top + 12, class: 'pv-t', style: fontCss(valueSize, ref.color) }, ref.label));
      }
    const content = svg('g');
    plot.append(content);
    const totalFormat = chartNumber(magnitude, fmt, o.language, o.totalStyle);
    const draw = (first: number) => {
      content.replaceChildren();
      for (let i = first; i < first + row.shown; i++) {
        const l = c.labels[i],
          cy = top + row.centre(i - first);
        const g = svg('g', { class: o.picked?.size && !o.picked.has(i) ? 'pv-off' : '' });
        if (!o.hideCategory && l)
          g.append(
            svg(
              'text',
              { x: lw - 6, y: cy + categorySize * 0.33, class: 'pv-t', style: catFont, 'data-category-index': i, 'text-anchor': 'end' },
              fitLabel(l, Math.max(1, categoryWidth - (categoryWidth === cap && !o.fluent && n > 2 ? ((o.maxMargin ?? 0.25) >= 0.39 ? 17 : 14) : 7)), categorySize),
              tip(l)
            )
          );
        let positive = 0,
          negative = 0;
        const each = row.width / cluster,
          firstY = cy - row.width / 2;
        bars.forEach((s, k) => {
          const v = value(s, i);
          if (v == null) return;
          const from = stack === 'none' ? 0 : v >= 0 ? positive : negative,
            to = from + v;
          if (v >= 0) positive = to;
          else negative = to;
          const y = firstY + (stack === 'none' ? k * each : 0),
            hh = Math.max(0.5, each - (cluster > 1 && o.fluent ? 1 : 0));
          const fill = s.colors?.[i] ?? s.color;
          const hv = s.hl ? value(s, i, s.hl[i] ?? 0) : undefined;
          const width = Math.abs(X(to) - X(from)),
            start = Math.min(X(to), X(from));
          const label = show(s.values[i], s.format);
          g.append(
            svg(
              'rect',
              {
                x: start,
                y,
                width,
                height: hh,
                fill,
                ...(s.border ? { stroke: s.border, 'stroke-width': 1 } : {}),
                'fill-opacity': hv != null ? 0.35 : (s.opacity ?? 1),
              },
              tip(l + '\n' + s.name + ': ' + label + (hv != null ? ' (' + show(s.hl![i], s.format) + ')' : ''))
            )
          );
          if (hv)
            g.append(svg('rect', { x: Math.min(X(from), X(from + hv)), y, width: Math.abs(X(from + hv) - X(from)), height: hh, fill, 'pointer-events': 'none' }));
          if (!hasLabels(s)) return;
          const { format, size } = dataLabels.get(s)!;
          if (hh < size * 0.62) return;
          const inside = !outside(s) || !labelsFit || (X(to) + labelWidth(format(s.values[i]!), size) + 7 > usable && v >= 0);
          const pointRight = X(to) >= X(from),
            dir = pointRight ? 1 : -1;
          const end = inside && (o.fluent || /InsideEnd/i.test(s.labelStyle?.position ?? ''));
          const base = inside && /InsideBase/i.test(s.labelStyle?.position ?? '');
          const x = !inside ? X(to) + dir * 6 : end ? X(to) - dir * 5 : base ? X(from) + dir * 5 : start + width / 2;
          const anchor = end ? (pointRight ? 'end' : 'start') : !inside || base ? (pointRight ? 'start' : 'end') : 'middle';
          appendLabel(g, s, i, format(s.values[i]!), x, y + hh / 2 + size * 0.34, anchor, inside, inside ? width - 5 : Infinity);
        });
        if (o.totalLabels && stack === 'stacked' && positive) {
          const x = X(positive) + 6,
            t = totalFormat(positive);
          if (x + labelWidth(t, 12) <= usable) g.append(svg('text', { x, y: cy + 4, 'data-label-index': i, class: 'pv-t', style: fontCss(12) }, t));
        }
        click(g, o, i);
        content.append(g);
      }
    };
    scrollBands(plot, c.w - 9, top, plotHeight, true, n, row.shown, !!o.initialEnd, draw);
    return root;
  }

  // Value ticks, category spacing and titles all need the same plot bounds.
  const dualLines = separate && !bars.length;
  const available = bottom - top - catSpace - (o.categoryGroups ? 65 : 20);
  const target =
    o.compact && !o.horizontal
      ? hi - lo >= 10e6 && !o.scalar
        ? 1.3
        : 2
      : limit(Math.round(available / (dualLines ? 91 : separate ? 46 : o.fluent && !o.scalar && !lines.some(s => s.marker) ? 86 : 63)), dualLines ? 1.5 : 2, 8);
  const bounds = { ...primary };
  if ((o.totalLabels || (stack === 'stacked' && bars.length > 1 && !lines.length)) && !bounds.end && hi > 0) {
    const step = tickStep(hi - lo, 6);
    bounds.end = Math.ceil(hi / step) * step;
  }
  const scale = log ? logScale([lo, hi], Math.max(4, target), primary) : linearScale([lo, hi], target, bounds, full);
  const scale2 = separate ? linearScale(secondBounds, Math.min(target, dualLines || o.compact ? 1.5 : 4), secondary) : scale;
  const tick = unitForTicks(Math.max(Math.abs(scale.lo), Math.abs(scale.hi)), fmt, primary, scale);
  const tick2 = unitForTicks(Math.max(Math.abs(scale2.lo), Math.abs(scale2.hi)), other[0]?.format, secondary, scale2);
  const cat = o.scalar?.values;
  const continuous = cat && cat.length === n && cat[n - 1] > cat[0] && cat.every((x, i) => Number.isFinite(x) && (!i || cat[i - 1] < x));
  const leftPad = !o.hideValues ? Math.max(...scale.ticks.map(k => labelWidth(tick(k), valueSize)), 0) + 10 : o.fluent && !o.compact && !o.scalar ? 16 : 0;
  const rightPad = separate && !o.hideValues ? Math.max(...scale2.ticks.map(k => labelWidth(tick2(k), value2Size)), 0) + 10 : 4;
  const x0 = Math.min(c.w * 0.45, valSpace + leftPad),
    x1 = Math.max(x0 + 1, c.w - Math.min(c.w * 0.4, rightPad + secSpace));
  const span = x1 - x0;
  const cluster = stack === 'none' ? Math.max(1, bars.length) : 1;
  const minStep = continuous || (o.compact && !o.fluent) || (o.fluent && o.hideValues) ? 0 : Math.min(span, Math.max(o.preferredWidth ?? 20, cluster * 5));
  const numberColumns = continuous && bars.length > 0 && !o.scalar?.date;
  const band = bands(span, n, minStep, o.padding ?? 0.2, numberColumns ? 0 : o.fluent ? 0.15 : bars.length && !o.area ? 0.3 : 0);
  const scroll = band.shown < n;
  const longest = Math.min(200, Math.max(0, ...c.labels.map(l => labelWidth(l, categorySize))));
  const tiers = o.categoryTiers ?? (o.categoryGroups ? [o.categoryGroups] : []);
  const wrapCategory = !continuous && !compact && longest > band.step * 0.94 && band.step >= 3 * categorySize &&
    c.labels.every(label => {
      if (labelWidth(label, categorySize) < band.step - 3) return true;
      const [a, ...b] = label.split(' ');
      return b.length && Math.max(labelWidth(a, categorySize), labelWidth(b.join(' '), categorySize)) <= band.step - 2;
    });
  const angle = continuous || wrapCategory || longest <= band.step * 0.94 ? 0
    : o.categoryTiers ? (band.step < categorySize * 2.4 && !c.labels.some(l => l.includes(' ')) ? 90 : 0)
    : o.compact || o.categoryGroups || band.step <= 23 ? 90 : o.fluent ? 35 : 45;
  const legendBottom = bottom - (scroll && !o.hideScroll ? 11 : 0);
  const maxLabel = o.compact ? Math.min(c.h * 0.64, 112) : Math.max(23, Math.min(c.h * (o.maxMargin ?? 0.27) + (angle === 90 ? 3 : 8), 120));
  const categoryHeight = o.hideCategory
    ? o.compact
      ? 8
      : 2
    : !angle
      ? categorySize + 5 + (o.categoryTiers && longest > band.step - 6 ? categorySize + 14 : wrapCategory ? categorySize + 3 : 0)
      : Math.min(maxLabel, longest * Math.sin((angle * Math.PI) / 180) + categorySize + 8);
  const y0 = Math.max(top + 3, legendBottom - catSpace - categoryHeight - tiers.length * (categorySize + 7));
  const reserve = o.totalLabels || (o.fluent && !!o.labels) || (o.labels && !lines.length);
  const outsideSize = o.hideValues && !lines.length && !o.compact && (stack === 'none' || bars.length === 1)
    ? Math.max(0, ...bars.filter(s => hasLabels(s) && !/inside|center/i.test(s.labelStyle?.position ?? '')).map(s => dataLabels.get(s)!.size + 4))
    : 0;
  const y1 = Math.min(y0 - 1, top + Math.max(outsideSize, reserve && !log ? (o.totalLabels ? 16 : o.compact ? 5 : 8) : 1));
  const Y = (v: number) => y0 - limit(scale.fraction(v), 0, 1) * (y0 - y1);
  const Y2 = (v: number) => y0 - limit(scale2.fraction(v), 0, 1) * (y0 - y1);
  if (!o.hideValues) {
    let lastY = Infinity;
    for (const k of primary.invert ? [...scale.ticks].reverse() : scale.ticks) {
      const y = Y(k);
      if (lastY - y < valueSize + 4) continue;
      lastY = y;
      if (primary.grid !== false) plot.append(gridLine(x0, y, x1, y, primary));
      if (!o.hidePrimaryTicks)
        plot.append(
          svg('text', { x: x0 - 6, y: y + valueSize * 0.34, 'text-anchor': 'end', class: 'pv-t', style: valFont }, fitLabel(tick(k), x0 - valSpace - 6, valueSize))
        );
    }
    if (separate && !o.hideSecondaryTicks) {
      let lastY = Infinity;
      for (const k of secondary.invert ? [...scale2.ticks].reverse() : scale2.ticks) {
        const y = Y2(k);
        if (lastY - y < value2Size + 4) continue;
        lastY = y;
        plot.append(
          svg(
            'text',
            { x: x1 + 6, y: y + value2Size * 0.34, class: 'pv-t', style: fontCss(value2Size, secondary.color) },
            fitLabel(tick2(k), c.w - x1 - secSpace - 6, value2Size)
          )
        );
      }
    }
  }
  axisCaption(plot, categoryTitle, (x0 + x1) / 2, legendBottom - 4, span);
  axisCaption(plot, valueTitle, valSpace - 6, (y1 + y0) / 2, y0 - y1, true);
  axisCaption(plot, secondaryTitle, c.w - 5, (y1 + y0) / 2, y0 - y1, true);

  const categoryPad = continuous ? Math.min(span * (numberColumns ? 0.25 : 0.21), numberColumns ? band.step * 0.5 : bars.length && !o.area ? band.step * 0.78 : o.scalar?.date ? 16 : 10) : 0;
  const scalarX = (v: number) => x0 + categoryPad + ((span - categoryPad * 2) * (v - cat![0])) / (cat![n - 1] - cat![0]);
  if (continuous) {
    if (!o.hideCategory) {
      const count = Math.max(1, Math.round(span / (o.scalar?.date ? 80 : numberColumns && n > 20 ? 176 : 130)));
      const ticks = o.scalar?.date
        ? dateTicks([cat[0], cat[n - 1]], count, o.language)
        : linearScale([cat[0], cat[n - 1]], cat.every(Number.isInteger) ? Math.min(count, cat[n - 1] - cat[0]) : count, { start: cat[0], end: cat[n - 1] }).ticks.map(value => ({ value, text: String(value) }));
      let last = -Infinity;
      for (const { value: v, text } of ticks) {
        const half = labelWidth(text, categorySize) / 2,
          x = limit(scalarX(v), half + 1, c.w - half - 1);
        if (x - half < last || (o.scalar?.date && scalarX(v) - half < 0 && ticks.length > 1 && ticks[1].value - v < 45)) continue;
        last = x + half + 4;
        if (category.grid) plot.append(gridLine(scalarX(v), y1, scalarX(v), y0, category));
        plot.append(svg('text', { x, y: y0 + categorySize + 4, 'text-anchor': 'middle', class: 'pv-t', style: catFont }, text));
      }
    }
    for (const r of o.referenceDates ?? []) {
      const x = scalarX(r.value);
      if (x < x0 || x > x1) continue;
      if (r.shade)
        plot.append(svg('rect', { x: r.after ? x : x0, y: y1, width: r.after ? x1 - x : x - x0, height: y0 - y1, fill: r.shade, 'fill-opacity': r.shadeOpacity }));
      plot.append(svg('line', { x1: x, x2: x, y1, y2: y0, stroke: r.color, 'stroke-opacity': r.opacity, 'stroke-dasharray': '2 3' }));
      if (r.label)
        plot.append(
          svg(
            'text',
            { x: x + (r.right ? 4 : -4), y: y1 + 12, 'text-anchor': r.right ? 'start' : 'end', class: 'pv-t', style: fontCss(11, r.labelColor) },
            fitLabel(r.label, r.right ? x1 - x : x - x0, 11)
          )
        );
    }
  }

  const ranked = o.ribbon ? ribbons(bars) : undefined;
  const layer = svg('g');
  plot.append(layer);
  type Point = [number, number];
  const path = (pts: (Point | null)[]) => {
    let d = '',
      pen = false;
    for (const p of pts) {
      if (!p) {
        pen = false;
        continue;
      }
      d += (pen ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1);
      pen = true;
    }
    return d;
  };
  const draw = (first: number) => {
    layer.replaceChildren();
    placed.length = 0;
    const indices = Array.from({ length: band.shown }, (_, i) => first + i);
    const X = (i: number) => (continuous ? scalarX(cat[i]) : x0 + band.centre(i - first));
    const width = numberColumns ? Math.min(band.width, ...indices.slice(1).map(i =>
      Math.max(1, (X(i) - X(i - 1)) * (1 - (o.padding ?? 0.2))))) : band.width;
    const stem = (x: number, y: number, bottom: number, cap: number) => {
      layer.append(
        svg('path', {
          d: `M${x} ${y}V${bottom}M${x - cap} ${y}h${cap * 2}M${x - cap} ${bottom}h${cap * 2}`,
          stroke: '#252423',
          fill: 'none',
          'pointer-events': 'none',
        })
      );
    };
    if (!continuous && !o.hideCategory) {
      let last = -Infinity;
      for (const i of indices) {
        const x = X(i),
          l = c.labels[i];
        const space = angle ? categorySize * (angle === 90 ? 1 : 1.3) : Math.min(band.step - 2, labelWidth(l, categorySize));
        if (!l || x - space / 2 < last) continue;
        last = x + space / 2 + 2;
        const y = y0 + (angle ? 10 : categorySize + 4);
        const room =
          angle === 90
            ? categoryHeight - 7
            : angle
              ? Math.min((categoryHeight - 7) / Math.sin((angle * Math.PI) / 180), (x - 3) / Math.cos((angle * Math.PI) / 180))
              : Math.min(band.step - 2, x * 2, (c.w - x) * 2);
        if (!angle && (o.categoryTiers || wrapCategory) && labelWidth(l, categorySize) > room - 2 && l.includes(' ')) {
          const words = l.split(' '),
            first = words.shift()!;
          layer.append(
            svg(
              'text',
              { x, y, class: 'pv-t', 'text-anchor': 'middle', style: catFont, 'data-category-index': i },
              fitLabel(first, room, categorySize),
              svg('tspan', { x, dy: categorySize + 2 }, fitLabel(words.join(' '), room, categorySize)),
              tip(l)
            )
          );
          continue;
        }
        layer.append(
          svg(
            'text',
            {
              x,
              y,
              class: 'pv-t',
              'text-anchor': angle ? 'end' : 'middle',
              'data-category-index': i,
              style: catFont,
              ...(angle ? { transform: `rotate(-${angle} ${x} ${y})` } : {}),
            },
            fitLabel(l, room, categorySize),
            tip(l)
          )
        );
      }
      for (const [tier, groups] of tiers.entries()) {
        for (let i = first; i < first + band.shown;) {
          let end = i + 1;
          while (end < first + band.shown && groups[end] === groups[i] &&
              tiers.slice(tier + 1).every(parent => parent[end] === parent[i])) end++;
          const centre = (X(i) + X(end - 1)) / 2,
            y = legendBottom - catSpace - 5 - (tiers.length - 1 - tier) * (categorySize + 7);
          layer.append(
            svg('text', { x: centre, y, 'text-anchor': 'middle', class: 'pv-t', style: catFont }, fitLabel(groups[i], (end - i) * band.step - 4, categorySize))
          );
          if (category.grid !== false) layer.append(gridLine(X(i) - band.step / 2, y0, X(i) - band.step / 2, y + 4, { ...category, gridStyle: 'solid' }));
          i = end;
        }
      }
    }
    if (ranked)
      for (const i of indices.slice(1)) {
        const left = X(i - 1) + width / 2,
          right = X(i) - width / 2,
          mid = (left + right) / 2;
        for (const [k, s] of bars.entries()) {
          const a = ranked[i - 1][k],
            b = ranked[i][k];
          if (!a || !b) continue;
          const d = `M${left} ${Y(a[0])}C${mid} ${Y(a[0])} ${mid} ${Y(b[0])} ${right} ${Y(b[0])}V${Y(b[1])}C${mid} ${Y(b[1])} ${mid} ${Y(a[1])} ${left} ${Y(a[1])}Z`;
          layer.append(svg('path', { d, fill: s.color, 'fill-opacity': 0.44 }, tip(s.name)));
        }
      }
    if (bars.length && !o.area) {
      for (const i of indices) {
        const cx = X(i),
          l = c.labels[i];
        const g = svg('g', { class: o.picked?.size && !o.picked.has(i) ? 'pv-off' : '' });
        let high = 0,
          low = 0;
        const each = width / cluster;
        bars.forEach((s, k) => {
          const v = value(s, i);
          if (v == null) return;
          const from = ranked?.[i][k]?.[0] ?? (stack === 'none' ? 0 : v >= 0 ? high : low),
            to = from + v;
          if (v >= 0) high = to;
          else low = to;
          const x = cx - width / 2 + (stack === 'none' ? k * each : 0),
            w = Math.max(0.5, each - (cluster > 1 && each > 5 ? 1 : 0));
          const hv = s.hl ? value(s, i, s.hl[i] ?? 0) : undefined,
            color = s.colors?.[i] ?? s.color;
          const y = Math.min(Y(from), Y(to)),
            h = Math.abs(Y(from) - Y(to));
          g.append(
            svg(
              'rect',
              {
                x,
                y,
                width: w,
                height: h,
                fill: color,
                ...(s.border ? { stroke: s.border, 'stroke-width': 1 } : {}),
                'fill-opacity': hv != null ? 0.35 : (s.opacity ?? 1),
              },
              tip(l + '\n' + s.name + ': ' + show(s.values[i], s.format) + (hv != null ? ' (' + show(s.hl![i], s.format) + ')' : ''))
            )
          );
          if (hv)
            g.append(
              svg('rect', { x, y: Math.min(Y(from), Y(from + hv)), width: w, height: Math.abs(Y(from) - Y(from + hv)), fill: color, 'pointer-events': 'none' })
            );
          if (!hasLabels(s)) return;
          const style = s.labelStyle,
            { format, size } = dataLabels.get(s)!;
          const label = format(s.values[i]!);
          const position = style?.position ?? (o.fluent || stack === 'none' || (bars.length === 1 && !lines.length) ? 'Above' : 'Center');
          const inside = !/above|outside|below/i.test(position);
          const base = /insidebase/i.test(position),
            end = /insideend/i.test(position);
          if (inside && h < size + 7) return;
          const up = Y(to) <= Y(from);
          const baseline = !inside
            ? Y(to) + (up ? -5 : size + 4)
            : base
              ? Y(from) + (up ? -8 : size + 7)
              : end
                ? Y(to) + (up ? size + 4 : -5)
                : y + h / 2 + size * 0.34;
          const lx = limit(x + w / 2, labelWidth(label, size) / 2 + 1, c.w - labelWidth(label, size) / 2 - 1);
          const shown = appendLabel(g, s, i, label, lx, baseline, 'middle', inside, inside ? w - 3 : o.fluent || continuous ? Infinity : each - 2);
          if (!shown && !inside && h > size + 6 && w >= size) appendLabel(g, s, i, label, lx, y + size + 1, 'middle', true, w - 2);
        });
        click(g, o, i);
        layer.append(g);
        for (const [k, s] of bars.entries()) {
          const v = s.values[i],
            error = s.error;
          if (v == null || !error) continue;
          stem(cx - width / 2 + (k + 0.5) * each, Y(v + Math.abs(v) * error.percent), Y(v - Math.abs(v) * error.percent), Math.min(4, each / 3));
        }
      }
    }
    const under = new Array<number>(indices.length).fill(0);
    for (const s of o.area ? c.series : lines) {
      const yy = s.second ? Y2 : Y,
        stacked = o.area && stack !== 'none';
      const pts = indices.map((i, j): Point | null => {
        const k = stacked ? (value(s, i) ?? 0) : s.values[i];
        return k == null ? null : [X(i), yy(stacked ? under[j] + k : k)];
      });
      const error = s.error;
      if (error) {
        const up: Point[] = [],
          down: Point[] = [];
        for (const i of indices) {
          const v = s.values[i];
          if (v == null) continue;
          const hi = yy(v + Math.abs(v) * error.percent),
            lo = yy(v - Math.abs(v) * error.percent);
          up.push([X(i), hi]);
          down.push([X(i), lo]);
          stem(X(i), hi, lo, 3.5);
        }
        if (error.shade) layer.append(svg('path', { d: path([...up, ...down.reverse()]) + 'Z', fill: s.color, 'fill-opacity': error.opacity }));
      }
      let paint = s.color;
      if (s.segmentGradient && s.colors && indices.length > 1) {
        const id = 'pv-line-' + ++gradientId;
        const ramp = svg(
          'linearGradient',
          { id },
          ...indices.map((i, j) => svg('stop', { offset: j / (indices.length - 1), 'stop-color': s.colors![i] ?? s.color }))
        );
        layer.append(ramp);
        paint = 'url(#' + id + ')';
      }
      if (o.area || s.shade) {
        const real = pts.filter((p): p is Point => !!p);
        if (real.length) {
          const back: Point[] = stacked
            ? indices.map((i, j): Point => [X(i), yy(under[j])]).reverse()
            : [
                [real.at(-1)![0], yy(0)],
                [real[0][0], yy(0)],
              ];
          const d = s.smooth ? smoothLine(real) + path(back).replace(/^M/, 'L') + 'Z' : path([...real, ...back]) + 'Z';
          layer.append(svg('path', { d, fill: paint, 'fill-opacity': (stacked ? 0.38 : s.shade ? 0.23 : 0.3) * (s.opacity ?? 1) }));
        }
        if (stacked)
          indices.forEach((i, j) => {
            under[j] += value(s, i) ?? 0;
          });
      }
      const line: (Point | null)[] = [];
      for (const p of pts) {
        const prev = line.at(-1);
        if (prev && p && s.stepped) {
          const mid = (prev[0] + p[0]) / 2;
          line.push([mid, prev[1]], [mid, p[1]]);
        }
        line.push(p);
      }
      layer.append(
        svg('path', {
          d: s.smooth ? smoothLine(line) : path(line),
          fill: 'none',
          stroke: paint,
          'stroke-width': s.strokeWidth ?? (o.area ? 2 : 3),
          'stroke-opacity': s.opacity ?? 1,
          'stroke-linejoin': s.join ?? 'round',
          ...(s.dash ? { 'stroke-dasharray': s.dash } : {}),
        })
      );
      const ordered = pts.map((p, j) => ({ p, j }));
      const important = o.scalar?.calendar && !s.labelStyle?.position && n > 10 && hasLabels(s)
        ? lineLabelIndices(pts, limit(Math.round(span / (dataLabels.get(s)!.size * 4.8)), 3, 64))
        : undefined;
      // Give endpoints and extrema priority in a dense set of line labels.
      const priority = (j: number) =>
        j === 0 || j === pts.length - 1 ? 3 : pts[j] && pts[j - 1] && pts[j + 1] && (pts[j]![1] - pts[j - 1]![1]) * (pts[j]![1] - pts[j + 1]![1]) > 0 ? 2 : 1;
      if (hasLabels(s)) ordered.sort((a, b) => priority(b.j) - priority(a.j));
      ordered.forEach(({ p, j }) => {
        if (!p) return;
        const i = indices[j],
          v = s.values[i];
        if (v == null) return;
        const r = s.markerSize ?? 4;
        const point = marker(
          s.markerShape,
          p[0],
          p[1],
          r,
          s.colors?.[i] ?? s.color,
          n === 1 || s.marker || s.colors?.[i] ? 1 : 0,
          c.labels[i] + '\n' + s.name + ': ' + show(v, s.format)
        );
        if (o.onPick && i < n) point.addEventListener('click', () => o.onPick!(i));
        layer.append(point);
        if (!hasLabels(s) || (stacked && c.series.length > 1)) return;
        const { format, size } = dataLabels.get(s)!,
          label = format(v),
          half = labelWidth(label, size) / 2;
        if (important ? !important.has(j) : o.scalar && !s.labelStyle?.position && priority(j) === 1 && n > 10) return;
        const below =
          s.labelStyle?.position === 'Below' ||
          (!s.labelStyle?.position &&
            (j === 0 || j === indices.length - 1 || p[1] < y1 + size + 3 || (p[1] > (pts[j - 1]?.[1] ?? Infinity) && p[1] > (pts[j + 1]?.[1] ?? Infinity))));
        const x = limit(p[0], x0 + half, x1 - half);
        const put = (down: boolean) => {
          const y = p[1] + (down ? size + 8 : -9);
          return y <= y0 - 2 && appendLabel(layer, s, i, label, x, y, 'middle', false);
        };
        if (!put(below) && !s.labelStyle?.position && !put(!below) && o.compact) {
          const y = limit(p[1] + (below ? size + 8 : -9), top + size - 1, y0 - 1);
          appendLabel(layer, s, i, label, x, y, 'middle', false);
        }
      });
    }
    if (o.area && o.totalLabels && stack === 'stacked') {
      const fmtTotal = chartNumber(magnitude, fmt, o.language, o.totalStyle);
      let lastX = -Infinity;
      under.forEach((v, j) => {
        const i = indices[j],
          label = fmtTotal(v),
          half = labelWidth(label, 12) / 2;
        const x = limit(X(i), x0 + half, c.w - half - 1);
        if (x - half < lastX - band.step * 0.35) return;
        lastX = x + half;
        layer.append(svg('text', { 'data-label-index': i, x, y: Math.max(12, Y(v) - 7), class: 'pv-t', style: fontCss(12), 'text-anchor': 'middle' }, label));
      });
    }
    for (const r of o.refs ?? []) {
      const yy = r.second ? Y2 : Y,
        domain = r.second ? scale2 : scale;
      const points = (values: (number | null)[]) => indices.map((i): Point | null => (values[i] == null ? null : [X(i), yy(values[i]!)]));
      if (r.band) {
        const edges = [...points(r.band.hi), ...points(r.band.lo).reverse()].filter((p): p is Point => !!p);
        if (edges.length) layer.append(svg('path', { d: path(edges) + 'Z', fill: r.color, 'fill-opacity': 0.15, stroke: 'none' }));
      }
      if (r.values) {
        layer.append(svg('path', { d: path(points(r.values)), fill: 'none', stroke: r.color, 'stroke-width': 1.5, 'stroke-dasharray': '5 4' }, tip(r.label ?? '')));
        continue;
      }
      if (r.value == null || r.value < domain.lo || r.value > domain.hi) continue;
      const y = yy(r.value);
      layer.append(
        svg(
          'line',
          { x1: x0, x2: x1, y1: y, y2: y, stroke: r.color, 'stroke-width': r.width ?? 1.5, ...(r.pattern ? { 'stroke-dasharray': r.pattern } : {}) },
          tip(r.label ?? '')
        )
      );
      if (r.label)
        layer.append(
          svg(
            'text',
            {
              x: r.right ? x1 - 1 : x0 + 1,
              y: limit(y + (r.under ? 18 : -8), top + 10, bottom - 3),
              class: 'pv-t',
              style: fontCss(12.67, r.labelColor ?? r.color),
              'text-anchor': r.right ? 'end' : 'start',
            },
            fitLabel(r.label, span - 6, 12.67)
          )
        );
    }
  };
  scrollBands(plot, x0, bottom - 9, span, false, n, band.shown, !!o.initialEnd, draw, o.scroll, o.hideScroll);
  return root;
}

function click(g: SVGElement, o: BarOptions, i: number) {
  if (!o.onPick) return;
  g.classList.add('pv-click');
  g.dataset.i = String(i);
  g.addEventListener('click', () => o.onPick!(i));
}

export interface Dot {
  x: number;
  y: number;
  size: number | null;
  label: string;
  color: string;
  tip: string;
  frame?: number;
  category?: number;
  stroke?: string;
}
export interface ScatterOptions extends BarOptions {
  xLabels?: string[];
  play?: string[];
  bubbleSize?: number;
  preventOverflow?: boolean;
  labelSize?: number;
  labelColor?: string;
  legend?: { name: string; color: string }[];
  xLines?: RefLine[];
  shades?: { upper: string; lower: string };
}

function scatterPlayback(svgRoot: SVGElement, names: string[], y: number, width: number, render: (frame: number) => void, language?: string) {
  const start = 46,
    end = width - 22,
    step = (end - start) / Math.max(1, names.length - 1);
  const ru = language?.startsWith('ru');
  const group = svg('g', { class: 'pv-play-axis', transform: `translate(0 ${y})` });
  const play = svg('g', { role: 'button', tabindex: 0, style: 'cursor:pointer' }, svg('circle', { cx: 21, cy: 22, r: 12, fill: '#fff', stroke: '#999' }));
  const button = svg('path', { fill: '#999' });
  play.append(button);
  const rail = svg('g', {
    role: 'slider',
    tabindex: 0,
    'aria-valuemin': 0,
    'aria-valuemax': names.length - 1,
    'aria-label': ru ? 'Период' : 'Period',
    style: 'cursor:pointer;touch-action:none',
  });
  const handle = svg('rect', { y: 9, width: 6, height: 26, rx: 2, fill: '#fff', stroke: '#c9c9c9' });
  rail.append(svg('rect', { x: start, y: 13, width: end - start, height: 18, rx: 3, fill: '#f9f9f9', stroke: '#dadada' }), handle);
  const size = 10;
  const every = Math.max(1, Math.ceil((Math.max(...names.map(l => labelWidth(l, size))) + 2) / step));
  names.forEach((name, i) => {
    const x = start + step * i,
      major = i % every === 0;
    group.append(svg('line', { x1: x, x2: x, y1: 38, y2: major ? 48 : 42, stroke: major ? '#aaa' : '#ccc', 'stroke-width': major ? 1.5 : 1 }));
    if (major) {
      const half = labelWidth(name, size) / 2;
      group.append(svg('text', { x: limit(x, half, width - half), y: 62, class: 'pv-t', 'text-anchor': 'middle', style: fontCss(size, '#252423') }, name));
    }
  });
  group.append(play, rail);
  svgRoot.append(group);
  let current = names.length - 1,
    timer: number | undefined;
  const set = (n: number) => {
    current = limit(n, 0, names.length - 1);
    handle.setAttribute('x', String(start + current * step - 3));
    rail.setAttribute('aria-valuenow', String(current));
    rail.setAttribute('aria-valuetext', names[current]);
    render(current);
  };
  const pause = () => {
    clearTimeout(timer);
    timer = undefined;
    play.setAttribute('aria-label', ru ? 'Воспроизвести' : 'Play');
    button.setAttribute('d', 'M17 16 L28 22 L17 28Z');
  };
  const advance = () => {
    if (!svgRoot.isConnected || current === names.length - 1) return pause();
    set(current + 1);
    timer = window.setTimeout(advance, 750);
  };
  const toggle = () => {
    if (timer !== undefined) return pause();
    play.setAttribute('aria-label', ru ? 'Пауза' : 'Pause');
    button.setAttribute('d', 'M16 16h3v12h-3Z M23 16h3v12h-3Z');
    if (current === names.length - 1) set(0);
    timer = window.setTimeout(advance, 750);
  };
  play.addEventListener('click', toggle);
  play.addEventListener('keydown', e => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      toggle();
    }
  });
  rail.addEventListener('keydown', e => {
    const action: Record<string, number> = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: names.length - 1 };
    if (Object.hasOwn(action, e.key)) {
      pause();
      set(action[e.key]);
      e.preventDefault();
    }
  });
  const choose = (e: PointerEvent) => {
    const b = rail.getBoundingClientRect();
    const n = limit(Math.round(((e.clientX - b.left) / Math.max(1, b.width)) * (names.length - 1)), 0, names.length - 1);
    if (current !== n) set(n);
  };
  rail.addEventListener('pointerdown', e => {
    pause();
    rail.setPointerCapture(e.pointerId);
    choose(e);
  });
  rail.addEventListener('pointermove', e => {
    if (rail.hasPointerCapture(e.pointerId)) choose(e);
  });
  pause();
  set(current);
}

export function scatter(dots: Dot[], w: number, h: number, fx?: string, fy?: string, o: ScatterOptions = {}): SVGElement {
  const legend = (o.legend ?? []).map(s => ({ ...s, values: [] }));
  const chart = { series: legend, labels: [], w, h, legend: legend.length > 0 };
  const { root, plot, width, height } = frame(chart, o);
  if (!dots.length || width < 20 || height < 20) return root;
  const xAxis = o.categoryAxis ?? {},
    yAxis = o.valueAxis ?? {};
  const xs = xAxis.size ?? 12,
    ys = yAxis.size ?? 12;
  const play = o.play && o.play.length > 1 && height > 130 && width > 120 ? o.play : undefined;
  const playHeight = play ? Math.min(80, height * 0.34) : 0;
  const gHeight = gradientLegend(plot, { ...chart, w: width, h: height }, o, height - 31, 0);
  const ex = (key: 'x' | 'y'): Extent => {
    let lo = Infinity,
      hi = -Infinity;
    for (const d of dots) {
      lo = Math.min(lo, d[key]);
      hi = Math.max(hi, d[key]);
    }
    return [lo, hi];
  };
  const horizontal = ex('x'),
    vertical = ex('y');
  const fieldLabels = o.xLabels;
  const xCount = horizontal[1] <= 0 ? 2.5 : Math.max(2, Math.round((width - 75) / (w > 700 ? 110 : 130)));
  const xScale = fieldLabels ? linearScale([0, fieldLabels.length], fieldLabels.length) : pointScale(horizontal, xCount, xAxis);
  const yCount = o.shades || (!play && h < 325) ? 3 : Math.max(2, Math.min(7, Math.round((height - gHeight - playHeight - 40) / 55)));
  const yBounds = { ...yAxis };
  if (yBounds.start == null && vertical[0] > 0 && vertical[0] > vertical[1] * 0.7) {
    const step = tickStep(vertical[1] - vertical[0], Math.max(2, yCount / 2));
    yBounds.start = Math.floor(vertical[0] / step) * step;
  }
  if (play && fy?.includes('%') && yBounds.end == null) {
    const step = tickStep(vertical[1] - vertical[0], yCount);
    yBounds.end = Math.ceil(vertical[1] / step) * step;
  }
  const yScale = pointScale(vertical, yCount, yBounds);
  const number = (scale: AxisScale, axis: AxisStyle, f?: string) => {
    const max = Math.max(Math.abs(scale.lo), Math.abs(scale.hi));
    const units = axis.units || (max >= 1000 && max < 1e6 ? 1000 : chartUnit(max, f));
    return chartNumber(max, f, o.language, { ...axis, units, group: units === 1 && max >= 1000 }, scale.step);
  };
  const xTick = number(xScale, xAxis, fx),
    yTick = number(yScale, yAxis, fy);
  const yTitle = o.valueTitle,
    xTitle = o.categoryTitle;
  const left = o.hideValues ? 2 : Math.min(width * 0.4, (yTitle ? yTitle.size + 9 : 0) + Math.max(...yScale.ticks.map(v => labelWidth(yTick(v), ys))) + 10);
  const right = Math.max(left + 1, width - (fieldLabels ? 3 : Math.min(width * 0.15, labelWidth(xTick(xScale.hi), xs) / 2 + 2)));
  const top = ys / 2 + 2,
    bottom = Math.max(top + 1, height - gHeight - playHeight - (o.hideCategory ? 3 : xs + 7) - (xTitle ? xTitle.size + 5 : 0));
  const px = right - left,
    py = bottom - top,
    gapX = fieldLabels ? px / (fieldLabels.length + 0.6) : 0;
  const size = dots.reduce((max, d) => Math.max(max, Math.abs(d.size ?? 0)), 0);
  const adjust = limit(1 + (o.bubbleSize ?? 0) / 32, 0.15, 3);
  const radiusCap = Math.max(2, Math.min(px, py) * (fieldLabels ? 0.1 : o.fluent ? 0.07 : 0.106) * adjust);
  const rad = (d: Dot) => (d.size == null || !size ? (o.fluent ? 4.2 : 6) : Math.max(0.7, radiusCap * Math.sqrt(Math.abs(d.size) / size)));
  const X = (v: number) => left + px * (fieldLabels ? (v + 0.8) / (fieldLabels.length + 0.6) : xScale.fraction(v));
  const Y = (v: number) => bottom - py * yScale.fraction(v);
  if (o.shades) {
    const x1 = limit(X(yScale.lo), left, right),
      y1 = limit(Y(xScale.lo), top, bottom);
    const x2 = limit(X(yScale.hi), left, right),
      y2 = limit(Y(xScale.hi), top, bottom);
    plot.append(
      svg('path', { d: `M${left} ${top}H${x2}V${y2}L${x1} ${y1}H${left}Z`, fill: o.shades.upper, 'fill-opacity': 0.3 }),
      svg('path', { d: `M${right} ${bottom}H${x1}V${y1}L${x2} ${y2}H${right}Z`, fill: o.shades.lower, 'fill-opacity': 0.3 })
    );
  }
  if (!o.hideValues)
    for (const k of yScale.ticks) {
      if (yAxis.grid !== false) plot.append(gridLine(left, Y(k), right, Y(k), yAxis));
      plot.append(svg('text', { x: left - 8, y: Y(k) + ys * 0.34, 'text-anchor': 'end', class: 'pv-t', style: fontCss(ys, yAxis.color) }, yTick(k)));
    }
  if (!o.hideCategory)
    for (const k of fieldLabels ? fieldLabels.map((_, i) => i) : xScale.ticks) {
      if (!fieldLabels && xAxis.grid !== false) plot.append(gridLine(X(k), top, X(k), bottom, xAxis));
      const label = fieldLabels?.[k] ?? xTick(k);
      plot.append(
        svg(
          'text',
          { x: X(k), y: bottom + xs + 3, 'text-anchor': 'middle', class: 'pv-t', style: fontCss(xs, xAxis.color) },
          fieldLabels ? fitLabel(label, gapX - 3, xs) : label
        )
      );
    }
  for (const line of o.xLines ?? [])
    if (line.value != null && line.value >= xScale.lo && line.value <= xScale.hi) {
      const x = X(line.value);
      plot.append(svg('line', { x1: x, x2: x, y1: top, y2: bottom, stroke: line.color, 'stroke-dasharray': '4 3', 'stroke-width': 1.5 }));
    }
  for (const line of o.refs ?? [])
    if (line.value != null && line.value >= yScale.lo && line.value <= yScale.hi) {
      const y = Y(line.value);
      plot.append(
        svg('line', { x1: left, x2: right, y1: y, y2: y, stroke: line.color, 'stroke-dasharray': line.pattern ?? 'none', 'stroke-width': line.width ?? 1.5 })
      );
    }
  axisCaption(plot, xTitle, (left + right) / 2, height - playHeight - gHeight - 4, px);
  axisCaption(plot, yTitle, (yTitle?.size ?? 10) + 1, (top + bottom) / 2, py, true);
  const marks = svg('g', { class: 'pv-scatter-points' });
  plot.append(marks);
  const render = (current: number) => {
    marks.replaceChildren();
    const data = dots.filter(d => !play || d.frame === current).sort((a, b) => rad(b) - rad(a));
    const at = data.map(d => {
      const r = rad(d);
      return { d, r, x: o.preventOverflow ? limit(X(d.x), left + r, right - r) : X(d.x), y: o.preventOverflow ? limit(Y(d.y), top + r, bottom - r) : Y(d.y) };
    });
    if (play) {
      const size = limit(py * 0.17, 14, 60);
      marks.append(svg('text', { x: right - 10, y: top + size, 'text-anchor': 'end', class: 'pv-t pv-frame-label', style: fontCss(size, '#777') }, play[current]));
    }
    for (const { d, x, y, r } of at) {
      if (x < left || x > right || y < top || y > bottom) continue;
      const mark = svg(
        'circle',
        { cx: x, cy: y, r, fill: d.color, 'fill-opacity': 0.83, style: 'stroke:' + (d.stroke ?? d.color) + ';stroke-width:.9px', class: 'pv-slice' },
        tip(d.tip)
      );
      if (o.onPick && d.category != null) mark.addEventListener('click', () => o.onPick!(d.category!));
      marks.append(mark);
    }
    if (!o.labels) return;
    const sizeLabel = o.labelSize ?? 12;
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    for (const { d, x, y, r } of at.slice(0, 500)) {
      if (!d.label || x < left || x > right || y < top || y > bottom) continue;
      const w = labelWidth(d.label, sizeLabel),
        h = sizeLabel + 2,
        margin = r + 3;
      const candidates = [
        [x - w / 2, y - margin - h],
        [x - w / 2, y + margin],
        [x + margin, y - h / 2],
        [x - margin - w, y - h / 2],
        [x + margin, y - h - 6],
        [x - margin - w, y - h - 6],
        [x + margin, y + 5],
        [x - margin - w, y + 5],
      ];
      if (r > w * 0.55) candidates.unshift([x - w / 2, y - h / 2]);
      const selected = candidates.find(
        ([a, b]) =>
          a >= left && b >= top && a + w < right && b + h < bottom && !placed.some(p => a < p.x + p.w + 1 && a + w + 1 > p.x && b < p.y + p.h && b + h > p.y)
      );
      if (!selected) continue;
      const [a, b] = selected;
      placed.push({ x: a, y: b, w, h });
      marks.append(svg('text', { x: a, y: b + sizeLabel, class: 'pv-t', style: fontCss(sizeLabel, o.labelColor), 'pointer-events': 'none' }, d.label));
    }
  };
  if (play) scatterPlayback(plot, play, height - playHeight - gHeight, width, render, o.language);
  else render(0);
  return root;
}

export interface WaterfallOptions extends BarOptions {
  colors: Record<WaterfallStep['kind'], string>;
  names: Record<WaterfallStep['kind'], string>;
  breakdown: boolean;
}

/** Changes connect the preceding height to the following one. Only total
 * columns start at the baseline regardless of the accumulated value. */
export function waterfall(steps: WaterfallStep[], w: number, h: number, f: string | undefined, o: WaterfallOptions) {
  const keys: WaterfallStep['kind'][] = ['increase', 'decrease', 'total'];
  if (o.breakdown) keys.push('other');
  const chart = { series: keys.map(key => ({ name: o.names[key], color: o.colors[key], values: [] })), labels: [], w, h, legend: !!o.legendStyle };
  const { root, plot, width, height } = frame(chart, o);
  const category = o.categoryAxis ?? {},
    primary = o.valueAxis ?? {};
  const size = category.size ?? 12,
    ys = primary.size ?? 12;
  const values = steps.flatMap(s => (o.breakdown && s.kind === 'total' ? [s.to] : [s.from, s.to]));
  const lo = Math.min(...values),
    hi = Math.max(...values);
  const longestLabel = Math.max(...steps.map(s => s.label.length));
  const scale = linearScale([lo, hi], limit(Math.round(height / (o.breakdown || longestLabel > 18 ? 98 : 72)), 2, 7), primary);
  const max = Math.max(Math.abs(scale.lo), Math.abs(scale.hi));
  const format = chartNumber(max, f, o.language, { units: primary.units || chartUnit(max, f) }, scale.step);
  const left = (o.valueTitle ? o.valueTitle.size + 9 : 0) + (o.hideValues ? 3 : Math.max(0, ...scale.ticks.map(v => labelWidth(format(v), ys))) + 10);
  const right = Math.max(left + 1, width - 3),
    n = steps.length;
  const row = bands(right - left, n, o.preferredWidth ?? 20, o.padding ?? 0.2, o.fluent ? 0.15 : 0.3);
  const scroll = row.shown < n;
  const longest = Math.max(...steps.map(p => labelWidth(p.label, size)));
  const angle = longest < row.step - 3 || o.breakdown ? 0 : row.step < 28 ? 90 : 35;
  const textHeight = !angle ? size * (o.breakdown ? 2.5 : 1.4) + 7 : Math.min(height * 0.36, longest * Math.sin((angle * Math.PI) / 180) + size + 8);
  const bottom = height - (scroll ? 12 : 0) - (o.categoryTitle ? o.categoryTitle.size + 7 : 0) - (o.hideCategory ? 0 : textHeight);
  const top = ys / 2 + 3,
    Y = (v: number) => bottom - limit(scale.fraction(v), 0, 1) * Math.max(1, bottom - top);
  if (!o.hideValues)
    for (const k of scale.ticks) {
      if (primary.grid !== false) plot.append(gridLine(left, Y(k), right, Y(k), primary));
      plot.append(svg('text', { x: left - 7, y: Y(k) + ys * 0.34, class: 'pv-t', style: fontCss(ys, primary.color), 'text-anchor': 'end' }, format(k)));
    }
  axisCaption(plot, o.categoryTitle, (left + right) / 2, height - 4, right - left);
  axisCaption(plot, o.valueTitle, (o.valueTitle?.size ?? 10) + 1, (top + bottom) / 2, bottom - top, true);
  const layer = svg('g');
  plot.append(layer);
  const label = chartNumber(max, f, o.language, { precision: o.precision, units: o.displayUnits });
  const draw = (first: number) => {
    layer.replaceChildren();
    steps.slice(first, first + row.shown).forEach((s, j) => {
      const i = j + first;
      const x = left + row.centre(j),
        y = Y(s.to),
        from = Y(s.from),
        width = row.width;
      const g = svg('g');
      if (j > 0) {
        const bridge = Y(steps[i - 1].to);
        layer.append(svg('line', { x1: x - row.step + width / 2, y1: bridge, x2: x - width / 2, y2: bridge, stroke: '#AAA', 'stroke-width': 1 }));
      }
      const val = s.to - s.from;
      g.append(
        svg('rect', { x: x - width / 2, y: Math.min(from, y), width, height: Math.abs(y - from), fill: o.colors[s.kind] }, tip(s.label + '\n' + show(val, f)))
      );
      if (!o.hideCategory) {
        const base = bottom + (angle ? 10 : size + 5);
        const room = angle ? Math.min((x - 3) / Math.cos((angle * Math.PI) / 180), (textHeight - size * 1.75) / Math.sin((angle * Math.PI) / 180)) : row.step - 2;
        const text = svg('text', {
          x,
          y: base,
          class: 'pv-t',
          style: fontCss(size, category.color),
          'data-category-index': i,
          'text-anchor': angle ? 'end' : 'middle',
          ...(angle ? { transform: `rotate(-${angle} ${x} ${base})` } : {}),
        });
        if (!angle && s.label.includes(' ') && labelWidth(s.label, size) > room) {
          const words = s.label.split(' ');
          text.append(fitLabel(words.shift()!, room, size), svg('tspan', { x, dy: size + 2 }, fitLabel(words.join(' '), room, size)));
        } else text.append(fitLabel(s.label, room, size));
        text.append(tip(s.label));
        g.append(text);
      }
      if (o.labels) {
        const shown = label(val),
          inside = val !== 0 && (y < top + 18 || y > bottom - 18);
        const cy = y + (val < 0 ? (inside ? -7 : 18) : inside ? 17 : -7);
        if (labelWidth(shown, 12) + 2 < row.step && cy > top && cy <= bottom)
          g.append(
            svg(
              'text',
              {
                x,
                y: cy,
                class: 'pv-t',
                'data-label-index': i,
                'text-anchor': 'middle',
                style: fontCss(12, inside ? '#fff' : '#605E5C') + (inside ? ';font-weight:600' : ''),
              },
              shown
            )
          );
      }
      if (s.index != null) click(g, o, s.index);
      layer.append(g);
    });
  };
  scrollBands(plot, left, height - 10, right - left, false, n, row.shown, !!o.initialEnd, draw);
  return root;
}

export { compare };
