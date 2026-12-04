// Forecasts for line charts: exponential smoothing with trend and, when the data repeats, a season.

export interface Forecast { values: number[]; lo: number[]; hi: number[]; season: number }

/** z for a two-sided confidence level. */
function z(level: number): number {
  // Acklam's approximation of the normal quantile.
  const p = 1 - (1 - Math.min(0.999, Math.max(0.5, level))) / 2, q = Math.sqrt(-2 * Math.log(1 - p));
  return q - (2.515517 + 0.802853 * q + 0.010328 * q * q) / (1 + 1.432788 * q + 0.189269 * q * q + 0.001308 * q ** 3);
}

/** The season length the data repeats on, from the autocorrelation of its changes; 0 when none stands out. */
export function seasonOf(y: number[], most = 24): number {
  if (y.length < 8) return 0;
  // Changes rather than values, so a steady rise does not read as a season.
  const d = y.slice(1).map((v, i) => v - y[i]!), mean = d.reduce((a, b) => a + b, 0) / d.length, c = d.map(v => v - mean), all = c.reduce((a, b) => a + b * b, 0);
  if (!all) return 0;
  let best = 0, at = 0;
  for (let k = 2; k <= Math.min(most, Math.floor(y.length / 2)); k++) {
    let s = 0;
    for (let i = k; i < c.length; i++) s += c[i]! * c[i - k]!;
    if (s / all > best) { best = s / all; at = k; }
  }
  return best > 0.3 ? at : 0;
}

function fit(y: number[], m: number, a: number, b: number, g: number) {
  let level = y[0]!, trend = y.length > 1 ? (y[Math.min(y.length - 1, m || 1)]! - y[0]!) / (m || 1) : 0;
  const season = new Array<number>(m).fill(0);
  if (m) { const first = y.slice(0, m), mean = first.reduce((s, v) => s + v, 0) / m; first.forEach((v, i) => { season[i] = v - mean; }); level = first.reduce((s, v) => s + v, 0) / m; }
  let sse = 0;
  for (let i = 0; i < y.length; i++) {
    const s = m ? season[i % m]! : 0, guess = level + trend + s, e = y[i]! - guess;
    if (i >= (m || 1)) sse += e * e;
    const last = level;
    level = a * (y[i]! - s) + (1 - a) * (level + trend);
    trend = b * (level - last) + (1 - b) * trend;
    if (m) season[i % m] = g * (y[i]! - level) + (1 - g) * s;
  }
  return { level, trend, season, sse };
}

/** `ahead` values after the last of `y`, with a band at `confidence` (0.95: 95 %). */
export function forecast(y: number[], ahead: number, confidence = 0.95, seasonality?: number): Forecast | undefined {
  if (y.length < 3 || ahead < 1 || y.some(v => !Number.isFinite(v))) return undefined;
  const m = seasonality !== undefined && seasonality > 1 && seasonality * 2 <= y.length ? Math.round(seasonality) : seasonality === undefined ? seasonOf(y) : 0;
  const steps = [0.05, 0.2, 0.4, 0.6, 0.8, 0.95];
  let best: ReturnType<typeof fit> | undefined;
  for (const a of steps) for (const b of [0.01, 0.1, 0.3]) for (const g of m ? [0.05, 0.2, 0.5] : [0]) {
    const f = fit(y, m, a, b, g);
    if (!best || f.sse < best.sse) best = f;
  }
  const f = best!, n = Math.max(1, y.length - (m || 1)), sigma = Math.sqrt(f.sse / n), k = z(confidence);
  const values: number[] = [], lo: number[] = [], hi: number[] = [];
  for (let h = 1; h <= ahead; h++) {
    const v = f.level + h * f.trend + (m ? f.season[(y.length + h - 1) % m]! : 0), w = k * sigma * Math.sqrt(h);
    values.push(v); lo.push(v - w); hi.push(v + w);
  }
  return { values, lo, hi, season: m };
}
