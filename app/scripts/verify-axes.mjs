// Local renderer QA. Downloaded Light files contain complete reports.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { readPbix } from 'pbixview'
import { light, inspectLight, ready } from './verify-visible.mjs'

const [samples, desktop, output, ...only] = process.argv.slice(2)
assert.ok(samples && desktop && output, 'verify-axes.mjs <PBIX folder> <Desktop captures> <output> [report names...]')
const root = path.resolve(import.meta.dirname, '..')
const reports = fs.readdirSync(samples).filter(f => /\.pbix$/i.test(f) && (!only.length || only.includes(path.parse(f).name)))
assert.ok(reports.length, 'No reports selected')
fs.mkdirSync(output, { recursive: true })
const server = await preview({ root, build: { outDir: process.env.PBIX_DIST || 'dist' }, preview: { host: '127.0.0.1', port: 0, open: false } })
const origin = 'http://127.0.0.1:' + server.httpServer.address().port
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true, ignoreDefaultArgs: ['--hide-scrollbars'],
})
const errors = []
const results = []
const chartKind = /(?:bar|column|combo|line|ribbon|area|waterfall|scatter)Chart$/i
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const normalized = text => text.trim().replace(/\s+/g, ' ')
async function create(offline, name) {
  const p = await browser.newPage({ offline, viewport: { width: 1640, height: 1100 } })
  p.on('pageerror', e => errors.push([name, e.message]))
  await p.route(/^https?:/, r => {
    if (!offline && r.request().url().startsWith(origin + '/')) return r.continue()
    errors.push([name, 'Unexpected external request'])
    return r.abort()
  })
  return p
}

async function navigate(page, i, source, reference) {
  const start = performance.now()
  await page.locator('.pv-page:not(.pv-more)').nth(i).evaluate(b => b.click())
  await page.locator('.pv-canvas').first().waitFor()
  const h = await page.locator('.pv-stage').evaluate(el => el.clientHeight)
  const reserve = source.kind === 'drillthrough' || await page.locator('.pv-clear-choices').count() ? 36 : 0
  await page.setViewportSize({
    width: Math.max(1640, reference.clip.width + 150),
    height: page.viewportSize().height - h + reference.clip.height + 18 + reserve,
  })
  await ready(page)
  return Math.round(performance.now() - start)
}

async function inspect(box, type) {
  return box.evaluate((el, kind) => {
    const text = element => [...element.childNodes].filter(n => n.nodeType === Node.TEXT_NODE).map(n => n.textContent).join('').trim()
    const labels = [...el.querySelectorAll('svg.pv-svg text,svg.pv-svg tspan')].map(text).filter(Boolean)
    const selector = kind === 'scatterChart' ? '.pv-scatter-points circle' : kind === 'waterfallChart' ? 'svg.pv-svg rect' : ''
    const colors = selector ? [...el.querySelectorAll(selector)].map(n => getComputedStyle(n).fill).sort() : []
    const warnings = [...el.querySelectorAll('.pv-warn')].map(node => node.innerText)
    const frames = el.querySelector('.pv-play-axis [role=slider]')
    const scroll = el.querySelector('[role=scrollbar]')
    const invalid = [...el.querySelectorAll('[d],[x],[y],[cx],[cy]')].some(node =>
      [...node.attributes].some(a => /^(d|x|y|cx|cy|width|height|r|transform)$/.test(a.name) && /NaN|Infinity/.test(a.value)))
    return {
      labels, colors, invalid, warnings, solid: el.querySelectorAll('svg.pv-svg').length,
      period: frames?.getAttribute('aria-valuetext'), scroll: scroll?.getAttribute('aria-valuemax'),
      legend: !!el.querySelector('.pv-chart-legend [role=button]'), panels: !!el.querySelector('.pv-multiples-scroll'),
    }
  }, type)
}

async function exercise(box, result) {
  const ran = []
  if (result.period) {
    const slider = box.locator('.pv-play-axis [role=slider]')
    const button = box.locator('.pv-play-axis [role=button]')
    await slider.press('Home')
    const first = await slider.getAttribute('aria-valuetext')
    assert.notEqual(first, result.period)
    await slider.press('End')
    assert.equal(await slider.getAttribute('aria-valuetext'), result.period)
    await button.click()
    await box.locator('.pv-play-axis [role=slider]:not([aria-valuenow="0"])').waitFor({ timeout: 5000 })
    await button.click()
    await slider.press('End')
    assert.equal(await box.locator('.pv-frame-label').textContent(), result.period)
    ran.push('playback')
  }
  if (Number(result.scroll) > 0) {
    const rail = box.locator('[role=scrollbar]').first()
    const before = await rail.getAttribute('aria-valuenow')
    await rail.press(before === '0' ? 'End' : 'Home')
    assert.notEqual(await rail.getAttribute('aria-valuenow'), before)
    await rail.press(before === '0' ? 'Home' : 'End')
    assert.equal(await rail.getAttribute('aria-valuenow'), before)
    ran.push('category scroll')
  }
  if (result.legend) {
    const legend = box.locator('.pv-chart-legend:has([role=button])').first()
    const before = await legend.locator('text').allTextContents()
    await legend.locator('[role=button]').first().press('Enter')
    assert.notDeepEqual(await legend.locator('text').allTextContents(), before)
    ran.push('legend paging')
  }
  if (result.panels) {
    const viewport = box.locator('.pv-multiples-scroll')
    const before = await viewport.locator('.pv-multihead').first().textContent()
    await viewport.evaluate(el => { el.scrollTop = el.scrollHeight })
    await viewport.locator('.pv-multihead').first().filter({ hasNotText: before }).waitFor()
    assert.equal(await viewport.locator('.pv-warn').count(), 0)
    ran.push('panel scroll')
  }
  return ran
}

function checkReference(ref, reference, rendition) {
  const text = ref.children.filter(c => /^(text|tspan)$/.test(c.tag) && c.text).map(c => normalized(c.text))
  const found = rendition.labels.map(normalized)
  const missing = text.filter(s => {
    const i = found.indexOf(s)
    if (i < 0) return true
    found.splice(i, 1)
    return false
  })
  const marker = ref.type === 'scatterChart' ? /^scatterMarker / : ref.type === 'waterfallChart' ? /^column / : undefined
  const marks = marker ? ref.children.filter(c => marker.test(c.cls)) : []
  const colors = rendition.colors.slice()
  const paletteMatch = marks.reduce((n, m) => {
    const i = colors.indexOf(reference.styles[m.style].fill)
    if (i < 0) return n
    colors.splice(i, 1)
    return n + 1
  }, 0)
  const sourceError = /Ошибка при получении данных|[Ee]rror fetching data/.test(ref.text)
  if (marks.length && !sourceError) assert.equal(rendition.colors.length, marks.length, 'Mark count '+ref.id)
  const period = ref.children.find(c => c.cls === 'play-callout')?.text
  if (period) assert.equal(rendition.period, period)
  return {
    sourceError, printed: text.length, matched: text.length - missing.length, missing, extra: found,
    marks: marks.length, localMarks: rendition.colors.length, paletteMatch, period,
  }
}

async function check(file) {
  const bytes = fs.readFileSync(path.resolve(samples, file))
  const name = path.parse(file).name
  const sha = digest(bytes)
  const pages = readPbix(new Uint8Array(bytes)).report.pages
  const app = await create(false, name), offline = await create(true, name)
  try {
    await app.goto(origin + '/?offline=1')
    await app.locator('input[accept]').setInputFiles(path.resolve(samples, file))
    await ready(app)
    const target = path.resolve(output, name + '-light.html')
    await light(app, target)
    await inspectLight(offline, target)
    for (const [i, page] of pages.entries()) {
      if (page.hidden || page.kind === 'tooltip') continue
      const reference = JSON.parse(fs.readFileSync(path.join(desktop, name, i + '.json'), 'utf8'))
      assert.equal(reference.source, page.name)
      assert.equal(reference.sha256, sha)
      const charts = reference.visuals.filter(v => chartKind.test(v.type))
      if (!charts.length) continue
      const times = await Promise.all([app, offline].map(p => navigate(p, i, page, reference)))
      for (const ref of charts) {
        const boxes = [app, offline].map(p => p.locator('.pv-stage [data-vid=' + JSON.stringify(ref.id) + ']'))
        const [a, h] = await Promise.all(boxes.map(box => inspect(box, ref.type)))
        assert.deepEqual(h, a, name+' / '+page.title+' / '+ref.id)
        assert.ok(!a.invalid && !a.warnings.length, JSON.stringify(a.warnings))
        const metrics = checkReference(ref, reference, a)
        const [interactions, other] = await Promise.all(boxes.map(box => exercise(box, a)))
        assert.deepEqual(interactions, other)
        results.push({ name, i, title:page.title, id:ref.id, type:ref.type, times, interactions, ...metrics })
      }
      console.log(name, i, charts.length, times)
    }
  } finally {
    await app.close()
    await offline.close()
    fs.writeFileSync(path.join(output,'axes.json'), JSON.stringify({ errors, results }, null, 2))
  }
}

try {
  for (const report of reports) {
    try { await check(report) }
    catch (e) {
      errors.push([report, e.message.slice(0,700)])
      console.error(report, e.message.slice(0,700))
    }
  }
  fs.writeFileSync(path.join(output, 'axes.json'), JSON.stringify({ errors, results }, null, 2))
  assert.deepEqual(errors, [])
  console.log(results.length, 'visuals checked in viewer and local HTML Light')
} finally {
  await browser.close()
  await server.close()
}
