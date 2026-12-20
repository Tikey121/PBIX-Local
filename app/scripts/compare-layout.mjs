// Local comparison only. The output directory includes complete report payloads.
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
  const details = await canvas.evaluate(el => {
    const boxes = Array.from(el.querySelectorAll(':scope > [data-vid]'),
      v => [v.dataset.vid, v.offsetLeft, v.offsetTop, v.offsetWidth, v.offsetHeight])
    const warnings = Array.from(el.querySelectorAll('.pv-warn,.pv-wait,.pv-flag,.pv-inner > .pv-small'),
      v => v.textContent.slice(0,90) || v.title)
    const rect = el.getBoundingClientRect()
    // Full Excel actions are intentionally absent in Light. Compare the
    // rendered report text only, leaving the original DOM and snapshot intact.
    const tools = [...el.querySelectorAll('.pv-tabletools')]
    const visibility = tools.map(item=>item.style.visibility)
    try {
      for (const item of tools) item.style.visibility='hidden'
      return { width: rect.width, height: rect.height, boxes, warnings, text: el.innerText }
    } finally {
      tools.forEach((item,i)=>{ item.style.visibility=visibility[i] })
    }
  })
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
  const dest = path.resolve(root, 'test-output', desktop ? 'desktop-layout' : 'layout')
  fs.mkdirSync(dest,{ recursive: true })
  const srv = desktop ? null : await preview({root, preview: {host: '127.0.0.1',port: 0,open: false}})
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
            warnings:a.warnings, invalidNumbers: /\bNaN\b|\$NaN|Infinity/.test(a.text+h.text)}
          info.pages.push(result)
          console.log(name,i,title,result.count,result.match,result.text,result.deltaPx,result.warnings.length)
        }
        assert.ok(info.pages.length)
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
