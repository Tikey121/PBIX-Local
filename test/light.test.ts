import { describe, expect, it } from 'vitest';
import { strToU8 } from 'fflate';
import { scaleFormatter } from '../src/charts.js';
import { visualStyle } from '../src/formatVisual.js';
import { lit, readReport } from '../src/report.js';
import { colorOf, gradientOf } from '../src/rules.js';

const literal = (Value:string) => ({ Literal:{Value} });

describe('HTML Light chart data and defaults', () => {
  it('uses the same dynamic and explicit bounds for the legend and bar colours', () => {
    const input = {Measure:{Property:'Amount'}};
    const min = {color:literal("'#FFAC00'")}, max = {color:literal("'#9B0065'")};
    const property = {solid:{color:{expr:{FillRule:{Input:input,FillRule:{linearGradient2:{min,max}}}}}}};
    const look = (value:number) => () => ({value,min:-77693.22,max:-74815.72});
    expect(gradientOf(property, look(-74815.72), [])).toEqual([
      {value:-77693.22,color:'#FFAC00'},{value:-74815.72,color:'#9B0065'},
    ]);
    expect(colorOf(property, look(-77693.22), [])).toBe('rgb(255,172,0)');
    expect(colorOf(property, look(-74815.72), [])).toBe('rgb(155,0,101)');
    const mid = {color:literal("'#FFFFFF'"),value:literal('0D')};
    const three = {FillRule:{Input:input,FillRule:{linearGradient3:{
      min:{...min,value:literal('-100000D')},mid,max:{...max,value:literal('25000D')},
    }}}};
    expect(gradientOf(three,look(1),[])?.map(x=>x.value)).toEqual([-100000,0,25000]);
    expect(colorOf(three,look(0),[])).toBe('rgb(255,255,255)');
    expect(gradientOf(three,()=>undefined,[])).toBeUndefined();
  });

  it('keeps one scale, with finer endpoints and no automatic rounding to zero', () => {
    const ru = scaleFormatter(77693.22,undefined,'ru-RU');
    expect([ru(-77693.22,2),ru(-74815.72,2)]).toEqual(['-77,69 тыс.','-74,82 тыс.']);
    expect([ru(-77693.22), ru(-74815.72),ru(0)]).toEqual(['-78 тыс.','-75 тыс.','0 тыс.']);
    expect(scaleFormatter(77693.22,undefined,'en')(-77693.22,2)).toBe('-77.69K');
    expect(scaleFormatter(1610000,undefined,'ru')(5238.58)).toBe('0,0052 млн');
    expect(scaleFormatter(0.25,'0.0%','ru')(-0.125)).toBe('-12,5%');
  });

  it('layers base, custom and explicit chart flags without overriding a hidden title', () => {
    const layout = {
      config:{themeCollection:{baseTheme:{name:'Base'},customTheme:{name:'Custom'}}},
      sections:[{name:'main',visualContainers:[{config:{name:'chart',singleVisual:{
        visualType:'clusteredBarChart',objects:{categoryAxis:[{properties:{showAxisTitle:{expr:literal('false')}}}]},
      }}}]}],
    };
    const base={visualStyles:{'*':{'*':{categoryAxis:[{showAxisTitle:true}],valueAxis:[{showAxisTitle:true}]}},
      clusteredBarChart:{'*':{legend:[{showGradientLegend:false}]}}}};
    const custom={visualStyles:{clusteredBarChart:{'*':{legend:[{showGradientLegend:true}]}}}};
    const report=readReport(new Map([
      ['Report/Layout',strToU8(JSON.stringify(layout))],
      ['Report/StaticResources/SharedResources/BaseThemes/Base.json',strToU8(JSON.stringify(base))],
      ['Report/StaticResources/RegisteredResources/Custom.json',strToU8(JSON.stringify(custom))],
    ]))!;
    const chart=report.pages[0].visuals[0];
    expect(lit(visualStyle(chart,'categoryAxis').showAxisTitle)).toBe(false);
    expect(lit(visualStyle(chart,'valueAxis').showAxisTitle)).toBe(true);
    expect(lit(visualStyle(chart,'legend').showGradientLegend)).toBe(true);
  });
});
