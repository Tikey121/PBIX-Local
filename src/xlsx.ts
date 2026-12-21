import { Workbook, type Decoration, type ExportProgress } from './workbook.js';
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
  base?: (td: HTMLTableCellElement, ref: string, role: 'header' | 'value', index:number) => void;
  paint?: (td: HTMLElement, ref: string, row: Value[], own: number) => void;
  metadata: XlsxMetadata;
  strings: Strings;
}


export interface ExcelPart {
  metadata: XlsxMetadata;
  count: number;
  strings: Strings;
  write: (book: Workbook, name: string, progress: ExportProgress) => Promise<void>;
}
export interface ExcelSource {
  page: string;
  title: string;
  fields: string;
  x: number;
  y: number;
  capture: (signal: AbortSignal) => Promise<ExcelPart>;
}

export interface Effects extends Decoration { icon?: { ch: string; color: string } }
export const effects = new WeakMap<HTMLElement, Effects>();

export function appearance(td: HTMLElement) {
  const { color: ink, backgroundColor, fontWeight, fontStyle, textAlign } = td.style;
  return { ...effects.get(td), back: color(backgroundColor), font: color(ink),
    bold: fontWeight === 'bold' || Number(fontWeight) >= 600, italic: fontStyle === 'italic', align: textAlign };
}
type Appearance = ReturnType<typeof appearance>;

function styled(book: Workbook, format: string, a?: Appearance, band?: 'header'|'total'|'parent') {
  // A glyph in the number format preserves the numeric cell type.
  if (a?.icon && !format.includes(';') && format.length < 220) format = '"'+a.icon.ch+' "' + format;
  const background = band === 'header' ? 'FF176B3A' : band === 'total' ? 'FFE4EFF6' : band ? 'FFF0F5F8' : '';
  const backgroundCode = a?.back ?? (band === 'header' && a?.font ? 'FFF0F5F8' : background);
  const brightness = [2,4,6].reduce((n,i)=>n+parseInt(backgroundCode.slice(i,i+2),16),0);
  const foreground = brightness < 380 ? 'FFFFFFFF' : band ? 'FF17384A' : '';
  return book.styles.id(format, backgroundCode,
    a?.font ?? color(a?.icon?.color ?? '') ?? foreground,
    !!band || a?.bold, false, a?.italic, a?.align);
}

export function textWidth(text: string) {
  let width = 0, line = 0;
  for (const ch of text) {
    if (ch === '\n' || ch === '\r') { width = Math.max(width,line); line=0; }
    else line += ch === '\t' ? 4 : ch >= '\u2e80' ? 2 : 1;
  }
  return Math.max(width,line);
}

export interface MatrixRow {
  depth: number;
  band?: 'total'|'parent';
  cells: { value: Value; format?: string; style?: Appearance }[];
}

export function matrixPart(metadata: XlsxMetadata, strings: Strings, labels: string[], rows: MatrixRow[], span: number, levels: number[]): ExcelPart {
  return { metadata, strings, count: rows.length, async write(book,name,progress) {
    const widths = labels.map((label,k) => Math.max(k < span ? 18 : 14, Math.min(80,textWidth(label)+5)));
    for (const row of rows) row.cells.forEach(({value,format,style},k) => {
      const size = textWidth(show(value,format)) + (style?.icon ? 8 : 3);
      widths[k] = Math.max(widths[k],Math.min(100,size));
    });
    const decorations = new Map<number,Decoration>();
    await book.sheet(name,widths,rows.length+1,1,(i,write) => {
      if (!i) return labels.map((l,j)=>write(j,l,book.header)).join('');
      const row = rows[i-1];
      return row.cells.map(({value,format,style},j) => {
        if (style?.bar || style?.scale) {
          const rule = decorations.get(j) ?? { bar:style.bar, scale:style.scale, rows:[] as number[] };
          // Expanded branches may have distinct domains. In that case keep
          // the calculated fills instead of imposing one scale on all rows.
          if (rule.scale && JSON.stringify(rule.scale) !== JSON.stringify(style.scale)) rule.scale = undefined;
          rule.rows!.push(i+1);
          decorations.set(j,rule);
        }
        return write(j,excelValue(value),styled(book,excelFormat(format,value),style,row.band));
      }).join('');
    },progress,true,{rowLevels:[0,...rows.map(r=>r.depth)],columnLevels:levels,freezeColumns:span,decorations});
  }};
}

export function tablePart(o: TableXlsxOptions): ExcelPart {
  return { metadata:o.metadata, strings:o.strings, count:o.data.rows.length,
    write:(book,name,progress)=>writeTable(book,name,o,progress) };
}
export function tableXlsx(o: TableXlsxOptions & ExportProgress) {
  return combinedXlsx([tablePart(o)],o);
}

async function writeTable(book: Workbook, name: string, o: TableXlsxOptions, progress: ExportProgress) {
  progress.signal?.throwIfAborted();
  const d = o.data;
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
    let width = Math.min(80, Math.max(x.measure >= 0 ? 15 : 10, textWidth(x.label) + 5));
    for (let i = 0; width < 140 && i < d.rows.length; i++) {
      const row = d.rows[i];
      const f = x.measure >= 0 ? o.formatOf(x.measure, row) : x.format;
      width = Math.min(140, Math.max(width, textWidth(show(row[x.i], f)) + 4));
    }
    return { ...x, ref, style, width };
  });
  const decorations = new Map<number,Decoration>();
  const td = o.paint || o.base ? document.createElement('td') : undefined;
  await book.sheet(name, columns.map(c => c.width), d.rows.length+1, 1, (i, write) => {
    if (!i) return columns.map((c,k) => {
      if (!td || !o.base) return write(k,c.label,book.header);
      td.style.cssText = '';
      o.base(td,c.ref,'header',0);
      return write(k,c.label,styled(book,'General',appearance(td),'header'));
    }).join('');
    const row = d.rows[i-1];
    let out = '';
    for (let k=0; k<columns.length; k++) {
      const c = columns[k], value = row[c.i];
      const format = c.measure >= 0 ? o.formatOf(c.measure, row) : c.format;
      let style = format !== c.format || value instanceof DateTime ? book.styles.id(excelFormat(format,value)) : c.style;
      if (td && c.ref) {
        td.style.cssText = '';
        td.replaceChildren();
        effects.delete(td);
        o.base?.(td,c.ref,'value',i);
        o.paint?.(td,c.ref,row,c.i);
        const a = appearance(td);
        if (a.bar || a.scale) {
          const previous = decorations.get(k);
          decorations.set(k,{ bar:a.bar ?? previous?.bar,scale:a.scale ?? previous?.scale });
        }
        style = styled(book,excelFormat(format,value),a);
      }
      out += write(k, excelValue(value), style);
    }
    return out;
  },progress,true,{decorations});
}

export async function combinedXlsx(parts: readonly ExcelPart[], options: ExportProgress = {}, includeFilters = true): Promise<Blob> {
  if (!parts.length) throw new Error('Nothing selected');
  const book = new Workbook(), s = parts[0].strings;
  const infoName = sheetName(s.exportFilterSheet);
  const used = new Set(includeFilters ? [infoName.toUpperCase()] : []);
  const total = parts.reduce((n,p)=>n+Math.max(1,p.count),0);
  let done = 0;
  const entries: [string, string | number | Date][] = [];
  for (const part of parts) {
    options.signal?.throwIfAborted();
    const { metadata, count } = part;
    const title = (parts.length > 1 ? metadata.page + ' · ' : '') + (metadata.visual || s.exportDataSheet);
    const base = sheetName(title);
    let name = base;
    for (let i=2; used.has(name.toUpperCase()); i++) {
      const suffix = ' ('+i+')';
      name = sheetName(base.slice(0,31-suffix.length)) + suffix;
    }
    used.add(name.toUpperCase());
    await part.write(book,name,{signal:options.signal,progress:n=>options.progress?.(done+n,total)});
    done += Math.max(1,count);
    options.progress?.(done,total);
    if (includeFilters) {
      if (parts.length > 1) entries.push([s.exportDataSheet,name]);
      entries.push(...filterEntries(metadata,count,s));
    }
  }

  const labelStyle = book.styles.id('General','FFF3F6FA','FF176B3A',true);
  const textStyle = book.styles.id('General','','',false,true);
  const dateStyle = book.styles.id('yyyy-mm-dd hh:mm:ss');
  if (includeFilters) await book.sheet(infoName,[28,105],entries.length,0,(i, write) => {
    const [name,value] = entries[i];
    return write(0,name,labelStyle) + (value instanceof Date
      ? write(1,value.getTime()/86400000+25569,dateStyle)
      : write(1,value,textStyle));
  },{signal:options.signal},false);
  options.signal?.throwIfAborted();
  return book.finish();
}

function filterEntries(metadata: XlsxMetadata, count: number, s: Strings) {
  const entries: [string, string | number | Date][] = [];
  const add = (name: string, value: string | number | Date) => entries.push([name,value]);
  add(s.exportSource, metadata.source);
  add(s.exportPage, metadata.page);
  add(s.exportVisual, metadata.visual);
  add(s.exportDate, new Date());
  add(s.exportRows, count);
  if (metadata.truncated) add(s.exportLimit, s.exportLimitReached);
  add(s.exportSelection, metadata.picks.length ? metadata.picks.join('\n') : s.exportNone);
  if (!metadata.filters.length) add(s.exportActiveFilters, s.exportNone);
  for (const { scope, filter } of metadata.filters) add(scope, filterText(filter));

  return entries;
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
  const short = /^#([0-9a-f]{3})$/i.exec(css);
  if (short) return 'FF'+short[1].split('').map(c=>c+c).join('').toUpperCase();
  if (/^rgba\([^)]*,\s*0\)$/.test(css)) return undefined;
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
