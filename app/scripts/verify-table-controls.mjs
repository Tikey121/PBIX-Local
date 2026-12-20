import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'
import {preview} from 'vite'
import {ready,light} from './verify-visible.mjs'
import ExcelJS from 'exceljs'

// Optional local integration test. The output contains complete source reports.
assert.ok(process.argv[2],'Supply the directory containing both public PBIX samples')
const root=path.resolve(import.meta.dirname,'..')
const src=path.resolve(process.argv[2])
const base=path.resolve(process.env.PBIX_QA_DIR||path.join(root,'test-output','table-controls'))
fs.mkdirSync(base,{recursive:true})
const server=await preview({root,build:{outDir:process.env.PBIX_DIST||'dist'},preview:{host:'127.0.0.1',open:false,port:0}})
const origin='http://127.0.0.1:'+server.httpServer.address().port
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,ignoreDefaultArgs:['--hide-scrollbars']})
const errors=[]
const create=async offline=>{
 const p=await browser.newPage({offline,viewport:{width:1440,height:1000}})
 await p.route(/^https?:/,r=>{if(!offline&&r.request().url().startsWith(origin+'/'))return r.continue();errors.push('external');return r.abort()})
 p.on('pageerror',e=>errors.push(e.message.slice(0,120)))
 p.setDefaultTimeout(8000)
 return p
}
const download=async(p,btn,name)=>{
 const [dl]=await Promise.all([p.waitForEvent('download',{timeout:60000}),btn.click()])
 const file=path.join(base,name+'.xlsx')
 await dl.saveAs(file)
 const wb=new ExcelJS.Workbook();await wb.xlsx.readFile(file)
 return wb.worksheets[0]
}
async function open(p,name,i){
 await p.goto(origin+'/?offline=1')
 await p.locator('input[accept]').setInputFiles(path.join(src,name+'.pbix'))
 await ready(p);await p.locator('.pv-page:not(.pv-more)').nth(i).evaluate(e=>e.click());await ready(p)
}
async function persist(p,offline,name){
 const file=path.join(base,name+'.html')
 await light(p,file);await offline.goto(pathToFileURL(file).href);await ready(offline)
}
const table=p=>p.locator('.pv-v:has(select.pv-table-order)').first()
const matrix=p=>p.locator('.pv-v:has(.pv-matrix)').first()
const names=async p=>table(p).locator('tbody tr td:first-child').allInnerTexts()
const verifyState=async(p,name)=>{
 assert.equal(await matrix(p).locator('.pv-col-exp[aria-expanded=true]').count(),1)
 assert.equal((await names(p))[0],'VTT')
 const wb=await download(p,matrix(p).locator('.pv-matrix-export'),name+'-matrix')
 assert.equal(wb.columnCount,13)
 const row=wb.getRow(2).values
 assert.ok(Math.abs(row.slice(2,8).reduce((a,b)=>a+Number(b),0)-row[8])<0.01)
 const tab=await download(p,table(p).locator('.pv-xlsx'),name+'-table')
 assert.deepEqual(tab.getColumn(1).values.slice(2),await names(p))
}
try{
 const app=await create(false),offline=await create(true)
 await open(app,'Power BI Visuals',9)
 const initial=await names(app)
 assert.equal(initial.length,6)
 await table(app).locator('.pv-table-filter').click()
 await table(app).locator('dialog').waitFor()
 assert.match(await table(app).locator('dialog').innerText(),/Нет активных фильтров/)
 await app.keyboard.press('Escape')
 await table(app).locator('dialog').waitFor({state:'detached'})
 await table(app).locator('select.pv-table-order').selectOption('0d')
 await ready(app)
 assert.deepEqual(await names(app),[...initial].sort((a,b)=>b.localeCompare(a,'en',{sensitivity:'base'})))
 await matrix(app).locator('.pv-col-exp').first().click()
 await ready(app)
 await verifyState(app,'active')
 await persist(app,offline,'actions')
 await verifyState(offline,'offline')
 await offline.screenshot({path:path.join(base,'expanded.png')})
 await matrix(offline).locator('.pv-col-exp').first().click()
 await ready(offline)
 assert.equal(await matrix(offline).locator('.pv-col-exp[aria-expanded=true]').count(),0)
 await table(offline).locator('select.pv-table-order').selectOption('reset')
 await ready(offline)
 assert.deepEqual(await names(offline),initial)
 console.log('Column expansion, saved sort, filter dialog and offline reset OK')
 // The sample deliberately covers two interactive grids with a single image.
 await app.locator('.pv-page:not(.pv-more)').nth(20).evaluate(el=>el.click())
 await ready(app)
 await app.locator('.pv-reveal:visible[aria-pressed=false]').click()
 await ready(app)
 await persist(app,offline,'under-image')
 assert.equal(await offline.locator('.pv-reveal:visible[aria-pressed=true]').count(),1)
 for(const p of [app,offline]){
   const buttons=p.locator('.pv-canvas .pv-xlsx,.pv-canvas .pv-matrix-export')
   assert.equal(await buttons.count(),2)
   for(const b of await buttons.all()) await b.click({trial:true})
   await p.locator('.pv-reveal:visible[aria-pressed=true]').click()
   await ready(p)
   assert.equal(await p.locator('.pv-reveal:visible[aria-pressed=false]').count(),1)
 }
 console.log('Revealed table and matrix controls accessible after offline export')
 await app.locator('.pv-page:not(.pv-more)').nth(22).evaluate(el=>el.click())
 await ready(app)
 const filter=matrix(app).locator('.pv-table-filter')
 assert.match(await filter.innerText(),/\(1\)/)
 await filter.click()
 await matrix(app).locator('dialog').waitFor()
 assert.match(await matrix(app).locator('dialog').innerText(),/YoY/)
 await app.keyboard.press('Escape')
 await matrix(app).locator('dialog').waitFor({state:'detached'})
 await open(app,'Revenue Opportunities',1)
 const book=await download(app,matrix(app).locator('.pv-matrix-export'),'tabular')
 assert.equal(book.columnCount,7)
 assert.equal(book.rowCount,911)
 assert.equal(book.getCell('C2').value,'Flexzim')
 assert.equal(book.getCell('D2').value,573)
 assert.equal(book.getCell('E2').numFmt,'#,0.00')
 const rows=book.getSheetValues().slice(2)
 const labels=rows.filter(r=>r[3]==='Quadtex').map(r=>r[4])
 assert.equal(labels.length,18)
 assert.ok(labels.includes(557)&&labels.includes(507))
 assert.ok(!book.getRow(1).values.join(' ').includes('Partner ID'))
 const btn=matrix(app).locator('.pv-exp:visible').first()
 await btn.click()
 await ready(app)
 const short=await download(app,matrix(app).locator('.pv-matrix-export'),'tabular-collapsed')
 assert.equal(short.columnCount,7)
 assert.ok(short.rowCount<book.rowCount)
 await btn.click()
 await ready(app)
 assert.equal((await download(app,matrix(app).locator('.pv-matrix-export'),'tabular-reopened')).rowCount,book.rowCount)
 console.log('Tabular separate keys and expansion OK')
 if(fs.existsSync(path.join(src,'Supply Chain Sample.pbix'))){
   await open(app,'Supply Chain Sample',0)
   for(const width of [1440,768,320]){
     await app.setViewportSize({width,height:900})
     await ready(app)
     const owner=app.locator('.pv-v:has(.pv-xlsx)')
     await owner.locator('.pv-xlsx').hover()
     await owner.locator('.pv-focusbtn').click()
     await ready(app)
     const focus=app.locator('.pv-focus')
     await focus.locator('.pv-xlsx').hover()
     assert.ok(await focus.evaluate(el=>{
       const r=el.querySelector('.pv-xlsx').getBoundingClientRect()
       const marker=el.querySelector('.pv-flag').getBoundingClientRect()
       return marker.left>=r.right||marker.right<=r.left||marker.top>=r.bottom||marker.bottom<=r.top
     }))
     await focus.locator('.pv-focushead button').click()
     await ready(app)
   }
   console.log('Excel action and row limit indicator remain separate in focus at 1440/768/320')
 }
 assert.deepEqual(errors,[])
}finally{await browser.close();await server.close()}
