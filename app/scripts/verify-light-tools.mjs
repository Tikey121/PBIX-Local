// Offline checks against the downloaded files, including a byte-for-byte
// comparison of restricted reports built from different source models.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { fixture, inspectLight, light, ready } from './verify-visible.mjs'
import { checkFooter } from './verify-author.mjs'

const root = path.resolve(import.meta.dirname,'..')
const out = process.env.PBIX_LIGHT_QA || path.join(root,'test-output','light-tools')
fs.mkdirSync(out,{recursive:true})
const target = name => path.join(out,name)
const server = await preview({root,build:{outDir:process.env.PBIX_DIST || 'dist'},preview:{host:'127.0.0.1',port:0,open:false}})
const origin = 'http://127.0.0.1:' + server.httpServer.address().port
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true})
const issues = []
async function create(offline) {
  const page = await browser.newPage({offline,viewport:{width:1440,height:1000}})
  page.setDefaultTimeout(8000)
  page.on('pageerror',e=>{console.error(e.message);issues.push(e.message)})
  await page.route(/^https?:/, route=>{
    if (!offline && route.request().url().startsWith(origin+'/')) return route.continue()
    issues.push('network access')
    return route.abort()
  })
  return page
}
async function download(page,button,file) {
  const [d] = await Promise.all([page.waitForEvent('download'),button.click()])
  await d.saveAs(target(file))
  return d.suggestedFilename()
}
async function open(page,file) {
  if (await page.locator('.close-button').count()) await page.locator('.close-button').click()
  await page.locator('input[accept]').setInputFiles(file)
  await ready(page)
}
async function selection(page,name) {
  await page.locator('.export-light').click()
  await page.locator('.selection-open').click()
  const dialog = page.locator('.selection-preview')
  assert.ok(await dialog.locator('.selection-save').isDisabled())
  const rows = dialog.locator('tbody tr')
  assert.ok(await rows.count()>3,await dialog.innerText())
  await rows.filter({hasText:'Entry 002'}).locator('input').check()
  assert.equal(await download(page,dialog.locator('.selection-save'),name),'selection-light.html')
  const bytes = fs.readFileSync(target(name),'utf8')
  assert.doesNotMatch(bytes,/HIDE_|\.372619|33331|DATATABLE|\.pbix|\.zip|pbix-report-data|__PBIX_EXPORT__|base64|Entry 00[13]|Visible totals|Partner|>Display<|<img|<iframe|<link|\shref=|\ssrc=/i)
  assert.match(bytes,/<tbody><tr><td>Entry 002<\/td><td>11<\/td><\/tr><\/tbody>/)
  return bytes
}
const menu = async (page,i) => {
  await page.locator('[popoverTarget="light-menu"]').click()
  await page.locator('#light-menu button').nth(i).click()
}
const print = async (page,name) => {
  const pdf = await page.pdf({path:target(name),preferCSSPageSize:true,printBackground:true})
  assert.ok(pdf.length>5000)
  assert.equal(await page.locator('.light-sheet').count(),0)
}
async function png(page,index,file) {
  await menu(page,0)
  const button = page.locator('.png-picker .screen-list button').nth(index)
  assert.equal(await download(page,button,file),'visual.png')
  const data = fs.readFileSync(target(file))
  assert.equal(data.toString('ascii',1,4),'PNG')
  const pixels = await page.evaluate(async b64=>{
    const image = new Image()
    image.src='data:image/png;base64,'+b64
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const ctx = canvas.getContext('2d')
    ctx.drawImage(image,0,0)
    const rgb = ctx.getImageData(0,0,canvas.width,canvas.height).data
    let ink=0, gradient=0
    for (let i=0;i<rgb.length;i+=4) {
      if (rgb[i+3] && rgb[i+1]<180) ink++
      if (rgb[i]===155 && rgb[i+1]===0 && rgb[i+2]===101) gradient++
    }
    return {ink,gradient}
  },data.toString('base64'))
  assert.ok(pixels.ink>200,JSON.stringify(pixels))
  return pixels
}

try {
  const app = await create(false)
  let off = await create(true)
  await app.goto(origin+'/?offline=1')
  await open(app,fixture())
  const first = await selection(app,'selected.html')
  await app.locator('.export-light').click()
  await app.locator('.selection-open').click()
  const grid=app.locator('.selection-preview')
  await grid.locator('.screen-card > label input').first().check()
  await grid.locator('thead input').first().uncheck()
  await grid.locator('tbody tr').filter({hasText:'Entry 002'}).locator('input').uncheck()
  await grid.screenshot({path:target('selection-dialog.png')})
  await download(app,grid.locator('.selection-save'),'column.html')
  const column=fs.readFileSync(target('column.html'),'utf8')
  assert.doesNotMatch(column,/Entry|Partner|HIDE_|<td>11<|\.372619/)
  assert.match(column,/<h2>Visible totals<\/h2>/)
  assert.match(column,/<td>10<\/td>/)
  await open(app,{...fixture(95,'HIDE_ALTERNATE'),name:'another-source.zip'})
  await app.locator('tbody td').first().evaluate(el=>{
    el.textContent='OTHER_UNCHECKED'
    el.title='HIDE_TOOLTIP'
    el.dataset.secret='HIDE_ATTRIBUTE'
  })
  assert.equal(await selection(app,'other.html'),first)
  await off.goto(pathToFileURL(target('selected.html')).href)
  assert.deepEqual(await off.locator('td').allTextContents(),['Entry 002','11'])
  await off.locator('input').fill('xyz')
  assert.equal(await off.locator('tr:visible').count(),0)
  await off.locator('input').fill('ENTRY')
  assert.equal(await off.locator('tr:visible').count(),1)
  await print(off,'selected.pdf')
  console.log('Selection privacy, byte equality, search and PDF OK',first.length)
  await app.getByRole('button',{name:'EN',exact:true}).click()
  await ready(app)
  await app.locator('tbody td').first().evaluate(el=>el.textContent='<img onerror=x>')
  await app.locator('.export-light').click()
  await app.locator('.selection-open').click()
  await app.locator('.selection-preview tr').filter({hasText:'onerror'}).locator('input').check()
  await download(app,app.locator('.selection-save'),'escaped.html')
  await off.goto(pathToFileURL(target('escaped.html')).href)
  assert.equal(await off.locator('html').getAttribute('lang'),'en')
  assert.equal(await off.locator('td').first().innerText(),'<img onerror=x>')
  assert.equal(await off.locator('img').count(),0)
  await light(app,target('table.html'))
  const bytes=fs.readFileSync(target('table.html'),'utf8')
  assert.match(bytes,/new DecompressionStream\("gzip"\)/)
  await inspectLight(off,target('table.html'))
  await off.locator('.light-trigger').first().click()
  const input=off.locator('.light-search input')
  await input.fill('entry 07')
  await off.locator('.light-found').waitFor()
  assert.equal(await off.locator('.light-found').innerText(),'Entry 070')
  await input.press('Enter')
  await off.getByText('Entry 071',{exact:true}).and(off.locator('.light-found')).waitFor()
  assert.ok(await off.locator('.pv-scroll').first().evaluate(el=>el.scrollTop>0))
  await input.press('Escape')
  await png(off,0,'table.png')
  await print(off,'table.pdf')
  await off.evaluate(()=>localStorage.setItem('pbix-light-view:'+window.__PBIX_EXPORT__.id,'{'))
  await off.reload()
  await ready(off)
  assert.ok(await off.locator('.notice').isVisible())
  await off.evaluate(()=>localStorage.clear())
  await off.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw Error('Storage unavailable')}}))
  await off.reload()
  await ready(off)
  await menu(off,2)
  assert.match(await off.locator('.notice').innerText(),/storage is unavailable/)
  await off.close()
  off = await create(true)
  console.log('Escaped EN text, gzip, scrolled search, PNG and PDF OK')
  if (process.env.PBIX_REFERENCE) {
    await app.getByRole('button',{name:'RU',exact:true}).click()
    const report = path.join(process.env.PBIX_REFERENCE,'Corporate Spend.pbix')
    await open(app,report)
    await app.locator('.export-light').click()
    await app.locator('.selection-open').click()
    const choice = app.locator('.selection-preview tbody tr').first()
    const chosen = await choice.locator('td,th').allTextContents()
    await choice.locator('input').check()
    await download(app,app.locator('.selection-save'),'spend-selection.html')
    const restricted = fs.readFileSync(target('spend-selection.html'),'utf8')
    assert.doesNotMatch(restricted,/Corporate Spend|VisualContainer|base64|pbix-report-data|__PBIX_EXPORT__|\.pbix|<img|<iframe|<link|\shref=|\ssrc=/i)
    await off.goto(pathToFileURL(target('spend-selection.html')).href)
    assert.deepEqual(await off.locator('td').allTextContents(),chosen.slice(1))
    await light(app,target('spend.html'))
    await inspectLight(off,target('spend.html'))
    await off.locator('.pv-page:not(.pv-more):not([hidden])').nth(1).evaluate(el=>el.click())
    await ready(off)
    const select=off.locator('.pv-slicer select')
    await select.selectOption({label:'Canada'})
    await ready(off)
    const index=await off.locator('.pv-stage > .pv-canvas > .pv-v:not(.pv-plain)').evaluateAll(els=>els.findIndex(e=>e.dataset.vid==='VisualContainer11'))
    assert.ok(index>=0)
    const counts=await png(off,index,'canada.png')
    assert.ok(counts.gradient>100,JSON.stringify(counts))
    await print(off,'canada.pdf')
    await off.getByRole('button',{name:'EN',exact:true}).click()
    await ready(off)
    await off.locator('.pv-zoom').press('ArrowRight')
    await menu(off,2)
    await off.reload()
    await ready(off)
    assert.equal(await select.locator('option:checked').innerText(),'Canada')
    assert.equal(await off.locator('html').getAttribute('lang'),'en')
    assert.equal(await off.locator('.pv-zoom').inputValue(),'105')
    assert.equal(await off.locator('[data-vid="VisualContainer11"]').count(),1)
    await light(app,target('spend-copy.html'))
    const savedId = await off.evaluate(()=>window.__PBIX_EXPORT__.id)
    await inspectLight(off,target('spend-copy.html'))
    assert.notEqual(await off.evaluate(()=>window.__PBIX_EXPORT__.id),savedId)
    assert.equal(await select.locator('option:checked').innerText(),'Europe')
    await inspectLight(off,target('spend.html'))
    assert.equal(await select.locator('option:checked').innerText(),'Canada')
    await menu(off,3)
    await off.reload()
    await ready(off)
    assert.equal(await select.locator('option:checked').innerText(),'Europe')
    assert.equal(await off.locator('html').getAttribute('lang'),'ru')
    await off.evaluate(()=>{window.print=()=>{document.body.dataset.printRequested='1'}})
    await menu(off,1)
    assert.equal(await off.locator('body').getAttribute('data-print-requested'),'1')
    for (const width of [320,390,600,768,1024]) {
      await off.setViewportSize({width,height:844})
      await ready(off)
      await checkFooter(off)
      assert.ok(await off.evaluate(()=>document.querySelector('.topbar').scrollWidth<=innerWidth))
      if (width===390) {
        await off.screenshot({path:target('phone.png')})
        await print(off,'phone.pdf')
      }
    }
    console.log('Corporate Spend PNG colors, PDF, saved language, page, zoom, filters and mobile widths OK')
  }
  assert.deepEqual(issues,[])
} finally {
  await browser.close()
  await server.close()
}
