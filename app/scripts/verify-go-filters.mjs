import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {zipSync, strToU8, strFromU8} from 'fflate'
import {open,capture,save} from './verify-go.mjs'
import {ready,light,inspectLight} from './verify-visible.mjs'

const out=path.resolve(import.meta.dirname,'../test-output')
const project=path.resolve(import.meta.dirname,'../../examples/Harbor Bakery')
function bakery(extra=false){
  const entries=fs.readdirSync(project,{recursive:true,withFileTypes:true}).filter(e=>e.isFile()).map(e=>{
    const file=path.join(e.parentPath,e.name)
    return [path.relative(project,file).replaceAll('\\','/'),fs.readFileSync(file)]
  })
  const files=Object.fromEntries(entries)
  if(extra){
    const name='Harbor Bakery.Report/report.json'
    const doc=JSON.parse(strFromU8(files[name]))
    const blocks=doc.sections[0].visualContainers
    const control=structuredClone(blocks[1])
    const c=JSON.parse(control.config)
    c.name='HIDE_CONTROL_KEY'
    control.x=c.layouts[0].position.x=550
    control.width=c.layouts[0].position.width=420
    const v=c.singleVisual
    v.prototypeQuery.From[0].Entity='Store'
    v.prototypeQuery.Select[0].Column.Property='Store'
    v.prototypeQuery.Select[0].Name=v.projections.Values[0].queryRef='Store.Store'
    control.config=JSON.stringify(c)
    blocks.push(control)
    const hidden=structuredClone(blocks[0])
    const config=JSON.parse(hidden.config)
    config.name='HIDE_VISUAL'
    config.singleVisual.display={mode:'hidden'}
    hidden.config=JSON.stringify(config).replaceAll('Harbor Bakery','HIDE_TEXT')
    blocks.push(hidden)
    doc.sections.push({...doc.sections[1],name:'HIDE_INTERNAL',displayName:'HIDE_PAGE',config:JSON.stringify({visibility:1})})
    files[name]=strToU8(JSON.stringify(doc))
    files['HIDE_RAW_FILE.txt']=strToU8('HIDE_PRIVATE_6439')
  }
  return {name:'HIDE_SOURCE.zip',mimeType:'application/zip',buffer:Buffer.from(zipSync(files))}
}

async function prepare(p,charts=false) {
  const d=p.locator('.go-preview')
  if(!charts && await d.locator('.go-prepare input').count()) await d.locator('.go-prepare input').uncheck()
  await d.locator('.go-run').click({timeout:5000})
  await d.locator('.go-states').waitFor({timeout:90000})
  assert.ok(await d.locator('.go-states option').count()>1)
}
const load=async(g,dest)=>{
  await g.goto(pathToFileURL(dest).href)
  await g.locator('article').first().waitFor()
  await g.evaluate(()=>document.fonts.ready)
}
const values=(p,go=false)=>p.locator(go?'.cards':'.pv-card .pv-value').allInnerTexts()
async function compare(p,g,key) {
  const actual=(await values(g,true)).join(' ')
  const expected=(await values(p)).filter(Boolean)
  assert.ok(expected.length)
  for(const text of expected) assert.ok(actual.includes(text),key+' missing '+text+' in '+actual)
  console.log(key,'matched',expected.join(' / '))
}

async function layout(p,g,data,key){
  const page=data.pages[0]
  const original=await p.locator('.pv-stage > .pv-canvas').evaluate(el=>{
    const root=el.getBoundingClientRect()
    return [...el.querySelectorAll(':scope > .pv-v')].map(e=>{
      const r=e.getBoundingClientRect()
      return [r.x-root.x,r.y-root.y,r.width,r.height]
    })
  })
  const actual=await g.locator('main').evaluate(el=>{
    const ratio=el.offsetWidth/el.getBoundingClientRect().width
    const root=el.getBoundingClientRect()
    return [...el.querySelectorAll('article')].map(e=>{
      const r=e.getBoundingClientRect()
      return [r.x-root.x,r.y-root.y,r.width,r.height].map(x=>x*ratio)
    })
  })
  assert.equal(actual.length,page.blocks.length)
  const delta=Math.max(...actual.map(box=>Math.min(...original.map(ref=>Math.max(...ref.map((n,i)=>Math.abs(n-box[i])))))))
  assert.ok(delta<1.5,'Unexpected position '+delta)
  console.log(key,actual.length,'of',original.length,'visuals, max delta',delta.toFixed(2))
  await p.locator('.pv-canvas').screenshot({path:path.join(out,key+'-source.png')})
  await g.locator('main').screenshot({path:path.join(out,key+'-result.png')})
}

export async function checkInteractions(p,create){
  const g=await create(true)
  const reference=await create(true)
  const dir=process.env.PBIX_COMPARE_DIR
  try{
    await p.setViewportSize({width:1440,height:1000})
    await g.setViewportSize({width:1440,height:1000})
    await reference.setViewportSize({width:1440,height:1000})
    for(const key of ['bakery','combined',...(dir?['revenue','regional','corporate']:[])]){
      const name={revenue:'Revenue Opportunities',regional:'Regional Sales Sample',corporate:'Corporate Spend'}[key]
      const file=name?path.join(dir,name+'.pbix'):bakery(key==='combined')
      await open(p,file)
      if(key==='regional'){await p.locator('.calendar-mode button').click();await ready(p)}
      const lightFile=path.join(out,key+'-reference-light.html')
      await light(p,lightFile)
      await inspectLight(reference,lightFile)
      await reference.locator('.pv-canvas').screenshot({path:path.join(out,key+'-light.png')})
      await capture(p)
      if(key!=='corporate') await prepare(p,key==='bakery')
      const result=await save(p,'interactive-'+key)
      const bytes=name?fs.readFileSync(file):file.buffer
      const html=fs.readFileSync(result.dest,'utf8')
      assert.ok(!html.includes(bytes.toString('base64').slice(0,90)))
      assert.doesNotMatch(result.payload,/\bStoreID\b|\bProductID\b|\[Revenue\]|DATATABLE|PowerQuery|Model\.bim|\bSUMX?\(/i)
      await load(g,result.dest)
      await layout(p,g,result.data,key)
      if(key==='corporate'){
        assert.doesNotMatch(result.payload,/Africa & Asia|Aus and NZ|Latin America|Canada|USA/)
        assert.ok(await g.locator('.slicer select').isDisabled())
        continue
      }
      await compare(reference,g,key)
      if(key==='bakery'||key==='combined'){
        await reference.getByRole('button',{name:'2025'}).click()
        await ready(reference)
        await g.getByRole('button',{name:'2025'}).click()
        await compare(reference,g,key+' 2025')
        assert.match(await g.locator('main').innerText(),/\$1\.38M/)
        assert.ok(await g.locator('tbody tr').count()>=3)
        if(key==='combined'){
          for(const label of ['Quayside','Hilltop']){
            await reference.getByRole('button',{name:label,exact:true}).click()
            await ready(reference)
            await g.locator('.slicer').getByRole('button',{name:label,exact:true}).click()
            await compare(reference,g,key+' '+label)
          }
        }else{
          await reference.locator('path').filter({hasText:/^Bread/}).first().dispatchEvent('click')
          await ready(reference)
          await g.locator('path').filter({hasText:'Bread'}).first().dispatchEvent('click')
          await compare(reference,g,'2025 + Bread')
        }
        await g.locator('.tools button').first().click()
        assert.match(await g.locator('main').innerText(),/\$2\.15M/)
      }
      if(key==='revenue'){
        for(const value of ['Abbas','Aqua','Vero']){
          await reference.locator('.pv-slicer select').selectOption({label:value})
          await ready(reference)
          await g.locator('.slicer select').selectOption({label:value})
          await compare(reference,g,value)
        }
        await p.locator('.pv-slicer select').selectOption({label:'Abbas'})
        await ready(p)
        await capture(p)
        await prepare(p,true)
        const locked=await save(p,'locked')
        assert.ok(locked.data.pages[0].variants.length>0)
        assert.match(locked.payload,/Abbas/)
        assert.doesNotMatch(locked.payload,/Aqua|Vero|Basium|1\.97bn/)
        await load(g,locked.dest)
        assert.ok(await g.locator('.slicer select').isDisabled())
        await g.locator('.tools button').first().click()
        await compare(p,g,'locked')
      }
      if(key==='regional'){
        for(const i of [0,5,10,8]){
          for(const q of [reference,g]) await q.locator('input[type=range]:not(.pv-zoom)').first().evaluate((el,v)=>{
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,String(v))
            el.dispatchEvent(new Event('input',{bubbles:true}))
            el.dispatchEvent(new Event('change',{bubbles:true}))
          },i)
          await ready(reference)
          await compare(reference,g,'slider '+i)
        }
      }
    }
  }finally{await g.close();await reference.close()}
}
