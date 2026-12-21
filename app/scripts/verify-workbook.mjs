// Exercise the real download paths in the application and the file:// viewer.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import ExcelJS from 'exceljs'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { fixture, inspectLight, light, ready, screenFile } from './verify-visible.mjs'

const root = path.resolve(import.meta.dirname,'..')
const out = path.resolve(process.env.PBIX_LIGHT_QA || path.join(root,'test-output'),'workbook')
fs.mkdirSync(out,{recursive:true})
const target = name=>path.join(out,name)

// Same displayed titles, separate visuals. One hidden visual and a hidden page.
function sample() {
  const input = fixture(12,' ✓\n'+'東京 '.repeat(85))
  const files = unzipSync(input.buffer)
  const filename = 'Test.Report/report.json'
  const layout = JSON.parse(strFromU8(files[filename]))
  const page = layout.sections[0]
  const visual = page.visualContainers[0]
  const config = JSON.parse(visual.config)
  const lit = value=>({Literal:{Value:"'"+value+"'"}})
  const stop = hex=>({color:lit(hex)})
  const scale = {FillRule:{Input:{Measure:structuredClone(config.singleVisual.prototypeQuery.Select[1].Measure)},FillRule:{
    linearGradient3:{min:stop('#224466'),mid:stop('#FFFFEE'),max:stop('#EE7733')}}}}
  const rules = properties=>[{selector:{metadata:'metric'},properties}]
  scale.FillRule.Input.Measure.Expression = {SourceRef:{Entity:'HIDE_MODEL_NAME'}}
  config.singleVisual.objects = {values:rules({
    backColor:{solid:{color:{expr:scale}}},icon:{value:{expr:lit('ArrowUp')}}})}
  visual.config = JSON.stringify(config)
  const other = structuredClone(config)
  other.name = 'second'
  other.singleVisual.objects = {values:rules({dataBars:{positiveColor:lit('#298874')}})}
  page.visualContainers.push({...visual,y:310,config:JSON.stringify(other)})
  layout.sections.splice(1,0,{...page,name:'Page03',displayName:'Other / page',visualContainers:[visual]})
  files[filename] = strToU8(JSON.stringify(layout))
  return {...input,buffer:Buffer.from(zipSync(files))}
}

async function save(page,button,name) {
  const [download] = await Promise.all([page.waitForEvent('download',{timeout:15000}),button.click()])
  const file = target(name+'.xlsx')
  await download.saveAs(file)
  const bytes = fs.readFileSync(file)
  const book = new ExcelJS.Workbook()
  await book.xlsx.load(bytes)
  const xml = Object.entries(unzipSync(bytes)).filter(([key])=>key.endsWith('.xml')).map(([,v])=>strFromU8(v)).join('')
  assert.doesNotMatch(xml,/<f>|HIDE_ROW__SECRET|HIDE_CELL_PRIVATE|HIDE_PAGE|HIDE_VISUAL|HIDE_COL_/)
  return {book,xml}
}

async function check(page,mode) {
  const open = page.locator('.report-excel')
  const modal = page.locator('.report-book')
  await open.click()
  const checkboxes = modal.locator('input')
  assert.equal(await checkboxes.count(),2)
  assert.match(await modal.innerText(),/1\/2/)
  assert.ok(await modal.locator('.book-save').isDisabled())
  await checkboxes.first().check()
  await checkboxes.last().check()
  await modal.locator('.book-add').click()
  await modal.locator('.book-row').nth(1).waitFor()
  await modal.locator('.book-row button').last().click()
  assert.equal(await modal.locator('.book-row').count(),1)
  await checkboxes.last().check()
  await modal.locator('.book-add').click()
  await modal.locator('.book-row').nth(1).waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.pv-page:not(.pv-more)').nth(1).click()
  await ready(page)
  // The full-precision collection is pending. The screen-only path must
  // still match its own preview with no filters, model names or raw decimals.
  const visible = await screenFile(page,target(mode+'-screen.xlsx'))
  assert.doesNotMatch(visible.xml,/conditionalFormatting|colorScale|dataBar|Public/)
  await open.click()
  assert.equal(await checkboxes.count(),1)
  await checkboxes.check()
  await modal.screenshot({path:target(mode+'.png')})
  const {book,xml} = await save(page,modal.locator('.book-save'),mode)
  const [a,b,c,info] = book.worksheets
  assert.equal(book.worksheets.length,4)
  assert.equal(new Set(book.worksheets.map(s=>s.name.toLowerCase())).size,4)
  assert.match(a.name,/Public/)
  assert.match(b.name,/ \(2\)$/)
  assert.match(c.name,/Other _ page/)
  for (const sheet of [a,b,c]) {
    assert.equal(sheet.rowCount,13)
    assert.equal(sheet.getCell('B2').value,10.372619)
    assert.equal(sheet.getCell('B13').value,21.372619)
    assert.equal(sheet.autoFilter,'A1:B13')
    assert.equal(sheet.views[0].ySplit,1)
    assert.ok(sheet.getRow(13).height>36)
    assert.ok(sheet.getCell('A13').alignment.wrapText)
    assert.match(sheet.getCell('A13').value,/東京 /)
    assert.ok(sheet.getCell('B1').font.bold)
    assert.ok(info.getColumn(2).values.includes(sheet.name))
  }
  assert.match(a.getCell('B2').numFmt,/▲/)
  assert.notEqual(a.getCell('B2').fill.fgColor.argb,a.getCell('B13').fill.fgColor.argb)
  assert.match(xml,/type="colorScale"/)
  assert.match(xml,/type="dataBar"/)
  assert.match(xml,/FF298874/)
  assert.match(xml,/HIDE_SELECTOR/)
  assert.match(xml,/Keep/)
  await open.click()
  assert.equal(await modal.locator('.book-row').count(),0)
  await page.keyboard.press('Escape')
  if (mode === 'light') {
    await page.setViewportSize({width:320,height:700})
    await ready(page)
    await open.click()
    await checkboxes.check()
    assert.ok(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth && el.querySelector('.screen-list').clientHeight>70))
    await modal.screenshot({path:target('mobile.png')})
    await page.keyboard.press('Escape')
  }
  console.log(mode,'3 selected worksheets + filters, types, wrapping, icons, colour scale and bars OK')
  return [a,b,c].map(sheet=>sheet.getSheetValues())
}

const server = await preview({root,build:{outDir:process.env.PBIX_DIST || 'dist'},preview:{host:'127.0.0.1',port:0,open:false}})
const origin = 'http://127.0.0.1:'+server.httpServer.address().port
let browser
try {
  browser = await chromium.launch({executablePath:process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true})
  const errors = []
  const create = async offline=>{
    const p = await browser.newPage({offline,viewport:{width:1440,height:1000}})
    p.on('pageerror',e=>errors.push(e.message))
    await p.route(/^https?:/,r=>{
      if (!offline && r.request().url().startsWith(origin+'/')) return r.continue()
      errors.push('Unexpected request')
      return r.abort()
    })
    return p
  }
  const page = await create(false)
  await page.goto(origin)
  await page.locator('input[accept]').setInputFiles(sample())
  await ready(page)
  await light(page,target('report.html'))
  const offline = await create(true)
  await inspectLight(offline,target('report.html'))
  await offline.getByRole('button',{name:'EN',exact:true}).click()
  await ready(offline)
  assert.equal(await offline.locator('.report-excel').innerText(),'Excel workbook')
  assert.deepEqual(await check(page,'app'),await check(offline,'light'))
  await page.locator('.close-button').click()
  await page.locator('input[accept]').setInputFiles(path.join(process.env.PBIX_SAMPLES || path.resolve(root,'../samples'),'adventure-works.pbix'))
  await ready(page)
  await page.locator('.report-excel').click()
  const modal = page.locator('.report-book')
  await modal.locator('input').first().check()
  await modal.locator('.book-add').click()
  await modal.locator('.book-row').waitFor()
  await page.keyboard.press('Escape')
  const branches = page.locator('.pv-matrix .pv-exp[aria-expanded=true]')
  for (let n=await branches.count();n>0;n--) await branches.first().click()
  await page.locator('.report-excel').click()
  await modal.locator('input').first().check()
  const {book} = await save(page,modal.locator('.book-save'),'matrix')
  const [expanded,collapsed] = book.worksheets
  assert.ok(expanded.rowCount>collapsed.rowCount)
  assert.ok(expanded.getSheetValues().some(row=>row?.[1]?.includes('Warehouse')))
  assert.ok(!collapsed.getSheetValues().some(row=>row?.[1]?.includes('Warehouse')))
  assert.ok(expanded.getRows(1,expanded.rowCount).some(row=>row.outlineLevel>0))
  assert.equal(expanded.views[0].xSplit,1)
  assert.equal(typeof expanded.lastRow.values.at(-1),'number')
  assert.equal(expanded.lastRow.values.at(-1),collapsed.lastRow.values.at(-1))
  assert.ok(expanded.lastRow.getCell(1).font.bold)
  assert.deepEqual(errors,[])
  console.log('Adventure Works expanded/collapsed snapshots, numeric totals and grouping OK')
} finally { await browser?.close(); await server.close() }
