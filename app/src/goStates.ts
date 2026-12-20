import {goChoices, renderGoSelection} from 'pbixview'
import {captureGo, sourceColumns, sources, type GoBlock, type GoPage, type Variant} from './goData'
import type {Control} from './goLayout'

export const limit=256
const sequence=(n:number)=>Array.from({length:n},(_,i)=>i)
export function options(c:Control) {
  const n=c.labels.length
  if(n<2) return []
  const singles=sequence(n).filter(i=>i!==c.initial).map(i=>[i])
  if(c.mode==='dropdown'||c.mode==='slider') return singles
  if(c.mode==='number'||c.mode==='date'){
    const ranges:number[][]=[]
    for(let len=2;len<n && ranges.length+singles.length<limit;len++)
      for(let start=0;start<=n-len && ranges.length+singles.length<limit;start++)
        ranges.push(sequence(len).map(i=>start+i))
    return [...singles,...ranges]
  }
  if(n>8) return singles
  const subsets=sequence(2**n-2).map(m=>sequence(n).filter(i=>(m+1)&(1<<i)))
  return subsets.sort((a,b)=>a.length-b.length)
}

type Job=Pick<Variant,'keys'|'click'>
export function plan(blocks:GoBlock[],checked:boolean[],charts:boolean) {
  const sets=blocks.flatMap((b,i)=>b.control && checked[i] && b.control.labels.length>1?
    [options(b.control).map(xs=>[i,...xs])]:[])
  const clicks:[number,string][]=[]
  let limited=false
  blocks.forEach((b,i)=>{
    if(!checked[i]) return
    const c=b.control
    if(c && ((['list','tiles','search'].includes(c.mode) && c.labels.length>8) ||
      (['number','date'].includes(c.mode) && c.labels.length>22))) limited=true
    if(charts && b.plot && b.dims[0]) {
      const labels=new Set(b.plot.marks.map(m=>m.label).filter((s):s is string=>!!s && !/…$|\.\.\.$/.test(s)))
      for(const label of labels) clicks.push([i,label])
    }
  })
  const combos:number[][][]=[[]]
  // Use individual choices first, then combinations. No synthetic sums or
  // estimated measures are substituted for a missing state.
  for(let k=0;k<Math.max(0,...sets.map(s=>s.length));k++)
    for(const set of sets) if(set[k] && combos.length<=limit) combos.push([set[k]])
  for(let i=1;i<combos.length && combos.length<=limit;i++) {
    const last=combos[i].at(-1)![0]
    for(const set of sets) if(set[0]?.[0]>last) {
      for(const key of set) {
        if(combos.length>limit) break
        combos.push([...combos[i],key])
      }
    }
  }
  const jobs:Job[]=combos.slice(1).map(keys=>({keys}))
  if(jobs.length+clicks.length*combos.length>limit) limited=true
  for(const keys of combos) for(const click of clicks) {
    if(jobs.length>=limit) break
    jobs.push({keys,click})
  }
  return {jobs,limited}
}

function inputs(blocks:GoBlock[],job:Job) {
  const picks=job.keys.map(([index,...indices])=>{
    const b=blocks[index], inner=sources.get(b)!.querySelector('.pv-inner')!
    const all=goChoices(inner)!.labels
    return {inner,indices:indices.map(i=>all.indexOf(b.control!.labels[i]))}
  })
  if(job.click) {
    const [i,label]=job.click
    const inner=sources.get(blocks[i])!.querySelector('.pv-inner')!
    const matches=Array.from(inner.querySelectorAll<SVGTextElement>('text[data-category-index]'))
      .filter(el=>Array.from(el.childNodes).some(n=>n.nodeType===Node.TEXT_NODE && n.textContent?.trim()===label))
    if(matches.length!==1) throw Error('Ambiguous category')
    picks.push({inner,indices:[Number(matches[0].dataset.categoryIndex)]})
  }
  return picks
}

// A narrower selection must never pull in off-screen detail rows or a column
// that happened to become visible when the selection shortened the text.
function restrictRows(base:GoBlock,b:GoBlock) {
  if(!['table','matrix'].includes(base.kind)) return b
  const h=base.headerRows
  if(h!==b.headerRows) return null
  const cols=sourceColumns.get(base)!, other=sourceColumns.get(b)!
  const positions=cols.map(c=>other.indexOf(c))
  const rows=base.rows.slice(0,h)
  for(const [i,r] of rows.entries()) {
    if(r.some((c,k)=>c.text && positions[k]>=0 && b.rows[i][positions[k]]?.text && c.text!==b.rows[i][positions[k]].text)) return null
  }
  const depths:number[]=[]
  const original=base.rows.slice(h)
  for(const [i,cells] of b.rows.slice(h).entries()){
    const row=positions.map(k=>cells[k]??{text:''})
    const depth=b.depths?.[i]
    const found=original.find((r,j)=>base.depths?.[j]===depth && r.every((c,k)=>
      c.text===row[k].text || (c.numeric && !base.dims[k] && (!row[k].text || row[k].numeric))))
    if(found) {
      rows.push(row.map((c,k)=>found[k].text?c:{text:''}))
      if(depth!==undefined) depths.push(depth)
    }
  }
  return {...b,rows,dims:base.dims,depths:b.depths?depths:undefined}
}

export async function prepare(page:GoPage,checked:boolean[],jobs:Job[],signal:AbortSignal,ru:boolean) {
  const {blocks}=page
  const keep=blocks.flatMap((b,i)=>checked[i] && !b.control && (b.kind!=='decor'||sources.get(b)?.querySelector('.pv-para'))?[sources.get(b)!]:[])
  const canvas=keep[0]?.closest('.pv-canvas')
  if(!canvas?.isConnected || !keep.length) throw Error('Report unavailable')
  const base=canvas.parentElement!
  const layer=document.createElement('dialog')
  layer.className='go-progress'
  const report=document.createElement('div')
  report.className='pv-root'
  const stage=document.createElement('div')
  stage.className='pv-stage'
  report.style.width=base.clientWidth+'px'
  report.style.height=base.clientHeight+'px'
  const cover=document.createElement('div')
  cover.className='go-cover'
  const cancel=document.createElement('button')
  cancel.textContent=ru?'Отмена':'Cancel'
  let stopped=false
  cancel.onclick=()=>{stopped=true}
  layer.oncancel=e=>{e.preventDefault();stopped=true}
  report.append(stage)
  layer.append(report,cover,cancel)
  document.body.append(layer)
  layer.showModal()
  const variants:Variant[]=[]
  let bytes=0, missed=0
  try{
    for(const [n,job] of jobs.entries()) {
      if(stopped || signal.aborted) throw Error('Stopped')
      cover.textContent=(ru?'Подготовка фильтров · ':'Preparing filters · ')+(n+1)+' / '+jobs.length
      try {
        if(job.click && job.keys.length) {
          const parent=variants.find(v=>!v.click && JSON.stringify(v.keys)===JSON.stringify(job.keys))
          const [i,label]=job.click
          const changed=parent?.changes.find(([k])=>i===k)
          if(!parent || !(changed?changed[1]:blocks[i])?.plot?.marks.some(m=>m.label===label)) continue
        }
        await renderGoSelection(canvas,stage,inputs(blocks,job),keep,signal)
        const result=captureGo(report,true)
        if(result.busy) throw Error('Unverified filters')
        const items=new Map(result.page.blocks.map(b=>[sources.get(b)!.dataset.vid,b]))
        const changes:Variant['changes']=[]
        blocks.forEach((b,i)=>{
          if(!checked[i] || b.control || (b.kind==='decor' && !sources.get(b)?.querySelector('.pv-para')) || job.click?.[0]===i) return
          const next=items.get(sources.get(b)!.dataset.vid)
          const safe=next?.kind===b.kind?restrictRows(b,next):null
          if(b.kind==='decor' && (!safe || safe.look?.runs.length!==b.look?.runs.length)) return
          if(safe) safe.rect=b.rect
          if(JSON.stringify(b)!==JSON.stringify(safe)) changes.push([i,safe])
        })
        bytes+=JSON.stringify(changes).length*2
        if(bytes>64000000) {missed+=jobs.length-n;break}
        variants.push({...job,changes})
      }catch{
        if(!canvas.isConnected || signal.aborted) throw Error('Report changed')
        missed++
      }
    }
    if(stopped || !variants.length) throw Error('No results')
    return {variants,missed}
  }finally{
    layer.close()
    layer.remove()
  }
}

// Reindex *after* the last review. Removing a block also removes its states,
// its control labels and any alternative values computed from that control.
export function reviewed(page:GoPage,checked:boolean[]):GoPage {
  const indexes=page.blocks.map((_,i)=>i).filter(i=>checked[i])
  const picked=indexes.map(i=>page.blocks[i])
  const blocks=picked.map(b=>({...b,slices:b.slices?.filter(s=>
    picked.some(c=>c.dims[0]===s.dim && c.plot?.marks.some(m=>m.label===s.label)))}))
  const variants=page.variants?.flatMap(v=>{
    if((v.click && !checked[v.click[0]]) || v.keys.some(([i])=>!checked[i])) return []
    if(v.click && v.keys.length && !page.variants?.some(other=>!other.click && JSON.stringify(other.keys)===JSON.stringify(v.keys))) return []
    const click:Variant['click']=v.click?[indexes.indexOf(v.click[0]),v.click[1]]:undefined
    const keys=v.keys.map(([i,...xs])=>[indexes.indexOf(i),...xs])
    const changes:Variant['changes']=v.changes.filter(([i])=>checked[i]).map(([i,b])=>[indexes.indexOf(i),b])
    return [{click,keys,changes}]
  })
  return {name:page.name,ratio:page.ratio,width:page.width,background:page.background,panels:page.panels,blocks,variants}
}
