import { expect, it } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import ExcelJS from 'exceljs';
import { screenWorkbook, type ScreenBlock } from '../src/screenWorkbook.js';

it('stores only the approved preview and keeps numbers at the precision displayed',async () => {
  const block: ScreenBlock = {
    title:'Totals', headerRows:1,
    rows:[
      [{text:'Group'},{text:'Value'}],
      [{text:'A'},{text:'$1,203.40',numeric:true}],
      [{text:'B'},{text:'30.90%',numeric:true}],
      [{text:'C'},{text:'$15.7M',numeric:true}],
      [{text:'=1+2'},{text:'0030',numeric:true}],
    ],
  };
  const bytes = new Uint8Array(await (await screenWorkbook([block])).arrayBuffer());
  const zip = unzipSync(bytes);
  expect(Object.keys(zip).sort()).toEqual(['[Content_Types].xml','_rels/.rels','xl/_rels/workbook.xml.rels',
    'xl/styles.xml','xl/workbook.xml','xl/worksheets/sheet1.xml']);
  expect(Object.values(zip).map(x => strFromU8(x)).join('')).not.toMatch(/<f[ >]|<hyperlink|<external|state="hidden"/);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(Buffer.from(bytes));
  const sheet = book.worksheets[0];
  expect(sheet.name).toBe('View 1');
  expect(sheet.getCell('B3').value).toBe(1203.4);
  expect(sheet.getCell('B4').value).toBe(.309);
  expect(sheet.getCell('B4').numFmt).toBe('0.00%');
  expect(sheet.getCell('B5').value).toBe('$15.7M');
  expect(sheet.getCell('A6').value).toBe('=1+2');
  expect(sheet.getCell('B6').value).toBe('0030');
});

it('does not emit empty or cancelled workbooks', async () => {
  await expect(screenWorkbook([])).rejects.toThrow();
  const job=new AbortController();
  const block={title:'', headerRows:0, rows:[[{text:'One'}]]};
  await expect(screenWorkbook([block,block],{signal:job.signal,progress:()=>job.abort()})).rejects.toMatchObject({name:'AbortError'});
});
