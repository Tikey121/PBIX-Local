// Local regression check. The output contains screenshots and full PBIX data.
// Usage: node app/scripts/verify-parts.mjs <Desktop captures> <output> <PBIX...>
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { readPbix } from 'pbixview'
import { inspectLight, light, ready } from './verify-visible.mjs'

const [reference, out, ...files] = process.argv.slice(2)
assert.ok(files.length, 'Supply the reference directory, output directory and PBIX files')
const root = path.resolve(import.meta.dirname, '..')
const types = new Set(['pieChart','donutChart','treemap','funnel'])
const server = await preview({root, build:{outDir:process.env.PBIX_DIST || 'dist'}, preview:{host:'127.0.0.1',port:0,open:false}})
const origin = 'http://127.0.0.1:' + server.httpServer.address().port
const browser = await chromium.launch({
  executablePath:process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless:true,ignoreDefaultArgs:['--hide-scrollbars']
})
const errors = [], results = []

async function create(offline) {
  const p = await browser.newPage({offline,viewport:{width:1640,height:1100}})
  p.on('pageerror',err=>errors.push(err.message))
  await p.route(/^https?:/,r=>{
    if (!offline && r.request().url().startsWith(origin+'/')) return r.continue()
    errors.push('External request')
    return r.abort()
  })
  return p
}

async function atPage(page, index, info, drill, filename) {
  await page.locator('.pv-page:not(.pv-more)').nth(index).evaluate(el=>el.click())
  await page.mouse.move(1,1)
  const stage = page.locator('.pv-stage')
  const reserve = drill || await stage.locator('.pv-clear-choices').count() ? 36 : 0
  const height = page.viewportSize().height-await stage.evaluate(el=>el.clientHeight)+info.clip.height+18+reserve
  await page.setViewportSize({width:Math.max(1640,info.clip.width+150),height})
  await ready(page)
  await page.waitForTimeout(450)
  const canvas = stage.locator(':scope > .pv-canvas')
  const area = await canvas.boundingBox()
  const clip = Object.fromEntries(Object.entries(area).map(([key,v])=>[key,Math.round(v)]))
  await page.screenshot({path:filename,clip,animations:'disabled'})
}

async function rendered(page, id) {
  return page.locator('.pv-canvas [data-vid]').evaluateAll((elements,id)=>{
    const box = elements.find(el=>el.dataset.vid===id)
    if (!box) throw new Error('Missing chart '+id)
    const origin = box.getBoundingClientRect()
    const marks = [...box.querySelectorAll('svg.pv-svg .pv-slice, svg.pv-svg rect')]
      .filter(el=>getComputedStyle(el).fill!=='none')
      .map(el=>{
        const b=el.getBoundingClientRect()
        return {x:b.left-origin.left,y:b.top-origin.top,w:b.width,h:b.height,fill:getComputedStyle(el).fill}
      })
    return {marks,text:box.innerText}
  },id)
}

function sourceMarks(v,styles) {
  return v.children.filter(c=>
    (c.tag==='path' && c.cls.startsWith('slice')) ||
    (c.tag==='rect' && /^(nodeGroup|parentGroup|funnelBar)/.test(c.cls) && styles[c.style].fill!=='none')
  ).map(c=>({x:c.x-v.x,y:c.y-v.y,w:c.w,h:c.h,fill:styles[c.style].fill}))
}
const rgb = color => color.match(/\d+/g)?.slice(0,3).map(Number) || []
const checks = (marks,reference) => {
  let delta=0, colorDelta=0
  assert.equal(marks.length,reference.length,'Rendered mark count differs from Desktop')
  for (const [i,m] of marks.entries()) {
    const expected=reference[i]
    const target=rgb(expected.fill), actual=rgb(m.fill)
    assert.equal(actual.length,3)
    assert.equal(target.length,3)
    colorDelta=Math.max(colorDelta,...actual.map((n,k)=>Math.abs(n-target[k])))
    delta=Math.max(delta,...['x','y','w','h'].map(k=>Math.abs(m[k]-expected[k])))
  }
  return {deltaPx:Number(delta.toFixed(2)),colorDelta}
}

// Two Store Sales samples use either a standalone or a multi-row card.
const sales = p => p.locator('.pv-card').filter({hasText:'This Year Sales'}).locator('.pv-value')
  .or(p.locator('.pv-v').filter({has:p.locator('.pv-title').filter({hasText:/^This Year Sales$/})}).locator('.pv-value'))
const direct = p => p.locator('svg title').filter({hasText:/^Fashions Direct\s+\$15,658,108/}).first().locator('xpath=..')
async function selected(p, active) {
  await ready(p)
  const raw = (await sales(p).getAttribute('title')).replace(/[^0-9]/g,'')
  assert.equal(raw,active?'15658108':'22051952')
  const group=direct(p).locator('xpath=..')
  assert.equal(await group.getAttribute('aria-pressed'),String(active))
  assert.equal(await group.locator('xpath=../..').locator('.pv-off .pv-slice').count(),active?1:0)
}
async function checkChain(app, html, dir) {
  await selected(app,false)
  await direct(app).click()
  await selected(app,true)
  const saved=path.join(dir,'selected-light.html')
  await light(app,saved)
  await inspectLight(html,saved)
  for(const p of [app,html]) {
    await selected(p,true)
    for(const lang of ['EN','RU']) {
      await p.getByRole('button',{name:lang,exact:true}).click()
      await selected(p,true)
    }
    await direct(p).click()
    await selected(p,false)
    await p.locator('svg text[data-category-index]').filter({hasText:'Fashions Direct'}).first().click()
    await selected(p,true)
    await direct(p).locator('xpath=..').press('Enter')
    await selected(p,false)
  }
}

async function check(file) {
  const name=path.basename(file,path.extname(file))
  const bytes=fs.readFileSync(file)
  const digest=createHash('sha256').update(bytes).digest('hex')
  const report=readPbix(new Uint8Array(bytes)).report
  const pages=report.pages.flatMap((p,index)=>{
    if(p.hidden || p.kind==='tooltip' || !p.visuals.some(v=>types.has(v.type))) return []
    const info=JSON.parse(fs.readFileSync(path.join(reference,name,index+'.json'),'utf8'))
    assert.equal(info.sha256,digest,'Mismatched PBIX and Desktop reference')
    assert.equal(info.source,p.name)
    const targets=info.visuals.filter(v=>types.has(v.type))
    return targets.length ? [{index,info,targets,drill:p.kind==='drillthrough'}] : []
  })
  if(!pages.length) return
  const dir=path.resolve(out,name)
  fs.mkdirSync(dir,{recursive:true})
  const app=await create(false), html=await create(true)
  try {
    await app.goto(origin+'/?offline=1')
    await app.locator('input[accept]').setInputFiles(path.resolve(file))
    await ready(app)
    const dest=path.join(dir,'light.html')
    await light(app,dest)
    await inspectLight(html,dest)
    for(const {index,info,targets,drill} of pages) {
      await Promise.all([app,html].map((p,i)=>atPage(p,index,info,drill,path.join(dir,index+(i?'-light.png':'-app.png')))))
      for(const v of targets) {
        const [a,h]=await Promise.all([rendered(app,v.id),rendered(html,v.id)])
        const ref=sourceMarks(v,info.styles)
        const result={name,index,id:v.id,type:v.type,count:ref.length,app:checks(a.marks,ref),light:checks(h.marks,ref),sameText:a.text===h.text}
        results.push(result)
        console.log(name,index,v.type,ref.length,result.app,result.light,result.sameText)
      }
      if(targets.some(v=>v.type==='pieChart' && v.text.includes('Fashions Direct'))) await checkChain(app,html,dir)
    }
  } finally {
    await app.close()
    await html.close()
    fs.writeFileSync(path.resolve(out,'parts.json'),JSON.stringify({results,errors},null,2))
  }
}
try {
  for (const file of files) await check(file)
  assert.ok(results.length,'No matching charts')
  assert.deepEqual(errors,[])
  assert.ok(results.every(r=>r.sameText && r.app.colorDelta<=1 && r.light.colorDelta<=1),'See parts.json for differences')
} finally {
  await browser.close()
  await server.close()
}
