import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { ready, light } from './verify-visible.mjs'
import { pathToFileURL } from 'node:url'
import path from 'node:path'
import fs from 'node:fs'

const out=path.resolve('test-output/tree')
fs.mkdirSync(out,{recursive:true})
const tree=p=>p.locator('.pv-tree')
const head=p=>tree(p).locator('.pv-treeheading .pv-treelabel').allTextContents()
const numbers=p=>tree(p).locator('.pv-treeval').evaluateAll(els=>els.map(el=>el.textContent.replace(/\s/g,' ')))

async function check(p,name){
  await ready(p)
  const t=tree(p)
  assert.deepEqual(await head(p),['IT Area','Period'])
  assert.equal(await t.locator('.pv-treeai').count(),2)
  assert.equal(await t.locator('.pv-treeactive').count(),1)
  assert.equal(await t.locator('[aria-pressed=true] .pv-treelabel').last().innerText(),'Infrastructure')
  assert.deepEqual((await numbers(p)).slice(0,11),[
    '14 240 290,13','24 323 962,68','-237 035,96','-554 943,55','-1 952 109,72','-7 339 583,32',
    '24 323 962,68','17 941 223,20','15 584 877,52','14 004 393,05','11 404 658,59'])
  await t.screenshot({path:path.join(out,'after-'+name+'.png')})
  const period=t.locator('.pv-treecol').last()
  const prior=await t.locator('path').last().getAttribute('d')
  await period.locator('.pv-treebody').evaluate(el=>el.scrollTop=el.scrollHeight)
  await p.waitForFunction(d=>Array.from(document.querySelectorAll('.pv-tree path')).at(-1)?.getAttribute('d')!==d, prior)
  await t.locator('.pv-treeheading button').last().click()
  await ready(p)
  assert.deepEqual(await head(p),['IT Area'])
  await t.locator('.pv-treerow').filter({hasText:'Enablement'}).locator('select').selectOption({label:'Period'})
  await ready(p)
  assert.deepEqual(await head(p),['IT Area','Period'])
  assert.equal(await t.locator('[aria-pressed=true] .pv-treelabel').last().innerText(),'Enablement')
  await t.locator('.pv-treenode').filter({hasText:'Infrastructure'}).click()
  await ready(p)
  assert.equal((await numbers(p))[6],'24 323 962,68')
  await t.locator('.pv-treeheading button').first().click()
  await ready(p)
  assert.deepEqual(await head(p),[])
  await t.locator('select').selectOption({label:'Sales Region'})
  await ready(p)
  assert.deepEqual(await head(p),['Sales Region'])
}

const server=await preview({build:{outDir:process.env.TREE_DIST || 'dist'},preview:{host:'127.0.0.1',port:0,open:false}})
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true})
try{
  const page=await browser.newPage({viewport:{width:1440,height:1000}})
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port)
  await page.locator('input[accept]').setInputFiles(path.join(process.env.PBIX_COMPARE_DIR,'Corporate Spend.pbix'))
  await ready(page)
  await page.locator('.pv-slicer select').selectOption({label:'Все'})
  await ready(page)
  const file=path.join(out,'after.html')
  await light(page,file)
  const offline=await browser.newPage({offline:true,viewport:page.viewportSize()})
  await offline.goto(pathToFileURL(file).href)
  await check(page,'app')
  await check(offline,'light')
  const state=path.join(out,'manual.html')
  await light(page,state)
  await offline.goto(pathToFileURL(state).href)
  await ready(offline)
  assert.deepEqual(await head(offline),['Sales Region'])
  console.log('Corporate Spend tree, AI splits, connectors, manual branch, reset and saved selection in offline Light OK')
}finally{await browser.close();await server.close()}
