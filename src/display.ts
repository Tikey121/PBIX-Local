import { show } from './charts.js';
import type { Value } from 'daxlang';

/** Localize only rendered numeric values. Never reinterpret data strings or identifiers. */
export function localNumber(text: string, language = 'en'): string {
  if (language !== 'ru') return text;
  return text.replace(/(\d),(?=\d{3}(?:\D|$))/g, '$1\u00a0').replace(/(\d)\.(?=\d)/g, '$1,');
}

const UNITS=[1,1e3,1e6,1e9,1e12];
export function displayUnit(value:number, selected?:number, threshold=1e4) {
  if (selected && UNITS.includes(selected)) return selected;
  if (Math.abs(value)<threshold) return 1;
  return UNITS.filter(n=>Math.abs(value)>=n).at(-1) ?? 1;
}

/** Display units are applied to the number, not to formatted captions.
 * Keep the report's negative sections, currency placement and zero mask. */
export function callout(value:Value, format?:string, language='en', units?:number, precision?:number) {
  if (typeof value!=='number'||!Number.isFinite(value)) return show(value,format);
  const mask=format?.replace(/^Whole Number$/i,'#,0');
  const percent=/%/.test(mask??'');
  const unit=percent ? 1 : displayUnit(value, units);
  const scaled=value/unit;
  let chosen=mask;
  const digits=Number.isInteger(precision) && precision!>=0 && precision!<=15 ? precision : undefined;
  if (digits!==undefined) {
    const suffix=digits ? '.'+(unit===1 && digits>0 && !mask?.includes('.0') ? '#' : '0').repeat(digits) : '';
    chosen=(mask||'#,0').split(';').map(part=>part.replace(/([#0,]*0)(?:\.[#0]+)?/,(_,m:string)=>m+suffix)).join(';');
  } else if (mask?.includes('####')) {
    chosen=mask.replace(/\.(#{4,})/g,'.##');
  }
  const raw = show(scaled,chosen);
  const n=localNumber(raw,language);
  const suffix=(language==='ru'?['',' тыс.',' млн',' млрд',' трлн']:['','K','M','bn','T'])[UNITS.indexOf(unit)] ?? '';
  return suffix && n.endsWith(')') ? n.slice(0,-1)+suffix+')' : n+suffix;
}
