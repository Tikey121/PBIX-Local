import { strToU8, Zip, ZipDeflate } from 'fflate';

const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const pkg = 'http://schemas.openxmlformats.org/package/2006';
const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
const xml = (text: string) => text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\r/g, '&#13;');
const doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const letters = (n: number): string => (n > 26 ? letters(Math.floor((n - 1) / 26)) : '') + String.fromCharCode(65 + (n - 1) % 26);

export interface Decoration {
  rows?: number[];
  bar?: { color: string; hide: boolean };
  scale?: { color: string; value: number }[];
}
export interface SheetLayout {
  rowLevels?: number[];
  columnLevels?: number[];
  freezeColumns?: number;
  decorations?: Map<number, Decoration>;
}

// Rules use only trusted types, numeric thresholds and ARGB, never formulas.
function conditional(rules: SheetLayout['decorations'], refs: string[], start: number, end: number) {
  if (!rules || end < start) return '';
  let out = '', priority = 0;
  for (const [i, { scale, bar, rows }] of rules) {
    const ref = refs[i];
    let body = '';
    if (bar && /^[A-F0-9]{8}$/.test(bar.color)) {
      body += '<cfRule type="dataBar" priority="'+(++priority)+'"><dataBar showValue="'+Number(!bar.hide)+'"><cfvo type="min"/><cfvo type="max"/><color rgb="'+bar.color+'"/></dataBar></cfRule>';
    }
    if (scale && [2,3].includes(scale.length) && scale.every((x,j) => /^[A-F0-9]{8}$/.test(x.color) && Number.isFinite(x.value) && (!j || x.value > scale[j-1].value))) {
      body += '<cfRule type="colorScale" priority="'+(++priority)+'"><colorScale>' +
        scale.map(x => '<cfvo type="num" val="'+x.value+'"/>').join('') +
        scale.map(x => '<color rgb="'+x.color+'"/>').join('') + '</colorScale></cfRule>';
    }
    const range = rows ? rows.map(r=>ref+r).join(' ') : ref+start+':'+ref+end;
    if (body && ref) out += '<conditionalFormatting sqref="'+range+'">'+body+'</conditionalFormatting>';
  }
  return out;
}

export interface ExportProgress {
  signal?: AbortSignal;
  progress?: (done: number, total: number) => void;
}

/** Inline strings avoid retaining a second copy of the report in a shared string table. */
export function cell(address: string, value: string | number | boolean | null, style: number): string {
  const start = '<c r="' + address + '" s="' + style + '"';
  if (value == null) return start + '/>';
  if (typeof value === 'boolean') return start + ' t="b"><v>' + Number(value) + '</v></c>';
  if (typeof value === 'number' && Number.isFinite(value)) return start + '><v>' + value + '</v></c>';
  const text = String(value);
  if (text.length > 32767) throw new Error('Excel cell limit exceeded (32,767 characters)');
  return start + ' t="inlineStr"><is><t xml:space="preserve">' + xml(text) + '</t></is></c>';
}

class Styles {
  formats = new Map<string, number>();
  fonts = ['<font><sz val="11"/><name val="Calibri"/></font>'];
  fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  private fontIds = new Map<string, number>();
  private fillIds = new Map<string, number>();
  private cache = new Map<string, number>();
  private xfs: string[] = [];
  private wrapped = new Map<number, number>();
  wrap(id: number) {
    const existing = this.wrapped.get(id);
    if (existing !== undefined) return existing;
    if (this.xfs.length >= 63000) throw new Error('Excel style limit exceeded');
    const wrapped = this.xfs.push(this.xfs[id].replace('wrapText="0"', 'wrapText="1"')) - 1;
    this.wrapped.set(id, wrapped);
    return wrapped;
  }
  constructor() { this.id(); }
  id(format = 'General', back = '', font = '', bold = false, wrap = false, italic = false, align = '') {
    const key = JSON.stringify([format, back, font, bold, wrap, italic, align]);
    const old = this.cache.get(key);
    if (old !== undefined) return old;
    if (this.xfs.length >= 63000) throw new Error('Excel style limit exceeded');
    if (format !== 'General' && !this.formats.has(format)) this.formats.set(format, 164 + this.formats.size);
    const f = this.formats.get(format) ?? 0;
    const tag = font + bold + italic;
    if ((font || bold || italic) && !this.fontIds.has(tag)) {
      this.fontIds.set(tag, this.fonts.length);
      this.fonts.push('<font>' + (bold ? '<b/>' : '') + (italic ? '<i/>' : '') + (font ? '<color rgb="' + font + '"/>' : '') + '<sz val="11"/><name val="Calibri"/></font>');
    }
    if (back && !this.fillIds.has(back)) {
      this.fillIds.set(back, this.fills.length);
      this.fills.push('<fill><patternFill patternType="solid"><fgColor rgb="' + back + '"/><bgColor indexed="64"/></patternFill></fill>');
    }
    const id = this.xfs.length;
    this.cache.set(key, id);
    if (wrap) this.wrapped.set(id, id);
    this.xfs.push(`<xf xfId="0" numFmtId="${f}" fontId="${this.fontIds.get(tag) ?? 0}" fillId="${this.fillIds.get(back) ?? 0}" borderId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="top"${/^(left|right|center)$/.test(align) ? ' horizontal="'+align+'"' : ''} wrapText="${Number(wrap)}"/></xf>`);
    return id;
  }
  toXml() {
    const list = (tag: string, entries: string[]) => `<${tag} count="${entries.length}">${entries.join('')}</${tag}>`;
    const formats = [...this.formats].map(([format,id]) => `<numFmt numFmtId="${id}" formatCode="${xml(format)}"/>`);
    return `<styleSheet xmlns="${ns}">${list('numFmts',formats)}${list('fonts',this.fonts)}${list('fills',this.fills)}<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>${list('cellXfs',this.xfs)}<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  }
}

// Excel widths use the default font's digit width. Leave space for wider
// glyphs and word boundaries. Height is capped, the underlying text is not.
function wrappedLines(text: string, width: number) {
  const limit = Math.max(1, Math.floor((width - 1) * 0.85));
  if (text.length <= limit && !/[\r\n\t\u2e80-\uffff]/.test(text)) return 1;
  let lines = 0;
  for (const line of text.split(/\r\n?|\n/)) {
    let used = 0, word = 0;
    lines++;
    for (const ch of line) {
      const size = ch === '\t' ? 4 : ch >= '\u2e80' ? 2 : 1;
      if (used + size > limit) {
        lines++;
        used = word + size <= limit ? word : 0;
        word = used;
      }
      used += size;
      word = ch === ' ' || ch === '\t' ? 0 : word + size;
    }
  }
  return lines;
}

/** Write one part at a time. Only compressed chunks and the current batch stay live. */
export class Workbook {
  readonly styles = new Styles();
  readonly header = this.styles.id('General', 'FF176B3A','FFFFFFFF',true);
  private chunks: BlobPart[] = [];
  private names: string[] = [];
  private zip = new Zip((err, chunk) => {
    if (err) throw err;
    this.chunks.push(chunk as BlobPart);
  });
  private part(path: string) {
    const stream = new ZipDeflate(path, { level: 2 });
    this.zip.add(stream);
    return stream;
  }
  private put(path: string, text: string) { this.part(path).push(strToU8(doc + text), true); }
  async sheet(name: string, widths: number[], count: number, headerRows: number,
      row: (index: number, write: (column: number, value: Parameters<typeof cell>[1], style: number) => string) => string, report: ExportProgress = {}, filter = true, layout: SheetLayout = {}) {
    if (!widths.length || widths.length > 16384 || count > 1048576) throw new Error('Invalid Excel dimensions');
    const file = this.part('xl/worksheets/sheet' + this.names.push(name) + '.xml');
    const level = (n = 0) => Math.max(0, Math.min(7, n | 0));
    const outline = (n?:number) => level(n) ? ' outlineLevel="'+level(n)+'"' : '';
    const maxLevel = (levels?:number[]) => levels?.reduce((a,n)=>Math.max(a,level(n)),0) ?? 0;
    const rowLevel = maxLevel(layout.rowLevels), colLevel = maxLevel(layout.columnLevels);
    const props = rowLevel || colLevel ? '<sheetPr><outlinePr summaryBelow="0" summaryRight="1"/></sheetPr>' : '';
    const cols = widths.map((w,i) => `<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"${outline(layout.columnLevels?.[i])}/>`).join('');
    const refs = widths.map((_,i) => letters(i+1));
    const frozen = Math.min(layout.freezeColumns ?? 0, widths.length-1);
    const pane = headerRows ? `<pane ${frozen ? 'xSplit="'+frozen+'" ' : ''}ySplit="${headerRows}" topLeftCell="${refs[frozen]}${headerRows+1}" activePane="${frozen ? 'bottomRight' : 'bottomLeft'}" state="frozen"/>` : '';
    const range = 'A1:' + refs.at(-1) + count;
    file.push(strToU8(doc + `<worksheet xmlns="${ns}">${props}<dimension ref="${range}"/><sheetViews><sheetView workbookViewId="0" showGridLines="0">${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="20" outlineLevelRow="${rowLevel}" outlineLevelCol="${colLevel}"/><cols>${cols}</cols><sheetData>`));
    let batch = '', last = performance.now();
    for (let i = 0; i < count; i++) {
      let height = i < headerRows ? 28 : 20;
      const contents = row(i, (column, value, style) => {
        if (typeof value === 'string') {
          const lines = wrappedLines(value, widths[column] - (i < headerRows && filter ? 3 : 0));
          style = this.styles.wrap(style);
          if (lines > 1) {
            height = Math.max(height, Math.min(409, 4 + 17 * lines));
          }
        }
        return cell(refs[column] + (i+1), value, style);
      });
      batch += '<row r="' + (i+1) + '"' + outline(layout.rowLevels?.[i]) + (height > 20 ? ' ht="' + height + '" customHeight="1"' : '') + '>' + contents + '</row>';
      if (batch.length >= 192 * 1024 || i === count - 1) {
        file.push(strToU8(batch));
        batch = '';
        report.signal?.throwIfAborted();
        if (report.progress && (performance.now() - last >= 24 || i === count - 1)) {
          report.progress(Math.max(0, i + 1 - headerRows), count - headerRows);
          await new Promise(resolve => setTimeout(resolve, 0));
          report.signal?.throwIfAborted();
          last = performance.now();
        }
      }
    }
    file.push(strToU8('</sheetData>' + (filter ? '<autoFilter ref="' + range + '"/>' : '') +
      conditional(layout.decorations, refs, headerRows+1, count) + '</worksheet>'),true);
  }
  finish() {
    const links = (items: string[][]) => `<Relationships xmlns="${pkg}/relationships">${items.map(([type,path],i) => `<Relationship Id="rId${i+1}" Type="${rel}/${type}" Target="${path}"/>`).join('')}</Relationships>`;
    const sheets = this.names.map((_,i) => ['worksheet','worksheets/sheet' + (i+1) + '.xml']);
    const parts = [...sheets,['styles','styles.xml']];
    this.put('_rels/.rels', links([['officeDocument','xl/workbook.xml']]));
    this.put('xl/_rels/workbook.xml.rels', links(parts));
    this.put('xl/workbook.xml', `<workbook xmlns="${ns}" xmlns:r="${rel}"><bookViews><workbookView/></bookViews><sheets>${this.names.map((name,i) => `<sheet name="${xml(name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`);
    this.put('xl/styles.xml', this.styles.toXml());
    this.put('[Content_Types].xml', `<Types xmlns="${pkg}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${[...parts,['sheet.main','workbook.xml']].map(([type,path]) => `<Override PartName="/xl/${path}" ContentType="${mime}.${type}+xml"/>`).join('')}</Types>`);
    this.zip.end();
    return new Blob(this.chunks, { type: mime + '.sheet' });
  }
}
