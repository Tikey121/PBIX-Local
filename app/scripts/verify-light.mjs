// Exercise the actual distribution. The extra export modes have their own
// build for regression testing and must not be reachable in this one.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { checkOpening } from './verify-state.mjs'
import { checkAuthor, checkFooter } from './verify-author.mjs'
import { fixture, inspectLight, light, ready, verifyLight } from './verify-visible.mjs'

const root = path.resolve(import.meta.dirname, '..')
const out = path.join(root,'test-output')
const samples = process.env.PBIX_SAMPLES || path.resolve(root,'../samples')
const corp = process.env.PBIX_COMPARE_DIR && path.join(process.env.PBIX_COMPARE_DIR,'Corporate Spend.pbix')
const reset = page => page.locator('.pv-clear-choices')
const select = page => page.locator('.pv-slicer select')
const chart = page => page.locator('[data-vid="VisualContainer11"]')
const chosen = page => select(page).locator('option:checked').innerText()
const labelText = elements => elements.evaluateAll(nodes => nodes.map(el => el.firstChild.textContent))

async function open(page,file){
  if (await page.locator('.close-button').count()) await page.locator('.close-button').click()
  await page.locator('input[accept]').setInputFiles(file)
  await ready(page)
  assert.equal(await page.locator('.export-button,.export-go,.go-preview').count(),0)
  assert.ok(await page.getByRole('button',{name:'HTML Light',exact:true}).isEnabled())
}

async function setRegion(page, label) {
  await select(page).selectOption({label})
  await ready(page)
  assert.equal(await chosen(page),label)
}

async function checkCanada(page, lang='ru') {
  assert.equal(await chosen(page),'Canada')
  const v=chart(page)
  assert.equal(await v.locator('.pv-title').innerText(), lang==='ru'?'Var Plan по Business Area':'Var Plan by Business Area')
  assert.deepEqual(await labelText(v.locator('.pv-axis-title')),['Business Area','Var Plan'])
  assert.deepEqual(await labelText(v.locator('.pv-gradient-legend text')),
    lang==='ru'?['-77,69 тыс.','-74,82 тыс.']:['-77.69K','-74.82K'])
  assert.deepEqual(await v.locator('.pv-gradient-legend stop').evaluateAll(els=>els.map(e=>e.getAttribute('stop-color'))),['#FFAC00','#9B0065'])
  assert.deepEqual(await labelText(v.locator('[data-category-index]')),['Infrastructure','BU'])
  assert.deepEqual(await labelText(v.locator('[data-label-index]')),
    lang==='ru'?['-75 тыс.','-78 тыс.']:['-75K','-78K'])
  const extents=await v.evaluate(box=>{
    const svg=box.querySelector('svg.pv-svg')
    const bounds=svg.getBoundingClientRect()
    const bars=Array.from(svg.querySelectorAll('g.pv-click'),g=>{
      const rect=g.querySelector('rect')
      const category=g.querySelector('[data-category-index]').getBoundingClientRect()
      const value=g.querySelector('[data-label-index]').getBoundingClientRect()
      return {width:rect.getBoundingClientRect().width, gap:value.left-category.right, color:getComputedStyle(rect).fill}
    })
    const overflows=Array.from(svg.querySelectorAll('text')).filter(el=>{
      const r=el.getBoundingClientRect()
      return r.left<bounds.left-1 || r.right>bounds.right+1 || r.top<bounds.top-1 || r.bottom>bounds.bottom+1
    }).map(el=>el.firstChild.textContent)
    const swatch=svg.querySelector('.pv-gradient-legend rect')
    const ramp=svg.querySelector('linearGradient')
    return {bars,overflows,linked:swatch.getAttribute('fill')==='url(#'+ramp.id+')' &&
      document.getElementById(ramp.id)===ramp}
  })
  assert.ok(extents.linked)
  assert.deepEqual(extents.overflows,[])
  assert.deepEqual(extents.bars.map(b=>b.color),['rgb(155, 0, 101)','rgb(255, 172, 0)'])
  assert.ok(extents.bars.every(b=>b.gap>=3),JSON.stringify(extents.bars))
  assert.ok(Math.abs(extents.bars[0].width/extents.bars[1].width-74815.72/77693.22)<.003)
}

// A saved choice on the very same field as a page filter. Clearing the
// slicer must keep that page filter and the original independent report filter.
function preset(){
  const file=fixture()
  const contents=unzipSync(file.buffer)
  const name='Test.Report/report.json'
  const report=JSON.parse(strFromU8(contents[name]))
  const first=report.sections[0]
  const v=structuredClone(first.visualContainers[0])
  const config=JSON.parse(v.config), sv=config.singleVisual
  config.name='saved'
  sv.visualType='slicer'
  sv.projections.Values=[{queryRef:'group',active:true}]
  sv.vcObjects={}
  const rule=values=>({Version:2,From:sv.prototypeQuery.From,Where:[{Condition:{In:{
    Expressions:[{Column:sv.prototypeQuery.Select[0].Column}],
    Values:values.map(x=>[{Literal:{Value:"'Entry 00"+x+"'"}}]),
  }}}]})
  sv.objects={general:[{properties:{filter:{filter:rule([1])}}}]}
  Object.assign(v,{x:810,width:400,config:JSON.stringify(config)})
  first.visualContainers.push(v)
  first.filters=JSON.stringify([{expression:{Column:sv.prototypeQuery.Select[0].Column},type:'Categorical',filter:rule([1,2,3])}])
  contents[name]=strToU8(JSON.stringify(report))
  return {...file,buffer:Buffer.from(zipSync(contents))}
}

async function checkPreset(page) {
  const entries=()=>page.locator('.pv-table tbody tr td:first-child').allInnerTexts()
  const checks=page.locator('.pv-opt input')
  await open(page,preset())
  assert.deepEqual(await entries(),['Entry 001'])
  assert.equal(await checks.count(),3)
  await page.locator('.pv-slicehead button').click()
  await ready(page)
  assert.equal(await page.locator('.pv-opt input:checked').count(),0)
  assert.deepEqual(await entries(),['Entry 001','Entry 002','Entry 003'])
  await checks.nth(1).check()
  await ready(page)
  assert.deepEqual(await entries(),['Entry 002'])
  await reset(page).click()
  await ready(page)
  assert.equal(await reset(page).count(),0)
  assert.deepEqual(await entries(),['Entry 001','Entry 002','Entry 003'])
}

export async function verifyLightOnly(page,prefix) {
  await checkPreset(page)
  await open(page,path.join(samples,'adventure-works.pbix'))
  const checked=page.locator('.pv-opt:has(input:checked)')
  assert.match(await checked.innerText(),/FY2019/)
  await page.locator('.pv-opt').filter({hasText:'FY2019'}).locator('input').uncheck()
  await ready(page)
  assert.equal(await checked.count(),0)
  await page.locator('.pv-opt').filter({hasText:'FY2020'}).locator('input').check()
  await ready(page)
  assert.match(await checked.innerText(),/FY2020/)
  await page.locator('.pv-slicehead button').click()
  await ready(page)
  assert.equal(await checked.count(),0)
  const dest=path.join(out,prefix+'-clear-light.html')
  await light(page,dest)
  if(corp){
    await open(page,corp)
    await changePage(page,1)
    assert.equal(await chosen(page),'Europe')
    await setRegion(page,'Canada')
    await checkCanada(page)
    await reset(page).click()
    await ready(page)
    assert.equal(await chosen(page),'Все')
    assert.equal(await reset(page).count(),0)
    await light(page,path.join(out,prefix+'-all-light.html'))
  }
  await page.locator('.close-button').click()
  console.log(prefix,'Light only, cleared saved filters and retained page restrictions')
}

async function changePage(page,index){
  await page.locator('.pv-page:not(.pv-more):not([hidden])').nth(index).evaluate(el=>el.click())
  await ready(page)
}

async function verifyCorporate(page,create){
  await open(page,corp)
  assert.equal(await chosen(page),'Europe')
  await changePage(page,1)
  const original=await labelText(chart(page).locator('.pv-gradient-legend text'))
  assert.deepEqual(original,['-0,85 млн','1,61 млн'])
  await setRegion(page,'Все')
  assert.deepEqual(await labelText(chart(page).locator('.pv-gradient-legend text')),['-2,97 млн','23,54 млн'])
  await setRegion(page,'Canada')
  await checkCanada(page)
  await page.mouse.move(0,0)
  await chart(page).screenshot({path:path.join(out,'light-canada-app.png')})
  await changePage(page,0)
  assert.equal(await chosen(page),'Canada')
  await changePage(page,1)
  await checkCanada(page)
  const dest=path.join(out,'chosen-canada-light.html')
  await light(page,dest)
  const offline=await create(true)
  try{
    await inspectLight(offline,dest)
    await checkCanada(offline)
    await chart(offline).screenshot({path:path.join(out,'light-canada-file.png')})
    await offline.getByRole('button',{name:'EN',exact:true}).click()
    await ready(offline)
    await checkCanada(offline,'en')
    await setRegion(offline,'All')
    await changePage(offline,0)
    assert.equal(await chosen(offline),'All')
    await changePage(offline,1)
    assert.equal(await chosen(offline),'All')
    await setRegion(offline,'Canada')
    await checkCanada(offline,'en')
    await reset(offline).click()
    await ready(offline)
    assert.equal(await chosen(offline),'All')
    for(const width of [320,480,640,768,850,1024,1440]){
      await page.setViewportSize({width,height:1000})
      await ready(page)
      await checkFooter(page)
      await checkCanada(page)
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    }
    await setRegion(page,'Все')
    await page.getByRole('button',{name:'EN',exact:true}).click()
    await ready(page)
    assert.equal(await chosen(page),'All')
    await page.getByRole('button',{name:'RU',exact:true}).click()
    await ready(page)
    assert.equal(await chosen(page),'Все')
    const file=path.join(out,'cleared-corporate-light.html')
    await light(page,file)
    await inspectLight(offline,file)
    assert.equal(await chosen(offline),'Все')
    await light(page,file,false)
    await inspectLight(offline,file)
    assert.equal(await chosen(offline),'Europe')
    console.log('Corporate Spend gradient, axes, Canada, All, sync, reset and Light state OK')
  }finally{await offline.close()}
}

async function verify(){
  fs.mkdirSync(out,{recursive:true})
  const server=await preview({root,build:{outDir:process.env.PBIX_DIST || 'dist'},preview:{host:'127.0.0.1',port:0,open:false}})
  const origin='http://127.0.0.1:'+server.httpServer.address().port
  let browser
  try{
    browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true})
    const errors=[]
    const create=async offline=>{
      const p=await browser.newPage({offline,viewport:{width:1440,height:1000}})
      p.on('pageerror',e=>errors.push(e.message))
      p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
      await p.route(/^https?:/,r=>{
        if(!offline && r.request().url().startsWith(origin+'/'))return r.continue()
        errors.push('Unexpected request')
        return r.abort()
      })
      return p
    }
    const page=await create(false)
    await page.goto(origin)
    await checkAuthor(page)
    await checkOpening(page)
    await verifyLightOnly(page,'app')
    const off=await create(true)
    try {
      await inspectLight(off,path.join(out,'app-clear-light.html'))
      await checkAuthor(off)
      await checkFooter(off)
      assert.equal(await off.locator('.pv-opt input:checked').count(),0)
      if(corp){
        await inspectLight(off,path.join(out,'app-all-light.html'))
        assert.equal(await chosen(off),'Все')
      }
    }finally{await off.close()}
    if(corp) await verifyCorporate(page,create)
    await verifyLight(page,create)
    assert.deepEqual(errors,[])
    console.log('Production app and standalone HTML Light offline OK')
  }finally{await browser?.close();await server.close()}
}

if(process.argv[1]===import.meta.filename) await verify()
