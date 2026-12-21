import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { spawn, execFileSync } from 'node:child_process'
import path from 'node:path'
import fs from 'node:fs'
import { verifyTables } from './verify.mjs'
import { checkOpening, checkStoreState } from './verify-state.mjs'
import { verifyLightOnly } from './verify-light.mjs'
import { verifyPrivacy } from './verify-visible.mjs'
import { checkAuthor, checkFooter } from './verify-author.mjs'

const root = path.resolve(import.meta.dirname, '..')
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const executable = path.resolve(root, process.env.PBIX_BUILD_OUTPUT || 'release-current', `PBIX-Local-${version}-portable.exe`)
const samples = path.resolve(process.env.PBIX_SAMPLES || path.join(root, '..', 'samples'))
fs.mkdirSync(path.join(root, 'test-output'), { recursive: true })
const profile = fs.mkdtempSync(path.join(root, 'test-output', 'portable-profile-'))
const childEnvironment = { ...process.env, PBIX_TEST_HIDDEN: '1', ELECTRON_ENABLE_LOGGING: '1' }
delete childEnvironment.ELECTRON_RUN_AS_NODE
delete childEnvironment.ELECTRON_NO_ASAR
const child = spawn(executable, [
  '--remote-debugging-port=0',
  `--user-data-dir=${profile}`,
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
], { stdio: ['ignore', 'pipe', 'pipe'], env: childEnvironment })
let processOutput = ''
let exitCode = null
child.stdout.on('data', (chunk) => { processOutput += chunk.toString() })
child.stderr.on('data', (chunk) => { processOutput += chunk.toString() })
child.on('exit', (code) => { exitCode = code })

let browser
try {
  let connected = false
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      const port = Number(fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0])
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`)
      connected = true
      break
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500))
    }
  }
  if (!connected) throw new Error(`Portable application did not open a debugging connection; exit=${exitCode}; output=${processOutput.slice(-4000)}`)

  const context = browser.contexts()[0]
  const page = context.pages()[0]
  const errors = []
  const externalRequests = []
  page.on('pageerror', (error) => errors.push(error.stack || error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  page.on('request', (request) => {
    const url = request.url()
    if (/^https?:/i.test(url) && !url.startsWith('http://127.0.0.1:')) externalRequests.push(url)
  })

  await page.getByRole('button', { name: 'Открыть файл', exact: true }).waitFor({ timeout: 60_000 })
  // The portable build must include its sandboxed preload. Never invoke Windows settings in QA.
  assert.equal(await page.evaluate(() => typeof window.pbixDesktop?.reopen), 'function')
  await page.locator('.settings-button').click()
  await page.locator('dialog[open]').getByText('Приложения по умолчанию в Windows').waitFor()
  await page.keyboard.press('Escape')
  if (process.env.PBIX_OFFLINE_ONLY === '1') {
    await page.locator('header.topbar').getByText('Внешние подключения отключены', {exact:true}).waitFor()
    if (!page.url().includes('offline=1')) throw new Error('Offline mode is inactive')
  }
  const strict = process.env.PBIX_OFFLINE_ONLY === '1'
  const author = await checkAuthor(page, strict)
  await page.screenshot({ path: path.join(root, 'test-output', 'portable-welcome.png') })
  await checkOpening(page)
  await verifyPrivacy(page,'portable')
  await verifyLightOnly(page, 'portable')
  await page.getByRole('button', { name: 'EN', exact: true }).click()
  await page.getByRole('button', { name: 'Open file', exact: true }).waitFor()
  await page.locator('input[type=file][accept]').setInputFiles(path.join(samples, 'store-sales.pbix'))
  await page.getByText('$22M', { exact: true }).waitFor({ timeout: 60_000 })
  // SVG ticks also carry a nested <title>. Assert the painted text node.
  const visibleJanuary = () => page.waitForFunction(() =>
    [...document.querySelectorAll('.pv-stage svg text')].some(t =>
      t.firstChild?.nodeType === Node.TEXT_NODE && t.firstChild.textContent === 'Jan' &&
      t.getBoundingClientRect().width > 0 && getComputedStyle(t).visibility === 'visible'),
    null, {timeout:60000})
  await visibleJanuary()
  await page.getByRole('tab', { name: 'Data', exact: true }).click()
  await page.locator('.pv-table').first().waitFor({ timeout: 30_000 })
  await checkAuthor(page, strict)
  await checkFooter(page)
  await page.getByRole('tab', { name: 'Report', exact: true }).click()
  await visibleJanuary()
  await checkFooter(page)
  await page.screenshot({ path: path.join(root, 'test-output', 'portable-report.png') })

  const result = {
    executable: path.basename(executable),
    openedReport: await page.locator('.file-summary-name').textContent(),
    reportRendered: await page.getByText('$22M', { exact: true }).count(),
    language: await page.locator('html').getAttribute('lang'),
    author,
    externalRequests,
    errors,
  }
  await checkStoreState(page)
  await page.getByRole('button', { name: 'RU', exact: true }).click()
  await verifyTables(page, 'portable')
  if (process.env.PBIX_COMPARE_DIR) {
    const { compareReports } = await import('./compare-layout.mjs')
    const dir = process.env.PBIX_COMPARE_DIR
    await compareReports(fs.readdirSync(dir).filter(n => /\.pbix$/i.test(n)).map(f => path.join(dir,f)), page)
  }
  console.log(JSON.stringify(result, null, 2))
  if (result.openedReport !== 'store-sales.pbix' || !result.reportRendered || result.language !== 'en' || externalRequests.length || errors.length) process.exitCode = 1
} finally {
  if (browser) await browser.close()
  if (child.exitCode === null && child.pid) {
    try { execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' }) } catch { /* already closed */ }
  }
}
