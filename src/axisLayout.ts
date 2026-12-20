// Numeric and calendar scales are independent of the SVG so screen and Light
// exports use the same ticks and display precision.
export type Extent = readonly [number, number];
export interface ScaleBounds {
  start?: number;
  end?: number;
  invert?: boolean;
}
export interface AxisScale {
  lo: number;
  hi: number;
  ticks: number[];
  step: number;
  fraction: (value: number) => number;
}

const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
const precise = (n: number) => Number(n.toPrecision(13));

// Tick spacing follows the plot's available pixels, not the visual's outer box.
// Prefer round 1, 2 and 5 intervals. Include an explicit endpoint only when it
// lies on the grid, never extend a user-selected domain to another interval.
export function tickStep(span: number, count: number) {
  if (!(span > 0) || !Number.isFinite(span)) return 1;
  const raw = span / clamp(count, 1, 20);
  const base = 10 ** Math.floor(Math.log10(raw)) || Number.MIN_VALUE;
  const step = base * (raw / base <= 1.4 ? 1 : raw / base <= 3.2 ? 2 : raw / base <= 7 ? 5 : 10);
  return Number.isFinite(step) ? step : base;
}

function tickRange(lo: number, hi: number, step: number) {
  const first = Math.ceil(lo / step - 1e-9);
  const count = clamp(Math.floor(hi / step + 1e-9) - first + 1, 0, 100);
  return Array.from({ length: count }, (_, i) => precise((first + i) * step));
}

export function linearScale([low, high]: Extent, count: number, bounds: ScaleBounds = {}, full = false): AxisScale {
  let lo = bounds.start ?? low,
    hi = bounds.end ?? high;
  if (!(lo < hi)) {
    if (bounds.end != null && bounds.start == null) lo = hi - Math.max(1, Math.abs(hi) * 0.1);
    else if (bounds.start != null) hi = lo + Math.max(1, Math.abs(lo) * 0.1);
    else if (lo > 0) lo = 0;
    else if (hi < 0) hi = 0;
    else hi = 1;
  }
  // Domain rounding can be finer than tick spacing. A narrow chart should
  // not reserve half its width for unused space after the last bar.
  const round = tickStep(hi - lo, Math.max(4, count));
  if (!full && bounds.start == null) lo = precise(Math.floor(lo / round + 1e-9) * round);
  if (!full && bounds.end == null) hi = precise(Math.ceil(hi / round - 1e-9) * round);
  const step = tickStep(hi - lo, count);
  const ticks = tickRange(lo, hi, step);
  if (!ticks.length) ticks.push(lo, hi);
  return {
    lo,
    hi,
    ticks,
    step,
    fraction(value) {
      const t = (value - lo) / (hi - lo || 1);
      return bounds.invert ? 1 - t : t;
    },
  };
}

export function logScale([low, high]: Extent, count: number, bounds: ScaleBounds = {}): AxisScale {
  if (!(low > 0) || bounds.start === 0) return linearScale([low, high], count, bounds);
  const lo = bounds.start && bounds.start > 0 ? bounds.start : 10 ** Math.floor(Math.log10(low));
  const hi = bounds.end && bounds.end > lo ? bounds.end : Math.max(lo * 10, 10 ** Math.ceil(Math.log10(high)));
  const a = Math.log10(lo),
    z = Math.log10(hi);
  const step = Math.max(1, Math.ceil((z - a) / Math.max(2, count)));
  const ticks = tickRange(a, z, step).map(x => 10 ** x);
  return {
    lo,
    hi,
    ticks,
    step,
    fraction(value) {
      const t = (Math.log10(Math.max(value, lo)) - a) / (z - a || 1);
      return bounds.invert ? 1 - t : t;
    },
  };
}

/** Combo charts share the left scale when the quantities have comparable
 * ranges. Explicit axis settings or a change of unit override this heuristic. */
export function splitScale(first: Extent, second: Extent, fmt1?: string, fmt2?: string, explicit?: boolean) {
  if (explicit != null) return explicit;
  const unit = (f?: string) => f?.match(/[%$€£¥₹₽]/)?.[0] ?? '';
  if (unit(fmt1) !== unit(fmt2)) return true;
  const size = ([a, b]: Extent) => b - a;
  const largest = Math.max(size(first), size(second));
  const overlap = Math.min(first[1], second[1]) - Math.max(first[0], second[0]);
  return largest > 0 && overlap < largest * 0.5;
}

export function bands(length: number, count: number, minStep = 0, padding = 0.2, outer = 0.3) {
  const shown = minStep > 0 ? clamp(Math.floor(length / minStep - 2 * outer + 1e-6), 1, count) : count;
  const step = length / Math.max(1, shown + 2 * outer);
  const start = (length - step * shown) / 2;
  const nominal = shown < count ? minStep : length / (shown + (outer ? 0.8 : 0));
  return { step, shown, width: Math.max(0.5, nominal * (1 - clamp(padding, 0, 0.95))), centre: (i: number) => start + step * (i + 0.5) };
}

interface SeriesValues {
  values: (number | null)[];
}
export function stackValue(series: SeriesValues[], full: boolean) {
  const den = full && series.length ? series[0].values.map((_, i) => series.reduce((t, s) => t + Math.abs(s.values[i] ?? 0), 0) || 1) : [];
  return (s: SeriesValues, i: number, value = s.values[i] ?? null) => (value == null ? null : !full ? value : value / (den[i] ?? 1));
}

/** A ribbon is ordered at each category, with the largest segment on top.
 * Each end of the connection must retain the original series index even if
 * the rank changes. Values below zero stack away from zero separately. */
export function ribbons(series: SeriesValues[]) {
  return (series[0]?.values ?? []).map((_, i) => {
    const rank = series.map((s, index) => ({ index, v: s.values[i] })).sort((x, y) => Math.abs(x.v ?? 0) - Math.abs(y.v ?? 0) || y.index - x.index);
    let positive = 0,
      negative = 0;
    const bands: (Extent | undefined)[] = [];
    for (const { index, v } of rank) {
      if (v == null) continue;
      const start = v < 0 ? negative : positive,
        end = start + v;
      bands[index] = [start, end];
      if (v < 0) negative = end;
      else positive = end;
    }
    return bands;
  });
}

const units = [
  { value: 1e12, ru: ' трлн', en: 'T' },
  { value: 1e9, ru: ' млрд', en: 'bn' },
  { value: 1e6, ru: ' млн', en: 'M' },
  { value: 1e3, ru: ' тыс.', en: 'K' },
];

export function chartUnit(max: number, format?: string, displayUnits?: number) {
  if (format?.includes('%')) return 1;
  return units.find(u => (displayUnits ? u.value === displayUnits : Math.abs(max) >= u.value * (u.value > 1000 ? 0.2 : 1)))?.value ?? 1;
}

export interface NumberStyle {
  units?: number;
  precision?: number;
  group?: boolean;
}
export function chartNumber(max: number, fmt: string | undefined, lang = 'en', style: NumberStyle = {}, tick?: number) {
  const ru = /^ru/i.test(lang),
    pct = !!fmt?.includes('%');
  const currency = fmt?.match(/[$€£¥₹₽]/)?.[0] ?? '';
  const unit = chartUnit(max, fmt, style.units);
  const scale = pct ? 100 : 1 / unit;
  const suffix = pct ? '%' : (units.find(u => u.value === unit)?.[ru ? 'ru' : 'en'] ?? '');
  const precision = tick == null ? undefined : Math.max(0, -Math.floor(Math.log10(Math.abs(tick * scale) || 1)));
  const literal = fmt?.split(';')[0]?.match(/\.(0+)/)?.[1].length;
  const digits = clamp(style.precision ?? precision ?? (unit > 1 ? (max / unit < 10 ? 2 : 0) : (literal ?? 0)), 0, 12);
  const formatter = new Intl.NumberFormat(ru ? 'ru-RU' : 'en-US', {
    useGrouping: style.group ?? (unit === 1 && !pct && !!fmt?.includes(',')),
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return (v: number) => {
    const value = v * scale;
    const sign = value < 0 && Math.abs(value) >= 0.5 * 10 ** -digits ? '-' : '';
    return sign + currency + formatter.format(Math.abs(value)) + suffix;
  };
}

const day = 86400000,
  epoch = 25569;
const daysOf = (y: number, m: number) => Date.UTC(y, m, 1) / day + epoch;

/** Allocate a limited number of labels to the ends and the most prominent
 * changes in a continuous line. Never change the points in the line itself. */
export function lineLabelIndices(points: (readonly [number, number] | null)[], limit: number) {
  const visible = points.flatMap((point, i) => point ? [i] : []);
  if (visible.length <= limit) return new Set(visible);
  const selected = new Set<number>();
  if (!visible.length || limit <= 0) return selected;
  selected.add(visible[0]);
  if (limit === 1) return selected;
  selected.add(visible[visible.length - 1]);
  type Segment = { a: number; b: number; position: number; distance: number };
  const ranges: Segment[] = [];
  function add(a: number, b: number) {
    if (b <= a + 1) return;
    const [x0, y0] = points[visible[a]]!, [x1, y1] = points[visible[b]]!;
    let distance = 0, position = a;
    for (let k = a + 1; k < b; k++) {
      const [x, y] = points[visible[k]]!;
      const gap = Math.abs(y - y0 - (y1 - y0) * (x - x0) / (x1 - x0 || 1));
      if (gap > distance) { distance = gap; position = k; }
    }
    if (distance > 0.5) ranges.push({ a, b, position, distance });
  }
  add(0, visible.length - 1);
  while (selected.size < limit && ranges.length) {
    const best = ranges.reduce((x, y) => x.distance >= y.distance ? x : y);
    ranges.splice(ranges.indexOf(best), 1);
    selected.add(visible[best.position]);
    add(best.a, best.position);
    add(best.position, best.b);
  }
  return selected;
}

/** Convert expanded levels of an automatic calendar to a continuous axis.
 * Sort-by values supply month and quarter numbers independent of locale.
 * Preserve real gaps and advance forecast points by calendar periods. */
export function calendarAxis(levels: string[], rows: (number | null)[][], forecastCount = 0): number[] | undefined {
  if (!/^Year\/(?:Quarter(?:\/Month)?|Month)(?:\/Day)?$/.test(levels.join('/')) || rows.length < 2) return;
  const qi = levels.indexOf('Quarter'), mi = levels.indexOf('Month'), di = levels.indexOf('Day');
  if (di >= 0 && mi < 0) return;
  const result: number[] = [];
  for (const fields of rows) {
    if (fields.length !== levels.length || fields.some(x => !Number.isInteger(x))) return;
    const y = fields[0]!, quarter = qi >= 0 ? fields[qi]! : 1;
    const month = mi >= 0 ? fields[mi]! : (quarter - 1) * 3 + 1;
    const date = di >= 0 ? fields[di]! : 1;
    if (y < 100 || y > 9999 || month < 1 || month > 12 || date < 1 || date > 31) return;
    if (qi >= 0 && Math.ceil(month / 3) !== quarter) return;
    const value = daysOf(y, month - 1) + date - 1;
    if (value >= daysOf(y, month) || (result.length && value <= result[result.length - 1])) return;
    result.push(value);
  }
  const last = result[result.length - 1], anchor = new Date((last - epoch) * day);
  for (let i = 1; i <= forecastCount; i++) {
    result.push(di >= 0 ? last + i : daysOf(anchor.getUTCFullYear(), anchor.getUTCMonth() + i * (mi >= 0 ? 1 : 3)));
  }
  return result;
}

export function dateTicks([lo, hi]: Extent, count: number, lang = 'en') {
  const low = new Date((lo - epoch) * day);
  const days = (hi - lo) / Math.max(1, count);
  const step = [1, 2, 7, 14, 30, 60, 90, 180, 365, 730, 1825, 3650, 7300, 18250].find(n => n >= days * 0.77 && (hi - lo < 60 || n >= 30)) ?? 36500;
  const ticks: number[] = [];
  if (step < 30) {
    const start = Math.ceil(lo) + (step >= 7 ? (8 - low.getUTCDay()) % 7 : 0);
    for (let v = start; v <= hi && ticks.length < 100; v += step) ticks.push(v);
  } else {
    const stride = step < 365 ? step / 30 : (step / 365) * 12;
    const months = low.getUTCFullYear() * 12 + low.getUTCMonth();
    let t = Math.ceil(months / stride) * stride;
    for (let i = 0; i < 100; i++, t += stride) {
      const v = daysOf(Math.floor(t / 12), t % 12);
      if (v > hi) break;
      if (v >= lo) ticks.push(v);
    }
  }
  const fmt = new Intl.DateTimeFormat(/^ru/i.test(lang) ? 'ru-RU' : 'en-US', {
    timeZone: 'UTC',
    day: step < 30 ? 'numeric' : undefined,
    month: step < 365 ? 'short' : undefined,
    year: step >= 30 ? 'numeric' : undefined,
  });
  if (!ticks.length) ticks.push(lo);
  return ticks.map(value => {
    const date = new Date((value - epoch) * day);
    const month = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'][date.getUTCMonth()];
    const text = /^ru/i.test(lang)
      ? step >= 365
        ? String(date.getUTCFullYear())
        : step >= 30
          ? month + ' ' + date.getUTCFullYear()
          : date.getUTCDate() + ' ' + month
      : fmt.format(date);
    return { value, text };
  });
}
/** Monotone cubic interpolation through every point. Horizontal tangents at
 * local extrema prevent the curve suggesting values beyond the samples. */
export function smoothLine(points: ([number, number] | null)[]) {
  const parts: string[] = [];
  let run: [number, number][] = [];
  const flush = () => {
    if (!run.length) return;
    const slopes = run.slice(1).map(([x, y], i) => (y - run[i][1]) / (x - run[i][0] || 1));
    const tangent = run.map((_, i) => {
      if (i === 0) return slopes[0] ?? 0;
      if (i === slopes.length) return slopes[i - 1];
      const a = slopes[i - 1],
        b = slopes[i];
      return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
    });
    const fmt = (x: number, y: number) => x.toFixed(1) + ' ' + y.toFixed(1);
    parts.push('M' + fmt(...run[0]));
    for (let i = 1; i < run.length; i++) {
      const [x, y] = run[i - 1],
        [u, v] = run[i],
        delta = (u - x) / 3;
      parts.push('C' + fmt(x + delta, y + delta * tangent[i - 1]) + ' ' + fmt(u - delta, v - delta * tangent[i]) + ' ' + fmt(u, v));
    }
    run = [];
  };
  for (const p of points)
    if (p) run.push(p);
    else flush();
  flush();
  return parts.join('');
}

export interface WaterfallStep {
  label: string;
  from: number;
  to: number;
  kind: 'increase' | 'decrease' | 'total' | 'other';
  index?: number;
}

/** With a breakdown, each category is a separate total. Changes inside the
 * bridge explain how the previous total became the next one. Use the actual
 * totals supplied by the caller, including for non-additive measures. */
export function waterfallSteps(labels: string[], values: number[], total: string, breakdown?: Map<string, number>[], maxChanges = 5, other = 'Other') {
  const steps: WaterfallStep[] = [];
  let cursor = 0;
  const change = (label: string, delta: number, index?: number, isOther = false) => {
    steps.push({ label, from: cursor, to: cursor + delta, kind: isOther ? 'other' : delta > 0 ? 'increase' : 'decrease', index });
    cursor += delta;
  };
  if (!breakdown) {
    values.forEach((v, i) => change(labels[i], v, i));
    steps.push({ label: total, from: 0, to: cursor, kind: 'total' });
    return steps;
  }
  for (let i = 0; i < labels.length; i++) {
    if (i) {
      const previous = breakdown[i - 1],
        current = breakdown[i];
      const members = new Set([...previous.keys(), ...current.keys()]);
      const changes = [...members]
        .map(name => ({ name, delta: (current.get(name) ?? 0) - (previous.get(name) ?? 0) }))
        .filter(x => x.delta !== 0)
        .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
        .slice(0, maxChanges)
        .sort((a, b) => b.delta - a.delta);
      for (const x of changes) change(x.name, x.delta);
      const rest = values[i] - cursor;
      if (Math.abs(rest) > Math.max(1, Math.abs(values[i])) * 1e-12) change(other, rest, undefined, true);
    }
    cursor = values[i];
    steps.push({ label: labels[i], from: 0, to: cursor, kind: 'total', index: i });
  }
  return steps;
}

/** Round the domain independently from the tick grid. Bubble axes can show
 * a small part of a large range and do not necessarily include zero. */
export function pointScale(extent: Extent, count: number, bounds: ScaleBounds = {}, zero = false) {
  let [lo, hi] = extent;
  if (zero || (lo > 0 && lo < hi * 0.14)) lo = Math.min(0, lo);
  if (zero || (hi < 0 && hi > lo * 0.14)) hi = Math.max(0, hi);
  if (lo === hi) return linearScale([lo, hi], count, bounds);
  const step = tickStep(hi - lo, Math.max(6, count * 1.6));
  const start = bounds.start ?? precise(Math.floor(lo / step) * step);
  const end = bounds.end ?? precise(Math.ceil(hi / step) * step);
  return linearScale([lo, hi], count, { ...bounds, start, end });
}
