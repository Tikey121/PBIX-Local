// Compare the production viewer and the HTML file it actually downloads with
// local reference captures. Never publish the output, which contains full PBIX.
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {preview} from 'vite'
import {readPbix} from 'pbixview'
import {light,inspectLight,ready} from './verify-visible.mjs'

const root = path.resolve(import.meta.dirname,'..')
const [reference,output,...files]=process.argv.slice(2)
assert.ok(files.length, 'Supply reference directory, destination and PBIX files')
const hash=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const server=await preview({root,build:{outDir:process.env.PBIX_DIST || 'dist'},preview:{host:'127.0.0.1',port:0,open:false}})
const origin='http://127.0.0.1:'+server.httpServer.address().port
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless:true,ignoreDefaultArgs:['--hide-scrollbars']})
async function create(offline,errors) {
  const p=await browser.newPage({offline, viewport:{width:1640,height:1100}})
  p.on('pageerror',err=>errors.push(err.message))
  p.on('request',r=>{
    if(/^https?:/.test(r.url()) && (offline || !r.url().startsWith(origin+'/')))errors.push('Unapproved image or resource request')
  })
  await p.route(/^https?:/,r=>{
    if(!offline && r.request().url().startsWith(origin+'/'))return r.continue()
    errors.push('External request')
    return r.abort()
  })
  return p
}

async function capture(page, info, dest, i, mode) {
  await page.locator('.pv-page:not(.pv-more)').nth(i).evaluate(el=>el.click())
  const stage=page.locator('.pv-stage'), canvas=stage.locator(':scope > .pv-canvas')
  await canvas.waitFor()
  await page.mouse.move(2,2)
  await page.evaluate(()=>document.fonts.ready)
  const stageHeight=await stage.evaluate(el=>el.clientHeight)
  const reserve=info.drill || await stage.locator('.pv-clear-choices').count() ? 36 : 0
  const height=page.viewportSize().height-stageHeight+info.clip.height+18+reserve
  await page.setViewportSize({width:Math.max(1640,info.clip.width+150),height})
  await ready(page)
  // Some Desktop canvases fit the width and have a fractional height.
  // Reproduce that constraint in the viewport, without stretching a capture
  // or rounding the height before the viewer has fitted its visuals.
  const size = await canvas.boundingBox()
  if (size && Math.round(size.width) !== info.clip.width && Number.isInteger(info.width) && info.width >= 620) {
    const frame = page.viewportSize().width - await stage.evaluate(el => el.clientWidth)
    await page.setViewportSize({width:frame + info.clip.width + 16, height:height + 2})
    await ready(page)
  }
  await page.waitForTimeout(500)
  await page.waitForFunction(()=>!document.querySelector('.pv-stage .pv-wait, .pv-matrix[aria-busy=true], .pv-mapbox:empty'),null,{timeout:50000})
  await canvas.evaluate(async el=>Promise.all([...el.querySelectorAll('img')].map(img=>img.decode().catch(()=>{}))))
  if(await canvas.locator('iframe').count())await page.waitForTimeout(3000)
  const detail=await canvas.evaluate(el=>{
    const area=el.getBoundingClientRect()
    const rect=e=>{
      const b=e.getBoundingClientRect()
      return {x:b.x-area.x,y:b.y-area.y,w:b.width,h:b.height}
    }
    const visual=e=>{
      const strings=[],texts=[]
      const walker=document.createTreeWalker(e,NodeFilter.SHOW_TEXT)
      for(let t=walker.nextNode();t;t=walker.nextNode()){
        const parent=t.parentElement
        if(!t.textContent.trim()||parent.closest('svg title,script,style,[hidden],.pv-tabletools,.pv-focusbtn,.pv-flag,option'))continue
        const style=getComputedStyle(parent)
        if(style.visibility==='hidden'||style.display==='none')continue
        const r=new Range()
        r.selectNodeContents(t)
        const b=r.getBoundingClientRect(),br=e.getBoundingClientRect()
        if(!b.width||!b.height||b.bottom<br.top||b.top>br.bottom||b.left>br.right||b.right<br.left)continue
        strings.push(t.textContent.trim().slice(0,1000))
        texts.push({...rect(r),text:strings.at(-1),class:parent.getAttribute('class'),size:style.fontSize,color:style.color})
        if(texts.length>1800)break
      }
      return {id:e.dataset.vid,...rect(e),text:strings.join('\n'),texts,heading:e.querySelector(':scope > .pv-title')?.innerText, warning:[...e.querySelectorAll('.pv-warn,.pv-flag,.pv-inner > .pv-small')].map(w=>w.title||w.innerText)}
    }
    return {x:area.x,y:area.y,width:area.width,height:area.height,visuals:[...el.querySelectorAll(':scope > [data-vid]')].map(visual)}
  })
  const clip={x:Math.round(detail.x),y:Math.round(detail.y),width:Math.round(detail.width),height:Math.round(detail.height)}
  const image=path.join(dest,i+'-'+mode+'.png')
  await page.screenshot({path:image,clip,animations:'disabled'})
  const data={...detail,clip,pngSha256:hash(image),page:info.page,mode}
  fs.writeFileSync(path.join(dest,i+'-'+mode+'.json'),JSON.stringify(data))
  return data
}

async function compare(file){
  const name=path.basename(file,path.extname(file))
  const dest=path.resolve(output,name), errors=[]
  fs.mkdirSync(dest,{recursive:true})
  const digest=hash(file)
  const source=readPbix(new Uint8Array(fs.readFileSync(file)))
  const app=await create(false,errors), html=await create(true,errors)
  const results=[]
  try{
    await app.goto(origin+'/?offline=1')
    await app.locator('input[accept]').setInputFiles(path.resolve(file))
    await ready(app)
    const destHTML=path.join(dest,'light.html')
    await light(app,destHTML)
    await inspectLight(html,destHTML)
    for(const [i,page] of source.report.pages.entries()){
      if(page.hidden||page.kind==='tooltip')continue
      if(process.env.PBIX_PAGES&&!process.env.PBIX_PAGES.split(',').includes(String(i)))continue
      const ref=path.resolve(reference,name,String(i))
      const info=JSON.parse(fs.readFileSync(ref+'.json','utf8'))
      assert.equal(info.source,page.name)
      assert.equal(info.sha256,digest)
      assert.equal(info.pngSha256,hash(ref+'.png'))
      info.drill=page.kind==='drillthrough'
      const [a,h]=await Promise.all([capture(app,info,dest,i,'app'),capture(html,info,dest,i,'light')])
      const match=a.visuals.length===h.visuals.length&&a.visuals.every((v,k)=>v.id===h.visuals[k].id&&v.text===h.visuals[k].text)
      const size=[Math.abs(a.width-info.width), Math.abs(a.height-info.height),Math.abs(h.width-info.width),Math.abs(h.height-info.height)]
      const missed=info.visuals.filter(v=>!a.visuals.some(x=>v.id===x.id)).map(v=>v.id)
      const extra=a.visuals.filter(x=>!info.visuals.some(v=>v.id===x.id)).map(x=>x.id)
      const result={i,title:info.page,extra,desktop:info.visuals.length,app:a.visuals.length,light:h.visuals.length,missed,match,size}
      console.log(name,i,info.page,result.desktop,result.app,match,Math.max(...size).toFixed(2),missed.length)
      results.push(result)
    }
  }finally{
    fs.writeFileSync(path.join(dest,'results.json'),JSON.stringify({name,digest,errors,pages:results},null,2))
    await app.close()
    await html.close()
  }
  if(errors.length||results.some(r=>!r.match||Math.max(...r.size)>1.1||r.missed.length||r.extra.length)) {
    console.error('See results.json for',name,errors)
    process.exitCode=1
  }
}
try{
  for(const file of files)try{await compare(file)}catch(e){console.error(file,e);process.exitCode=1}
}finally{await browser.close();await server.close()}
