import { Workbook, type ExportProgress } from './workbook.js';
import { DateTime, type Value } from 'daxlang';
import type { Data } from './bind.js';
import { show } from './charts.js';
import { literal, type FieldExpr, type Filter, type Json } from './report.js';
import type { Strings } from './strings.js';

export interface XlsxFilter { scope: string; filter: Filter }
export interface XlsxMetadata {
  source: string;
  page: string;
  visual: string;
  filters: XlsxFilter[];
  picks: string[];
  truncated: boolean;
}

export interface TableXlsxOptions {
  data: Data & { extra: Record<string, number> };
  order: string[];
  refOf: (label: string, index:number) => string;
  /** Query index to original field position, including repeated captions. */
  positions?: readonly number[];
  formatOf: (measure: number, row: Value[]) => string | undefined;
  paint?: (td: HTMLElement, ref: string, row: Value[], own: number) => void;
  metadata: XlsxMetadata;
  strings: Strings;
}


export async function tableXlsx(o: TableXlsxOptions & ExportProgress): Promise<Blob> {
  o.signal?.throwIfAborted();
  const book = new Workbook(), s = o.strings, d = o.data;
  const infoName = sheetName(s.exportFilterSheet);
  const heads = [
    ...d.groups.map((g, i) => ({ label: g.label, i, format: g.format, measure: -1 })),
    ...d.measures.map((m, i) => ({ label: m.label, i: d.groups.length + i, format: m.format, measure: i })),
  ];
  const position = (x:typeof heads[number])=>o.positions?.[x.i] ?? o.order.indexOf(x.label);
  heads.sort((a, b) => position(a) - position(b));

  const columns = heads.map(x => {
    const ref = o.refOf(x.label,x.i);
    const sample = d.rows.find(row => row[x.i] != null)?.[x.i];
    const style = book.styles.id(excelFormat(x.format, sample));
    let width = Math.min(80, Math.max(10, x.label.length + 3));
    for (let i = 0; i < Math.min(1000, d.rows.length); i++) {
      const row = d.rows[i];
      const f = x.measure >= 0 ? o.formatOf(x.measure, row) : x.format;
      width = Math.min(140, Math.max(width, show(row[x.i], f).length + 3));
    }
    // Long descriptions can first appear well beyond the preview window.
    for (let i = 1000; width < 140 && i < d.rows.length; i++) {
      const value = d.rows[i][x.i];
      if (typeof value === 'string') width = Math.min(140, Math.max(width, value.length + 3));
    }
    return { ...x, ref, style, width };
  });
  const td = o.paint ? document.createElement('td') : undefined;
  await book.sheet(sheetName(o.metadata.visual || s.exportDataSheet, infoName), columns.map(c => c.width), d.rows.length+1, 1, (i, write) => {
    if (!i) return columns.map((c,k) => write(k, c.label, book.header)).join('');
    const row = d.rows[i-1];
    let out = '';
    for (let k=0; k<columns.length; k++) {
      const c = columns[k], value = row[c.i];
      const format = c.measure >= 0 ? o.formatOf(c.measure, row) : c.format;
      let back, font;
      if (td && c.ref && o.paint) {
        td.style.cssText = '';
        td.replaceChildren();
        o.paint(td, c.ref, row, c.i);
        back = color(td.style.backgroundColor) || color(td.style.backgroundImage);
        font = color(td.style.color);
      }
      const style = back || font || format !== c.format ? book.styles.id(excelFormat(format, value), back, font) : c.style;
      out += write(k, excelValue(value), style);
    }
    return out;
  },o);
  const entries: [string, string | number | Date][] = [];
  const add = (name: string, value: string | number | Date) => entries.push([name,value]);
  add(s.exportSource, o.metadata.source);
  add(s.exportPage, o.metadata.page);
  add(s.exportVisual, o.metadata.visual);
  add(s.exportDate, new Date());
  add(s.exportRows, d.rows.length);
  if (o.metadata.truncated) add(s.exportLimit, s.exportLimitReached);
  add(s.exportSelection, o.metadata.picks.length ? o.metadata.picks.join('\n') : s.exportNone);
  if (!o.metadata.filters.length) add(s.exportActiveFilters, s.exportNone);
  for (const { scope, filter } of o.metadata.filters) add(scope, filterText(filter));

  const labelStyle = book.styles.id('General','FFF3F6FA','FF176B3A',true);
  const textStyle = book.styles.id('General','','',false,true);
  const dateStyle = book.styles.id('yyyy-mm-dd hh:mm:ss');
  await book.sheet(infoName,[28,105],entries.length,0,(i, write) => {
    const [name,value] = entries[i];
    return write(0,name,labelStyle) + (value instanceof Date
      ? write(1,value.getTime()/86400000+25569,dateStyle)
      : write(1,value,textStyle));
  },{},false);
  o.signal?.throwIfAborted();
  return book.finish();
}

export function excelValue(v: Value): string | number | boolean | null {
  if (v === null) return null;
  if (v instanceof DateTime) return v.v;
  if (typeof v === 'number' && !Number.isFinite(v)) return show(v);
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return v;
  return show(v);
}

/** Power BI and Excel share most custom formats; spell out the few names that differ. */
export function excelFormat(format: string | undefined, value: Value | undefined): string {
  if (!format) return value instanceof DateTime ? 'dd.mm.yyyy' : 'General';
  const f = format.trim();
  if (value instanceof DateTime && /^(G|General|General Date)$/i.test(f)) return 'dd.mm.yyyy hh:mm:ss';
  if (/^(G|General|General Number)$/i.test(f)) return 'General';
  if (/^Percent(age)?$/i.test(f)) return '0.00%';
  if (/^Whole Number$/i.test(f)) return '0';
  if (/^Standard$/i.test(f)) return '#,##0.00';
  if (/^Fixed$/i.test(f)) return '0.00';
  if (/^Scientific$/i.test(f)) return '0.00E+00';
  if (/^Currency$/i.test(f)) return '$#,##0.00';
  if (/^General Date$/i.test(f)) return 'dd.mm.yyyy hh:mm:ss';
  if (/^Short Date$/i.test(f)) return 'dd.mm.yyyy';
  if (/^Long Date$/i.test(f)) return 'dddd, dd mmmm yyyy';
  if (/^Short Time$/i.test(f)) return 'hh:mm';
  if (/^Long Time$/i.test(f)) return 'hh:mm:ss';
  if (value instanceof DateTime && /^d$/i.test(f)) return 'dd.mm.yyyy';
  return f;
}

export function sheetName(value: string, reserved?: string): string {
  const clean = (s: string) => s.slice(0, 31).replace(/[\uD800-\uDBFF]$/, '').replace(/^[\s']+|[\s']+$/g, '');
  const name = clean(value.replace(/[\\/*?:[\]\x00-\x1f]/g, '_')) || 'Table';
  if (/^history$/i.test(name) || name.toLowerCase() === reserved?.toLowerCase()) {
    return clean(name.slice(0, 27)) + ' (2)';
  }
  return name;
}

export function color(css: string): string | undefined {
  const hex = /#([0-9a-f]{6})(?:[0-9a-f]{2})?/i.exec(css);
  if (hex) return `FF${hex[1]!.toUpperCase()}`;
  const rgb = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i.exec(css);
  if (rgb) return `FF${rgb.slice(1, 4).map(x => Number(x).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
  return undefined;
}

function fieldText(f: FieldExpr): string {
  if (f.kind === 'column' || f.kind === 'measure' || f.kind === 'agg') return `${f.table}[${f.name}]`;
  if (f.kind === 'level') return `${f.table}[${f.level}]`;
  if (f.kind === 'calc') return f.name;
  return '';
}

/** A readable description of a PBIX condition, including unknown conditions as lossless JSON. */
export function filterText(filter: Filter): string {
  const field = fieldText(filter.field);
  const conditions = filter.where.map(w => conditionText(w.Condition, filter)).filter(Boolean);
  let text = `${field}: ${conditions.join(' AND ') || filter.type}`;
  if (filter.sub) text += `; Top ${filter.sub.n} ${filter.sub.desc ? 'desc' : 'asc'} by ${fieldText(filter.sub.by)}`;
  return text;
}

function conditionText(c: Json, filter: Filter): string {
  try {
    if (!c) return '';
    if (c.Not) return `NOT (${conditionText(c.Not.Expression, filter)})`;
    if (c.And) return `(${conditionText(c.And.Left, filter)}) AND (${conditionText(c.And.Right, filter)})`;
    if (c.Or) return `(${conditionText(c.Or.Left, filter)}) OR (${conditionText(c.Or.Right, filter)})`;
    if (c.In) return `IN [${(c.In.Values ?? []).map((r: Json) => valueText(r[0])).join(', ')}]`;
    if (c.Comparison) return `${['=', '>', '>=', '<', '<='][c.Comparison.ComparisonKind] ?? '?'} ${valueText(c.Comparison.Right)}`;
    if (c.Between) return `BETWEEN ${valueText(c.Between.LowerBound)} AND ${valueText(c.Between.UpperBound)}`;
    if (c.Contains) return `CONTAINS ${valueText(c.Contains.Right)}`;
    if (c.StartsWith) return `STARTS WITH ${valueText(c.StartsWith.Right)}`;
  } catch { /* keep the original condition below */ }
  return JSON.stringify(c);
}

function valueText(e: Json): string {
  if (e?.Literal) {
    const value = literal(e.Literal.Value);
    return value instanceof Date ? value.toISOString() : typeof value === 'string' ? `'${value}'` : String(value);
  }
  if (e?.Now) return 'NOW()';
  if (e?.DateSpan) return `DATESPAN(${valueText(e.DateSpan.Expression)}, ${e.DateSpan.TimeUnit})`;
  if (e?.DateAdd) return `DATEADD(${valueText(e.DateAdd.Expression)}, ${e.DateAdd.Amount}, ${e.DateAdd.TimeUnit})`;
  return JSON.stringify(e);
}
