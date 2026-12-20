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
  refOf: (label: string) => string;
  formatOf: (measure: number, row: Value[]) => string | undefined;
  paint?: (td: HTMLElement, ref: string, row: Value[], own: number) => void;
  metadata: XlsxMetadata;
  strings: Strings;
}

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const HEAD = 'FF176B3A', HEAD_TEXT = 'FFFFFFFF', STRIPE = 'FFF3F6FA';

/** A formatted, self-contained workbook. ExcelJS is loaded only when an export is requested. */
export async function tableXlsx(o: TableXlsxOptions): Promise<Blob> {
  const excel = await import('exceljs');
  const Workbook = excel.Workbook ?? excel.default?.Workbook;
  const book = new Workbook();
  book.creator = 'PBIX Local — Tikey121';
  book.created = new Date();
  book.modified = new Date();
  const s = o.strings, d = o.data;
  const infoName = sheetName(s.exportFilterSheet);
  const sheet = book.addWorksheet(sheetName(o.metadata.visual || s.exportDataSheet, infoName), {
    views: [{ state: 'frozen', ySplit: 1, showGridLines: false }],
    properties: { defaultRowHeight: 20 },
  });
  const heads = [
    ...d.groups.map((g, i) => ({ label: g.label, i, format: g.format, measure: -1 })),
    ...d.measures.map((m, i) => ({ label: m.label, i: d.groups.length + i, format: m.format, measure: i })),
  ];
  heads.sort((a, b) => o.order.indexOf(a.label) - o.order.indexOf(b.label));
  // ExcelJS propagates a column style to every existing cell, so establish
  // defaults before adding rows with measure-specific formats.
  heads.forEach((x, i) => {
    const sample = d.rows.find(row => row[x.i] != null)?.[x.i];
    const column = sheet.getColumn(i + 1);
    column.numFmt = excelFormat(x.format, sample);
    column.alignment = { vertical: 'middle', horizontal: typeof sample === 'number' || sample instanceof DateTime ? 'right' : 'left' };
  });
  const header = sheet.addRow(heads.map(x => x.label));
  header.height = 28;
  header.eachCell(cell => {
    cell.font = { bold: true, color: { argb: HEAD_TEXT }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEAD } };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    cell.border = { bottom: { style: 'thin', color: { argb: HEAD } } };
  });
  const widths = heads.map(x => Math.min(45, Math.max(10, x.label.length + 3)));
  d.rows.forEach((row, ri) => {
    const excelRow = sheet.addRow(heads.map(x => excelValue(row[x.i])));
    heads.forEach((x, ci) => {
      const format = x.measure >= 0 ? o.formatOf(x.measure, row) : x.format;
      // Column defaults carry the common style; only dynamic formats and rules need cell styles.
      if (format !== x.format) excelRow.getCell(ci + 1).numFmt = excelFormat(format, row[x.i]);
      if (o.paint && o.refOf(x.label)) {
        const td = document.createElement('td');
        o.paint(td, o.refOf(x.label), row, x.i);
        const back = color(td.style.backgroundColor) || color(td.style.backgroundImage);
        const font = color(td.style.color);
        if (back || font) {
          const cell = excelRow.getCell(ci + 1);
          if (back) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: back } };
          if (font) cell.font = { color: { argb: font } };
        }
      }
      if (ri < 1000) {
        const text = show(row[x.i], format);
        widths[ci] = Math.min(45, Math.max(widths[ci]!, Math.min(45, text.length + 3)));
      }
    });
  });
  widths.forEach((width, i) => { sheet.getColumn(i + 1).width = width; });
  if (heads.length) sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, d.rows.length + 1), column: heads.length } };

  const info = book.addWorksheet(infoName, { views: [{ showGridLines: false }] });
  info.columns = [{ width: 28 }, { width: 105 }];
  const add = (name: string, value: string | number | Date) => {
    const row = info.addRow([name, value]);
    row.getCell(1).font = { bold: true, color: { argb: HEAD } };
    row.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: STRIPE } };
    row.getCell(2).alignment = { wrapText: true, vertical: 'top' };
    row.height = 22;
    return row;
  };
  add(s.exportSource, o.metadata.source);
  add(s.exportPage, o.metadata.page);
  add(s.exportVisual, o.metadata.visual);
  const exported = add(s.exportDate, new Date());
  exported.getCell(2).numFmt = 'yyyy-mm-dd hh:mm:ss';
  add(s.exportRows, d.rows.length);
  if (o.metadata.truncated) add(s.exportLimit, s.exportLimitReached);
  add(s.exportSelection, o.metadata.picks.length ? o.metadata.picks.join('\n') : s.exportNone);
  if (!o.metadata.filters.length) add(s.exportActiveFilters, s.exportNone);
  for (const { scope, filter } of o.metadata.filters) add(scope, filterText(filter));
  const buffer = await book.xlsx.writeBuffer();
  return new Blob([buffer as BlobPart], { type: XLSX_MIME });
}

function excelValue(v: Value): string | number | boolean | null {
  if (v === null) return null;
  if (v instanceof DateTime) return v.v;
  if (typeof v === 'number' && !Number.isFinite(v)) return show(v);
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return v;
  return show(v);
}

/** Power BI and Excel share most custom formats; spell out the few names that differ. */
function excelFormat(format: string | undefined, value: Value | undefined): string {
  if (!format) return value instanceof DateTime ? 'dd.mm.yyyy' : 'General';
  const f = format.trim();
  if (value instanceof DateTime && /^(G|General|General Date)$/i.test(f)) return 'dd.mm.yyyy hh:mm:ss';
  if (/^(G|General|General Number)$/i.test(f)) return 'General';
  if (/^Percent(age)?$/i.test(f)) return '0.00%';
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

function sheetName(value: string, reserved?: string): string {
  const clean = (s: string) => s.slice(0, 31).replace(/[\uD800-\uDBFF]$/, '').replace(/^[\s']+|[\s']+$/g, '');
  const name = clean(value.replace(/[\\/*?:[\]\x00-\x1f]/g, '_')) || 'Table';
  if (/^history$/i.test(name) || name.toLowerCase() === reserved?.toLowerCase()) {
    return clean(name.slice(0, 27)) + ' (2)';
  }
  return name;
}

function color(css: string): string | undefined {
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
