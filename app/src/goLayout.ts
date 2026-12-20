import {goChoices} from 'pbixview'
import {textShown, type visibility} from './visibleData'
import type {GoBlock} from './goData'

type Visible=ReturnType<typeof visibility>
export type Control={
  mode:'tiles'|'list'|'dropdown'|'date'|'number'|'slider'|'search'
  labels:string[]
  active:boolean
  initial?:number
  heading:string
  fill?:string
  ink?:string
}
type TextRun={
  text:string; x:number; y:number; size:number; weight:number; ink:string
  family:string; italic:boolean; opacity:number; row?:number
}
export type Appearance={
  runs:TextRun[]
  border?:string
  radius?:string
  shadow?:string
  graphic?:number[]
  tracks?:{rect:number[]; color:string}[]
  image?:string
}
export function color(s:string){
  return /^rgba?\([\d., ]+\)$/.test(s)?s:undefined
}
export function readControl(box:HTMLElement,visible:Visible):Control|undefined {
  const inner=box.querySelector('.pv-inner')!
  const info=goChoices(inner)
  const root=inner.querySelector<HTMLElement>('.pv-slicer')
  if(!root || !visible(root) || !info) return
  const menu=root.querySelector('select')
  const input=root.querySelector('input')
  const mode=menu?'dropdown':root.querySelector('.pv-tiles')?'tiles':
    root.querySelector('.pv-opt')?'list':input?.type==='range'?'slider':
    input?.type==='date'?'date':input?.type==='number'?'number':input?.type==='search'?'search':undefined
  if(!mode) return
  const style=getComputedStyle(menu||root)
  const bounds=visible(root), r=root.getBoundingClientRect()
  if(!bounds || !r.width || !r.height || r.top>=bounds.bottom || r.bottom<=bounds.top ||
     ![.12,.5,.7,.9].some(y=>root.contains(document.elementFromPoint(r.left+r.width/2,Math.min(bounds.bottom-1,r.top+r.height*y))))) return
  const heading=textShown(root.querySelector('.pv-title'),visible)
  let labels=info.labels
  // Only show exposed options. A selected slicer never contributes its excluded list.
  if(mode==='search'){
    const shown=new Set(Array.from(box.closest('.pv-canvas')!.querySelectorAll('text[data-category-index]')).map(el=>textShown(el,visible)))
    labels=labels.filter(v=>shown.has(v))
  } else if(menu) {
    const allowed=new Set(Array.from(menu.options).filter(o=>!o.hidden && !o.disabled && Number(o.value)>=0).map(o=>o.text))
    labels=labels.filter(v=>allowed.has(v))
  } else if(mode==='list'||mode==='tiles') {
    const shown=new Set(Array.from(root.querySelectorAll('.pv-opt,.pv-tile')).map(el=>textShown(el,visible)))
    labels=labels.filter(v=>shown.has(v))
  }
  if(!labels.length || new Set(labels).size!==labels.length || labels.length>256) return
  return {mode,labels,active:info.active,initial:info.initial,heading,fill:color(style.backgroundColor),ink:color(style.color)}
}

// Translate layout into numbers and plain text. Never persist HTML, arbitrary
// CSS, a resource name, an original image stream or an external URL.
export function appearance(box:HTMLElement, visible:Visible, kind:GoBlock['kind'], svg?:SVGSVGElement|null) {
  const base=box.getBoundingClientRect()
  const px=(n:number)=>Math.round(n*10)/10
  const rect=(r:DOMRect)=>[px(r.left-base.left),px(r.top-base.top),px(r.width),px(r.height)]
  const style=getComputedStyle(box)
  const inner=box.querySelector<HTMLElement>('.pv-inner')
  const shape=inner?.classList.contains('pv-shape')?getComputedStyle(inner):style
  const a:Appearance={runs:[]}
  if(shape.borderTopStyle==='solid' && color(shape.borderTopColor)) a.border=shape.borderTopWidth+' solid '+shape.borderTopColor
  if(/^[\d.]+(px|%)$/.test(shape.borderRadius)) a.radius=shape.borderRadius
  if(style.boxShadow!=='none') a.shadow='0 2px 5px #0003'
  if(svg) a.graphic=rect(svg.getBoundingClientRect())
  const text=(el:Element|null,row?:number)=>{
    const value=textShown(el,visible,el?.closest('.pv-para')?3:1)
    if(!el || !value) return
    const node=[...el.childNodes].find(n=>n.nodeType===Node.TEXT_NODE && n.textContent?.trim())
    if(!node) return
    const range=document.createRange()
    range.selectNodeContents(node)
    const s=getComputedStyle(el), r=range.getBoundingClientRect()
    const family=/^(Segoe UI|Arial|Calibri|Verdana|Georgia|Tahoma|Times New Roman|Courier New|Trebuchet MS|Cambria|Consolas|Impact)$/i
    const font=s.fontFamily.split(',')[0].replace(/["']/g,'')
    const prefix=el.closest('.pv-para')?node.textContent?.match(/^ +/)?.[0]:''
    a.runs.push({text:(prefix||'')+value,x:px(r.left-base.left),y:px(r.top-base.top),size:px(parseFloat(s.fontSize)),
      ink:color(s.color)||'#222',opacity:Number(s.opacity),weight:Number(s.fontWeight),italic:s.fontStyle==='italic',
      family:family.test(font)?font:'Segoe UI',row})
  }
  text(box.querySelector(':scope > .pv-title, :scope > .pv-focushead .pv-title'))
  if(kind==='card'){
    let row=0
    for(const el of box.querySelectorAll('.pv-card,.pv-treenode')) {
      const value=el.querySelector('.pv-value,.pv-treeval')
      if(!textShown(value,visible)) continue
      text(value,row++)
      text(el.querySelector('.pv-label,.pv-treelabel'))
      const bar=el.querySelector('.pv-treebar')
      if(bar && visible(bar)) {
        a.tracks??=[]
        a.tracks.push({rect:rect(bar.getBoundingClientRect()),color:color(getComputedStyle(bar).backgroundColor)||'#888'})
      }
    }
    for(const el of box.querySelectorAll('.pv-cardname,.pv-treehead')) text(el)
  }
  if(kind==='decor' && inner){
    text(inner)
    for(const el of inner.querySelectorAll('.pv-para span,.pv-button')) text(el)
    const img=inner.querySelector('img.pv-img')
    if(img instanceof HTMLImageElement && img.complete && img.naturalWidth && img.src.startsWith('blob:') && visible(img)) {
      const r=img.getBoundingClientRect(),bounds=visible(img)!
      const covered=Array.from(box.parentElement!.children).some(el=>{
        if(!(box.compareDocumentPosition(el)&Node.DOCUMENT_POSITION_FOLLOWING)) return false
        const b=el.getBoundingClientRect()
        return b.right>r.left && b.left<r.right && b.bottom>r.top && b.top<r.bottom
      })
      if(!covered && r.width*r.height<=2000000 && r.left>=bounds.left-1 && r.top>=bounds.top-1 && r.right<=bounds.right+1 && r.bottom<=bounds.bottom+1){
        const canvas=document.createElement('canvas')
        canvas.width=Math.round(r.width)
        canvas.height=Math.round(r.height)
        const fit=getComputedStyle(img).objectFit
        const scale=fit==='none'?1:(fit==='cover'?Math.max:Math.min)(r.width/img.naturalWidth,r.height/img.naturalHeight)
        const w=fit==='fill'?r.width:img.naturalWidth*scale,h=fit==='fill'?r.height:img.naturalHeight*scale
        try{
          canvas.getContext('2d')!.drawImage(img,(r.width-w)/2,(r.height-h)/2,w,h)
          a.image=canvas.toDataURL('image/png')
        }catch{ /* Unsupported images are omitted. */ }
      }
    }
  }
  return a
}

// Keep only broad, flat neutral panels from a page backdrop. The original
// resource, fine detail, photographs and text cannot be recovered from it.
export async function panels(viewer:HTMLElement):Promise<number[][]|undefined> {
  const layer=viewer.querySelector<HTMLElement>('.pv-page-image')
  if(!layer || viewer.querySelector('.pv-focus')) return
  const style=getComputedStyle(layer)
  const url=style.backgroundImage.match(/^url\("(blob:[^"]+)"\)$/)?.[1]
  if(!url || Number(style.opacity)<.5) return
  const img=new Image()
  img.src=url
  try {
    await img.decode()
    const {width:w,height:h}=layer.getBoundingClientRect()
    if(!w || !h || w*h>5000000) return
    const surface=document.createElement('canvas')
    surface.width=Math.round(w)
    surface.height=Math.round(h)
    const ctx=surface.getContext('2d')!
    const ratio=style.backgroundSize==='auto'?1:(style.backgroundSize==='cover'?Math.max:Math.min)(w/img.width,h/img.height)
    ctx.drawImage(img,(w-img.width*ratio)/2,(h-img.height*ratio)/2,img.width*ratio,img.height*ratio)
    const pixels=ctx.getImageData(0,0,surface.width,surface.height).data
    const regions:number[][]=[]
    const open=new Map<string,number[]>()
    for(let y=0;y<surface.height;y+=2) {
      let start=0, white=false
      for(let x=0;x<=surface.width;x++){
        const i=(y*surface.width+x)*4
        const on=x<surface.width && pixels[i+3]>180 && Math.min(pixels[i],pixels[i+1],pixels[i+2])>=240
        if(on===white) continue
        if(white && x-start>60){
          const key=[Math.round(start/10),Math.round(x/10)].join()
          const panel=open.get(key)
          if(panel && panel[1]+panel[3]>=y-2) panel[3]=y+2-panel[1]
          else{
            const next=[start,y,x-start,2,255]
            open.set(key,next)
            regions.push(next)
          }
        }
        start=x
        white=on
      }
    }
    return regions.filter(r=>r[3]>=28).slice(0,80)
  }catch{return}
}
