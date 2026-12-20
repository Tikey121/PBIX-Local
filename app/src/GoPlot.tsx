import {useId} from 'react'
import type {Plot} from './goData'

export function GoPlot({plot,selected,pick}:{plot:Plot; selected?:string; pick?:(label:string)=>void}) {
  const id=useId()
  const ramp=plot.marks.find(m=>m.ramp?.length)?.ramp
  return <svg viewBox={'0 0 '+plot.width+' '+plot.height} width="100%" height="100%" style={{fontFamily:'Segoe UI, sans-serif'}}>
    {ramp && <linearGradient id={id}>{ramp.map((s,i)=><stop key={i} offset={s.offset} stopColor={s.color}/>)}</linearGradient>}
    {plot.marks.map(({tag:Shape,attrs,text,label,ramp},i)=>{
      const active=label && pick
      return <Shape key={i} {...attrs} fill={ramp?.length?'url(#'+id+')':String(attrs.fill)} style={{
        opacity:selected && label && label!==selected ? .13 : undefined,
        cursor:active?'pointer':undefined,
      }} onClick={active?()=>pick(label):undefined}>{text}{active && <title>{label}</title>}</Shape>
    })}
  </svg>
}
