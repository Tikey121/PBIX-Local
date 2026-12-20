import { describe, expect, it } from 'vitest';
import {
  bands,
  calendarAxis,
  chartNumber,
  chartUnit,
  dateTicks,
  linearScale,
  lineLabelIndices,
  logScale,
  pointScale,
  ribbons,
  smoothLine,
  splitScale,
  stackValue,
  waterfallSteps,
} from '../src/axisLayout.js';

describe('expanded date hierarchy', () => {
  it('keeps the endpoints and the largest excursion when space for labels is limited', () => {
    expect([...lineLabelIndices([null,[1,1],[2,2],[3,18],[4,2],[5,1],null],3)]).toEqual([1,5,3]);
    expect([...lineLabelIndices([[1,1],[2,3],[3,5],[5,9]],3)]).toEqual([0,3]);
    expect([...lineLabelIndices([null,null],4)]).toEqual([]);
  });
  const serial = (year: number, month: number, day = 1) => Date.UTC(year, month - 1, day) / 86400000 + 25569;
  it('preserves calendar gaps, not just month captions or fixed strides', () => {
    expect(calendarAxis(['Year', 'Month'], [[2023, 12], [2024, 2]], 2)).toEqual([
      serial(2023, 12), serial(2024, 2), serial(2024, 3), serial(2024, 4),
    ]);
    expect(calendarAxis(['Year', 'Quarter'], [[2022, 4], [2023, 1]], 1)).toEqual([
      serial(2022, 10), serial(2023, 1), serial(2023, 4),
    ]);
    expect(calendarAxis(['Year','Quarter','Month','Day'], [[2024,1,2,28],[2024,1,2,29]], 1)).toEqual([
      serial(2024,2,28), serial(2024,2,29), serial(2024,3,1),
    ]);
  });
  it('leaves invalid, ambiguous and nonchronological data categorical', () => {
    expect(calendarAxis(['Year','Month'], [[2024, 3], [2024, 1]])).toBeUndefined();
    expect(calendarAxis(['Year','Month'], [[2024, 2], [2024, 2]])).toBeUndefined();
    expect(calendarAxis(['Year','Month'], [[null, 1], [2024,2]])).toBeUndefined();
    expect(calendarAxis(['Year','Month','Day'], [[2023,2,28], [2023,2,29]])).toBeUndefined();
    expect(calendarAxis(['Year','Quarter','Month'], [[2023,2,1], [2023,3,9]])).toBeUndefined();
    expect(calendarAxis(['Year','Day'], [[2023,1],[2023,2]])).toBeUndefined();
    expect(calendarAxis(['Region','Year'], [[1,2022],[2,2023]])).toBeUndefined();
  });
});
import { chartStyle } from '../src/formatVisual.js';
import { colorOf, gradientTheme } from '../src/rules.js';
import type { Visual } from '../src/report.js';

describe('cartesian layout in logical report coordinates', () => {
  it('reserves identical category bands on scrolled and full plots', () => {
    const fit = bands(272, 5, 20, 0.5, 0.15);
    expect(fit.shown).toBe(5);
    expect(fit.width).toBeCloseTo(23.45, 2);
    expect(fit.centre(0) + fit.centre(4)).toBeCloseTo(272);
    const scrolled = bands(111, 7, 20, 0.2);
    expect(scrolled.shown).toBe(4);
    expect(scrolled.width).toBe(16);
    expect(scrolled.centre(0)).toBeGreaterThan(8);
    expect(scrolled.centre(3)).toBeLessThan(111 - 8);
  });

  it('keeps explicit limits, zero and log decades on their own scales', () => {
    const cases = linearScale([17, 882], 5, { start: 0, end: 1000 });
    expect(cases.ticks).toEqual([0, 200, 400, 600, 800, 1000]);
    expect(cases.fraction(882)).toBeCloseTo(0.882);
    expect(linearScale([1, 99], 5, { start: 0, end: 100, invert: true }).fraction(20)).toBeCloseTo(0.8);
    const log = logScale([50, 2128], 4);
    expect(log.ticks).toEqual([10, 100, 1000, 10000]);
    expect(log.fraction(100)).toBeCloseTo(1 / 3);
    expect(linearScale([0, 0], 2).fraction(0)).toBe(0);
  });

  it('joins related combo series unless units, overlap or a saved option require separate scales', () => {
    expect(splitScale([0, 15200000], [0, 13900000], '$#,0', '$#,0')).toBe(false);
    expect(splitScale([0, 2040], [0, 1380], '#,0', '#,0')).toBe(false);
    expect(splitScale([0, 1], [0, 1], '0', '0%')).toBe(true);
    expect(splitScale([0, 1000], [0, 1])).toBe(true);
    expect(splitScale([0, 1000], [0, 1], undefined, undefined, false)).toBe(false);
  });

  it('normalizes highlights with the original total and keeps ribbon identities across rank changes', () => {
    const data = [{ values: [1, 3, -2] }, { values: [3, 2, 2] }, { values: [null, null, 3] }];
    const fraction = stackValue(data, true);
    expect(fraction(data[0], 0)).toBe(0.25);
    expect(fraction(data[1], 0, 1.5)).toBe(0.375);
    expect(fraction(data[2], 0)).toBeNull();
    const rank = ribbons(data);
    expect(rank[0][0]).toEqual([0, 1]);
    expect(rank[1][0]).toEqual([2, 5]);
    expect(rank[2][0]).toEqual([0, -2]);
    expect(rank[2][2]).toEqual([2, 5]);
  });

  it('uses localized tick and percentage precision, currency, and units consistently including at zero', () => {
    expect(chartNumber(2e6, undefined, 'ru', {}, 5e5)(0)).toBe('0,0 млн');
    expect(chartNumber(2e6, undefined, 'ru', {}, 5e5)(-1e6)).toBe('-1,0 млн');
    expect(chartNumber(0.31, '0.00%', 'ru')(0.309)).toBe('30,90%');
    expect(chartNumber(1e6, '$#,0', 'en', { units: 1 })(1000)).toBe('$1,000');
    expect(chartNumber(80000, '₹#,0.00', 'ru')(60000)).toBe('₹60 тыс.');
    expect(chartUnit(250000)).toBe(1e6);
    expect(chartUnit(2e6, '0.0%')).toBe(1);
    expect(chartNumber(0.1, '0%', 'ru')(-0.0001)).toBe('0%');
  });

  it('puts month labels at real UTC boundaries spanning a leap day', () => {
    const serial = (m: number) => Date.UTC(2024, m, 1) / 86400000 + 25569;
    const ticks = dateTicks([serial(0), serial(3)], 3, 'ru');
    expect(ticks.map(t => t.text)).toEqual(['янв 2024', 'фев 2024', 'мар 2024', 'апр 2024']);
    expect(ticks[2].value - ticks[1].value).toBe(29);
  });

  it('keeps gaps and tangents at turning points in a smooth line', () => {
    const path = smoothLine([[0, 1], [3, 7], [6, 4], null, [9, 8]]);
    expect(path).toContain('2.0 7.0 3.0 7.0C4.0 7.0');
    expect(path.endsWith('M9.0 8.0')).toBe(true);
  });
});

describe('axis style resolution', () => {
  const literal = (Value: string) => ({ Literal: { Value } });
  it('uses the active theme, visual overrides, measure and legend selectors in order', () => {
    const v = {
      type: 'lineChart',
      objects: {
        lineStyles: [
          { properties: { strokeWidth: { expr: literal('2D') } } },
          { selector: { metadata: 'a' }, properties: { lineStyle: { expr: literal("'dotted'") } } },
          { selector: { data: [{ scopeId: { Comparison: { Right: literal("'Group'") } } }] }, properties: { markerShape: { expr: literal("'square'") } } },
        ],
      },
    } as unknown as Visual;
    const themes = [{ visualStyles: { '*': { '*': { lineStyles: [{ strokeWidth: 3, showMarker: true }] } } } }];
    expect(chartStyle(v, themes, 'lineStyles', 'Group', 'a')).toMatchObject({ strokeWidth: 2, showMarker: true, lineStyle: 'dotted', markerShape: 'square' });
    expect(chartStyle(v, themes, 'lineStyles', 'Other', 'b')).toEqual({ strokeWidth: 2, showMarker: true });
  });
  it('uses semantic DAX colour names, without treating arbitrary text as CSS', () => {
    const fill = { Measure: { Property: 'Colour' } };
    const lookup = (value: string) => () => ({ value, min: 0, max: 0 });
    const theme = { baseTheme: 'Fluent2' };
    expect(colorOf(fill, lookup('good'), [], theme)).toBe('#9FD89F');
    expect(colorOf(fill, lookup('neutral'), [], theme)).toBe('#FDCFB4');
    expect(colorOf(fill, lookup('bad'), [], { ...theme, styleThemes: [{ bad: '#F00B11' }] })).toBe('#F00B11');
    expect(colorOf(fill, lookup('unrecognized'), [], theme)).toBeUndefined();
  });
  it('uses custom or Fluent gradient stops and preserves the original property', () => {
    const gradient = { min: { color: literal("'minColor'") }, max: { color: literal("'maxColor'") } };
    const property = { solid: { color: { expr: { FillRule: { Input: {}, FillRule: { linearGradient2: gradient } } } } } };
    const lookup = () => ({ value: 1, min: 0, max: 1 });
    const themed = gradientTheme(property, { baseTheme: 'Fluent2' });
    expect(colorOf(themed, lookup, [])).toBe('rgb(212,237,252)');
    expect(colorOf(gradientTheme(property, { styleThemes: [{ maximum: '#008000' }] }), lookup, [])).toBe('rgb(0,128,0)');
    expect(gradient.max.color.Literal.Value).toBe("'maxColor'");
  });
});

describe('scatter domains and waterfall steps', () => {
  it('includes explicit X bounds and keeps fractional percentage ticks stable', () => {
    const raw = pointScale([12.12, 14.58], 6, { start: 12, end: 15 });
    expect(raw.ticks).toEqual([12, 12.5, 13, 13.5, 14, 14.5, 15]);
    expect(pointScale([-0.09, -0.009], 2.5).ticks).toEqual([-0.1, -0.05, 0]);
    expect(pointScale([1, 295], 6, { start: -20 }).lo).toBe(-20);
  });

  it('uses the running total across zero and preserves empty fiscal periods', () => {
    const steps = waterfallSteps(['Jan', 'Feb', 'Mar', 'Apr'], [4, -8, 1, 0], 'Total');
    expect(steps.map(s => [s.from, s.to])).toEqual([
      [0, 4],
      [4, -4],
      [-4, -3],
      [-3, -3],
      [0, -3],
    ]);
    expect(steps.map(s => s.kind)).toEqual(['increase', 'decrease', 'increase', 'decrease', 'total']);
    expect(steps.at(-1)!.index).toBeUndefined();
  });

  it('uses authoritative category totals for a bridge, with an Other step for residual changes', () => {
    const steps = waterfallSteps(['A', 'B'], [88, 100], 'Total', [
      new Map([
        ['North', 48],
        ['South', 40],
      ]),
      new Map([
        ['North', 20],
        ['South', 67],
        ['East', 10],
      ]),
    ]);
    expect(steps.map(s => s.label)).toEqual(['A', 'South', 'East', 'North', 'Other', 'B']);
    expect(steps[0].kind).toBe('total');
    expect(steps.at(-2)!.to).toBe(100);
    expect(steps.at(-1)).toMatchObject({ label: 'B', kind: 'total', from: 0, to: 100 });
  });
});
