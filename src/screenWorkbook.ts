import { Workbook, type ExportProgress } from './workbook.js';

/** This boundary intentionally accepts only the user's preview. No data model,
 * query, report title, tooltip, expression or original filename is needed. */
export interface ScreenCell { text: string; numeric?: boolean }
export interface ScreenBlock { numberLocale?: 'ru' | 'en'; title: string; headerRows: number; rows: ScreenCell[][] }

function displayedNumber(text: string, locale: ScreenBlock['numberLocale']) {
  // A comma can be either a thousands separator or a decimal separator.
  // Use the locale of the preview, not the OS locale or a hidden raw value.
  if (locale === 'ru') {
    if (!/^-?[$€£¥₹]?(?:0|[1-9]\d*|[1-9]\d{0,2}(?:[ \u00a0\u202f]\d{3})+)(?:,\d+)?%?$/.test(text)) return;
    text=text.replace(',', '.').replace(/[ \u00a0\u202f]/g, ',');
  }
  // Accept only simple renderer-generated number strings. Preserve compact
  // values, dates, leading zeros, scientific notation and all labels as text.
  const match = /^(-?)([$€£¥₹]?)(0|[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)(\.\d+)?(%)?$/.exec(text);
  if (!match) return;
  const [, sign, currency, units, decimals = '', pct] = match;
  if (currency && pct) return;
  const digits = units.replace(/,/g, '') + decimals;
  if (digits.replace(/\D/g, '').length > 15) return;
  const v = Number(sign + digits + (pct ? 'e-2' : ''));
  if (!Number.isFinite(v) || Object.is(v, -0)) return;
  const format = (currency ? '"' + currency + '"' : '') + (units.includes(',') ? '#,##0' : '0') +
    (decimals ? '.' + '0'.repeat(decimals.length - 1) : '') + (pct ?? '');
  return { v, format };
}

export async function screenWorkbook(blocks: readonly ScreenBlock[], options: ExportProgress = {}): Promise<Blob> {
  if (!blocks.length) throw new Error('Nothing selected');
  const book = new Workbook();
  const titleStyle = book.styles.id('General', 'FF0C3036', 'FFFFFFFF', true);
  for (let index = 0; index < blocks.length; index++) {
    options.signal?.throwIfAborted();
    const block = blocks[index];
    const offset = block.title ? 1 : 0;
    const widths: number[] = [];
    for (const row of block.rows) row.forEach(({ text }, i) => {
      widths[i] = Math.min(80, Math.max(widths[i] ?? 12, text.length + 4));
    });
    if (offset && widths.length === 1) widths[0] = Math.max(widths[0], Math.min(80,block.title.length + 4));
    // Neutral, unique worksheet names. Each worksheet corresponds exactly to
    // one checked block. Never include hidden sheets, slicers or filter metadata.
    await book.sheet('View ' + (index + 1), widths, block.rows.length + offset, block.headerRows + offset, (i, write) => {
      if (i < offset) return write(0,block.title,titleStyle);
      const heading = i < block.headerRows + offset;
      return block.rows[i - offset].map((item,k) => {
        const num = !heading && item.numeric ? displayedNumber(item.text,block.numberLocale) : undefined;
        return num ? write(k,num.v,book.styles.id(num.format))
          : write(k,item.text,heading ? book.header : 0);
      }).join('');
    }, { signal: options.signal }, false);
    options.progress?.(index + 1, blocks.length);
    await new Promise(resolve => setTimeout(resolve,0));
  }
  options.signal?.throwIfAborted();
  return book.finish();
}
