import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { zipSync } from 'fflate'

const project = path.resolve(import.meta.dirname, '../../examples/Harbor Bakery')
const fileInput = page => page.locator('input[type=file][accept]')
const lang = (page, name) => page.getByRole('button', { name, exact: true }).click()
const text = (page, value) => page.getByText(value, { exact: true }).first().waitFor()
const fake = (name, data) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(data) })
const entries = fs.readdirSync(project, { recursive: true, withFileTypes: true })
  .filter(f => f.isFile()).map(f => {
    const full = path.join(f.parentPath, f.name)
    return [path.relative(project, full).replaceAll('\\', '/'), fs.readFileSync(full)]
  })

export async function checkStoreState(page) {
  const workers = page.workers()
  await page.locator('svg title').filter({ hasText: /^Fashions Direct\s+\$15,658,108/ }).first().locator('xpath=..').click()
  await text(page, '$16M')
  for (const name of ['RU', 'EN']) {
    await lang(page, name)
    const sales=page.locator('.pv-card').filter({hasText:'This Year Sales'}).locator('.pv-value')
    await sales.filter({hasText:name==='RU'?'$16 млн':'$16M'}).waitFor()
    assert.equal((await sales.getAttribute('title')).replace(/[^0-9]/g,''),'15658108')
    assert.equal(await page.getByText(name==='RU'?'$22 млн':'$22M', { exact: true }).count(), 0)
    if (workers.length) assert.ok(page.workers().includes(workers[0]))
  }
  console.log('Store Sales EN/RU/EN kept 15,658,108 with localized display units')
}

export async function checkBakery(page) {
  await page.locator('.pv-value').filter({hasText:'$2 млн'}).waitFor()
  assert.equal((await page.locator('.pv-value').filter({hasText:'$2 млн'}).getAttribute('title')).replace(/[^0-9]/g,''),'2148235')
  await page.getByRole('button', { name: '2025', exact: true }).click()
  await text(page, '$1 млн')
  assert.equal((await page.locator('.pv-value').filter({hasText:'$1 млн'}).getAttribute('title')).replace(/[^0-9]/g,''),'1379849')
  await page.locator('.pv-zoom').press('ArrowRight')
  const zoom = await page.locator('.pv-zoom').inputValue()
  assert.notEqual(zoom, '100')
  await lang(page, 'EN')
  await text(page, '$1M')
  assert.equal(await page.locator('.pv-zoom').inputValue(), zoom)
  assert.equal(await page.locator('.pv-tile').filter({ hasText: '2025' }).getAttribute('aria-pressed'), 'true')
  await page.getByRole('tab', { name: 'Data', exact: true }).click()
  await page.locator('.pv-side .pv-item:visible').nth(1).click()
  await page.locator('.pv-sort').first().click()
  const selected = await page.locator('.pv-head strong').innerText()
  await lang(page, 'RU')
  assert.equal(await page.locator('[role=tab][aria-selected=true]').innerText(), 'Данные')
  assert.equal(await page.locator('.pv-head strong').innerText(), selected)
  await page.locator('.pv-fixed th[aria-sort=ascending]').waitFor()
  await page.getByRole('tab', { name: 'Формулы' }).click()
  await page.locator('.pv-try').fill('1+1')
  await page.locator('.pv-try').press('Control+Enter')
  await page.locator('.pv-answer').waitFor()
  await lang(page, 'EN')
  assert.equal(await page.locator('.pv-try').inputValue(), '1+1')
  assert.equal(await page.locator('.pv-answer').innerText(), '2')
  await page.getByRole('tab', { name: 'Report', exact: true }).click()
  await text(page, '$1M')
  await page.locator('.pv-page').filter({ hasText: 'Stores' }).click()
  await lang(page, 'RU')
  assert.equal(await page.locator('.pv-page[aria-current=true]').innerText(), 'Stores')
  console.log('Harbor Bakery slicer, zoom, page, tab, table, sort and DAX OK')
}

// Start at the Russian welcome screen. Leave the viewer ready for the next test.
export async function checkOpening(page, allExports = false) {
  const open = file => fileInput(page).setInputFiles(file)
  const alert = page.getByRole('alert')
  const disabled = async () => {
    assert.ok(await page.locator('.export-light').isDisabled())
    if (allExports) {
      assert.ok(await page.locator('.export-button').isDisabled())
      assert.ok(await page.locator('.export-go').isDisabled())
    } else assert.equal(await page.locator('.export-button,.export-go').count(), 0)
  }
  await open(fake('empty.pbix', []))
  await alert.filter({ hasText: 'пуст' }).waitFor()
  await open(fake('invalid.txt', 'invalid'))
  await alert.filter({ hasText: 'Выберите файл' }).waitFor()
  await open(path.join(project, 'Harbor Bakery.pbip'))
  await alert.filter({ hasText: 'содержит только ссылки' }).waitFor()
  await lang(page, 'EN')
  await alert.filter({ hasText: 'only references' }).waitFor()
  await lang(page, 'RU')
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.folder-action').click()])
  await chooser.setFiles(project)
  await checkBakery(page)
  await page.locator('.close-button').click()
  await open(fake('bad.pbix', 'not a report'))
  await alert.filter({ hasText: 'Не удалось открыть отчёт' }).waitFor()
  await disabled()
  await lang(page, 'EN')
  await alert.filter({ hasText: 'Cannot open the report' }).waitFor()
  await open(fake('encrypted.pbix', [0xd0, 0xcf, 0x11, 0xe0]))
  await alert.filter({ hasText: 'encrypted' }).waitFor()
  await disabled()
  await open(fake('incomplete.zip', zipSync({ 'Broken.pbip': Buffer.from('{"artifacts":[]}') })))
  await alert.filter({ hasText: 'Cannot open this project' }).waitFor()
  await disabled()
  const partial = Object.fromEntries(entries)
  const layout = Object.keys(partial).find(k => k.endsWith('/report.json'))
  await open(fake('bad-layout.zip', zipSync({ ...partial, [layout]: Buffer.from('{}') })))
  await alert.filter({ hasText: 'layout could not be read' }).waitFor()
  await disabled()
  const model = Object.keys(partial).find(k => k.endsWith('/model.bim'))
  await open(fake('bad-model.zip', zipSync({ ...partial, [model]: Buffer.from('{') })))
  await page.locator('.pv-note').filter({ hasText: 'model could not be read' }).waitFor()
  await disabled()
  await page.locator('.compatibility').click()
  assert.match(await page.locator('dialog[open]').innerText(),/Cannot read the model/)
  await page.keyboard.press('Escape')
  await lang(page, 'RU')
  const zip = zipSync(Object.fromEntries(entries.map(([k, v]) => ['Bakery/' + k, v])))
  await open(fake('project.zip', zip))
  await page.locator('.pv-value').filter({hasText:'$2 млн'}).waitFor()
  assert.equal((await page.locator('.pv-value').filter({hasText:'$2 млн'}).getAttribute('title')).replace(/[^0-9]/g,''),'2148235')
  assert.ok(await page.locator('.export-light').isEnabled())
  if (allExports) assert.ok(await page.locator('.export-button').isEnabled())
  else assert.equal(await page.locator('.export-button,.export-go').count(), 0)
  // The partially readable model and layout remain available in separate tabs.
  assert.equal(await page.locator('.workspace-tabs button').count(),4)
  await page.locator('.workspace-tabs button').nth(2).click()
  await disabled()
  await page.locator('.close-button').click()
  await page.locator('.workspace-tabs button').nth(1).click()
  await disabled()
  await page.locator('.close-button').click()
  await page.locator('.pv-value').filter({hasText:'$2 млн'}).waitFor()
  console.log('PBIP pointer, folder, ZIP, invalid files and recovery OK')
}

export async function dropProject(page) {
  await page.locator('.close-button').click()
  const cdp = await page.context().newCDPSession(page)
  try {
    const box = await page.locator('.dropzone').boundingBox()
    const data = { items: [], files: [project], dragOperationsMask: 1 }
    for (const type of ['dragEnter', 'dragOver', 'drop']) {
      await cdp.send('Input.dispatchDragEvent', { type, x: box.x + 12, y: box.y + 12, data })
    }
    await page.locator('.pv-value').filter({hasText:'$2 млн'}).waitFor()
    assert.equal((await page.locator('.pv-value').filter({hasText:'$2 млн'}).getAttribute('title')).replace(/[^0-9]/g,''),'2148235')
    assert.equal(await page.locator('.file-summary-name').innerText(), 'Harbor Bakery.pbip')
  } finally {
    await cdp.detach()
  }
}
