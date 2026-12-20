import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const file = path.join(root, 'test-output', 'store-sales-interactive.html')
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
})
const context = await browser.newContext({ offline: true, viewport: { width: 1440, height: 920 } })
const page = await context.newPage()
const errors = []
const externalRequests = []
page.on('pageerror', (error) => errors.push(error.message))
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
page.on('request', (request) => { if (/^https?:/i.test(request.url())) externalRequests.push(request.url()) })

await page.goto(pathToFileURL(file).href, { waitUntil: 'load' })
await page.locator('.pv-root').waitFor({ timeout: 60_000 })
await page.getByRole('tab', { name: 'Report', exact: true }).waitFor()
await page.getByText('$22.1M', { exact: true }).waitFor({ timeout: 60_000 })
await page.getByText('Jan', { exact: true }).first().waitFor({ timeout: 60_000 })
const initialText = await page.locator('.pv-root').innerText()
const initialSales = initialText.includes('$22.1M')
const waterfall = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug'].every((month) => initialText.includes(month))
if (process.env.PROBE) {
  const matches = await page.locator('.pv-root *').evaluateAll((elements) => elements.flatMap((element) => {
    const attributes = Array.from(element.attributes).map((attribute) => `${attribute.name}=${attribute.value}`).join(' ')
    const directText = Array.from(element.childNodes).filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent).join('')
    if (!attributes.includes('Fashions Direct') && !directText.includes('Fashions Direct')) return []
    return [{ tag: element.tagName, attributes: attributes.slice(0, 400), directText, html: element.outerHTML.slice(0, 600) }]
  }))
  console.log(JSON.stringify(matches, null, 2))
  await browser.close()
  process.exit(0)
}
const slice = page.locator('svg title').filter({ hasText: /^Fashions Direct\s+\$15,658,108/ }).first().locator('xpath=..')
await slice.click({ timeout: 10_000 })
await page.waitForFunction(() => document.querySelector('.pv-root')?.textContent?.includes('$15.7M'), undefined, { timeout: 10_000 })
await page.getByText('Jan', { exact: true }).first().waitFor({ timeout: 30_000 })
await page.locator('svg title').filter({ hasText: /^FD - 03/ }).first().waitFor({ state: 'attached', timeout: 30_000 })
const filteredText = await page.locator('.pv-root').innerText()
const filteredSales = filteredText.includes('$15.7M') && !filteredText.includes('$22.1M')
await page.screenshot({ path: path.join(root, 'test-output', 'standalone-filtered.png') })

await page.getByRole('button', { name: 'RU', exact: true }).click()
await page.getByRole('tab', { name: 'Отчёт', exact: true }).waitFor({ timeout: 60_000 })
await page.getByText('$15.7M', { exact: true }).waitFor({ timeout: 15000 })
if (await page.getByText('$22.1M', { exact: true }).count()) throw new Error('Selection reset on language change')
await page.getByRole('tab', { name: 'Данные', exact: true }).click()
await page.locator('.pv-table').first().waitFor({ timeout: 30_000 })
const russianData = await page.getByRole('tab', { name: 'Данные', exact: true }).getAttribute('aria-selected')

const result = {
  url: page.url(),
  offline: true,
  initialSales,
  waterfall,
  filteredSales,
  russianData,
  externalRequests,
  errors,
}
console.log(JSON.stringify(result, null, 2))
await browser.close()
if (!initialSales || !waterfall || !filteredSales || russianData !== 'true' || externalRequests.length || errors.length) process.exit(1)
