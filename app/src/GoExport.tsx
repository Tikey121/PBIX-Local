import { useRef, useState, useEffect } from 'react'
import { ShieldCheck, X } from 'lucide-react'
import { calculateSlices, canUpdate, canSlice, captureGo, downloadGo, type GoPage } from './goData'
import { plan, prepare, reviewed } from './goStates'
import { panels } from './goLayout'
import { GoPlot } from './GoPlot'
import type { Language, ShellStrings } from './i18n'

type Draft=GoPage & {limited?:boolean; missed?:number; checked:boolean[]; skipped:number; busy:boolean}
export function GoExport({disabled,language,t}:{disabled:boolean; language:Language; t:ShellStrings}) {
  const [saved,setSaved]=useState<Draft[]>([])
  const [current,setCurrent]=useState<Draft|null>(null)
  const [index,setIndex]=useState(0)
  const [sliceError,setSliceError]=useState(false)
  const [charts,setCharts]=useState(true)
  const [review,setReview]=useState(-1)
  const controller=useRef<AbortController|null>(null)
  useEffect(()=>()=>controller.current?.abort(),[])
  const [failed,setFailed]=useState(false)
  const [running,setRunning]=useState(false)
  const dialog=useRef<HTMLDialogElement>(null)
  const trigger=useRef<HTMLButtonElement>(null)
  const ru=language==='ru'
  const open=async()=>{
    const viewer=trigger.current!.closest('main')!.querySelector<HTMLElement>('.pbix-viewer')
    if(!viewer) return
    let snapshot
    try { snapshot=captureGo(viewer) }
    catch { snapshot={page:{name:'',blocks:[],ratio:1},skipped:0,busy:true} }
    const {page,skipped,busy}=snapshot
    if(!busy && page.blocks.length) page.panels=await panels(viewer)
    if(!trigger.current?.isConnected) return
    if(!page.name) page.name=(ru?'Вид ':'View ')+(saved.length+1)
    setCharts(true)
    setCurrent({...page,skipped,busy,checked:page.blocks.map(()=>true)})
    setReview(-1)
    setSliceError(false)
    setIndex(saved.length)
    setFailed(false)
    dialog.current!.showModal()
  }
  const drafts=current?[...saved,current]:[]
  const active=drafts[index]
  const pages=drafts.map(d=>reviewed(d,d.checked)).filter(p=>p.blocks.length)
  const count=pages.reduce((sum,p)=>sum+p.blocks.length,0)
  const edit=(draft:Draft)=>{
    if(index===saved.length) setCurrent(draft)
    else setSaved(saved.map((item,i)=>index===i?draft:item))
  }
  const calculate=async(i:number)=>{
    setRunning(true)
    setSliceError(false)
    try {
      const blocks=await calculateSlices(active.blocks[i],active.blocks)
      edit({...active,blocks})
    }catch{setSliceError(true)}
    finally{setRunning(false)}
  }
  const schedule=active?plan(active.blocks,active.checked,charts):{jobs:[],limited:false}
  const variant=active?.variants?.[review]
  const run=async()=>{
    setRunning(true)
    setSliceError(false)
    const job=new AbortController()
    controller.current=job
    try {
      const result=await prepare(active,active.checked,schedule.jobs,job.signal,ru)
      edit({...active,...result,limited:schedule.limited})
      setReview(-1)
    }catch{setSliceError(true)}
    finally{setRunning(false)}
  }
  const close=()=>{dialog.current?.close(); setCurrent(null)}
  const save=async()=>{
    setRunning(true)
    try {
      await downloadGo({pages,language})
      setSaved([])
      close()
    } catch {setFailed(true)}
    finally {setRunning(false)}
  }
  return <>
    <button ref={trigger} className="button button-quiet export-go" type="button" disabled={disabled}
      title={ru?'Поделиться выбранными данными без исходного файла':'Share selected data without the source file'}
      aria-label="HTML Go" aria-haspopup="dialog" onClick={open}>
      <ShieldCheck size={17}/><span>HTML Go{saved.length?' · '+saved.length:''}</span>
    </button>
    <dialog ref={dialog} className="screen-preview go-preview" onCancel={e=>{e.preventDefault();if(!running)close()}}
      aria-labelledby="go-title" onKeyDown={e=>e.stopPropagation()}>
      {active && <>
        <div className="screen-heading"><div>
          <h2 id="go-title">HTML Go · {ru?'без исходного файла':'without the source file'}</h2>
          <p>{ru?'В HTML попадут отмеченные блоки всех выбранных видов. Получатель сможет извлечь показанные здесь данные. Проверьте названия, строки и графики. Текущие ограничения останутся в силе. Подготовьте и проверьте дополнительные результаты для интерактивных фильтров.':
          'Checked blocks from all selected views will be included. Recipients can extract this content. Review names, rows and charts. Current restrictions are retained. Prepare and review additional results to enable interactive filters.'}</p>
        </div><button className="screen-close" disabled={running} aria-label={t.cancel} onClick={close}><X size={18}/></button></div>
        <div className="go-views">{drafts.map((d,i)=><button key={i} disabled={running} aria-pressed={i===index} onClick={()=>{setReview(-1);setIndex(i)}}>
          {i===saved.length?(ru?'Сейчас':'Current'):i+1} · {d.name} ({d.checked.filter(Boolean).length})
        </button>)}</div>
        <div className="screen-list" key={index+'-'+review}>
          {index===saved.length && (schedule.jobs.length>0 || active.blocks.some(b=>b.plot && b.dims[0])) && !active.variants && <div className="go-prepare">
            {!!schedule.jobs.length && <button className="button button-primary go-run" disabled={running} onClick={run}>{ru?'Подготовить фильтры':'Prepare filters'} · {schedule.jobs.length}</button>}
            {active.blocks.some(b=>b.plot && b.dims[0]) && <label><input type="checkbox" checked={charts} onChange={e=>setCharts(e.target.checked)}/> {ru?'Клики по диаграммам':'Chart clicks'}</label>}
            <p>{ru?'До подготовки сохраняется только текущий вид. Расчёт может добавить новые агрегаты по категориям.':'Before preparation only the current view is saved. Calculations may add new category totals.'}</p>
            {schedule.limited && <p>{ru?'Слишком много сочетаний. Доступны первые 256 вариантов, для длинных списков — одиночный выбор.':'Limited to the first 256 states and single selections for long lists.'}</p>}
          </div>}
          {active.variants && <div className="go-prepare">
            <strong>{ru?'Проверка результатов':'Review results'} · {active.variants.length}</strong>
            <select className="go-states" value={review} onChange={e=>setReview(Number(e.target.value))}>
              <option value={-1}>{ru?'Исходный вид':'Initial view'}</option>
              {active.variants.map((v,k)=><option key={k} value={k}>{k+1}. {[...v.keys.map(([i,...xs])=>xs.map(x=>active.blocks[i].control!.labels[x]).join(' + ')),v.click?.[1]].filter(Boolean).join(' · ')}</option>)}
            </select>
            {variant && <button className="button button-secondary" onClick={()=>{edit({...active,variants:active.variants!.filter((_,k)=>k!==review)});setReview(-1)}}>{ru?'Исключить вариант':'Exclude state'}</button>}
            <p>{ru?'Все оставшиеся варианты войдут в файл. При изменении состава блоков подготовьте фильтры заново.':'All remaining results are included. Prepare filters again after changing the blocks.'}</p>
            {(active.limited||!!active.missed) && <p role="alert">{ru?'Часть сочетаний недоступна. Проверьте список.':'Some combinations are unavailable. Check the list.'}</p>}
          </div>}
          {saved.length>0 && <p>{ru?'Проверьте все вкладки. Ранее добавленные виды сохраняют свои фильтры, даже если сейчас фильтр изменён.':'Check every tab. Earlier views retain their own filters even after you change the current selection.'}</p>}
          <div className="go-name">
            <input aria-label={ru?'Название вида':'View name'} disabled={running} maxLength={120} value={active.name} onChange={e=>edit({...active,name:e.target.value})}/>
            {index<saved.length && <button onClick={()=>{setSaved(saved.filter((_,i)=>i!==index));setReview(-1);setIndex(saved.length-1)}}>{ru?'Удалить вид':'Remove view'}</button>}
          </div>
          {index===saved.length && !active.variants && active.blocks.some(canUpdate) && active.blocks.some(canSlice) && <p>{ru?'Дополнительно можно рассчитать карточки по категориям диаграммы. Все новые значения появятся под карточками. Проверьте их перед сохранением.':'Optionally calculate cards by chart category. Review the additional values under each card before saving.'}</p>}
          {active.busy && <p role="alert">{ru?'Откройте видимую страницу отчёта. ': 'Open a visible report page. '}{t.screenBusy}</p>}
          {!!active.skipped && <p className="screen-skip">{ru?'Исключены неподдерживаемые блоки и итоги вне выделения. Пропущено блоков — ':'Unsupported blocks and totals outside the selection are omitted. Skipped blocks — '}{active.skipped}</p>}
          {!active.busy && !active.blocks.length && <p role="alert">{t.screenEmpty}</p>}
          {active.blocks.map((base,i)=>{
            const update=variant?.changes.find(([k])=>k===i)
            const block=update?update[1]:base
            if(!block || (variant && !active.checked[i])) return null
            return <section key={i} className="screen-card">
            <label><input type="checkbox" checked={active.checked[i]} disabled={running || !!variant} onChange={()=>edit({...active,variants:index===saved.length?undefined:active.variants,checked:active.checked.map((v,k)=>k===i?!v:v)})}/>
              <strong>{block.title||block.control?.heading|| (block.kind==='decor'?(ru?'Оформление':'Decoration'):block.control?(ru?'Срез':'Slicer'):t.screenBlock)+' '+(i+1)}</strong>
              <span>{t.screenRows} {block.rows.length-block.headerRows}</span></label>
            {index===saved.length && !active.variants && canSlice(block) && active.blocks.some(canUpdate) && active.checked[i] &&
              <button className="go-calc" disabled={running} onClick={()=>calculate(i)}>{ru?'Рассчитать карточки по категориям':'Calculate cards by category'}</button>}
            {block.control && <p className="go-summary">{block.control.labels.join(' · ')}{(block.control.labels.length<2 || !active.variants) && (ru?' (зафиксировано)':' (fixed)')}</p>}
            {block.kind==='decor' && <div className="go-summary" style={{background:block.background}}>{block.look?.runs.map((r,j)=><span key={j} style={{color:r.ink}}>{r.text} </span>)}{block.look?.image && <img height="65" src={block.look.image}/>}</div>}
            {block.plot && <div style={{height:220,background:block.background}}><GoPlot plot={block.plot}/></div>}
            {!!block.rows.length && <div className="screen-grid"><table><tbody>{block.rows.map((row,r)=><tr key={r}>
              {row.map(({text},j)=>r<block.headerRows?<th key={j}>{text}</th>:<td key={j}>{text}</td>)}
            </tr>)}</tbody></table></div>}
            {block.slices?.map((s,k)=>active.checked[i] && active.blocks.some((c,j)=>active.checked[j] && c.dims[0]===s.dim && c.plot?.marks.some(m=>m.label===s.label)) &&
              <div key={k} className="go-slice"><strong>{s.label}</strong> {s.values.join(' · ')}
                <button disabled={running} onClick={()=>edit({...active,blocks:active.blocks.map((b,j)=>i!==j?b:{...b,slices:b.slices?.filter(x=>x!==s)})})}>{ru?'Исключить':'Exclude'}</button>
              </div>)}
          </section>})}
        </div>
        <div className="screen-footer">
          <span>{sliceError?(ru?'Нет доступных расчётов':'No supported calculations'):running?'…':failed?t.screenFailed:(ru?'Видов':'Views')+' '+pages.length+' · '+t.screenChosen+' '+count}</span>
          <button className="button button-secondary" disabled={running} onClick={close}>{t.cancel}</button>
          <button className="button button-secondary go-add" disabled={running || !current?.checked.some(Boolean)}
            title={ru?'Добавьте вид, откройте другую страницу или измените фильтры и снова нажмите HTML Go':'Keep this view, change page or filters, then open HTML Go again'}
            onClick={()=>{setSaved(drafts.map(d=>({...d,blocks:d.blocks.map(b=>({...b}))})));close()}}>{ru?'+ Ещё вид':'+ Add view'}</button>
          <button className="button button-primary go-save" disabled={running||!count} onClick={save}>{schedule.jobs.length && !active.variants?(ru?'Сохранить без расчёта':'Save without filters'):(ru?'Сохранить HTML Go':'Save HTML Go')}</button>
        </div>
      </>}
    </dialog>
  </>
}
