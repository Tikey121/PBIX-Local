// Independent check: totals worked out from the CSV exports, against the engine on the .pbix.
import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { Engine } from 'daxlang';
import { readModel } from '../../src/model.js';
const D = (process.env.PBIX_REFERENCE || 'samples/reference') + '/';
const m = readModel(unzipSync(readFileSync(D + 'work.pbix'), { filter: e => e.name === 'DataModel' }).DataModel), e = new Engine(m);
console.log(m.relationships.map(r => `${r.fromTable}[${r.fromColumn}]->${r.toTable}[${r.toColumn}] ${r.active ? '' : 'inactive'}`));
const csv = (n: string) => { const [h, ...r] = readFileSync(D + 'work/' + n, 'utf8').replace(/^﻿/, '').trim().split(/\r?\n/).map(l => [...l.matchAll(/("([^"]|"")*"|[^,]*)(,|$)/g)].map(x => x[1]!.replace(/^"|"$/g, '').replace(/""/g, '"'))); return r.map(x => Object.fromEntries(h!.map((k, i) => [k, x[i]!]))); };
const sales = csv('Sales.csv'), prod = new Map(csv('Product.csv').map(p => [p.ProductKey, p])), date = new Map(csv('Date.csv').map(p => [p.DateKey, p])), terr = new Map(csv('Sales Territory.csv').map(p => [p.SalesTerritoryKey, p]));
const sum = (f: (s: any) => any, v: (s: any) => number, w: (s: any) => boolean = () => true) => { const o = new Map<string, number>(); for (const s of sales) if (w(s)) { const k = f(s); o.set(k, (o.get(k) ?? 0) + v(s)); } return o; };
const amt = (s: any) => Number(s['Sales Amount']);
const check = (name: string, want: Map<string, number>, r: { rows: any[][] }) => { const got = new Map(r.rows.map(x => [x.slice(0, -1).join('|'), x.at(-1)])); let bad = 0; for (const [k, v] of want) if (Math.abs((got.get(k) ?? NaN) - v) > 1e-3 || got.get(k) === undefined) { bad++; if (bad < 4) console.log('   ', k, v, got.get(k)); } console.log(name, want.size, 'groups', got.size, bad, 'bad'); };
check('category x fiscal year', sum(s => prod.get(s.ProductKey)!.Category + '|' + date.get(s.OrderDateKey)!['Fiscal Year'], amt), e.query([{ table: 'Product', column: 'Category' }, { table: 'Date', column: 'Fiscal Year' }], [{ name: 'a', expression: 'SUM(Sales[Sales Amount])' }]));
check('country, red', sum(s => terr.get(s.SalesTerritoryKey)!.Country, amt, s => prod.get(s.ProductKey)!.Color === 'Red'), e.query([{ table: 'Sales Territory', column: 'Country' }], [{ name: 'a', expression: 'CALCULATE(SUM(Sales[Sales Amount]), Product[Color] = "Red")' }]));
check('by ship month', sum(s => date.get(s.ShipDateKey)?.Month ?? '', amt), e.query([{ table: 'Date', column: 'Month' }], [{ name: 'a', expression: "CALCULATE(SUM(Sales[Sales Amount]), USERELATIONSHIP(Sales[ShipDateKey], 'Date'[DateKey]))" }]));
check('margin by subcategory', sum(s => prod.get(s.ProductKey)!.Subcategory, s => amt(s) - Number(s['Total Product Cost'])), e.query([{ table: 'Product', column: 'Subcategory' }], [{ name: 'a', expression: 'SUMX(Sales, Sales[Sales Amount] - Sales[Total Product Cost])' }]));
check('list value', sum(s => prod.get(s.ProductKey)!.Category, s => Number(s['Order Quantity']) * Number(prod.get(s.ProductKey)!['List Price'] || 0)), e.query([{ table: 'Product', column: 'Category' }], [{ name: 'a', expression: 'SUMX(Sales, Sales[Order Quantity] * RELATED(Product[List Price]))' }]));
// year to date by date: running total in the calendar year
const dayAmt = sum(s => date.get(s.OrderDateKey)!.Date!.slice(0, 10), amt), want = new Map<string, number>(); let run = 0, yr = '';
for (const d of [...date.values()].map(x => x.Date!.slice(0, 10)).sort()) { if (d.slice(0, 4) !== yr) { yr = d.slice(0, 4); run = 0; } run += dayAmt.get(d) ?? 0; if (run) want.set(d, run); }
check('YTD by day', want, e.query([{ table: 'Date', column: 'Date' }], [{ name: 'a', expression: "TOTALYTD(SUM(Sales[Sales Amount]), 'Date'[Date])" }]));
const ly = new Map<string, number>(); for (const [d, v] of dayAmt) { const t = `${+d.slice(0, 4) + 1}${d.slice(4)}`; if ([...date.values()].some(x => x.Date!.startsWith(t))) ly.set(t, v); }
check('last year by day', ly, e.query([{ table: 'Date', column: 'Date' }], [{ name: 'a', expression: "CALCULATE(SUM(Sales[Sales Amount]), SAMEPERIODLASTYEAR('Date'[Date]))" }]));
const cust = sum(s => s.CustomerKey, amt); const dc = new Map<string, Set<string>>(); for (const s of sales) { const k = prod.get(s.ProductKey)!.Category!; (dc.get(k) ?? dc.set(k, new Set()).get(k)!).add(s.CustomerKey!); }
check('customers', new Map([...dc].map(([k, v]) => [k, v.size])), e.query([{ table: 'Product', column: 'Category' }], [{ name: 'a', expression: 'DISTINCTCOUNT(Sales[CustomerKey])' }]));
console.log(cust.size, e.scalar('COUNTROWS(FILTER(VALUES(Sales[CustomerKey]), CALCULATE(SUM(Sales[Sales Amount])) > 1000))'), [...cust.values()].filter(v => v > 1000).length);
