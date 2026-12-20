import {checkInteractions} from './verify-go-filters.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'
import {preview} from 'vite'
import {fixture,ready} from './verify-visible.mjs'
import {unzipSync,strFromU8} from 'fflate'

const root=path.resolve(import.meta.dirname,'..')
const out=path.join(root,'test-output')
const samples=process.env.PBIX_SAMPLES||path.resolve(root,'..','samples')
const forbidden=/HIDE_|\.372619|pbix-report-data|__PBIX_EXPORT__|DATATABLE\(|\.pbix\b|\.pbit\b|\.pbip\b|\.bim\b/i
const dlg=p=>p.locator('dialog.go-preview')
export async function open(p,file){
  if(await p.locator('.close-button').count()) await p.locator('.close-button').click()
  await p.locator('input[accept]').setInputFiles(file)
  await ready(p)
}
export async function capture(p){
  await p.locator('.export-go').click()
  await dlg(p).waitFor()
  assert.ok(await dlg(p).locator('.screen-card').count(),(await dlg(p).innerText()).slice(0,600))
}
export async function save(p,name){
  const [dl]=await Promise.all([p.waitForEvent('download',{timeout:12000}),dlg(p).locator('.go-save').click()])
  assert.equal(dl.suggestedFilename(),'dashboard-go.html')
  const dest=path.join(out,name+'-go.html')
  await dl.saveAs(dest)
  const html=fs.readFileSync(dest,'utf8')
  assert.doesNotMatch(html,forbidden)
  const payload=html.match(/id="go-data">([^<]+)<\/script>/)[1]
  const data=JSON.parse(payload)
  const template=fs.readFileSync(path.join(root,'dist-go','go.html'),'utf8')
  assert.ok(html.replace(payload,'%%GO_DATA%%')===template,'Unexpected data outside the reviewed payload')
  assert.doesNotMatch(payload,/data:(?!image\/png;base64,)|blob:|UEsDB[A-Za-z0-9+/]{28}|<iframe|<script|\.pbix|\.bim|\.pbip/i)
  for(const page of data.pages) {
    for(const variant of page.variants||[]) {
      for(const [i] of variant.keys) assert.ok(page.blocks[i]?.control)
      if(variant.click) assert.ok(page.blocks[variant.click[0]]?.plot)
      for(const [i] of variant.changes) assert.ok(page.blocks[i])
    }
  }
  console.log(name,'Go',html.length,data.pages.map(v=>v.blocks.map(b=>b.kind+' '+b.rows.length)))
  return {dest,payload,data}
}
export async function goPrivacy(p,mode){
  await open(p,fixture())
  await capture(p)
  const box=dlg(p).locator('input[type=checkbox]')
  await box.uncheck()
  assert.ok(await dlg(p).locator('.go-save').isDisabled())
  await box.check()
  await dlg(p).locator('.go-name input').fill('</script><img src=x onerror=alert(1)>')
  const result=await save(p,mode+'-private')
  assert.match(result.payload,/Entry 001/)
  assert.doesNotMatch(result.payload,/Entry 086|33331|<img/)
  await p.locator('.close-button').click()
  return result.dest
}
export async function goChecks(p,create){
  const g=await create(true)
  const load=async dest=>{
    await g.goto(pathToFileURL(dest).href)
    await g.locator('article').first().waitFor({timeout:5000})
    assert.equal(await g.locator('img,iframe').count(),0)
  }
  try{
    await load(await goPrivacy(p,'browser'))
    await g.locator('thead button').first().click()
    await g.locator('thead button').first().click()
    assert.doesNotMatch(await g.locator('tbody tr').first().innerText(),/Entry 001/)
    await g.locator('input').fill('Entry 001')
    assert.equal(await g.locator('tbody tr').count(),1)
    const [dl]=await Promise.all([g.waitForEvent('download'),g.getByText('↓ Excel').click()])
    const xml=Object.values(unzipSync(fs.readFileSync(await dl.path()))).map(b=>strFromU8(b)).join('')
    assert.match(xml,/Entry 001/)
    assert.doesNotMatch(xml,/Entry 002|HIDE_|\.372619|<f[ >]/)
    await g.locator('input').fill('')
    await g.locator('td .category').first().click()
    assert.equal(await g.locator('tbody tr').count(),1)
    for(const name of ['store-sales','supply-chain','adventure-works',...(process.env.PBIX_COMPARE_DIR?['Corporate Spend']:[])]){
      const file=path.join(name==='Corporate Spend'?process.env.PBIX_COMPARE_DIR:samples,name+'.pbix')
      await open(p,file)
      if(name==='supply-chain'){
        await p.locator('.pv-click:visible').first().click({force:true})
        await p.locator('.pv-table tbody tr').first().filter({hasText:'France'}).waitFor()
      }
      if(name==='adventure-works'){
        await p.locator('.pv-exp').first().click()
        await p.getByText('Warehouse',{exact:true}).waitFor()
      }
      await ready(p)
      await capture(p)
      if(name==='store-sales') {
        await dlg(p).locator('.screen-card').filter({hasText:/This Year Sales (by|по) Chain/}).locator('.go-calc').click({timeout:5000})
        await dlg(p).locator('.go-slice').filter({hasText:'Fashions Direct'}).waitFor({timeout:6000})
        await dlg(p).locator('.go-slice').filter({hasText:'Lindseys'}).locator('button').click()
        await p.screenshot({path:path.join(out,'go-preview.png')})
      }
      const result=await save(p,name)
      assert.ok(!result.payload.includes(fs.readFileSync(file).toString('base64').slice(0,100)))
      await load(result.dest)
      await g.screenshot({path:path.join(out,name+'-go.png')})
      if(name==='store-sales'){
        assert.match(result.payload,/\$22\.1M/)
        assert.ok(await g.locator('svg').count())
        assert.deepEqual(result.data.pages[0].blocks.flatMap(b=>b.slices||[]).map(s=>s.label),['Fashions Direct'])
        await g.locator('path').filter({hasText:'Fashions Direct'}).first().click({timeout:5000})
        assert.match(await g.locator('.cards').innerText(),/\$15\.7M/)
        await g.getByText('EN',{exact:true}).click()
        await g.getByText('Reset',{exact:true}).click()
        await capture(p)
        await dlg(p).locator('.screen-card').filter({hasText:/This Year Sales (by|по) Chain/}).locator('input').uncheck()
        const reduced=await save(p,'unchecked')
        assert.doesNotMatch(reduced.payload,/Fashions Direct|Lindseys/)
        await p.locator('svg title').filter({hasText:/^Fashions Direct/}).first().locator('xpath=..').click()
        await p.getByText('$15.7M',{exact:true}).waitFor()
        await ready(p)
        await capture(p)
        const filtered=await save(p,'filtered')
        assert.match(filtered.payload,/\$15\.7M/)
        assert.doesNotMatch(filtered.payload,/Lindseys|22\.1M|15,658,108|15658108/)
        await capture(p)
        await dlg(p).locator('.go-add').click()
        await p.locator('.pv-page:visible').nth(1).click()
        await ready(p)
        await capture(p)
        const two=await save(p,'views')
        await load(two.dest)
        assert.equal(await g.locator('nav button').count(),2)
        await g.locator('nav button').last().click()
        assert.equal(await g.locator('nav button').last().getAttribute('aria-pressed'),'true')
      }else if(name==='supply-chain'){
        assert.match(result.payload,/France/)
        assert.doesNotMatch(result.payload,/SouthAfrica|Greater China|USA|Risk\[Location\]/)
      }else if(name==='adventure-works'){
        assert.match(result.payload,/Warehouse/)
        assert.doesNotMatch(result.payload,/22417419\.6939/)
        await g.locator('button[aria-expanded=true]').first().click()
        assert.doesNotMatch(await g.locator('main').innerText(),/Warehouse/)
        await g.locator('button[aria-expanded=false]').first().click()
        assert.match(await g.locator('main').innerText(),/Warehouse/)
      }
    }
    for(const width of [320,375,768,1024,1280]){
      for(const target of [p,g]){
        await target.setViewportSize({width,height:800})
        await target.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
        assert.ok(await target.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),width+'px overflow')
      }
    }
    await p.setViewportSize({width:1440,height:920})
    console.log('HTML Go offline, filters, privacy, matrix, views, Excel OK')
  }finally{await g.close()}
}

if(process.argv[1]===import.meta.filename){
  const server=await preview({root,build:{outDir:'dist-all-exports'},preview:{host:'127.0.0.1',port:0,open:false}})
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true})
  try{
    const errors=[]
    const create=async offline=>{
      const p=await browser.newPage({offline,viewport:{width:1440,height:920}})
      p.on('pageerror',e=>errors.push(e.message))
      p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
      if(offline)p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
      return p
    }
    const page=await create(false)
    await page.route('**/favicon.ico',r=>r.fulfill({status:204}))
    await page.goto('http://127.0.0.1:'+server.httpServer.address().port)
    await goChecks(page,create)
    await checkInteractions(page,create)
    assert.deepEqual(errors,[])
  }finally{await browser.close();await server.close()}
}
