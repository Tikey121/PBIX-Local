// Charts as SVG, drawn to a box in pixels.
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
export interface Series { /** The part picked elsewhere on the page, drawn over the faded whole. */ hl?: (number | null)[]; /** A colour per point, from a formatting rule. */ colors?: (string | undefined)[]; name: string; values: (number | null)[]; color: string; format?: string; line?: boolean; second?: boolean }
export interface ChartData { labels: string[]; series: Series[]; w: number; h: number; legend?: boolean }
export interface Series {
  stepped?: boolean;
  dash?: string;
  marker?: boolean;
  strokeWidth?: number;
}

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

function ticks(lo: number, hi: number, n: number): number[] {
  if (lo === hi) { if (hi === 0) hi = 1; else if (lo > 0) lo = 0; else hi = 0; }
  const raw = (hi - lo) / Math.max(1, n), p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(k => k * p).find(s => s >= raw)!;
  const out: number[] = [];
  for (let i = Math.floor(lo / step); i * step < hi + step * 0.999 && out.length < 50; i++) out.push(i * step);
  return out;
}
const textW = (s: string, size = 11) => { let w = 0; for (const c of s) w += c.charCodeAt(0) > 0x2e80 ? size : size * 0.55; return w; };
const clip = (s: string, w: number, size = 11) => { if (textW(s, size) <= w) return s; let t = s; while (t.length > 1 && textW(`${t}…`, size) > w) t = t.slice(0, -1); return `${t}…`; };
const tip = (t: string) => svg('title', {}, t);

function frame(c: ChartData): { root: SVGElement; top: number } {
  const root = svg('svg', { viewBox: `0 0 ${c.w} ${c.h}`, width: c.w, height: c.h, role: 'img', class: 'pv-svg' });
  let top = 4;
  if (c.legend !== false && c.series.length > 1) {
    let x = 4, row = 0;
    const maxRows = c.h > 220 ? 2 : 1;
    for (const s of c.series) {
      const label = clip(s.name, 130), w = textW(label) + 24;
      if (x + w > c.w && x > 4) { row++; x = 4; }
      if (row >= maxRows) break;
      root.append(svg('circle', { cx: x + 5, cy: 9 + row * 16, r: 4.5, fill: s.color }), svg('text', { x: x + 13, y: 13 + row * 16, class: 'pv-t', 'data-series-index':c.series.indexOf(s) }, label));
      x += w;
    }
    top = 22 + Math.min(row, maxRows - 1) * 16;
  }
  return { root, top };
}

export type Stack = 'none' | 'stacked' | 'full';
/** A line across the value axis: a constant, an average, a trend. */
export interface RefLine { value?: number; color: string; label?: string; dash?: boolean; /** A trend: a value per category instead. */ values?: (number | null)[]; second?: boolean; /** A forecast's confidence band, by category. */ band?: { lo: (number | null)[]; hi: (number | null)[] } }
export interface BarOptions { horizontal?: boolean; stack?: Stack; area?: boolean; onPick?: (i: number) => void; picked?: Set<number>; labels?: boolean; refs?: RefLine[] }
export interface BarOptions {
  logarithmic?: boolean;
  hideValues?: boolean;
  hideCategory?: boolean;
  totalLabels?: boolean;
  categoryGroups?: string[];
}

/** Columns, bars, lines, areas and their mixtures. */
export function axisChart(c: ChartData, o: BarOptions): SVGElement {
  const { root, top } = frame(c), n = c.labels.length;
  const bars = c.series.filter(s => !s.line), lines = c.series.filter(s => s.line);
  const stack = o.stack ?? 'none', total = (i: number) => bars.reduce((t, s) => t + Math.abs(s.values[i] ?? 0), 0) || 1;
  const val = (s: Series, i: number) => { const v = s.values[i] ?? null; return v === null ? null : stack === 'full' ? v / total(i) : v; };
  const span = (list: Series[], stacked: boolean): [number, number] => {
    let lo = 0, hi = 0, seen = false, min = Infinity;
    for (let i = 0; i < n; i++) {
      let p = 0, m = 0;
      for (const s of list) {
        const v = stacked ? val(s, i) : s.values[i] ?? null;
        if (v === null) continue;
        seen = true;
        min = Math.min(min, v);
        if (stacked) { if (v >= 0) p += v; else m += v; } else { p = Math.max(p, v); m = Math.min(m, v); }
      }
      hi = Math.max(hi, p); lo = Math.min(lo, m);
    }
    // Lines alone need not start at zero when all they do is high up.
    if (!bars.length && !o.area && min > 0 && min > hi * 0.6) lo = min;
    return seen ? [lo, hi] : [0, 1];
  };
  const main = bars.length ? bars : lines.filter(s => !s.second), seconds = lines.filter(s => s.second);
  let [lo, hi] = span(main.length ? main : c.series, bars.length > 0 && stack !== 'none');
  const same = bars.length ? lines.filter(s => !s.second) : [];
  if (same.length) { const [a, b] = span(same, false); lo = Math.min(lo, a); hi = Math.max(hi, b); }
  // Forecasts and their bands stay inside the chart.
  for (const r of o.refs ?? []) if (!r.second && r.band) for (const v of [...r.band.lo, ...r.band.hi]) if (v !== null) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const fmt = stack === 'full' ? '0%' : main[0]?.format;
  if (o.horizontal) {
    const lw = Math.min(c.w * 0.4, Math.max(20, ...c.labels.map(l => textW(l))) + 16), axis = 18, t = ticks(lo, hi, Math.max(2, Math.floor((c.w - lw) / 80)));
    const x0 = lw, x1 = c.w - (o.labels && bars.length === 1 ? 52 : 26), a = t[0], z = t.at(-1)!, X = (v: number) => x0 + ((v - a) / (z - a || 1)) * (x1 - x0);
    const rowH = Math.max(stack === 'none' ? 8 + 8 * bars.length : 18, (c.h - top - axis) / Math.max(1, n)), H = top + rowH * n + axis;
    root.setAttribute('viewBox', `0 0 ${c.w} ${H}`);
    root.setAttribute('height', String(Math.round(H)));
    root.setAttribute('preserveAspectRatio','xMinYMin meet');
    for (const r of o.refs ?? []) if (r.value !== undefined && r.value >= a && r.value <= z) root.append(svg('line', { x1: X(r.value), x2: X(r.value), y1: top, y2: H - axis, stroke: r.color, 'stroke-width': 1.5, ...(r.dash ? { 'stroke-dasharray': '4 3' } : {}) }, tip(r.label ?? '')), ...(r.label ? [svg('text', { x: X(r.value) + 3, y: top + 10, class: 'pv-t pv-lab', style: `fill:${r.color}` }, r.label)] : []));
    for (const k of t) root.append(svg('line', { x1: X(k), x2: X(k), y1: top, y2: H - axis, class: 'pv-grid' }), svg('text', { x: X(k), y: H - 5, class: 'pv-t pv-dim', 'text-anchor': 'middle' }, short(k, fmt)));
    c.labels.forEach((l, i) => {
      const y = top + i * rowH, g = svg('g', { class: o.picked?.size && !o.picked.has(i) ? 'pv-off' : '' });
      g.append(svg('text', { x: lw - 6, y: y + rowH / 2 + 4, class: 'pv-t', 'data-category-index':i, 'text-anchor': 'end' }, clip(l, lw - 8), tip(l)));
      let p = 0, m = 0;
      const bh = Math.min(rowH * 0.75, stack === 'none' ? rowH * 0.75 : 46), each = stack === 'none' ? bh / Math.max(1, bars.length) : bh, y0 = y + (rowH - bh) / 2;
      bars.forEach((s, k) => {
        const v = val(s, i);
        if (v === null) return;
        const from = stack === 'none' ? Math.max(a, 0) : v >= 0 ? p : m, to = stack === 'none' ? v : from + v;
        if (v >= 0) p = to; else m = to;
        const hv = s.hl ? s.hl[i] ?? 0 : undefined, yy = stack === 'none' ? y0 + k * each : y0, hh = Math.max(1, each - (stack === 'none' ? 1 : 0));
        g.append(svg('rect', { x: Math.min(X(from), X(to)), y: yy, width: Math.max(0.5, Math.abs(X(to) - X(from))), height: hh, fill: s.colors?.[i] ?? s.color, ...(hv !== undefined ? { 'fill-opacity': 0.35 } : {}) }, tip(`${l}\n${s.name}: ${show(s.values[i], s.format)}${hv !== undefined ? ` (${show(hv, s.format)})` : ''}`)));
        if (hv) g.append(svg('rect', { x: Math.min(X(from), X(from + hv)), y: yy, width: Math.max(0.5, Math.abs(X(from + hv) - X(from))), height: hh, fill: s.colors?.[i] ?? s.color, 'pointer-events': 'none' }));
        if (o.labels && hh >= 9) {
          const label = Math.abs(v) < 10000 ? show(s.values[i]!, s.format) : short(s.values[i]!, s.format);
          const inside = stack !== 'none' && bars.length > 1;
          if (!inside || Math.abs(X(to) - X(from)) > textW(label) + 4) g.append(svg('text', {
            x: inside ? (X(from)+X(to))/2 : X(to) + (v >= 0 ? 3 : -3), y: yy + hh / 2 + 4,
            'data-label-index':i,'data-label-series':c.series.indexOf(s),class: inside ? 'pv-t pv-on' : 'pv-t pv-lab', 'text-anchor': inside ? 'middle' : v >= 0 ? 'start' : 'end',
          },label));
        }
      });
      click(g, o, i);
      root.append(g);
    });
    return root;
  }
  const values = o.logarithmic && !bars.length ? main.flatMap(s => s.values.filter((v): v is number => v !== null)) : [];
  const log = values.length > 0 && values.every(v => v > 0);
  let t = ticks(lo, hi, Math.max(2, Math.floor((c.h - top) / 45)));
  if (log) {
    const low = Math.floor(Math.log10(Math.min(...values))), high = Math.max(low+1,Math.ceil(Math.log10(Math.max(...values))));
    t = Array.from({length:high-low+1},(_,i) => 10 ** (low+i));
  }
  const a = t[0], z = t.at(-1)!;
  const lw = o.hideValues ? 8 : Math.max(...t.map(k => textW(short(k, fmt)))) + 10;
  let t2: number[] = [], rw = 8;
  if (seconds.length) { const [p, q] = span(seconds, false); t2 = ticks(p, q, t.length - 1); rw = Math.max(...t2.map(k => textW(short(k, seconds[0].format)))) + 10; }
  const x0 = lw, x1 = c.w - (o.hideValues ? 8 : rw), band = (x1 - x0) / Math.max(1, n), longest = Math.max(0, ...c.labels.map(l => textW(l)));
  const slant = longest > band * 0.95 && band >= 13, axis = o.hideCategory ? 4 : (slant ? Math.min(c.h * 0.3, longest * 0.71 + 14, 90) : 18) + (o.categoryGroups ? 18 : 0);
  const ratio = (v: number) => log ? (Math.log10(Math.max(a, v))-Math.log10(a))/(Math.log10(z)-Math.log10(a)) : (v - a) / (z - a || 1);
  const y0 = c.h - axis, Y = (v: number) => y0 - ratio(v) * (y0 - top - 6);
  const Y2 = (v: number) => y0 - ((v - t2[0]) / (t2.at(-1)! - t2[0] || 1)) * (y0 - top - 6);
  if (!o.hideValues) {
    for (const k of t) root.append(svg('line', { x1: x0, x2: x1, y1: Y(k), y2: Y(k), class: 'pv-grid' }), svg('text', { x: x0 - 5, y: Y(k) + 4, class: 'pv-t pv-dim', 'text-anchor': 'end' }, log ? show(k) : short(k, fmt)));
    for (const k of t2) root.append(svg('text', { x: x1 + 5, y: Y2(k) + 4, class: 'pv-t pv-dim' }, short(k, seconds[0].format)));
  }
  if (o.categoryGroups && !o.hideCategory) {
    for (let i=0; i<n;) {
      let end=i+1;
      while (end < n && o.categoryGroups[end] === o.categoryGroups[i]) end++;
      root.append(svg('text',{x:x0+(i+end)*band/2,y:c.h-4,'text-anchor':'middle',class:'pv-t'},clip(o.categoryGroups[i],(end-i)*band-5)));
      i=end;
    }
  }
  // Too many to slant: every few labels, flat.
  const every = Math.max(1, Math.ceil((slant ? 14 : longest + 12) / band));
  c.labels.forEach((l, i) => {
    const cx = x0 + band * (i + 0.5);
    if (!o.hideCategory && i % every === 0) root.append(slant
      ? svg('text', { x: cx, y: y0 + 10, class: 'pv-t pv-dim', 'data-category-index':i, 'text-anchor': 'end', transform: `rotate(-45 ${cx} ${y0 + 10})` }, clip(l, axis * 1.35), tip(l))
      : svg('text', { x: cx, y: y0 + 13, class: 'pv-t pv-dim', 'data-category-index':i, 'text-anchor': 'middle' }, l));
    if (!bars.length || o.area) return;
    const g = svg('g', { class: o.picked?.size && !o.picked.has(i) ? 'pv-off' : '' }), bw = Math.min(band * 0.8, 120), each = stack === 'none' ? bw / bars.length : bw;
    let p = 0, m = 0;
    bars.forEach((s, k) => {
      const v = val(s, i);
      if (v === null) return;
      const from = stack === 'none' ? Math.max(a, 0) : v >= 0 ? p : m, to = stack === 'none' ? v : from + v;
      if (v >= 0) p = to; else m = to;
      const hv = s.hl ? s.hl[i] ?? 0 : undefined, xx = cx - bw / 2 + (stack === 'none' ? k * each : 0), ww = Math.max(0.5, each - (stack === 'none' && each > 4 ? 1 : 0));
      g.append(svg('rect', { x: xx, y: Math.min(Y(from), Y(to)), width: ww, height: Math.max(0.5, Math.abs(Y(to) - Y(from))), fill: s.colors?.[i] ?? s.color, ...(hv !== undefined ? { 'fill-opacity': 0.35 } : {}) }, tip(`${l}\n${s.name}: ${show(s.values[i], s.format)}${hv !== undefined ? ` (${show(hv, s.format)})` : ''}`)));
      if (hv) g.append(svg('rect', { x: xx, y: Math.min(Y(from), Y(from + hv)), width: ww, height: Math.max(0.5, Math.abs(Y(from + hv) - Y(from))), fill: s.colors?.[i] ?? s.color, 'pointer-events': 'none' }));
      if (o.labels && each >= textW(short(s.values[i]!, s.format)) * 0.8) {
        const inside = stack !== 'none', height = Math.abs(Y(to)-Y(from));
        if (!inside || height > 13) g.append(svg('text', { 'data-label-index':i,'data-label-series':c.series.indexOf(s),x: xx + ww / 2, y: inside ? (Y(from)+Y(to))/2+4 : v >= 0 ? Y(to) - 3 : Y(to) + 11, class: 'pv-t pv-lab', 'text-anchor': 'middle' }, short(s.values[i]!, s.format)));
      }
    });
    click(g, o, i);
    root.append(g);
  });
  const under = new Array<number>(n).fill(0);
  const path = (pts: ([number, number] | null)[]) => { let d = '', pen = false; for (const p of pts) { if (!p) { pen = false; continue; } d += `${pen ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`; pen = true; } return d; };
  for (const s of o.area ? c.series : lines) {
    const yy = s.second ? Y2 : Y, stacked = o.area && stack !== 'none';
    const pts = s.values.map((v, i): [number, number] | null => { const k = stacked ? val(s, i) ?? 0 : v; return k === null ? null : [x0 + band * (i + 0.5), yy(stacked ? under[i] + k : k)]; });
    if (o.area) {
      const real = pts.filter((p): p is [number, number] => !!p);
      if (real.length) {
        const back = stacked ? s.values.map((_, i): [number, number] => [x0 + band * (i + 0.5), yy(under[i])]).reverse() : [[real.at(-1)![0], yy(Math.max(a, 0))], [real[0][0], yy(Math.max(a, 0))]] as [number, number][];
        root.append(svg('path', { d: `${path([...real, ...back])}Z`, fill: s.color, 'fill-opacity': stacked ? 0.42 : 0.3 }));
      }
      if (stacked) s.values.forEach((_, i) => { under[i] += val(s, i) ?? 0; });
    }
    const line: typeof pts = [];
    for (const p of pts) {
      const prev = line.at(-1);
      if (prev && p && s.stepped) { const mid = (prev[0]+p[0])/2; line.push([mid,prev[1]],[mid,p[1]]); }
      line.push(p);
    }
    root.append(svg('path', { d: path(line), fill: 'none', stroke: s.color, 'stroke-width': s.strokeWidth ?? 2, 'stroke-linejoin': 'round', ...(s.dash ? {'stroke-dasharray':s.dash} : {}) }));
    pts.forEach((p, i) => { if (p) root.append(svg('circle', { cx: p[0], cy: p[1], r: n > 60 ? 3 : 4, fill: s.colors?.[i] ?? s.color, 'fill-opacity': n === 1 || s.marker || s.colors?.[i] ? 1 : 0 }, tip(`${c.labels[i]}\n${s.name}: ${show(s.values[i], s.format)}`))); });
    // Labels on a line, as many as fit.
    if (o.labels && !stacked) { const step = Math.max(1, Math.ceil(40 / band)); pts.forEach((p, i) => { if (p && i % step === 0) root.append(svg('text', { 'data-label-index':i,'data-label-series':c.series.indexOf(s),x: p[0], y: p[1] - 7, class: 'pv-t pv-lab', 'text-anchor': 'middle' }, short(s.values[i]!, s.format))); }); }
  }
  if (o.area && o.totalLabels && stack === 'stacked') {
    const step = Math.max(1, Math.ceil(42/band));
    under.forEach((v,i) => { if (!(i % step)) root.append(svg('text',{'data-label-index':i,x:x0+band*(i+.5),y:Math.max(12,Y(v)-5),class:'pv-t pv-lab','text-anchor':'middle'},short(v,fmt))); });
  }
  for (const r of o.refs ?? []) {
    const yy = r.second && t2.length ? Y2 : Y;
    if (r.band) {
      const up = r.band.hi.map((v, i): [number, number] | null => (v === null ? null : [x0 + band * (i + 0.5), yy(v)])).filter((p): p is [number, number] => !!p);
      const down = r.band.lo.map((v, i): [number, number] | null => (v === null ? null : [x0 + band * (i + 0.5), yy(v)])).filter((p): p is [number, number] => !!p).reverse();
      if (up.length) root.append(svg('path', { d: `M${[...up, ...down].map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}Z`, fill: r.color, 'fill-opacity': 0.15, stroke: 'none' }));
    }
    if (r.values) { const pts = r.values.map((v, i): [number, number] | null => (v === null ? null : [x0 + band * (i + 0.5), yy(v)])); root.append(svg('path', { d: path(pts), fill: 'none', stroke: r.color, 'stroke-width': 1.5, 'stroke-dasharray': '5 4' }, tip(r.label ?? ''))); continue; }
    if (r.value === undefined || r.value < a || r.value > z) continue;
    root.append(svg('line', { x1: x0, x2: x1, y1: yy(r.value), y2: yy(r.value), stroke: r.color, 'stroke-width': 1.5, ...(r.dash ? { 'stroke-dasharray': '4 3' } : {}) }, tip(r.label ?? '')));
    if (r.label) root.append(svg('text', { x: x1 - 3, y: yy(r.value) - 4, class: 'pv-t pv-lab', 'text-anchor': 'end', style: `fill:${r.color}` }, r.label));
  }
  return root;
}

function click(g: SVGElement, o: BarOptions, i: number) {
  if (!o.onPick) return;
  g.classList.add('pv-click');
  g.dataset.i = String(i);
  g.addEventListener('click', () => o.onPick!(i));
}

export function pieChart(c: ChartData, o: BarOptions & { donut?: boolean }): SVGElement {
  const s = c.series[0], vals = s.values.map(v => Math.max(0, v ?? 0)), sum = vals.reduce((a, b) => a + b, 0);
  const root = svg('svg', { viewBox: `0 0 ${c.w} ${c.h}`, width: c.w, height: c.h, role: 'img', class: 'pv-svg' });
  if (!sum) return root;
  const side = c.w > c.h * 1.3, R = Math.min(side ? c.w * 0.55 : c.w, side ? c.h : c.h - 30) / 2 - 8, cx = side ? R + 12 : c.w / 2, cy = side ? c.h / 2 : R + 8;
  let at = -Math.PI / 2;
  vals.forEach((v, i) => {
    if (!v) return;
    const to = at + (v / sum) * Math.PI * 2, r0 = o.donut ? R * 0.6 : 0, p = (r: number, x: number) => `${(cx + r * Math.cos(x)).toFixed(2)} ${(cy + r * Math.sin(x)).toFixed(2)}`, big = to - at > Math.PI ? 1 : 0;
    const whole = v === sum, end = whole ? to - 1e-4 : to;
    const g = svg('g', { class: o.picked?.size && !o.picked.has(i) ? 'pv-off' : '' });
    g.append(svg('path', { d: r0 ? `M${p(R, at)}A${R} ${R} 0 ${big} 1 ${p(R, end)}L${p(r0, end)}A${r0} ${r0} 0 ${big} 0 ${p(r0, at)}Z` : `M${cx} ${cy}L${p(R, at)}A${R} ${R} 0 ${big} 1 ${p(R, end)}Z`, fill: colorAt(c, i), class: 'pv-slice' }, tip(`${c.labels[i]}\n${show(s.values[i], s.format)} (${((v / sum) * 100).toFixed(1)}%)`)));
    const mid = (at + to) / 2, rr = o.donut ? R * 0.8 : R * 0.68;
    if (v / sum > 0.07 && R > 40) g.append(svg('text', { 'data-label-index':i,x: cx + rr * Math.cos(mid), y: cy + rr * Math.sin(mid) + 4, class: 'pv-t pv-on', 'text-anchor': 'middle' }, `${Math.round((v / sum) * 100)}%`));
    click(g, o, i);
    root.append(g);
    at = to;
  });
  if (side) {
    const x = cx + R + 16, rows = Math.max(1, Math.floor((c.h - 8) / 17));
    c.labels.slice(0, rows).forEach((l, i) => root.append(svg('circle', { cx: x, cy: 12 + i * 17, r: 4.5, fill: colorAt(c, i) }), svg('text', { 'data-category-index':i,x: x + 10, y: 16 + i * 17, class: 'pv-t' }, clip(l, c.w - x - 14), tip(l))));
  } else {
    let x = 4;
    for (const [i, l] of c.labels.entries()) { const t = clip(l, 90), w = textW(t) + 22; if (x + w > c.w) break; root.append(svg('circle', { cx: x + 5, cy: c.h - 10, r: 4.5, fill: colorAt(c, i) }), svg('text', { 'data-category-index':i,x: x + 13, y: c.h - 6, class: 'pv-t' }, t)); x += w; }
  }
  return root;
}
const colorAt = (c: ChartData, i: number) => c.colors?.[i % c.colors.length] ?? PALETTE[i % PALETTE.length];
export interface ChartData { colors?: string[] }

export function treemap(c: ChartData, o: BarOptions): SVGElement {
  const root = svg('svg', { viewBox: `0 0 ${c.w} ${c.h}`, width: c.w, height: c.h, role: 'img', class: 'pv-svg' }), s = c.series[0];
  const items = s.values.map((v, i) => ({ v: Math.max(0, v ?? 0), i })).filter(x => x.v > 0).sort((a, b) => b.v - a.v);
  const place = (list: typeof items, x: number, y: number, w: number, h: number): void => {
    if (!list.length || w < 1 || h < 1) return;
    if (list.length === 1) {
      const { i, v } = list[0], g = svg('g', { class: o.picked?.size && !o.picked.has(i) ? 'pv-off' : '' });
      g.append(svg('rect', { x: x + 0.5, y: y + 0.5, width: Math.max(0, w - 1), height: Math.max(0, h - 1), fill: colorAt(c, i) }, tip(`${c.labels[i]}\n${show(v, s.format)}`)));
      if (w > 34 && h > 18) g.append(svg('text', { 'data-category-index':i,x: x + 6, y: y + 15, class: 'pv-t pv-on' }, clip(c.labels[i], w - 10)));
      if (w > 40 && h > 36) g.append(svg('text', { 'data-label-index':i,x: x + 6, y: y + 30, class: 'pv-t pv-on' }, clip(short(v, s.format), w - 10)));
      click(g, o, i);
      root.append(g);
      return;
    }
    const sum = list.reduce((t, k) => t + k.v, 0);
    let half = 0, k = 0;
    while (k < list.length - 1 && half + list[k].v <= sum / 2) half += list[k++].v;
    if (k === 0) half = list[k++].v;
    const f = half / sum;
    if (w > h) { place(list.slice(0, k), x, y, w * f, h); place(list.slice(k), x + w * f, y, w * (1 - f), h); } else { place(list.slice(0, k), x, y, w, h * f); place(list.slice(k), x, y + h * f, w, h * (1 - f)); }
  };
  place(items, 0, 0, c.w, c.h);
  return root;
}

export interface Dot { x: number; y: number; size: number | null; label: string; color: string; tip: string }
export function scatter(dots: Dot[], w: number, h: number, fx?: string, fy?: string): SVGElement {
  const root = svg('svg', { viewBox: `0 0 ${w} ${h}`, width: w, height: h, role: 'img', class: 'pv-svg' });
  if (!dots.length) return root;
  const ex = (k: 'x' | 'y') => [Math.min(...dots.map(d => d[k])), Math.max(...dots.map(d => d[k]))] as const;
  const [ax, bx] = ex('x'), [ay, by] = ex('y'), tx = ticks(ax > 0 && ax < bx * 0.4 ? 0 : ax, bx, Math.max(2, Math.floor(w / 90))), ty = ticks(ay > 0 && ay < by * 0.4 ? 0 : ay, by, Math.max(2, Math.floor(h / 45)));
  const lw = Math.max(...ty.map(k => textW(short(k, fy)))) + 10, X = (v: number) => lw + ((v - tx[0]) / (tx.at(-1)! - tx[0] || 1)) * (w - lw - 14), Y = (v: number) => h - 20 - ((v - ty[0]) / (ty.at(-1)! - ty[0] || 1)) * (h - 32);
  for (const k of ty) root.append(svg('line', { x1: lw, x2: w - 14, y1: Y(k), y2: Y(k), class: 'pv-grid' }), svg('text', { x: lw - 5, y: Y(k) + 4, class: 'pv-t pv-dim', 'text-anchor': 'end' }, short(k, fy)));
  for (const k of tx) root.append(svg('text', { x: X(k), y: h - 5, class: 'pv-t pv-dim', 'text-anchor': 'middle' }, short(k, fx)));
  const big = Math.max(...dots.map(d => Math.abs(d.size ?? 0))), rad = (d: Dot) => (d.size === null || !big ? 5 : 3 + Math.sqrt(Math.abs(d.size) / big) * Math.min(w, h) * 0.06);
  for (const d of [...dots].sort((p, q) => rad(q) - rad(p))) root.append(svg('circle', { cx: X(d.x), cy: Y(d.y), r: rad(d), fill: d.color, 'fill-opacity': 0.75, class: 'pv-slice' }, tip(d.tip)));
  return root;
}

/** Steps up and down from zero, then the total. */
export function waterfall(labels: string[], deltas: number[], w: number, h: number, total: string, f?: string): SVGElement {
  const steps: { l: string; from: number; to: number; kind: 'up' | 'down' | 'total' }[] = [];
  let at = 0;
  labels.forEach((l, i) => { const d = deltas[i] ?? 0; steps.push({ l, from: at, to: at + d, kind: d >= 0 ? 'up' : 'down' }); at += d; });
  steps.push({ l: total, from: 0, to: at, kind: 'total' });
  const lo = Math.min(0, ...steps.map(s => Math.min(s.from, s.to))), hi = Math.max(0, ...steps.map(s => Math.max(s.from, s.to)));
  const root = svg('svg', { viewBox: `0 0 ${w} ${h}`, width: w, height: h, role: 'img', class: 'pv-svg' }), t = ticks(lo, hi, Math.max(2, Math.floor(h / 45)));
  const lw = Math.max(...t.map(k => textW(short(k, f)))) + 10, y0 = h - 18, band = (w - lw - 6) / steps.length, Y = (v: number) => y0 - ((v - t[0]) / (t.at(-1)! - t[0] || 1)) * (y0 - 10);
  for (const k of t) root.append(svg('line', { x1: lw, x2: w - 6, y1: Y(k), y2: Y(k), class: 'pv-grid' }), svg('text', { x: lw - 5, y: Y(k) + 4, class: 'pv-t pv-dim', 'text-anchor': 'end' }, short(k, f)));
  const every = Math.max(1, Math.ceil((Math.max(...steps.map(s => textW(s.l))) + 8) / band));
  steps.forEach((s, i) => {
    const x = lw + band * i, color = s.kind === 'total' ? '#118DFF' : s.kind === 'up' ? '#0b8a4a' : '#d64550';
    root.append(svg('rect', { x: x + band * 0.15, y: Math.min(Y(s.from), Y(s.to)), width: band * 0.7, height: Math.max(1, Math.abs(Y(s.to) - Y(s.from))), fill: color }, tip(`${s.l}\n${show(s.kind === 'total' ? s.to : s.to - s.from, f)}`)));
    if (i % every === 0 || s.kind === 'total') { const l = clip(s.l, band * every - 4), half = textW(l) / 2; root.append(svg('text', { x: Math.min(w - half - 2, Math.max(half + 2, x + band / 2)), y: h - 4, class: 'pv-t pv-dim', 'text-anchor': 'middle' }, l)); }
  });
  return root;
}

export function gauge(v: number | null, max: number, target: number | null, w: number, h: number, color: string, f?: string): SVGElement {
  const root = svg('svg', { viewBox: `0 0 ${w} ${h}`, width: w, height: h, role: 'img', class: 'pv-svg' });
  const R = Math.max(10, Math.min(w / 2 - 12, h - 34)), cx = w / 2, cy = R + 12, at = (k: number, r: number) => { const a = Math.PI * (1 - Math.max(0, Math.min(1, k))); return `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy - r * Math.sin(a)).toFixed(2)}`; };
  const arc = (k: number, cls: Attrs) => svg('path', { d: `M${at(0, R * 0.85)}A${R * 0.85} ${R * 0.85} 0 0 1 ${at(k, R * 0.85)}`, fill: 'none', 'stroke-width': R * 0.28, ...cls });
  root.append(arc(1, { class: 'pv-track' }));
  if (v !== null && max) root.append(arc(v / max, { stroke: color }));
  if (target !== null && max) root.append(svg('path', { d: `M${at(target / max, R * 0.66)}L${at(target / max, R * 1.04)}`, class: 'pv-axis' }, tip(show(target, f))));
  root.append(svg('text', { x: cx, y: cy, class: 'pv-big', 'text-anchor': 'middle', 'font-size': Math.max(12, R * 0.28) }, v === null ? '' : short(v, f)), svg('text', { x: cx - R * 0.85, y: cy + 14, class: 'pv-t pv-dim', 'text-anchor': 'middle' }, short(0, f)), svg('text', { x: cx + R * 0.85, y: cy + 14, class: 'pv-t pv-dim', 'text-anchor': 'middle' }, short(max, f)));
  return root;
}
export { compare };
