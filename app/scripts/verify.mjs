import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import ExcelJS from 'exceljs'
import { unzipSync, zipSync } from 'fflate'
import { checkBakery, checkOpening, checkStoreState, dropProject } from './verify-state.mjs'

const root = path.resolve(import.meta.dirname, '..')
const samples = path.resolve(process.env.PBIX_SAMPLES || path.join(root, '..', 'samples'))
const out = path.join(root, 'test-output')
const sample = name => path.join(samples, name + '.pbix')
const chrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe'

// Generate variants in memory so the original reports are never rewritten.
function variant(mode) {
  const files = unzipSync(fs.readFileSync(sample('supply-chain')))
  const layout = JSON.parse(Buffer.from(files['Report/Layout']).toString('utf16le'))
  const col = Property => ({ Column: { Expression: { SourceRef: { Source: 'r' } }, Property } })
  const cond = (field, value) => ({ In: { Expressions: [col(field)], Values: [[{ Literal: { Value: "'" + value + "'" } }]] } })
  const filter = (field, Condition) => ({
    expression: col(field), type: 'Advanced',
    filter: { Version: 2, From: [{ Name: 'r', Entity: 'Risk', Type: 0 }], Where: [{ Condition }] },
  })
  const Left = cond('Location', 'France'), Right = cond('Risk Score', 'High')
  layout.filters = JSON.stringify(mode === 'split'
    ? [filter('Location', Left), filter('Risk Score', Right)]
    : [filter('Location', { [mode]: { Left, Right } })])
  files['Report/Layout'] = Buffer.from(JSON.stringify(layout), 'utf16le')
  return { name: mode + '.pbix', mimeType: 'application/octet-stream', buffer: Buffer.from(zipSync(files)) }
}

async function download(page, button, target) {
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), button.click()])
  await file.saveAs(target)
}

async function workbook(page, expected, name) {
  const target = path.join(out, name + '.xlsx')
  await download(page, page.locator('.pv-xlsx'), target)
  const book = new ExcelJS.Workbook()
  await book.xlsx.readFile(target)
  const [data, info] = book.worksheets
  assert.equal(data.rowCount - 1, expected)
  assert.equal(info.getCell('B5').value, expected)
  assert.equal(data.views[0].ySplit, 1)
  assert.ok(data.autoFilter)
  const notes = info.getSheetValues().map(row => row[2]).join('\n')
  if (expected === 1963) assert.match(notes, /Risk\[Location\] IN \[France\]/)
  if (expected === 970) {
    assert.match(notes, /Risk\[Location\]: IN \['France'\]/)
    assert.match(notes, /Risk\[Risk Score\]: IN \['High'\]/)
  }
  const rows = data.getSheetValues().slice(2)
  if (expected < 52268) assert.ok(rows.every(row => row[2] === 'France'))
  if (expected === 970) assert.ok(rows.every(row => row[3] === 'High'))
  console.log(name, expected, 'rows OK')
  return rows
}

async function open(page, file) {
  const previous = await page.locator('.pv-root').elementHandles()
  await page.locator('input[type=file][accept]').setInputFiles(file)
  if (previous.length) await previous[0].waitForElementState('hidden')
  await page.locator('.pv-xlsx').waitFor({ timeout: 60000 })
}

async function confirmHtml(page, lang, target) {
  const dialog = page.getByRole('dialog')
  const trigger = page.locator('.export-button')
  const cancel = dialog.getByRole('button', { name: lang === 'ru' ? 'Отмена' : 'Cancel', exact: true })
  let downloads = 0
  const count = () => downloads++
  page.on('download', count)
  await trigger.click()
  await dialog.waitFor()
  assert.match(await dialog.innerText(), lang === 'ru' ? /полный исходный файл/ : /complete source file/)
  assert.ok(await cancel.evaluate(el => el === document.activeElement))
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  await trigger.click()
  await cancel.click()
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(downloads, 0)
  await trigger.click()
  await download(page, dialog.getByRole('button', { name: lang === 'ru' ? 'Сохранить HTML' : 'Save HTML' }), target)
  assert.equal(downloads, 1)
  page.off('download', count)
  console.log(lang, 'escape/cancel/confirm OK')
}

export async function verifyTables(page, prefix) {
  await open(page, sample('supply-chain'))
  let cancelledDownloads = 0
  const onDownload = () => cancelledDownloads++
  page.on('download', onDownload)
  await page.locator('.pv-xlsx').click()
  await page.locator('.pv-progress button').click()
  await page.locator('.pv-progress').waitFor({ state: 'detached' })
  await page.waitForFunction(() => !document.querySelector('.pv-xlsx')?.disabled)
  assert.equal(cancelledDownloads, 0)
  page.off('download', onDownload)
  const rows = await workbook(page, 52268, prefix + '-all')
  const expected = rows.filter(row => row[2] === 'France' && row[3] === 'High')
  assert.equal(expected.length, 970)
  await page.locator('.pv-click:visible').first().click({ force: true })
  await page.locator('.pv-v:has(.pv-xlsx) tbody tr').first().filter({ hasText: 'France' }).waitFor()
  await workbook(page, 1963, prefix + '-france')
  for (const mode of ['split', 'And']) {
    await open(page, variant(mode))
    const got = await workbook(page, 970, prefix + '-' + mode)
    assert.deepEqual(got, expected)
  }
  const target = path.join(out, prefix + '-and.html')
  await confirmHtml(page, 'ru', target)
  await open(page, variant('Or'))
  let unexpected = false
  page.on('download', () => { unexpected = true })
  await page.locator('.pv-xlsx').click()
  await page.locator('.pv-export-error').filter({ hasText: 'Файл не сохранён' }).waitFor()
  assert.equal(unexpected, false)
  console.log('Unsupported multi-column OR blocked')
  return target
}

async function verify() {
  const srv = await preview({ root, preview: { host: '127.0.0.1', port: 0, open: false } })
  let browser
  try {
    const origin = 'http://127.0.0.1:' + srv.httpServer.address().port
    browser = await chromium.launch({ executablePath: chrome, headless: true })
    const errors = []
    const create = async offline => {
      const page = await browser.newPage({ offline, viewport: { width: 1440, height: 920 } })
      page.on('pageerror', e => errors.push(e.message))
      page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
      await page.route(/^https?:/, route => {
        if (!offline && route.request().url().startsWith(origin + '/')) return route.continue()
        errors.push('Unexpected HTTP request')
        return route.abort()
      })
      return page
    }
    const page = await create(false)
    await page.goto(origin)
    await checkOpening(page)
    await dropProject(page)
    const bakery = path.join(out, 'bakery-interactive.html')
    await confirmHtml(page, 'ru', bakery)
    const project = await create(true)
    await project.goto(pathToFileURL(bakery).href)
    await checkBakery(project)
    await project.close()
    await page.getByRole('button', { name: 'EN', exact: true }).click()
    await page.locator('input[type=file][accept]').setInputFiles(sample('store-sales'))
    await page.getByText('$22.1M', { exact: true }).waitFor()
    await checkStoreState(page)
    let interrupted = 0
    const onDownload = () => interrupted++
    page.on('download', onDownload)
    await page.locator('.export-button').click()
    await page.locator('dialog .button-primary').click()
    await page.locator('.pv-progress button').click()
    await page.locator('.pv-progress').waitFor({ state: 'detached' })
    assert.equal(interrupted, 0)
    page.off('download',onDownload)
    const store = path.join(out, 'store-sales-interactive.html')
    await confirmHtml(page, 'en', store)
    assert.ok(fs.readFileSync(store, 'utf8').includes(fs.readFileSync(sample('store-sales')).toString('base64')))
    await page.getByRole('button', { name: 'RU', exact: true }).click()
    const file = await verifyTables(page, 'app')
    const offline = await create(true)
    await offline.goto(pathToFileURL(file).href)
    await workbook(offline, 970, 'offline-and')
    assert.deepEqual(errors, [])
    console.log('No unexpected HTTP requests or browser errors')
  } finally {
    await browser?.close()
    await srv.close()
  }
}

if (process.argv[1] === import.meta.filename) await verify()
