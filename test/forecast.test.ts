import { describe, expect, it } from 'vitest';
import { forecast, seasonOf } from '../src/forecast.js';

describe('forecasts', () => {
  it('carry a straight line on', () => {
    const f = forecast(Array.from({ length: 20 }, (_, i) => 10 + 2 * i), 3, 0.95)!;
    expect(f.values.map(v => Math.round(v))).toEqual([50, 52, 54]);
    expect(f.hi[0]! - f.lo[0]!).toBeLessThan(1);
  });
  it('find a season and repeat it', () => {
    const shape = [5, 9, 14, 9, 5, 2], y = Array.from({ length: 36 }, (_, i) => 100 + i + shape[i % 6]!);
    expect(seasonOf(y)).toBe(6);
    const f = forecast(y, 6, 0.9)!;
    expect(f.season).toBe(6);
    f.values.forEach((v, h) => expect(Math.abs(v - (100 + 36 + h + shape[(36 + h) % 6]!))).toBeLessThan(2));
  });
  it('widen the band the further it looks', () => {
    let s = 1;
    const noisy = Array.from({ length: 40 }, (_, i) => { s = (s * 16807) % 2147483647; return 50 + i * 0.5 + (s / 2147483647 - 0.5) * 10; });
    const f = forecast(noisy, 5, 0.95)!;
    expect(f.hi[4]! - f.lo[4]!).toBeGreaterThan(f.hi[0]! - f.lo[0]!);
    expect(forecast([1, 2], 3)).toBeUndefined();
  });
});
