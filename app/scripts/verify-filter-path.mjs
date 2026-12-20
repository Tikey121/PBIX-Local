// End-to-end regression on the public Corporate Finance sample. Expectations
// come from the original model opened in Power BI Desktop, not this renderer.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import ExcelJS from 'exceljs'
import { unzipSync } from 'fflate'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { inspectLight, light, ready } from './verify-visible.mjs'

const [file, planFile, desktopFile, output] = process.argv.slice(2)
const hash = input => createHash('sha256').update(input).digest('hex')
const plan = JSON.parse(fs.readFileSync(planFile, 'utf8'))
const oracle = JSON.parse(fs.readFileSync(desktopFile, 'utf8'))
assert.equal(hash(fs.readFileSync(file)), oracle.sha256)
assert.equal(hash(fs.readFileSync(planFile)), oracle.planHash.toLowerCase())
assert.ok(oracle.complete)
const measure = name => plan.measures.find(m => m.name === name).key
const expected = id => {
  const values = Object.assign({}, ...oracle.results.filter(row => plan.queries.some(q => q.context === id && q.id === row.id)).map(r => r.values))
  return ['Total Revenue', 'Total EBITDA', 'Total Net Income', 'EBITDA Margin %', 'Revenue YoY %', 'Avg Debt Equity'].map(m => values[measure(m)])
}
const options = id => plan.filters.find(f => f.id === id).values
const amount = value => Number(value.replace(/[\s%]/g, '').replace(',', '.')) / (value.includes('%') ? 100 : 1)
const near = (x,y,tolerance) => assert.ok(Number.isFinite(x) && Number.isFinite(y) && Math.abs(x-y) <= tolerance, [x,y,tolerance].join(' '))
const root = path.resolve(import.meta.dirname,'..')
fs.mkdirSync(output,{recursive:true})
const server = await preview({root,build:{outDir:process.env.PBIX_DIST || 'dist'},preview:{host:'127.0.0.1',port:0,open:false}})
const origin = 'http://127.0.0.1:' + server.httpServer.address().port
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true})
const errors = [], results = []
const create = async offline => {
  const p = await browser.newPage({offline,viewport:{width:1440,height:1000}})
  p.on('pageerror', e => errors.push(e.message))
  await p.route(/^https?:/, route => {
    if (!offline && route.request().url().startsWith(origin+'/')) return route.continue()
    errors.push('Unexpected network request')
    return route.abort()
  })
  return p
}
const region = page => page.locator('.pv-slicer select[aria-label="Region"]')
const visit = async (page,i) => {
  await page.locator('.pv-page:not(.pv-more)').nth(i).evaluate(e => e.click())
  await ready(page)
}
async function choose(page, id) {
  const sel = region(page)
  if (id === 'pair') {
    await sel.selectOption('multi')
    const modal = page.locator('dialog.pv-choice-dialog')
    await modal.waitFor()
    await modal.getByRole('searchbox').fill('Europe')
    assert.equal(await modal.locator('label:visible').count(),1)
    await modal.getByRole('searchbox').fill('')
    await modal.locator('button').first().click()
    for (const value of options(id)) await modal.getByText(value,{exact:true}).click()
    await modal.locator('button').last().click()
  } else if (id === 'single') await sel.selectOption({label:options(id)[0]})
  else await sel.selectOption('-1')
  await ready(page)
}
async function verify(page, id, i, mode) {
  const want = expected(id)
  assert.equal(await region(page).locator('option:checked').textContent(),id === 'pair' ? 'Выбрано · 2' : id === 'single' ? options(id)[0] : 'Все')
  if (i === 0) {
    const cards = await page.locator('[data-vid="39238fef20e26627a4ea"] .pv-value').evaluateAll(els => els.map(e => e.title))
    assert.equal(cards.length, 6)
    cards.forEach((value,j) => near(amount(value),want[j],value.includes('%') ? 0.00005001 : 0.005001))
    results.push({mode,id,cards})
    return
  }
  const matrix = page.locator('[data-vid="de1269cc490aae937313"]')
  const screen = (await matrix.locator('tr').last().locator('td,th').allTextContents()).slice(-2).map(amount)
  assert.equal(screen.length,2)
  screen.forEach((value,j) => near(value,want[j],0.005001))
  const [download] = await Promise.all([page.waitForEvent('download'),matrix.locator('.pv-matrix-export').click()])
  const target = path.join(output,mode+'-'+id+'.xlsx')
  await download.saveAs(target)
  const book = new ExcelJS.Workbook()
  const bytes = fs.readFileSync(target)
  await book.xlsx.load(bytes)
  const sheet = book.worksheets[0]
  const totals = sheet.lastRow.values.slice(-2)
  assert.equal(totals.length,2)
  totals.forEach((value,j) => near(value,want[j],0.00001))
  const xml = unzipSync(bytes)
  const fingerprints = [hash(xml['xl/worksheets/sheet1.xml']),hash(xml['xl/styles.xml'])]
  results.push({id,mode,screen,totals,fingerprints})
  return fingerprints
}
try {
  const app = await create(false), off = await create(true)
  await app.goto(origin+'/?offline=1')
  await app.locator('input[accept]').setInputFiles(path.resolve(file))
  await ready(app)
  for (const i of [0,3]) {
    await visit(app,i)
    for (const id of ['all','single','pair']) {
      await choose(app,id)
      const original = await verify(app,id,i,'app')
      const html = path.resolve(output,'saved-'+i+'-'+id+'.html')
      await light(app,html)
      await inspectLight(off,html)
      const restored = await verify(off,id,i,'restored')
      assert.deepEqual(original,restored)
      console.log('Matched',i,id)
      if (id === 'pair') {
        await region(off).selectOption('multi')
        await off.locator('.pv-choice-dialog input[type=checkbox]').first().click()
        await off.keyboard.press('Escape')
        assert.equal(await region(off).inputValue(),'-2')
        for (const next of ['single','pair','all']) {
          await choose(off,next)
          const changed = await verify(off,next,i,'changed')
          if (i === 3) assert.deepEqual(changed,results.find(r=>r.mode==='app' && r.id===next && r.fingerprints)?.fingerprints)
        }
      }
    }
  }
  assert.deepEqual(errors,[])
  assert.equal(results.length,18)
  console.log('Desktop values, restored state, interactive offline filtering and 9 Excel downloads verified')
} finally {
  fs.writeFileSync(path.join(output,'checks.json'),JSON.stringify({results,errors},null,2))
  await browser.close()
  await server.close()
}
