import { previewCardValues, type ScreenBlock } from 'pbixview'
import {appearance, readControl, color, type Appearance, type Control} from './goLayout'
import { snapshotVisual, textShown, visibility } from './visibleData'

export type Mark = {
  tag: 'rect'|'line'|'circle'|'path'|'text'
  attrs: Record<string,string|number>
  text?: string
  label?: string
}
export type Plot = { width:number; height:number; marks:Mark[]; crop?:number[] }
export type GoBlock = ScreenBlock & {
  kind:'plot'|'table'|'matrix'|'card'|'control'|'decor'
  look?:Appearance
  control?:Control
  plot?:Plot
  slices?:{dim:number; label:string; values:string[]}[]
  dims:number[]
  depths?:number[]
  rect:number[]
  background?:string
}
export type Variant = {keys:number[][]; click?:[number,string]; changes:[number,GoBlock|null][]}
export type GoPage = {name:string; blocks:GoBlock[]; ratio:number; width?:number; background?:string; panels?:number[][]; variants?:Variant[]}
export type GoData = { pages:GoPage[]; language:'ru'|'en' }

// The source elements stay local to this review. No references to them
// (or to the query used for a slice) can enter the JSON.
export const sourceColumns=new WeakMap<GoBlock,number[]>()
export const sources=new WeakMap<GoBlock,HTMLElement>()
const targets=new WeakMap<GoBlock,Element>()
const choices=new WeakMap<GoBlock,Map<string,number>>()
export function canSlice(b:GoBlock) {return choices.has(b)}
export function canUpdate(b:GoBlock) {return targets.has(b) && b.kind==='card'}
export async function calculateSlices(chart:GoBlock,blocks:GoBlock[]) {
  const source=targets.get(chart)!
  const dim=chart.dims[0]
  let count=0
  const updated=await Promise.all(blocks.map(async b=>{
    if(!canUpdate(b)) return b
    const slices=(b.slices||[]).filter(s=>s.dim!==dim)
    for(const [label,i] of choices.get(chart)!) {
      const values=await previewCardValues(source,i,targets.get(b)!)
      if(values?.length===b.rows.length) {
        slices.push({dim,label,values})
        count++
      }
    }
    const next={...b,slices}
    targets.set(next,targets.get(b)!)
    sources.set(next,sources.get(b)!)
    return next
  }))
  if(!count) throw Error('No supported measures')
  return updated
}

function paint(s:string) {
  return /^(none|rgba?\([\d., ]+\))$/.test(s) ? s : undefined
}

// Build a fresh drawing from painted primitives only. Never copy DOM, tooltips,
// URLs, style strings, arbitrary attributes, or full precision coordinates.
function drawing(svg:SVGSVGElement, visible:ReturnType<typeof visibility>):Plot|undefined {
  const bounds=visible(svg), area=svg.getBoundingClientRect()
  if (!bounds || !area.width || !area.height || area.left<bounds.left-1 || area.right>bounds.right+1) return
  // Tall charts scroll inside the visual. Keep only completely visible marks,
  // and never serialize offscreen points from a path crossing the viewport.
  let top=Math.max(area.top,bounds.top)
  const bottom=Math.min(area.bottom,bounds.bottom)
  const box=svg.closest('.pv-v')
  for(let next=box?.nextElementSibling;next;next=next.nextElementSibling) {
    const r=next.getBoundingClientRect()
    if(r.left>=area.right-1 || r.right<=area.left+1 || r.top>=bottom-1 || r.bottom<=top+1 || !visible(next)) continue
    if(r.top>top+1) return
    top=r.bottom
  }
  const {width,height}=svg.viewBox.baseVal
  if (bottom<=top || !width || !height || svg.querySelector('image,foreignObject,use,defs,mask,clipPath,.pv-off')) return
  const clipped=top>area.top+1 || bottom<area.bottom-1
  const matrix=svg.getScreenCTM()
  if (clipped && (!matrix || matrix.b || matrix.c || matrix.d<=0)) return
  const dy=clipped?(top-matrix!.f)/matrix!.d:0
  const inside=(r:DOMRect)=>!clipped || (r.top>=top-.1 && r.bottom<=bottom+.1)
  const categories=new Map<string,string>()
  for (const el of svg.querySelectorAll<SVGTextElement>('text[data-category-index]')) {
    const label=textShown(el,visible)
    if (label && inside(el.getBoundingClientRect())) categories.set(el.dataset.categoryIndex!,label)
  }
  const marks:Mark[]=[]
  for (const el of svg.querySelectorAll<SVGGraphicsElement>('rect,line,circle,path,text')) {
    if (!visible(el) || el.closest('defs,mask,clipPath')) continue
    const style=getComputedStyle(el)
    const tag=el.localName as Mark['tag']
    const text=tag==='text' ? textShown(el,visible) : undefined
    if (tag==='text' && !text) continue
    const rect=el.getBoundingClientRect()
    if (!inside(rect) || (clipped && tag==='path') || rect.right<area.left || rect.left>area.right || rect.bottom<area.top || rect.top>area.bottom) continue
    const attrs:Mark['attrs']={}
    const fill=paint(style.fill), stroke=paint(style.stroke)
    if (!fill || !stroke || ((tag==='line'||fill==='none'||Number(style.fillOpacity)===0) &&
        (stroke==='none'||Number(style.strokeOpacity)===0||!parseFloat(style.strokeWidth)))) continue
    attrs.fill=fill
    attrs.stroke=stroke
    attrs.strokeWidth=Math.round(parseFloat(style.strokeWidth)*10)/10
    attrs.strokeOpacity=Number(style.strokeOpacity)
    if(/^[0-9.px, ]+$/.test(style.strokeDasharray)) attrs.strokeDasharray=style.strokeDasharray
    attrs.opacity=Number(style.opacity)
    attrs.fillOpacity=Number(style.fillOpacity)
    for(const key of ['x','y','x1','x2','y1','y2','cx','cy','r','width','height']) {
      if(el.hasAttribute(key)) attrs[key]=Math.round(Number(el.getAttribute(key))-(['y','cy','y1','y2'].includes(key)?dy:0))
    }
    if(tag==='path') {
      const d=el.getAttribute('d')||''
      if(!/^[MmLlAaZzQqCc0-9eE., +-]+$/.test(d)) continue
      attrs.d=d.replace(/-?\d*\.?\d+(?:[eE][+-]?\d+)?/g,n=>String(Math.round(Number(n))))
    }
    if(text) {
      attrs.fontSize=Math.round(parseFloat(style.fontSize))
      attrs.textAnchor=style.textAnchor
      attrs.paintOrder='stroke'
      if(el.getAttribute('transform')?.startsWith('rotate(-45 ')) attrs.transform='rotate(-45 '+attrs.x+' '+attrs.y+')'
    }
    const i=el.dataset.categoryIndex ?? el.dataset.labelIndex ?? el.closest<SVGGElement>('g.pv-click')?.dataset.i
    marks.push({tag,attrs,text,label:i===undefined?undefined:categories.get(i)})
  }
  if(marks.some(m=>m.tag!=='text')) return {
    width:Math.round(width),height:Math.round(clipped?(bottom-top)/matrix!.d:height),marks,
    ...(clipped?{crop:[Math.round(top-area.top),Math.round(bottom-top)]}:{})
  }
}

export function captureGo(root:HTMLElement, replay=false) {
  const canvas=root.querySelector<HTMLElement>('.pv-stage > .pv-canvas')
  const tab=root.querySelector<HTMLElement>('.pv-page[aria-current="true"]:not([hidden])')
  const focus=root.querySelector<HTMLElement>('.pv-focus')
  const page:GoPage={name:'',ratio:1,blocks:[]}
  let skipped=0
  if (!canvas || (!replay && !tab) || canvas.dataset.privatePage || root.querySelector('.pv-wait,[aria-busy=true],.pv-missed:not([hidden]),.pv-rolebar .pv-warn:not(:empty)'))
    return {page,skipped,busy:true}
  if (tab?.getClientRects().length) page.name=tab.textContent?.trim()||''
  const frame=(focus||canvas).getBoundingClientRect()
  if (!frame.width || !frame.height) return {page,skipped,busy:true}
  const visible=visibility()
  page.ratio=frame.width/frame.height
  page.width=frame.width
  page.background=color(getComputedStyle(focus||canvas).backgroundColor)
  const boxes=focus?[focus]:canvas.querySelectorAll<HTMLElement>(':scope > .pv-v')
  for (const box of boxes) {
    if(box.classList.contains('pv-placeholder')) continue
    const decor=box.classList.contains('pv-plain')
    const control=box.querySelector('.pv-slicer')?readControl(box,visible):undefined
    if ((box.querySelector('.pv-slicer') && !control) || box.querySelector('.pv-warn,iframe,.pv-qna,[data-mixed],.pv-off,th[title]') || !visible(box)) {
      skipped++
      continue
    }
    const meta={columns:[] as number[],depths:[] as number[]}
    const data=snapshotVisual(box,visible,meta)
    const svg=box.querySelector<SVGSVGElement>('.pv-inner > svg.pv-svg:not(.pv-back), .pv-mapbox > svg.pv-map')
    const plot=svg && drawing(svg,visible)
    const table=box.querySelector<HTMLTableElement>('table.pv-table')
    if(!control && !decor && !plot && (svg || !data)) { skipped++; continue }
    const kind=decor?'decor':control?'control':table?(table.classList.contains('pv-matrix')?'matrix':'table'):plot?'plot':'card'
    const dims=table?meta.columns.map(i=>Number(table.tHead?.rows[0]?.cells[i]?.dataset.dimension||0)):
      [Number(box.querySelector<HTMLElement>('.pv-inner')?.dataset.dimension||0)]
    const b=box.getBoundingClientRect()
    const rect=[(b.left-frame.left)/frame.width,(b.top-frame.top)/frame.height,b.width/frame.width,b.height/frame.height]
      .map(n=>Math.round(n*10000)/100)
    const background=paint(getComputedStyle(box.querySelector('.pv-shape')||box).backgroundColor)
    const look=appearance(box,visible,kind,svg)
    if(plot?.crop && look.graphic) {
      look.graphic[1]+=plot.crop[0]
      look.graphic[3]=plot.crop[1]
      delete plot.crop
    }
    if(decor && !look.runs.length && !look.image && !look.border && (!background || background.endsWith(', 0)'))) { skipped++;continue }
    const block:GoBlock={
      title:data?.title || textShown(box.querySelector('.pv-title'),visible),
      rows:data?.rows||[],headerRows:data?.headerRows||0,control,look,
      kind,plot:plot||undefined,dims,depths:kind==='matrix'?meta.depths:undefined,rect,background,
    }
    const inner=box.querySelector<HTMLElement>('.pv-inner')
    if(inner && kind==='card' && Number(inner.dataset.cardMeasures)===block.rows.length) targets.set(block,inner)
    if(inner && plot && dims[0] && svg) {
      const items=new Map<string,number>()
      const labels=svg.querySelectorAll<SVGTextElement>('text[data-category-index]')
      for(const el of labels) {
        const label=textShown(el,visible)
        if(label && plot.marks.some(m=>m.label===label) && !label.endsWith('…') && !label.endsWith('...')) items.set(label,Number(el.dataset.categoryIndex))
      }
      if(items.size && items.size===labels.length && items.size<=32) {
        choices.set(block,items)
        targets.set(block,inner)
      }
    }
    if(table) sourceColumns.set(block,meta.columns)
    sources.set(block,box)
    page.blocks.push(block)
  }
  return {page,skipped,busy:false}
}

export async function downloadGo(data:GoData) {
  const {default:template}=await import('./assets/go-template.html?raw')
  const parts=template.split('%%GO_DATA%%')
  if(parts.length!==2 || !data.pages.length) throw Error('Invalid export')
  const pages=data.pages.map(page=>{
    // Compact local IDs prevent gaps from revealing unselected dimensions.
    const ids=new Map<number,number>()
    const local=(d:number)=>{
      if(!d) return 0
      if(!ids.has(d)) ids.set(d,ids.size+1)
      return ids.get(d)!
    }
    const compact=(b:GoBlock)=>({...b,dims:b.dims.map(local),slices:b.slices?.map(s=>({...s,dim:local(s.dim)}))})
    return {...page,blocks:page.blocks.map(compact),variants:page.variants?.map(v=>({...v,
      changes:v.changes.map(([i,b])=>[i,b && compact(b)])}))}
  })
  const payload=JSON.stringify({language:data.language,pages}).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026')
  const url=URL.createObjectURL(new Blob([parts[0],payload,parts[1]],{type:'text/html;charset=utf-8'}))
  const a=document.createElement('a')
  a.href=url
  a.download='dashboard-go.html'
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
