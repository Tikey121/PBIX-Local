import fs from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import ExcelJS from 'exceljs'
import { preview } from 'vite'
import { ready, light } from './verify-visible.mjs'
import { readPbix } from 'pbixview'

// Local QA only. The output includes an entire report and its exported data.
const root = path.resolve(import.meta.dirname,'..')
const out = path.join(root,'test-output','amazon')
fs.mkdirSync(out,{recursive:true})
assert.ok(process.argv[2], 'Supply the Amazon Sales PBIX path')
const src = path.resolve(process.argv[2])
const f=readPbix(fs.readFileSync(src)),t=f.model.tables[0]
const cols=['product_name','review_title','review_content','Sentiment Score Column','product_link'].map(name=>t.columns.find(c=>c.name===name).data())
const cat=t.columns.find(c=>c.name==='category_level1').data()
const rows=Array.from({length:t.rows},(_,i)=>cols.map(c=>c.dict[c.codes[i]]))
const expected=new Map(rows.map(r=>[r.at(-1),r]))
assert.equal(expected.size,1351)
const server=await preview({root,preview:{host:'127.0.0.1',port:0,open:false}})
const origin='http://127.0.0.1:'+server.httpServer.address().port
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true})
const errors=[]
const create=async offline=>{
 const p=await browser.newPage({offline,viewport:{width:1440,height:1000}})
 p.on('console',m=>{if(m.type()==='warning')console.log(m.text().slice(0,200))});p.on('pageerror',e=>errors.push(e.message))
 await p.route(/^https?:/,r=>{if(!offline&&r.request().url().startsWith(origin+'/'))return r.continue();errors.push(r.request().url());return r.abort()})
 return p
}
const file=path.join(out,'Amazon-Light.html')
const table=p=>p.locator('[data-vid="664a2615a40441ee9a3c"]')
async function test(p,mode){
 const v=table(p)
 await v.waitFor()
 const cloud=p.frameLocator('.pv-frame').locator('svg text')
 await cloud.nth(10).waitFor({state:'attached'})
 await p.waitForTimeout(600)
 console.log('WordCloud',await cloud.count())
 await p.screenshot({path:path.join(out,mode+'.png')})
 const view=await v.locator('thead tr,tbody tr').evaluateAll(rs=>rs.map(r=>Array.from(r.cells,c=>c.textContent)))
 const btn=v.locator('.pv-xlsx')
 assert.equal(await btn.count(),1)
 await v.hover()
 const [dl]=await Promise.all([p.waitForEvent('download'),btn.click()])
 const xlsx=path.join(out,mode+'.xlsx')
 await dl.saveAs(xlsx)
 const wb=new ExcelJS.Workbook()
 await wb.xlsx.readFile(xlsx)
 const ws=wb.worksheets[0]
 const actual=ws.getSheetValues().slice(1).map(r=>r.slice(1))
 let mismatches=0,unwrapped=0,capped=0,longest=0
 for(const [i,r] of actual.slice(1).entries()){
  const match=expected.get(r.at(-1))
  if(!match||match.some((x,j)=>r[j]!==x))mismatches++
  if(!ws.getRow(i+2).getCell(3).alignment?.wrapText)unwrapped++
  if(ws.getRow(i+2).height>=405)capped++
  if(r[2]?.length>longest)longest=r[2].length
 }
 console.log(mode,{mismatches,unwrapped,capped,longest,unique:new Set(actual.slice(1).map(r=>r.at(-1))).size})
 const want=mode.includes('filtered')?rows.filter((_,i)=>cat.dict[cat.codes[i]]==='Computers&Accessories'):rows
 assert.equal(mismatches,0)
 assert.equal(unwrapped,0)
 assert.equal(longest,mode.includes('filtered') ? 13239 : 18547)
 assert.equal(actual.length,want.length+1)
 const set=new Set(actual.slice(1).map(r=>r.at(-1)))
 assert.ok(want.every(r=>set.has(r.at(-1))))
 assert.equal(view.length,Math.min(500,want.length)+1)
 assert.ok(JSON.stringify(view)===JSON.stringify(actual.slice(0,view.length).map(r=>r.map(String))))
 for(let i=1;i<actual.length;i++){
  if(actual[i][2].length>200){
   assert.ok(ws.getRow(i+1).getCell(3).alignment.wrapText)
   assert.ok(ws.getRow(i+1).height>20&&ws.getRow(i+1).height<=409)
  }
 }
 return {actual,view}
}
try{
 const p=await create(false);await p.goto(origin)
 await p.locator('input[accept]').setInputFiles(src);await ready(p)
 await p.locator('.pv-page').filter({hasText:'Customer Feedback'}).first().evaluate(el=>el.click())
 await ready(p)
 const a=await test(p,'app')
 await light(p,file)
 const off=await create(true)
 await off.goto(pathToFileURL(file).href);await ready(off)
 const b=await test(off,'light')
 for (const page of [p,off]){
  const box=page.locator('.pv-slicer label').filter({hasText:'Computers&Accessories'}).locator('input')
  await box.check(); await ready(page)
 }
 const c=await test(p,'app-filtered')
 const d=await test(off,'light-filtered')
 assert.ok(JSON.stringify(c)===JSON.stringify(d))
 assert.deepEqual(errors,[])
 assert.deepEqual(a?.view,b?.view)
 assert.ok(JSON.stringify(a?.actual)===JSON.stringify(b?.actual))
}finally{await browser.close();await server.close()}


