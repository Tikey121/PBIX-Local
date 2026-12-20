// End-to-end checks against local PBIX fixtures and actual Desktop captures.
// Usage: node app/scripts/verify-desktop-controls.mjs <source folder> <desktop folder> <out>
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {chromium} from 'playwright-core'
import {preview} from 'vite'
import {ready,light,inspectLight} from './verify-visible.mjs'

const [src,refs,out]=process.argv.slice(2)
assert.ok(src&&refs&&out)
fs.mkdirSync(out,{recursive:true})
const root=path.resolve(import.meta.dirname,'..')
const server=await preview({root,build:{outDir:process.env.PBIX_DIST||'dist'},preview:{host:'127.0.0.1',port:0,open:false}})
const origin='http://127.0.0.1:'+server.httpServer.address().port
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,ignoreDefaultArgs:['--hide-scrollbars']})
const errors=[],results=[]
async function create(offline){
  const p=await browser.newPage({viewport:{width:1640,height:1100},offline})
  p.setDefaultTimeout(12000)
  p.on('pageerror',err=>errors.push(err.message))
  await p.route(/^https?:/,route=>{
    if(!offline&&route.request().url().startsWith(origin+'/'))return route.continue()
    errors.push('External resource');return route.abort()
  })
  return p
}
const reference=(name,i)=>JSON.parse(fs.readFileSync(path.join(refs,name,i+'.json'),'utf8'))
async function visit(p,i) {
  await p.locator('.pv-page:not(.pv-more)').nth(i).evaluate(b=>b.click())
  await ready(p)
  await p.waitForTimeout(300)
}
const normalize=t=>t.replace(/[\s\u200b]/g,'')
async function verify(name,i,fn){
  const app=await create(false), offline=await create(true)
  const input=path.resolve(src,name+'.pbix')
  const result={name,i}
  try{
    const info=reference(name,i)
    assert.equal(info.sha256,createHash('sha256').update(fs.readFileSync(input)).digest('hex'))
    await app.goto(origin+'/?offline=1')
    await app.locator('input[accept]').setInputFiles(input)
    await ready(app)
    await visit(app,i)
    const html=path.resolve(out,name+'-'+i+'.html')
    await light(app,html)
    await inspectLight(offline,html)
    const fields=async p=>{
      const got=[]
      for(const v of info.visuals.filter(b=>['card','kpi','cardVisual','multiRowCard','gauge','shapeMap'].includes(b.type))){
        const box=p.locator('.pv-stage [data-vid='+JSON.stringify(v.id)+']')
        const values=await box.locator('.pv-value,.pv-big').allTextContents()
        const numbers=values.map(x=>normalize(x).replace(/[✓!]/g,'')).filter(x=>/\d/.test(x))
        const check=numbers.map(value=>normalize(v.text).includes(value))
        let shapes
        if(v.type==='shapeMap'){
          const paths=box.locator('svg.pv-shape-map path')
          await paths.first().waitFor({state:'attached'})
          const left=v.children.filter(c=>c.tag==='path'&&c.d&&!c.cls.includes('legend'))
          const right=await paths.evaluateAll(items=>items.map(item=>getComputedStyle(item).fill))
          assert.equal(right.length,left.length,'Embedded map shape count')
          assert.ok(right.length>0)
          const colors=left.map(c=>info.styles[c.style].fill)
          shapes={desktop:colors.length,actual:right.length,sameColor:right.filter((x,k)=>x===colors[k]).length}
        }
        got.push({id:v.id,type:v.type,numbers,check,shapes})
      }
      return got
    }
    const [a,h]=await Promise.all([fields(app),fields(offline)])
    assert.deepEqual(h,a)
    result.fields=a
    for(const p of [app,offline])await fn(p,info)
    console.log('OK',name,i,a.length)
  }catch(e){
    errors.push([name,i,e.message.slice(0,550)])
    console.error(name,i,e.message.slice(0,550))
  }finally{
    results.push(result)
    await app.close();await offline.close()
    fs.writeFileSync(path.join(out,'report.json'),JSON.stringify({errors,results},null,2))
  }
}
const fixed=async()=>{}
try{
 await verify('AdventureWorks Sales',0,async p=>{
   const year=p.locator('.pv-slice-branch').filter({hasText:'FY2019'})
   await year.locator('button').click()
   const month=p.locator('.pv-slice-children:visible input').first()
   await month.check()
   await ready(p)
   assert.equal(await p.locator('.pv-slice-children:visible input:checked').count(),1)
   await p.locator('.pv-slicehead button').click()
   await ready(p)
   assert.equal(await p.locator('.pv-opt input:checked').count(),0)
 })
 await verify('amazon sales',1,async p=>{
   const bounds=p.locator('.pv-range-control input[type=number]')
   assert.equal(await bounds.count(),2)
   const first=p.locator('.pv-range-tracks input').first()
   await first.focus();await first.press('ArrowRight')
   await ready(p)
   assert.ok(Number(await bounds.first().inputValue())>0)
   await p.locator('.pv-clear-choices').click();await ready(p)
   assert.equal(await bounds.first().inputValue(),'0')
   assert.ok((await p.locator('.pv-value').allTextContents()).includes('4,1'))
 })
 await verify('amazon sales',3,async p=>{
   const gauge=p.locator('.pv-svg .pv-big')
   assert.equal(await gauge.textContent(),'9781,64%')
   assert.ok((await gauge.locator('..').textContent()).includes('10000,00%'))
 })
 await verify('Corporate Spend',1,async p=>{
   const items=await p.locator('.pv-card .pv-value').allTextContents()
   assert.deepEqual(items.sort(),['0,25%','3,65%','4,48%','6,78%'])
 })
 await verify('Power BI Visuals',10,async p=>{
   assert.equal(await p.locator('svg.pv-shape-map').count(),6)
   const map=p.locator('svg.pv-shape-map')
   const sizes=await map.evaluateAll(list=>list.map(e=>e.querySelectorAll('path').length))
   assert.ok(sizes.includes(8)&&sizes.includes(51))
 })
 await verify('Power BI Visuals',11,async p=>{
   assert.equal(await p.locator('.pv-modern-tile .pv-spark').count(),30)
   assert.equal(await p.locator('.pv-kpi').count(),2)
   assert.ok(normalize(await p.locator('.pv-kpi').last().textContent()).includes('102336'))
 })
 await verify('Power BI Visuals',12,async p=>{
   const factor=p.locator('.pv-kiitem').first()
   assert.ok((await factor.innerText()).includes('Government'))
   assert.ok((await factor.innerText()).includes('2,19'))
   await p.locator('.pv-ki-tabs button').last().click()
   assert.equal(await p.locator('.pv-ki-tabs button').last().getAttribute('aria-pressed'),'true')
   await p.locator('.pv-ki-tabs button').first().click()
   await p.locator('.pv-ki-question select').selectOption('down')
   await p.locator('.pv-ki-question select').selectOption('up')
   await p.locator('.pv-tree-more').first().click()
   await p.waitForFunction(()=>[...document.querySelectorAll('.pv-treebody')].some(x=>x.scrollTop>0))
 })
 await verify('Power BI Visuals',13,async p=>{
   assert.equal(await p.locator('.pv-button-slicer button').count(),5)
   assert.equal(await p.locator('.pv-button-slicer img').count(),5)
   await p.locator('.pv-button-slicer button').first().click()
   await ready(p)
   assert.equal(await p.locator('.pv-button-slicer [aria-pressed=true]').count(),1)
   await p.locator('.pv-clear-choices').click()
   await ready(p)
   const input=p.locator('.pv-searchbox input').filter({visible:true}).first()
   await input.fill('>10');await input.press('Enter');await ready(p)
   assert.ok(await p.locator('.pv-clear-choices').isVisible())
   await p.locator('.pv-clear-choices').click()
   await ready(p)
   assert.ok((await p.locator('.pv-period-label').innerText()).includes('02.12.2025'))
 })
 await verify('Power BI Visuals',15,async p=>{
   const deneb=p.frameLocator('iframe[title*="Deneb" i]')
   await deneb.locator('svg path').first().waitFor({state:'attached'})
   assert.ok(await deneb.locator('svg path').count()>20)
   assert.ok((await deneb.locator('body').innerText()).includes('Units by Month'))
   assert.equal(await p.locator('.pv-stage .pv-warn').count(),0)
 })
 await verify('Power BI Visuals',16,async p=>{
   assert.ok((await p.locator('.pv-stage').innerText()).includes('Government ($52,504,261)'))
 })
 await verify('Power BI Visuals',22,async p=>{
   const period=p.locator('.pv-period-label')
   assert.match(await period.innerText(),/01-авг-25.*31-дек-26/)
   await period.click()
   assert.ok(await p.locator('.pv-period-edit input[type=date]').first().isVisible())
 })
 await verify('Sales & Returns Sample v201912',2,async p=>{
   await p.locator('.pv-qnaout svg').waitFor()
   assert.ok(await p.locator('.pv-qnaout rect').count()>=9)
 })
 await verify('Sales & Returns Sample v201912',3,async p=>{
   const text=await p.locator('.pv-qnaout').textContent()
   for(const store of ['Contoso','Fama','Leo','Pomum'])assert.ok(text.includes(store),store)
 })
 await verify('Sales & Returns Sample v201912',4,async p=>{
   const control=p.locator('.pv-parameter')
   assert.equal(await control.getAttribute('aria-valuetext'),'25')
   const rect=await control.boundingBox(), headline=await p.locator('.pv-v:has(.pv-matrix) > .pv-title').boundingBox()
   assert.ok(rect && headline && rect.y+rect.height<=headline.y)
   await control.press('ArrowRight');await ready(p)
   assert.notEqual(await control.getAttribute('aria-valuetext'),'25')
 })
 await verify('Sales & Returns Sample v201912',5,async (p,info)=>{
   const canvas=p.locator('.pv-stage > .pv-canvas')
   assert.equal(await canvas.locator('.pv-page-image').evaluate(el=>getComputedStyle(el).backgroundSize),'100% 100%')
   const button=info.visuals.find(v=>v.type==='actionButton'&&v.text.trim()==='Go Back')
   const original=button.children.find(n=>n.cls==='tileSVG')
   const icon=button.children.find(n=>n.cls==='content icon')
   const local=canvas.locator('[data-vid="'+button.id+'"]')
   const outer=await local.boundingBox()
   const body=await local.locator('.pv-action-content:visible').boundingBox()
   const glyph=await local.locator('.pv-action-content:visible .pv-action-icon').boundingBox()
   const scale=outer.width/button.w
   assert.ok(Math.abs((body.y-outer.y)/scale-(original.y-button.y))<1)
   assert.ok(Math.abs(body.height/scale-original.h)<1)
   assert.ok(Math.abs(glyph.width/scale-icon.w)<1 && Math.abs(glyph.height/scale-icon.h)<1)
 })
 await verify('Life expectancy v202009',0,fixed)
 await verify('Life expectancy v202009',1,async p=>{
   const v=p.locator('.pv-v').filter({hasText:'Cholera Fatality Rate'}).filter({has:p.locator('.pv-kpi')})
   assert.match(await v.innerText(),/-4,17%/)
 })
 await verify('Supply Chain Sample',2,async p=>{
   const suggestions=p.locator('.pv-question-tiles button:visible')
   await suggestions.first().click()
   await p.locator('.pv-qnaout svg').first().waitFor({state:'attached'})
   await p.locator('.pv-qna').fill('')
   await p.locator('.pv-qna').press('Enter')
   assert.ok(await suggestions.first().isVisible())
 })
 for(const [name,i] of [['2020SU11 Blog Demo - November',1],['COVID-19 US Tracking Sample',0],['Regional Sales Sample',0],['COVID Bakeoff',2],['Store Sales',0],['Store Sales',2],['Revenue Opportunities',0]])await verify(name,i,fixed)
 assert.deepEqual(errors,[])
}finally{await browser.close();await server.close()}
