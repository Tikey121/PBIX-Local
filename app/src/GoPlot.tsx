import type {Plot} from './goData'

export function GoPlot({plot,selected,pick}:{plot:Plot; selected?:string; pick?:(label:string)=>void}) {
  return <svg viewBox={'0 0 '+plot.width+' '+plot.height} width="100%" height="100%" style={{fontFamily:'Segoe UI, sans-serif'}}>
    {plot.marks.map(({tag:Shape,attrs,text,label},i)=>{
      const active=label && pick
      return <Shape key={i} {...attrs} style={{
        opacity:selected && label && label!==selected ? .13 : undefined,
        cursor:active?'pointer':undefined,
      }} onClick={active?()=>pick(label):undefined}>{text}{active && <title>{label}</title>}</Shape>
    })}
  </svg>
}
