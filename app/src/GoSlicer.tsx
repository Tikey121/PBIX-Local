import type {Control} from './goLayout'
import {useState} from 'react'

export function GoSlicer({control:c,selected,allowed,choose,ru}:{control:Control; selected:number[]
  allowed:(xs:number[])=>boolean; choose:(xs:number[])=>void;ru:boolean}) {
  const [query,setQuery]=useState('')
  const n=c.labels.length
  const checked=(i:number)=>selected.length?selected.includes(i):c.active || c.initial===i
  const active=selected.length>0
  const candidate=(i:number)=>{
    if(n>8) return selected.includes(i)?[]:[i]
    const next=selected.includes(i)?selected.filter(x=>x!==i):[...selected,i].sort((a,b)=>a-b)
    return next.length===n?[]:next
  }
  const first=selected[0]??c.initial??0
  const last=selected.at(-1)??c.initial??n-1
  const change=(lo:number,hi:number)=>{
    if(lo<0 || hi<lo) return
    const xs=hi-lo+1===n?[]:Array.from({length:hi-lo+1},(_,k)=>k+lo)
    if(allowed(xs)) choose(xs)
  }
  const fixed=!active && !c.labels.some((_,i)=>allowed([i]))
  return <div className={c.mode==='slider'?'slicer slider':'slicer'} title={fixed?(ru?'Зафиксировано при выгрузке':'Fixed at export'):undefined}>
    {(c.heading||active) && <div className="slicehead">{c.heading}
      {active && <button className="clear" onClick={()=>{choose([]);setQuery('')}}>{ru?'Очистить':'Clear'}</button>}</div>}
    {c.mode==='dropdown'?<select className="pv-select" aria-label={c.heading||(ru?'Срез':'Slicer')} style={{background:c.fill,color:c.ink}}
      value={selected[0]??(c.active && n===1?0:-1)} disabled={fixed}
      onChange={e=>choose(e.target.value==='-1'?[]:[Number(e.target.value)])}>
      {(!c.active||n!==1) && <option value="-1">{ru?'Все':'All'}</option>}
      {c.labels.map((label,i)=><option key={i} value={i} disabled={!allowed([i])}>{label}</option>)}
    </select>:c.mode==='slider'?<>
      <input className="pv-range" type="number" value={c.labels[first]} disabled={fixed} onChange={e=>{
        const i=c.labels.indexOf(e.target.value)
        if(i>=0 && allowed([i]))choose([i])
      }}/>
      <input type="range" min={0} max={n-1} value={first} disabled={fixed} onChange={e=>{
        const i=Number(e.target.value)
        if(i===c.initial) choose([])
        else if(allowed([i]))choose([i])
      }}/>
      <div className="ticks">{c.labels.map(v=><span key={v}>{v}</span>)}</div>
    </>:c.mode==='date'||c.mode==='number'?<div className="range">
      <input type={c.mode} disabled={fixed} min={c.labels[0]} max={c.labels[last]} value={c.labels[first]} onChange={e=>change(c.labels.indexOf(e.target.value),last)}/>–
      <input type={c.mode} disabled={fixed} min={c.labels[first]} max={c.labels[n-1]} value={c.labels[last]} onChange={e=>change(first,c.labels.indexOf(e.target.value))}/>
    </div>:<>
      {c.mode==='search' && <input type="search" value={query} placeholder={ru?'Поиск':'Search'} onChange={e=>{
        const q=e.target.value.toLowerCase()
        setQuery(q)
        const xs=c.labels.flatMap((l,i)=>l.toLowerCase().includes(q)?[i]:[])
        if(!q||xs.length===n) choose([])
        else if(xs.length && allowed(xs)) choose(xs)
      }}/>}
      <div className={c.mode==='tiles'?'tiles':'options'}>{c.labels.map((label,i)=>{
        const next=candidate(i),disabled=fixed||!allowed(next)
        if(query && !label.toLowerCase().includes(query.toLowerCase())) return null
        return c.mode==='tiles'?<button className="pv-tile" key={label} disabled={disabled} aria-pressed={checked(i)} onClick={()=>choose(next)}>{label}</button>:
          <label className="pv-opt" key={label}><input type="checkbox" disabled={disabled} checked={checked(i)} onChange={()=>choose(next)}/>{label}</label>
      })}</div>
    </>}
  </div>
}
