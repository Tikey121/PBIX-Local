import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import ExcelJS from 'exceljs'
import {zipSync, strToU8, unzipSync, strFromU8} from 'fflate'

const out = path.resolve(import.meta.dirname,'..','test-output')
const samples = path.resolve(process.env.PBIX_SAMPLES || path.join(out,'..','..','samples'))

export function fixture(count=86, description='') {
  const raw = Array.from({length:count},(_,i)=>['Entry '+String(i+1).padStart(String(count).length+1,'0')+(i===count-1 ? description : ''),(10+i+0.372619).toFixed(6),'Keep','HIDE_COL_'+i])
  raw.push(['HIDE_ROW__SECRET', '33331.56789','Excluded','HIDE_CELL_PRIVATE'])
  const table='HIDE_MODEL_NAME'
  const column=(name,dataType)=>({name,dataType,type:'calculatedTableColumn',sourceColumn:'['+name+']'})
  const formula = 'DATATABLE("Partner", STRING, "HIDE_AMOUNT", DOUBLE, "HIDE_SELECTOR", STRING, "HIDE_COL", STRING, {'+raw.map(r=>'{'+r.map((v,k)=>k===1?v:JSON.stringify(v)).join(',')+'}').join(',')+'})'
  const model={model:{tables:[{name:table,columns:[column('Partner','string'),column('HIDE_AMOUNT','double'),column('HIDE_SELECTOR','string'),column('HIDE_COL','string')],partitions:[{source:{type:'calculated',expression:formula}}],measures:[{name:'Display',expression:"SUM('"+table+"'[HIDE_AMOUNT])",formatString:'0'}]}]}}
  const point={SourceRef:{Source:'s'}}
  const col=Property=>({Column:{Expression:point,Property}})
  const from={Name:'s',Entity:table,Type:0}
  const select=[{...col('Partner'),Name:'group'},{Measure:{Expression:point,Property:'Display'},Name:'metric'},{...col('HIDE_COL'),Name:'private'}]
  function vis(name,refs,hidden,x,y,width,height){
   return {x,y,width,height,config:JSON.stringify({name,singleVisual:{visualType:'tableEx',display:hidden?{mode:'hidden'}:undefined,projections:{Values:refs.map(queryRef=>({queryRef}))},prototypeQuery:{From:[from],Select:select},vcObjects:{title:[{properties:{text:{expr:{Literal:{Value:"'"+name+"'"}}},show:{expr:{Literal:{Value:"true"}}}}}]}}})}
  }
  const filters=[{expression:col('HIDE_SELECTOR'),filter:{Version:2,From:[from],Where:[{Condition:{In:{Expressions:[col('HIDE_SELECTOR')],Values:[[{Literal:{Value:"'Keep'"}}]]}}}]},type:'Categorical'}]
  const layout={filters:JSON.stringify(filters),sections:[
  {name:'Page01',displayName:'Public',width:1280,height:720,visualContainers:[vis('Visible totals',['group','metric'],false,20,20,750,230),vis('HIDE_VISUAL',['private'],true,800,100,300,300)]},
  {name:'Page02',displayName:'HIDE_PAGE',config:JSON.stringify({visibility:1}),width:1280,height:720,visualContainers:[vis('HIDE_PAGE_VISUAL',['private'],false,300,120,650,350)]}]}
  const z=zipSync({'Test.Report/report.json':strToU8(JSON.stringify(layout)),'Test.SemanticModel/model.bim':strToU8(JSON.stringify(model))})
  return { name:'HIDE_SOURCE_NAME.zip', mimeType:'application/zip', buffer: Buffer.from(z) }
}

export async function ready(page) {
  await page.locator('.pv-stage > .pv-canvas').waitFor({timeout:45000})
  await page.evaluate(()=>document.fonts.ready)
  await page.waitForTimeout(250)
  await page.waitForFunction(()=>!document.querySelector('.pv-wait,.pv-matrix[aria-busy=true]'),null,{timeout:45000})
}

async function download(page, button, file) {
  const [dl] = await Promise.all([page.waitForEvent('download',{timeout:45000}),button.click()])
  await dl.saveAs(file)
  return dl.suggestedFilename()
}

export async function light(page, dest, check = true) {
  const trigger = page.locator('.export-light')
  await trigger.click()
  const dialog = page.locator('dialog.export-confirm')
  assert.match(await dialog.innerText(),/полный исходный файл|complete source file/)
  await dialog.locator('input[type=checkbox]').setChecked(check)
  const name = await download(page,dialog.locator('.button-primary'),dest)
  assert.ok(name.endsWith('-light.html'))
}

export async function inspectLight(page, dest) {
  await page.goto(pathToFileURL(dest).href)
  await ready(page)
  assert.equal(await page.locator('.pv-tabs,[role=tablist],[role=tab],.pv-try,.pv-side').count(),0)
  assert.ok(await page.locator('.screen-excel').isVisible())
}

export async function screenFile(page, dest, select) {
  await ready(page)
  await page.locator('.screen-excel').click()
  const preview = page.locator('dialog[aria-labelledby=screen-title]')
  await preview.waitFor()
  const blocks = preview.locator('.screen-card')
  assert.ok(await blocks.count(), (await preview.innerText()).slice(0,300))
  if (select) await select(blocks)
  const selected = await blocks.evaluateAll(items => items.filter(el => el.querySelector('input').checked).map(el=>({
    title: el.querySelector('strong').textContent,
    rows: Array.from(el.querySelectorAll('tr'),tr=>Array.from(tr.cells,c=>c.textContent)),
  })))
  const name = await download(page, preview.locator('.screen-save'), dest)
  assert.equal(name,'dashboard-visible.xlsx')
  const bytes = fs.readFileSync(dest)
  const contents = unzipSync(bytes)
  const xml = Object.values(contents).map(x=>strFromU8(x)).join('')
  assert.doesNotMatch(xml,/HIDE_|\.372619|33331|<f[ >]|<hyperlink|<external|state="(hidden|veryHidden)"|\.pbix|\.pbit|\.pbip|<definedNames/i)
  assert.ok(Object.keys(contents).every(k=>/^((\[Content_Types\]\.xml)|_rels\/\.rels|xl\/(workbook\.xml|styles\.xml|_rels\/workbook\.xml\.rels|worksheets\/sheet\d+\.xml))$/.test(k)))
  const ru = (await page.locator('html').getAttribute('lang'))?.startsWith('ru')
  const book = new ExcelJS.Workbook()
  await book.xlsx.load(bytes)
  assert.equal(book.worksheets.length,selected.length)
  book.worksheets.forEach((sheet,k)=>{
    assert.equal(sheet.name,'View '+(k+1))
    assert.equal(sheet.state,'visible')
    const data=selected[k]
    const offset = sheet.rowCount-data.rows.length
    assert.ok(offset===0||offset===1)
    if (offset) assert.equal(sheet.getCell('A1').value,data.title)
    data.rows.forEach((row,i)=>row.forEach((text,j)=>{
      const value=sheet.getCell(i+1+offset,j+1).value
      if(typeof value==='number') {
        const numeric = text.replace(/[$£€¥₹%]/g,'')
        const normalized = ru ? numeric.replace(/\s/g,'').replace(',','.') : numeric.replace(/,/g,'')
        assert.equal(value,Number(normalized+(text.endsWith('%')?'e-2':'')))
      } else assert.equal(value??'',text)
    }))
  })
  return { xml, book }
}

export async function verifyPrivacy(page, prefix) {
  const input=page.locator('input[accept]')
  if(await page.locator('.close-button').count()) await page.locator('.close-button').click()
  await input.setInputFiles(fixture())
  await ready(page)
  const table=page.locator('.pv-table')
  assert.equal(await table.locator('tbody tr').count(),86)
  await page.locator('.screen-excel').click()
  const dialog=page.locator('dialog[aria-labelledby=screen-title]')
  await dialog.locator('input[type=checkbox]').uncheck()
  assert.ok(await dialog.locator('.screen-save').isDisabled())
  await dialog.locator('.screen-close').click()
  const first=await screenFile(page,path.join(out,prefix+'-only-first.xlsx'))
  assert.match(first.xml,/Entry 001/)
  assert.doesNotMatch(first.xml,/Entry 086/)
  assert.equal(first.book.worksheets[0].getCell('B3').value,10)
  await page.locator('.pv-scroll').first().evaluate(el=>{el.scrollTop=el.scrollHeight})
  const last=await screenFile(page,path.join(out,prefix+'-only-last.xlsx'))
  assert.doesNotMatch(last.xml,/Entry 001/)
  assert.match(last.xml,/Entry 086/)
  // A partially obscured cell and a hidden column cannot contribute text.
  await table.locator('tbody tr').last().locator('td').first().evaluate(el=>{el.style.visibility='hidden'})
  const hidden=await screenFile(page,path.join(out,prefix+'-only-hidden.xlsx'))
  assert.doesNotMatch(hidden.xml,/Entry 086/)
  await page.getByRole('tab',{name:'Данные',exact:true}).click()
  assert.equal(await page.locator('.screen-excel').count(),0)
  await page.locator('.close-button').click()
  console.log(prefix, 'scroll, selection, hidden cells, technical fields, display precision OK')
}

async function visualFile(page, selector, file) {
  const button=page.locator(selector).first()
  await button.focus()
  await button.hover()
  const bounds=await button.evaluate(el=>{
    const scroll=el.closest('.pv-inner').querySelector('.pv-scroll')
    const check=()=>{
      const rect=el.getBoundingClientRect()
      const heading=scroll.querySelector('thead th').getBoundingClientRect()
      const viewport=scroll.getBoundingClientRect()
      const cell=el.closest('th')
      const besideText=cell && [...cell.childNodes].filter(n=>n.nodeType===3).every(n=>{
        const range=document.createRange()
        range.selectNodeContents(n)
        return range.getBoundingClientRect().right<=rect.left
      })
      const separate=(rect.bottom<=viewport.top+0.5 && rect.bottom<=heading.top+0.5) || rect.left>=viewport.right-0.5 || besideText
      return separate && el.contains(document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2))
    }
    const top=scroll.scrollTop
    const ok=check()
    scroll.scrollTop=scroll.scrollHeight
    const after=check()
    scroll.scrollTop=top
    return ok && after
  })
  assert.ok(bounds,file+' Excel action should be accessible outside the header')
  const name=await download(page,button,file)
  assert.match(name,/\.xlsx$/i)
  const bytes=fs.readFileSync(file)
  const book=new ExcelJS.Workbook()
  await book.xlsx.load(bytes)
  const parts=unzipSync(bytes)
  const xml=strFromU8(parts['xl/worksheets/sheet1.xml'])
  assert.doesNotMatch(xml,/<f[ >]|<hyperlink/)
  assert.ok(book.worksheets[0].rowCount>1)
  return {book,xml,styles:strFromU8(parts['xl/styles.xml'])}
}

async function verifyLongTable(page,create) {
  const description=' =1+2 <описание & отзыв> 🍞 風'.repeat(220)
  const count=2500
  if(await page.locator('.close-button').count()) await page.locator('.close-button').click()
  await page.locator('input[accept]').setInputFiles(fixture(count,description))
  await ready(page)
  assert.equal(await page.locator('.pv-table tbody tr').count(),500)
  const dest=path.join(out,'long-text-light.html')
  await light(page,dest)
  const test=await create(true)
  try {
    await inspectLight(test,dest)
    await test.setViewportSize({width:320,height:800})
    await ready(test)
    const saved=await visualFile(test,'.pv-xlsx',path.join(out,'long-text-light.xlsx'))
    const original=await visualFile(page,'.pv-xlsx',path.join(out,'long-text-app.xlsx'))
    assert.equal(saved.xml,original.xml)
    assert.equal(saved.styles,original.styles)
    assert.doesNotMatch(saved.xml,/HIDE_ROW__SECRET/)
    const sheet=saved.book.worksheets[0]
    assert.equal(sheet.rowCount,count+1)
    assert.equal(sheet.getColumn(1).width,140)
    assert.equal(sheet.getRow(count+1).height,409)
    assert.equal(sheet.getCell(count+1,1).alignment.wrapText,true)
    for(let i=0;i<count;i++){
      assert.equal(sheet.getCell(i+2,1).value,'Entry '+String(i+1).padStart(5,'0')+(i===count-1 ? description : ''))
      assert.equal(sheet.getCell(i+2,2).value,Number((10+i+0.372619).toFixed(6)))
    }
    console.log('Long filtered table: 2500 rows, late text, XML, styles and 320px controls OK')
  } finally {await test.close()}
}

export async function verifyLight(page, create) {
  await verifyLongTable(page,create)
  const input=page.locator('input[accept]')
  for (const sample of ['store-sales','supply-chain','adventure-works']) {
    if(await page.locator('.close-button').count()) await page.locator('.close-button').click()
    const file = path.join(samples,sample+'.pbix')
    await input.setInputFiles(file)
    await ready(page)
    assert.ok(await page.locator('.pv-tabs').isVisible())
    if(sample==='store-sales') {
      await page.locator('svg title').filter({hasText:/^Fashions Direct/}).first().locator('xpath=..').click()
      await page.locator('.pv-card').filter({hasText:'This Year Sales'}).getByText('$16 млн',{exact:true}).waitFor()
    }
    if(sample==='supply-chain'){
      await page.locator('g.pv-click:visible').filter({hasText:/^France\b/}).locator('circle').click()
      await page.locator('.pv-table tbody tr').first().filter({hasText:'France'}).waitFor()
    }
    const dest=path.join(out,sample+'-light.html')
    await light(page,dest)
    assert.ok(fs.readFileSync(dest,'utf8').includes(fs.readFileSync(file).toString('base64')))
    const test=await create(true)
    try {
      await inspectLight(test,dest)
      if (sample!=='store-sales') {
        const selector=sample==='supply-chain'?'.pv-xlsx':'.pv-matrix-export'
        const original=await visualFile(page,selector,path.join(out,sample+'-full-app.xlsx'))
        const saved=await visualFile(test,selector,path.join(out,sample+'-full-light.xlsx'))
        assert.equal(saved.xml,original.xml)
        assert.equal(saved.styles,original.styles)
        if (sample==='supply-chain') {
          assert.match(saved.xml,/France/)
          assert.doesNotMatch(saved.xml,/SouthAfrica|USA|Greater China/)
        }
      }
      for(const lang of ['EN','RU']) {
        await test.getByRole('button',{name:lang,exact:true}).click()
        await ready(test)
        assert.equal(await test.locator('[role=tab],.pv-tabs').count(),0)
      }
      if(sample==='store-sales') {
        await test.locator('.pv-card').filter({hasText:'This Year Sales'}).getByText('$16 млн',{exact:true}).waitFor()
        const report=await screenFile(test,path.join(out,sample+'-only.xlsx'),async blocks=>{
          const count=await blocks.count()
          assert.ok(count>1)
          for(let i=0;i<count;i++) if(!await blocks.nth(i).locator('td').filter({hasText:/^This Year Sales$/}).count()) await blocks.nth(i).locator('input').uncheck()
        })
        assert.match(report.xml,/\$16 млн/)
        assert.match(report.xml,/This Year Sales/)
        assert.doesNotMatch(report.xml,/15[ ,\u00a0]?658[ ,\u00a0]?108|22 млн|Lindseys/)
        await test.locator('.pv-reset button').first().click()
        await test.getByText('$22 млн',{exact:true}).waitFor()
        await test.locator('.pv-page:visible').nth(1).click()
        await ready(test)
      } else if(sample==='supply-chain'){
        const report=await screenFile(test,path.join(out,sample+'-only.xlsx'))
        assert.match(report.xml,/France/)
        assert.doesNotMatch(report.xml,/Risk\[Location\]|SouthAfrica|USA|Greater China/)
      } else {
        const branches=test.locator('.pv-matrix .pv-exp[aria-expanded=true]')
        assert.equal(await branches.count(),4)
        assert.equal(await test.getByText('Warehouse',{exact:true}).count(),4)
        for(let i=0;i<4;i++) await branches.first().click()
        const collapsed=await screenFile(test,path.join(out,sample+'-collapsed.xlsx'))
        assert.doesNotMatch(collapsed.xml,/Warehouse/)
        await test.locator('.pv-exp').first().click()
        await test.getByText('Warehouse',{exact:true}).first().waitFor()
        const matrix=await visualFile(test,'.pv-matrix-export',path.join(out,sample+'-expanded-full.xlsx'))
        assert.match(matrix.xml,/Warehouse/)
        const expanded=await screenFile(test,path.join(out,sample+'-expanded.xlsx'))
        assert.match(expanded.xml,/Warehouse/)
        assert.doesNotMatch(expanded.xml,/22417419\.6939/)
      }
      console.log(sample,'Light interactive, offline, visible workbook verified')
    } finally { await test.close() }
  }
}
