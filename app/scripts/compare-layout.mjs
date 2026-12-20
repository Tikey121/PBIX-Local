// Local comparison only. The output directory includes complete report payloads.
import ExcelJS from 'exceljs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { readPbix } from 'pbixview'
import { light, inspectLight, screenFile } from './verify-visible.mjs'

const root = path.resolve(import.meta.dirname, '..')
const viewport = { width: 1440, height: 1000 }

async function shot(page, output) {
  const canvas = page.locator('.pv-stage > .pv-canvas')
  await canvas.waitFor()
  await page.mouse.move(1, 1)
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(450)
  await page.waitForFunction(() => !document.querySelector('.pv-stage .pv-wait, .pv-matrix[aria-busy=true]'), null, { timeout: 45000 })
  await page.waitForTimeout(350)
  await page.evaluate(async () => {
    await Promise.all([...document.querySelectorAll('.pv-canvas img')].map(img => img.decode().catch(() => {})))
  })
  // Sandboxed extensions initialize asynchronously after the native visuals.
  if (await canvas.locator('iframe.pv-frame').count()) await page.waitForTimeout(3000)
  const details = await canvas.evaluate(el => {
    const rect = el.getBoundingClientRect()
    const boxes = Array.from(el.querySelectorAll(':scope > [data-vid]'), v => {
      const b = v.getBoundingClientRect()
      return [v.dataset.vid,...[b.x-rect.x,b.y-rect.y,b.width,b.height].map(x => Math.round(x*100)/100)]
    })
    const warnings = Array.from(el.querySelectorAll('.pv-warn,.pv-wait,.pv-flag,.pv-inner > .pv-small'),
      v => v.title || v.textContent.slice(0,140))
    // A product name such as "Infinity zip 100" is valid report text.
    const invalid = [...el.querySelectorAll('td,th,.pv-value,svg text')].some(node=>
      /^[£$€¥+-]?\s*(?:NaN|Infinity)\s*%?$/i.test(node.textContent.trim()))
    return {width:rect.width,height:rect.height,boxes,warnings,text:el.innerText,invalid}
  })
  details.extensions = []
  for (const element of await canvas.locator('iframe.pv-frame').elementHandles()) {
    const frame = await element.contentFrame()
    if (frame) details.extensions.push(await frame.evaluate(()=>({
      title:window.__guid, marks:document.querySelectorAll('svg,canvas,path').length,
      characters:document.body.innerText.length
    })))
  }
  await canvas.screenshot({ path: output, animations: 'disabled', timeout: 30000 })
  return details
}

// Include nested group translations in the PBIX reference coordinates.
function sourceBoxes(page) {
  const groups = new Map(page.visuals.filter(v => v.type === 'group').map(v => [v.id,v]))
  return page.visuals.filter(v => v.type !== 'group').flatMap(v => {
    let { x, y, hidden, group } = v
    const visited = new Set()
    while (group && groups.has(group) && !visited.has(group)) {
      visited.add(group)
      const parent = groups.get(group)
      x += parent.x
      y += parent.y
      hidden ||= parent.hidden
      group = parent.group
    }
    return hidden ? [] : [{ ...v, x, y }]
  })
}

export async function compareReports(filenames, desktop) {
  assert.ok(filenames.length, 'Supply at least one PBIX')
  const dest = path.resolve(process.env.PBIX_QA_DIR || path.join(root, 'test-output', desktop ? 'desktop-layout' : 'layout'))
  fs.mkdirSync(dest,{ recursive: true })
  const srv = desktop ? null : await preview({root, build:{outDir:process.env.PBIX_DIST || 'dist'}, preview: {host: '127.0.0.1',port: 0,open: false}})
  const origin = desktop ? new URL(desktop.url()).origin : 'http://127.0.0.1:' + srv.httpServer.address().port
  // Use the same native scrollbar gutters as visible desktop windows.
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, ignoreDefaultArgs: ['--hide-scrollbars'] })
  const summary = []
  async function create(offline, errors) {
    const p = await browser.newPage({ viewport, offline })
    p.setDefaultTimeout(30000)
    p.on('pageerror', e => errors.push(e.message))
    await p.route(/^https?:/, route => {
      if (!offline && route.request().url().startsWith(origin + '/')) return route.continue()
      errors.push('External request blocked')
      return route.abort()
    })
    return p
  }
  try {
    for (const filename of filenames) {
      const file = path.resolve(filename), name = path.basename(file, path.extname(file))
      const errors = [], info = { name, errors, pages: [] }
      summary.push(info)
      const app = desktop || await create(false, errors), html = await create(true, errors)
      try {

        const model = readPbix(new Uint8Array(fs.readFileSync(file)))
        info.sourcePages = model.report.pages.length
        info.tables = model.model?.tables.length
        info.rows = model.model?.tables.map(t=>[t.name,t.rows])
        info.visiblePages = model.report.pages.filter(p=>!p.hidden && p.kind!=='tooltip').length
        if (desktop) {
          await app.setViewportSize(viewport)
          if (await app.locator('.close-button').count()) await app.locator('.close-button').click()
        } else await app.goto(origin + '/?offline=1')
        await app.locator('input[accept]').setInputFiles(file)
        await app.locator('.pv-stage > .pv-canvas').waitFor({timeout: 45000})
        const lightFile = path.join(dest, name+'-light.html')
        await light(app,lightFile)
        await inspectLight(html,lightFile)
        // Light has no data-tab strip. Match the actual space available to
        // the report, not the surrounding window height.
        const stageHeight=page=>page.locator('.pv-stage').evaluate(el=>el.clientHeight)
        const deltaHeight=await stageHeight(app)-await stageHeight(html)
        await html.setViewportSize({...viewport,height:viewport.height+deltaHeight})
        if (!process.env.PBIX_LAYOUT_ONLY) {
          const lightPage = await create(true, errors)
          try {
            await inspectLight(lightPage,lightFile)
            await lightPage.getByRole('button',{name:'EN', exact:true}).click()
            await lightPage.getByRole('button',{name:'RU', exact:true}).click()
            if (await lightPage.locator('.calendar-mode button').count()) {
              await lightPage.locator('.calendar-mode button').click()
              await lightPage.locator('.calendar-mode').filter({hasText:'Календарь из файла'}).waitFor()
              await lightPage.locator('.pv-stage .pv-value').first().waitFor()
            }
            await shot(lightPage,path.join(dest,name+'-light.png'))
            const snapshot = await screenFile(lightPage,path.join(dest,name+'-visible.xlsx'))
            info.light = true
            info.visibleSheets = snapshot.book.worksheets.length
          } finally {
            await lightPage.close()
          }
        }
        const tabs = app.locator('.pv-page:not(.pv-more)')
        for (let i = 0; i < await tabs.count(); i++) {
          if (await tabs.nth(i).evaluate(b => b.hidden)) continue
          const title = await tabs.nth(i).textContent()
          for (const p of [app,html]) await p.locator('.pv-page:not(.pv-more)').nth(i).evaluate(b => b.click())
          const [a,h] = await Promise.all([shot(app,path.join(dest,name+'-'+i+'-app.png')),shot(html,path.join(dest,name+'-'+i+'-html.png'))])
          const page = model.report.pages[i], source = sourceBoxes(page)
          const delta = source.map(v => {
            const box = a.boxes.find(b => b[0] === v.id)
            if (!box) return null
            const sx = a.width/page.w, sy = a.height/page.h
            return Math.max(...[v.x*sx,v.y*sy,v.w*sx,v.h*sy].map((value,k) => Math.abs(value-box[k+1])))
          })
          const result = {i,title,count:a.boxes.length,match:JSON.stringify(a.boxes) === JSON.stringify(h.boxes),text:a.text === h.text,
            sourceBoxes:source.length,missing:delta.filter(d=>d==null).length,deltaPx:Math.round(Math.max(0,...delta)*100)/100,
            extensions:{app:a.extensions,light:h.extensions},types:source.map(v=>v.type),content:a.text, difference:a.text===h.text?undefined:h.text, warnings:a.warnings, invalidNumbers: a.invalid || h.invalid}
          if (process.env.PBIX_CHECK_BOOKS) {
            const reveal=html.locator('.pv-reveal:visible[aria-pressed=false]')
            if(await reveal.count()) {
              await reveal.click()
              await html.waitForFunction(()=>!document.querySelector('.pv-wait,[aria-busy=true]'))
              result.revealed=true
            }
            result.books = []
            const buttons = html.locator('.pv-canvas .pv-tabletools :is(.pv-xlsx,.pv-matrix-export)')
            result.fallbacks = await html.locator('.pv-canvas [data-fallback]').evaluateAll(items=>items.map(el=>el.dataset.fallback))
            assert.equal(await buttons.count(),result.fallbacks.length+source.filter(v=>['table','tableEx','pivotTable'].includes(v.type)).length, title)
            for (let k=0;k<await buttons.count();k++) {
              const button = buttons.nth(k)
              const id = await button.evaluate(b=>b.closest('[data-vid]').dataset.vid)
              const file = name+'-'+i+'-'+k+'.xlsx'
              const pending = html.waitForEvent('download',{timeout:45000})
              await button.click()
              await (await pending).saveAs(path.join(dest,file))
              const data = fs.readFileSync(path.join(dest,file))
              const wb = new ExcelJS.Workbook()
              await wb.xlsx.load(data)
              const sheet = wb.worksheets[0]
              const formats = new Set()
              let numeric=0,strings=0,dates=0,longest=0
              sheet.eachRow(row=>row.eachCell(c=>{
                assert.ok(!c.formula && !c.hyperlink && !c.value?.error)
                if (typeof c.value==='number') numeric++
                if (c.value instanceof Date) dates++
                if (typeof c.value==='string') { strings++; longest=Math.max(longest,c.value.length) }
                if (c.numFmt) formats.add(c.numFmt)
              }))
              result.books.push({file,id,rows:sheet.rowCount,cols:sheet.columnCount,formats:[...formats],numeric,strings,dates,longest,sha256:createHash('sha256').update(data).digest('hex')})
              assert.ok(sheet.rowCount && sheet.columnCount)
            }
          }
          info.pages.push(result)
          console.log(name,i,title,result.count,result.match,result.text,result.deltaPx,result.warnings.length)
        }
        assert.ok(info.pages.length)
        assert.equal(info.pages.length,info.visiblePages)
        if (process.env.PBIX_LAYOUT_ONLY) continue
        if (await app.locator('.calendar-mode button').count()) {
          await app.locator('.calendar-mode button').click()
          await app.locator('.calendar-mode').filter({hasText:'Календарь из файла'}).waitFor()
          await app.locator('.pv-stage .pv-value').first().waitFor()
          await shot(app,path.join(dest,name+'-stored.png'))
          info.savedDates = true
        }
        await app.getByRole('tab',{name:'Данные',exact:true}).click()
        await app.locator('.pv-table').first().waitFor()
        await app.getByRole('tab',{name:'Формулы',exact:true}).click()
        await app.locator('.pv-try').fill('1+1')
        await app.locator('.pv-try').press('Control+Enter')
        await app.locator('.pv-answer').waitFor()
        assert.equal(await app.locator('.pv-answer').innerText(),'2')
        await app.getByRole('tab',{name:'Запросы',exact:true}).click()
        info.tabs = true
      } catch (e) {
        errors.push(e.message.slice(0,400))
        console.error(name, errors)
      } finally {
        if (!desktop) await app.close()
        await html.close()
        fs.writeFileSync(path.join(dest,'comparison.json'), JSON.stringify(summary,null,2))
      }
    }
  } finally {
    await browser.close()
    await srv?.close()
  }
  assert.ok(summary.every(r => !r.errors.length && r.pages.every(p => p.match && p.text && !p.missing && !p.invalidNumbers && p.deltaPx <= 1)), 'See comparison.json for differences')
}

if (process.argv[1] === import.meta.filename) await compareReports(process.argv.slice(2))
