import type {GoBlock} from './goData'
import {GoPlot} from './GoPlot'
import type {ScreenCell} from 'pbixview'

const pos=([left,top,width,height]:number[])=>({left,top,width,height})
export function GoScene({block:b,rows,pick,selected}:{block:GoBlock;rows:ScreenCell[][];pick?:(s:string)=>void;selected?:string}) {
  const look=b.look!
  return <>
    {look.image && <img className="picture" alt="" src={look.image}/>}
    {look.tracks?.map(({rect,color},i)=><i className="track" key={i} style={{...pos(rect),background:color}}/>)}
    {look.runs.map((run,i)=>{
      const text=run.row===undefined?run.text:rows[run.row]?.at(-1)?.text
      return <span key={i} className="run" style={{left:run.x,top:run.y,fontFamily:run.family,fontWeight:run.weight,
        fontSize:run.size,color:run.ink,fontStyle:run.italic?'italic':undefined,opacity:run.opacity}}>{text}</span>
    })}
    {b.plot && look.graphic && <div className="plot" style={pos(look.graphic)}><GoPlot plot={b.plot} pick={pick} selected={selected}/></div>}
  </>
}
