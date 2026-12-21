import ExcelJS from 'exceljs';
import { DateTime } from 'daxlang';
import { expect, it } from 'vitest';
import { EN } from '../src/strings.js';
import { combinedXlsx, excelFormat, matrixPart, tableXlsx } from '../src/xlsx.js';
import { Workbook, cell } from '../src/workbook.js';

it('stops between compressed batches when cancelled', async () => {
  const book = new Workbook(), controller = new AbortController();
  let count = 0;
  await expect(book.sheet('Data',[15],200000,0,i => {
    count++;
    return cell('A'+(i+1),i,0);
  }, { signal: controller.signal, progress: () => controller.abort() })).rejects.toMatchObject({ name: 'AbortError' });
  expect(count).toBeLessThan(200000);
});

async function exportBook(visual: string, filterSheet = 'Filters') {
  const blob = await tableXlsx({
    data: {
      groups: [{ label: 'Date', ref: { table: 'Sales', column: 'Date' }, format: 'Short Date' }],
      measures: [{ label: 'Value', role: 'Values', format: '$#,##0.00' }],
      rows: [[new DateTime(45000), 0.125], [null, 1234.5], [null, 0.25], [null, 42]],
      extra: {}, truncated: false,
    },
    order: ['Value', 'Date'], refOf: () => '',
    formatOf: (_, row) => row[1] === 0.125 ? '0.0%' : row[1] === 0.25 ? 'Percent' : row[1] === 42 ? 'Fixed' : '$#,##0.00',
    metadata: { source: 'test.pbix', page: 'Test', visual, filters: [], picks: [], truncated: false },
    strings: { ...EN, exportFilterSheet: filterSheet },
  });
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(Buffer.from(await blob.arrayBuffer()));
  return book.worksheets;
}

it('preserves per-row formats, numeric values, dates and order after serialisation', async () => {
  const [sheet] = await exportBook('Sales');
  expect(sheet.getCell('A1').value).toBe('Value');
  expect([2, 3, 4, 5].map(i => sheet.getCell('A' + i).numFmt)).toEqual(['0.0%', '$#,##0.00', '0.00%', '0.00']);
  expect([2, 3, 4, 5].map(i => sheet.getCell('A' + i).value)).toEqual([0.125, 1234.5, 0.25, 42]);
  expect(sheet.getCell('B2').numFmt).toBe('dd.mm.yyyy');
  expect(sheet.getCell('B2').value).toEqual(new Date('2023-03-15T00:00:00Z'));
  expect(sheet.getCell('B3').value).toBeNull();
});

it.each([
  ['Filters', 'Filters'], ['filters', 'Filters'], ['Фильтры', 'Фильтры'],
  ['History', 'Filters'], ["'Sale'", 'Filters'], ['[]:*?/\\', 'Filters'],
  ['A'.repeat(30) + "'abc", 'Filters'], ['A'.repeat(30) + '🍞', 'Filters'],
])('gives the visual %s a valid sheet name and keeps its original title', async (title, filterSheet) => {
  const [table, info] = await exportBook(title, filterSheet);
  expect(info.name).toBe(filterSheet);
  expect(info.getCell('B3').value).toBe(title);
  expect(table.name.toLowerCase()).not.toBe(filterSheet.toLowerCase());
  expect(table.name).not.toMatch(/^history$|^'|'$|[\\/*?:[\]]|\uFFFD/i);
  expect(table.name.length).toBeLessThanOrEqual(31);
});

it('keeps the entire Excel limit and rejects longer text instead of truncating it', async () => {
  const book = new Workbook();
  const text = '表'.repeat(32767);
  await book.sheet('Data',[80],1,0,(_,write) => write(0,text,0));
  const result = new ExcelJS.Workbook();
  await result.xlsx.load(Buffer.from(await book.finish().arrayBuffer()));
  const sheet = result.worksheets[0];
  expect(sheet.getCell('A1').value).toBe(text);
  expect(sheet.getRow(1).height).toBe(409);
  expect(() => cell('A1', text+'x', 0)).toThrow(/32,767/);
});

it('translates the Whole Number format used in Revenue Opportunities', () => {
  expect(excelFormat('Whole Number',57.5025)).toBe('0');
  expect(excelFormat('0.00%',.25)).toBe('0.00%');
});

it('preserves numeric child rows, grouped columns, frozen labels and aggregate bands', async () => {
  const metadata = {source:'a.pbix',page:'Page',visual:'Matrix',filters:[],picks:[],truncated:false};
  const part = matrixPart(metadata,EN,['Region','March','April','Total'],[
    {depth:0,band:'parent',cells:[{value:'East'},{value:1},{value:2},{value:3}]},
    {depth:1,cells:[{value:'=not a formula'},{value:0.125,format:'Percent'},{value:null},{value:-3}]},
    {depth:8,cells:[{value:'Nested'},{value:0}]},
    {depth:0,band:'total',cells:[{value:'Total'},{value:1},{value:2},{value:3}]},
  ],1,[0,1,1,0]);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(Buffer.from(await (await combinedXlsx([part])).arrayBuffer()));
  const [sheet] = book.worksheets;
  expect(sheet.views[0]).toMatchObject({xSplit:1,ySplit:1,topLeftCell:'B2'});
  expect(sheet.properties.outlineProperties).toMatchObject({summaryBelow:false,summaryRight:true});
  expect([2,3,4,5].map(i=>sheet.getRow(i).outlineLevel || 0)).toEqual([0,1,7,0]);
  expect([1,2,3,4].map(i=>sheet.getColumn(i).outlineLevel || 0)).toEqual([0,1,1,0]);
  expect(sheet.getCell('A3').value).toBe('=not a formula');
  expect(sheet.getCell('B3').value).toBe(0.125);
  expect(sheet.getCell('B3').numFmt).toBe('0.00%');
  expect(sheet.getCell('A2').font.bold).toBe(true);
  expect(sheet.getCell('D5').font.bold).toBe(true);
  expect(sheet.getCell('D5').value).toBe(3);
});

it('allocates unique long sheet names, retains page filters and cancels the entire book', async () => {
  const page = 'A'.repeat(26)+'🍞'.repeat(3);
  const parts = Array.from({length:12},(_,i)=>matrixPart({
    source:'a.pbix',page,visual:'Same / title',filters:[],picks:['Region '+i],truncated:false
  },EN,['Name'],[{depth:0,cells:[{value:String(i)}]}],1,[0]));
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(Buffer.from(await (await combinedXlsx(parts)).arrayBuffer()));
  const names = book.worksheets.map(ws=>ws.name);
  expect(new Set(names).size).toBe(13);
  expect(names.every(n=>n.length<=31 && !n.includes('�'))).toBe(true);
  expect(names.at(-1)).toBe('Filters');
  const notes = book.worksheets.at(-1)!.getColumn(2).values;
  for (let i=0;i<12;i++) {
    expect(notes).toContain(names[i]);
    expect(notes).toContain('Region '+i);
  }
  const controller = new AbortController();
  await expect(combinedXlsx(parts,{signal:controller.signal,progress:()=>controller.abort()})).rejects.toMatchObject({name:'AbortError'});
});
