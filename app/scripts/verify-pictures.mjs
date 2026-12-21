// Exercise the original Sales & Returns model. All picture requests are
// intercepted locally, including broken responses and redirects.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'
import {preview} from 'vite'
import {ready} from './verify-visible.mjs'

assert.ok(process.argv[2],'Supply the Sales & Returns PBIX path')
const root=path.resolve(import.meta.dirname,'..')
const out=path.resolve(process.env.PBIX_QA_DIR||path.join(root,'test-output','picture-qa'))
fs.mkdirSync(out,{recursive:true})
const server=await preview({root,build:{outDir:process.env.PBIX_DIST || 'dist'},preview:{host:'127.0.0.1',port:0,open:false}})
const origin='http://127.0.0.1:'+server.httpServer.address().port
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true})
const mock=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
const requests=[], errors=[]
let reply='ok'
try{
  const p=await browser.newPage({viewport:{width:1550,height:1000}})
  p.setDefaultTimeout(12000)
  p.on('pageerror',e=>errors.push(e.message))
  await p.route(/^https?:/,async route=>{
    const request=route.request(),url=request.url()
    if(url.startsWith(origin+'/'))return route.continue()
    const host=new URL(url).host
    requests.push([host,request.resourceType()])
    if(!url.startsWith('https://imagizer.imageshack.com/'))return route.abort()
    const headers={'access-control-allow-origin':'*'}
    if(request.resourceType()==='fetch'){
      assert.ok(!request.headers().cookie&&!request.headers().authorization&&!request.headers().referer)
      if(reply==='slow')await new Promise(resolve=>setTimeout(resolve,1300))
      if(reply==='large')return route.fulfill({contentType:'image/png',body:Buffer.alloc(4200000),headers})
      if(reply==='svg')return route.fulfill({contentType:'image/svg+xml',headers,
        body:'<svg xmlns="http://www.w3.org/2000/svg" width="38" height="14"><rect width="38" height="14" fill="#256ea7"/></svg>'})
      if(reply==='redirect')return route.fulfill({status:302,headers:{...headers,location:'https://not-approved.invalid/image'}})
      if(reply==='bad')return route.fulfill({contentType:'text/html',body:'not an image',headers})
    }
    return route.fulfill({contentType:'image/png',body:mock,headers})
  })
  await p.goto(origin)
  await p.locator('input[accept]').setInputFiles(path.resolve(process.argv[2]))
  await ready(p)
  await p.locator('.pv-page:not(.pv-more)').nth(4).evaluate(e=>e.click())
  await ready(p)
  await p.locator('.pv-online button').first().waitFor()
  assert.deepEqual(requests,[])
  const dialog=p.locator('dialog.export-confirm')
  const prompt=p.locator('section.online-dialog')
  await p.locator('.export-light').click()
  assert.equal(await dialog.locator('input').count(),1)
  await dialog.locator('.button-secondary').click()
  await p.locator('.pv-online button').first().click()
  await prompt.locator('.button-secondary').click()
  assert.deepEqual(requests,[])
  await p.locator('.pv-online button').first().click()
  await prompt.locator('.button-primary').click()
  await ready(p)
  const save=async(mode,include)=>{
    reply=mode
    await p.locator('.export-light').click()
    await dialog.locator('input').nth(1).waitFor()
    assert.equal(await dialog.locator('input').nth(1).isChecked(),false)
    if(include)await dialog.locator('input').nth(1).check()
    const [dl]=await Promise.all([p.waitForEvent('download'),dialog.locator('.button-primary').click()])
    const f=path.join(out,mode+'.html')
    await dl.saveAs(f)
    return f
  }
  await save('off',false)
  assert.ok(!requests.some(x=>x[1]==='fetch'))
  const file=await save('ok',true)
  assert.ok(requests.some(x=>x[1]==='fetch'))
  const offline=await browser.newPage({offline:true,viewport:{width:1550,height:1000}})
  offline.on('pageerror',e=>errors.push(e.message))
  await offline.route(/^https?:/,route=>{errors.push('unexpected remote request');return route.abort()})
  await offline.goto(pathToFileURL(file).href)
  await ready(offline)
  await offline.waitForTimeout(600)
  const embedded=await offline.evaluate(()=>window.__PBIX_EXPORT__.images.length)
  assert.ok(embedded>0)
  assert.equal(await offline.locator('.pv-online').count(),0)
  const results=await Promise.all(offline.frames().map(frame=>frame.evaluate(()=>[...document.images].filter(img=>img.src.startsWith('data:image/png;base64,')&&img.naturalWidth===1).length)))
  assert.ok(results.some(n=>n>0),'The offline image must render, not just exist in the payload')
  const svgFile=await save('svg',true)
  await offline.goto(pathToFileURL(svgFile).href)
  await ready(offline)
  assert.ok(await offline.evaluate(()=>window.__PBIX_EXPORT__.images.every(([,data])=>data.startsWith('data:image/png;base64,'))))
  for(const mode of ['redirect','bad','large']){
    await save(mode,true)
    await p.locator('.notice').filter({hasText:'Часть внешних изображений'}).waitFor()
  }
  await p.locator('.pv-page:not(.pv-more)').nth(5).evaluate(e=>e.click())
  await ready(p)
  const more=await save('ok',true)
  await offline.goto(pathToFileURL(more).href)
  await ready(offline)
  assert.ok(await offline.evaluate(n=>window.__PBIX_EXPORT__.images.length>n,embedded))
  reply='slow'
  let downloads=0
  p.on('download',()=>downloads++)
  await p.locator('.export-light').click()
  await dialog.locator('input').nth(1).check()
  await dialog.locator('.button-primary').click()
  await p.locator('.pv-progress button').click()
  await p.waitForTimeout(1600)
  assert.equal(downloads,0)
  assert.ok(await p.locator('.export-light').isEnabled())
  assert.ok(requests.every(x=>x[0]==='imagizer.imageshack.com'))
  assert.deepEqual(errors,[])
  console.log('Explicit picture opt-in, cancellation, no default request, offline decoding, redirect and MIME handling OK',embedded)
}finally{await browser.close();await server.close()}
