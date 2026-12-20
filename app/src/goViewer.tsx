import {GoSlicer} from './GoSlicer'
import {GoScene} from './GoScene'
import {useState,useRef,useLayoutEffect} from 'react'
import {createRoot} from 'react-dom/client'
import {screenWorkbook} from 'pbixview'
import type {GoBlock, GoData, GoPage} from './goData'
import {GoPlot} from './GoPlot'
import './go.css'

type Selection = {dim:number; label:string}
type Order = {col:number; direction:number}
type State = {order?:Order; folded?:number[]; query?:string}
const collator=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'})
function value(text:string) {
  const match=/^(-?)[$€£¥]?([0-9,]+(?:\.\d+)?)([KMB%]?)$/.exec(text)
  if(!match) return NaN
  return Number(match[1]+match[2].replaceAll(',',''))*({K:1e3,M:1e6,B:1e9,'%':.01}[match[3]]??1)
}

function display(block:GoBlock,{order,folded,query}:State,selection?:Selection) {
  const {headerRows,depths,dims}=block
  const slice=selection && block.slices?.find(s=>s.dim===selection.dim && s.label===selection.label)
  const rows=slice?block.rows.map((row,i)=>[...row.slice(0,-1),{text:slice.values[i],numeric:true}]):block.rows
  let hidden=Infinity
  const list=rows.slice(headerRows).map((row,i)=>({row,i,depth:depths?.[i]??-1}))
    .filter(({row,i,depth})=>{
      if(depth>hidden) return false
      hidden=folded?.includes(i)?depth:Infinity
      if(query && !row.some(c=>c.text.toLowerCase().includes(query.toLowerCase()))) return false
      if(selection && dims.includes(selection.dim)) {
        if(block.plot && !block.plot.marks.some(m=>m.label)) return true
        return row[dims.indexOf(selection.dim)]?.text===selection.label
      }
      return true
    })
  if(order) list.sort((a,b)=>{
    const x=a.row[order.col]?.text??'',y=b.row[order.col]?.text??''
    const d=value(x)-value(y)
    return order.direction*(isNaN(d)?collator.compare(x,y):d)
  })
  return {list,headers:rows.slice(0,headerRows)}
}

function Board({page,ru}:{page:GoPage;ru:boolean}) {
  const [selection,select]=useState<Selection>()
  const [states,setStates]=useState<Record<number,State>>({})
  const [focus,setFocus]=useState<number>()
  const [grid,setGrid]=useState(false)
  const [failed,setFailed]=useState(false)
  const [keys,setKeys]=useState<number[][]>([])
  const [reset,setReset]=useState(0)
  const [click,setClick]=useState<[number,string]>()
  const [scale,setScale]=useState(1)
  const main=useRef<HTMLElement>(null)
  const layout=focus===undefined && !grid
  useLayoutEffect(()=>{
    const el=main.current!
    const resize=()=>{
      const width=page.width||1280
      const available=Math.max(260,innerHeight-el.getBoundingClientRect().top-12)
      setScale(Math.min(1,(innerWidth-16)/width,available*page.ratio/width))
    }
    const observer=new ResizeObserver(resize)
    observer.observe(document.body)
    window.addEventListener('resize',resize)
    resize()
    return ()=>{observer.disconnect();window.removeEventListener('resize',resize)}
  },[page,layout])
  const update=(i:number,state:State)=>setStates({...states,[i]:{...states[i],...state}})
  const serialized=JSON.stringify(keys)
  const variants=(page.variants||[]).filter(v=>JSON.stringify(v.keys)===serialized)
  const variant=variants.find(v=>click && v.click?.[0]===click[0] && v.click[1]===click[1]) || variants.find(v=>!v.click)
  const changes=new Map(variant?.changes)
  if(click){
    const parent=variants.find(v=>!v.click)?.changes.find(([i])=>i===click[0])
    if(parent) changes.set(parent[0],parent[1])
  }
  const blocks=page.blocks.map((b,i)=>changes.has(i)?changes.get(i):b)
  const pick=(dim:number,label:string)=>{
    const match=variants.find(v=>v.click && page.blocks[v.click[0]].dims[0]===dim && v.click[1]===label)
    const clear=selection?.dim===dim && selection.label===label
    setClick(clear?undefined:match?.click)
    select(clear?undefined:{dim,label})
    setStates({})
  }
  const shown=blocks.map((b,i)=>b?display(b,states[i]||{},click && click[0]!==i?undefined:selection):{headers:[],list:[]})
  const sheets=shown.flatMap(({headers,list},i)=>{
    const block=blocks[i]!
    if(!list.length || (focus!==undefined && focus!==i)) return []
    return [{title:block.title,headerRows:headers.length,rows:[...headers,...list.map(r=>r.row)]}]
  })
  const excel=async()=>{
    try {
      const url=URL.createObjectURL(await screenWorkbook(sheets))
      const a=document.createElement('a')
      a.download='dashboard-visible.xlsx'
      a.href=url
      a.click()
      setTimeout(()=>URL.revokeObjectURL(url),30000)
    }catch{setFailed(true)}
  }
  const filters=new Map<number,Set<string>>()
  const names=new Map<number,string>()
  for(const b of blocks) b?.dims.forEach((dim,j)=>{
    if(!dim) return
    if(!names.has(dim)) names.set(dim, b.kind==='table'?b.rows[0]?.[j]?.text:b.title)
    const labels=filters.get(dim)??new Set<string>()
    if(b.plot) b.plot.marks.forEach(m=>{if(m.label)labels.add(m.label)})
    else b.rows.slice(b.headerRows).forEach(row=>{if(row[j]?.text)labels.add(row[j].text)})
    if(labels.size) filters.set(dim,labels)
  })
  return <>
    <div className="tools">
      {filters.size>0 && <select aria-label={ru?'Фильтр':'Filter'} value={selection?JSON.stringify(selection):''}
        onChange={e=>{
          if(!e.target.value){setClick(undefined);select(undefined);setStates({});return}
          const {dim,label}=JSON.parse(e.target.value)
          pick(dim,label)
        }}>
        <option value="">{ru?'Все категории':'All categories'}</option>
        {[...filters].map(([dim,labels],i)=><optgroup key={dim} label={names.get(dim)||((ru?'Группа ':'Group ')+(i+1))}>
          {[...labels].map(label=><option key={label} value={JSON.stringify({dim,label})}>{label}</option>)}
        </optgroup>)}
      </select>}
      <button onClick={()=>{select(undefined);setKeys([]);setClick(undefined);setReset(reset+1);setStates({});setFocus(undefined)}}>{ru?'Сбросить':'Reset'}</button>
      <button onClick={()=>setGrid(!grid)}>{grid?(ru?'Макет':'Layout'):(ru?'Список':'List')}</button>
      <button disabled={!sheets.length} onClick={excel}>↓ Excel</button>
      {failed && <span role="alert">{ru?'Ошибка выгрузки':'Export failed'}</span>}
      <small>{click?(ru?'Расчёт для выбранной категории':'Saved category result'):selection?(ru?'Связанные строки и рассчитанные карточки обновлены. Остальные итоги зафиксированы.':'Linked rows and precomputed cards update. Other totals stay fixed.'):
        (page.variants?.length?(ru?'Срезы · '+(page.variants.length+1)+' вариантов':'Filters · '+(page.variants.length+1)+' states'):(ru?'Сохранённый вид':'Saved view'))}</small>
    </div>
    <main ref={main} className={focus!==undefined?'focus':grid?'grid':'layout'}
      style={layout?{width:page.width||1280,height:(page.width||1280)/page.ratio,zoom:scale,backgroundColor:page.background}:undefined}>
      {layout && page.panels?.map(([left,top,width,height,shade],i)=><div key={i} style={{position:'absolute',left,top,width,height,backgroundColor:'rgb('+shade+','+shade+','+shade+')',boxShadow:'1px 2px 5px #0003'}}/>)}
      {blocks.map((b,i)=>{
        if(!b || (focus!==undefined && i!==focus) || (!layout && b.kind==='decor')) return null
        const [x,y,w,h]=b.rect
        const {list,headers}=shown[i]
        const state=states[i]||{}
        const selected=selection && b.dims.includes(selection.dim) && (!click||i===click[0])?selection.label:undefined
        const changeKeys=(xs:number[])=>[...keys.filter(k=>k[0]!==i),...(xs.length?[[i,...xs]]:[])].sort((a,b)=>a[0]-b[0])
        const allowed=(xs:number[])=>{
          const next=changeKeys(xs)
          return !next.length || !!page.variants?.some(v=>!v.click && JSON.stringify(v.keys)===JSON.stringify(next))
        }
        const choose=(xs:number[])=>{
          if(!allowed(xs)) return
          setKeys(changeKeys(xs))
          setClick(undefined)
          select(undefined)
          setStates({})
        }
        const table=b.kind==='table'||b.kind==='matrix'
        const title=b.title||((ru?'Блок ':'Block ')+(i+1))
        const bg=b.background
        const rgb=bg?.match(/\d+/g)?.map(Number)
        const dark=rgb && rgb[0]+rgb[1]+rgb[2]<340 && !bg?.endsWith(', 0)')
        return <article key={i} className={b.kind} style={{border:b.look?.border,borderRadius:b.look?.radius,boxShadow:b.look?.shadow,left:x+'%',top:y+'%',width:w+'%',height:h+'%',backgroundColor:layout?bg:undefined,color:dark?'white':undefined}}>
          {b.kind!=='decor' && b.kind!=='control' && <button className="expand"  title={focus===undefined?(ru?'Развернуть':'Expand'):(ru?'Назад':'Back')} onClick={()=>setFocus(focus===undefined?i:undefined)}>{focus===undefined?'⤢':'×'}</button>}
          {b.control?<GoSlicer key={reset} control={b.control} selected={keys.find(k=>k[0]===i)?.slice(1)??[]} choose={choose} allowed={allowed} ru={ru}/>:
          layout && !table && b.look?<div className={b.kind==='card'?'cards native':'native'}>
            <GoScene block={b} rows={list.map(l=>l.row)} selected={selected} pick={b.dims[0]?label=>pick(b.dims[0],label):undefined}/>
          </div>:<>
          {selection && !click && b.kind==='card' && <small>{b.slices?.some(s=>s.dim===selection.dim && s.label===selection.label)?selection.label:(ru?'Исходный итог':'Fixed total')}</small>}
          {b.title && <h2>{b.title}</h2>}
          {b.plot?<GoPlot plot={b.plot} selected={selected} pick={b.dims[0]?label=>pick(b.dims[0],label):undefined}/>:
            table?<>{b.kind==='table' && <input type="search" placeholder={ru?'Поиск по строкам':'Search rows'} value={state.query||''} onChange={e=>update(i,{query:e.target.value})}/>}
              <div className="scroll"><table aria-label={title}>
                <thead>{headers.map((row,r)=><tr key={r}>{row.map(({text},j)=><th key={j}>
                  {b.kind==='table'?<button onClick={()=>update(i,{order:{col:j,direction:state.order?.col===j?-state.order.direction:1}})}>
                    {text} {state.order?.col===j?(state.order.direction===1?'↑':'↓'):'↕'}</button>:text}
                </th>)}</tr>)}</thead>
                <tbody>{list.map(({row,i:r,depth})=><tr key={r}>{row.map(({text,numeric},j)=>{
                  const parent=j===0 && depth>=0 && (b.depths?.[r+1]??-1)>depth
                  const closed=state.folded?.includes(r)
                  return <td key={j} style={{textAlign:numeric?'right':'left',paddingLeft:j===0 && depth>=0?8+depth*16:undefined}}>
                    {parent && <button aria-expanded={!closed} onClick={()=>update(i,{folded:closed?state.folded?.filter(k=>k!==r):[...state.folded||[],r]})}>{closed?'+':'−'}</button>}
                    {b.dims[j] && text?<button className="category" onClick={()=>pick(b.dims[j],text)}>{text}</button>:text}
                  </td>
                })}</tr>)}</tbody>
              </table>{!list.length && <p>{ru?'Нет совпадений':'No matches'}</p>}</div></>:
            <div className="cards">{list.map(({row,i:r})=><div key={r}><strong>{row.at(-1)?.text}</strong>{row.slice(0,-1).map(c=>c.text).join(' · ')}</div>)}</div>}
          </>}
        </article>
      })}
    </main>
  </>
}

export function Viewer({data}:{data:GoData}) {
  const [ru,setRu]=useState(data.language==='ru')
  const [index,setIndex]=useState(0)
  return <>
    <header><b>PBIX <em>LOCAL</em></b> HTML Go
      <nav>{data.pages.map((p,i)=><button key={i} aria-pressed={index===i} onClick={()=>setIndex(i)}>{p.name||i+1}</button>)}</nav>
      <button onClick={()=>{document.documentElement.lang=ru?'en':'ru';setRu(!ru)}}>{ru?'EN':'RU'}</button>
    </header>
    <Board key={index} page={data.pages[index]} ru={ru}/>
  </>
}
const data:GoData=JSON.parse(document.getElementById('go-data')!.textContent!)
document.documentElement.lang=data.language
createRoot(document.getElementById('root')!).render(<Viewer data={data}/>)
