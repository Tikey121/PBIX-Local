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

it('wraps multiline titles and cells without altering text, formulas or number formats', async () => {
  const note = '=SUM(A1) & <пример>\n漢字 🍞\n\n  конец  ';
  const block = {
    title:'Длинное название '.repeat(12), headerRows:1,
    rows:[[{text:'Комментарий\nпользователя'},{text:'Итого'}],
      [{text:note},{text:'$1,203.40',numeric:true}]],
  };
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(Buffer.from(await (await screenWorkbook([block])).arrayBuffer()));
  const sheet = book.worksheets[0];
  for (const row of [1,2,3]) {
    expect(sheet.getCell(row,1).alignment.wrapText).toBe(true);
    expect(sheet.getRow(row).height).toBeGreaterThan(28);
  }
  expect(sheet.getCell('A2').font.bold).toBe(true);
  expect(sheet.getCell('A3').value).toBe(note);
  expect(sheet.getCell('A3').alignment.vertical).toBe('top');
  expect(sheet.getCell('B3').value).toBe(1203.4);
  expect(sheet.getCell('B3').numFmt).toBe('"$"#,##0.00');
});

it('exports only the displayed precision for Russian currency, shares and decimal commas',async () => {
  const b = new ExcelJS.Workbook();
  const block:ScreenBlock = {title:'',headerRows:0,numberLocale:'ru',rows:[
    [{text:'$1\u00a0234,50',numeric:true},{text:'1,234',numeric:true},{text:'12,5%',numeric:true}],
    [{text:'$22 млн',numeric:true},{text:'008,00',numeric:true},{text:'1,234'}]
  ]};
  await b.xlsx.load(Buffer.from(await (await screenWorkbook([block])).arrayBuffer()));
  const s=b.worksheets[0];
  expect(s.getRow(1).values).toEqual([,1234.5,1.234,0.125]);
  expect(s.getCell('A1').numFmt).toBe('"$"#,##0.00');
  expect(s.getCell('C1').numFmt).toBe('0.0%');
  expect(s.getRow(2).values).toEqual([,'$22 млн','008,00','1,234']);
});
