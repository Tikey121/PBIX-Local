import { useRef, useState } from 'react'
import { ShieldCheck, X } from 'lucide-react'
import { calculateSlices, canUpdate, canSlice, captureGo, downloadGo, type GoPage } from './goData'
import { GoPlot } from './GoPlot'
import type { Language, ShellStrings } from './i18n'

type Draft=GoPage & {checked:boolean[]; skipped:number; busy:boolean}
function chosen(page:Draft):GoPage {
  const picked=page.blocks.filter((_,i)=>page.checked[i])
  const blocks=picked.map(b=>({...b,slices:b.slices?.filter(s=>
    picked.some(c=>c.dims[0]===s.dim && c.plot?.marks.some(m=>m.label===s.label)))}))
  return {name:page.name,ratio:page.ratio,blocks}
}
export function GoExport({disabled,language,t}:{disabled:boolean; language:Language; t:ShellStrings}) {
  const [saved,setSaved]=useState<Draft[]>([])
  const [current,setCurrent]=useState<Draft|null>(null)
  const [index,setIndex]=useState(0)
  const [sliceError,setSliceError]=useState(false)
  const [failed,setFailed]=useState(false)
  const [running,setRunning]=useState(false)
  const dialog=useRef<HTMLDialogElement>(null)
  const trigger=useRef<HTMLButtonElement>(null)
  const ru=language==='ru'
  const open=()=>{
    const viewer=trigger.current!.closest('main')!.querySelector<HTMLElement>('.pbix-viewer')
    if(!viewer) return
    let snapshot
    try { snapshot=captureGo(viewer) }
    catch { snapshot={page:{name:'',blocks:[],ratio:1},skipped:0,busy:true} }
    const {page,skipped,busy}=snapshot
    if(!page.name) page.name=(ru?'Вид ':'View ')+(saved.length+1)
    setCurrent({...page,skipped,busy,checked:page.blocks.map(()=>true)})
    setSliceError(false)
    setIndex(saved.length)
    setFailed(false)
    dialog.current!.showModal()
  }
  const drafts=current?[...saved,current]:[]
  const active=drafts[index]
  const pages=drafts.map(chosen).filter(p=>p.blocks.length)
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
          <p>{ru?'В HTML попадут отмеченные блоки всех выбранных видов. Получатель сможет извлечь показанные здесь данные. Проверьте названия, строки и графики. Срезы отчёта зафиксированы. Фильтровать можно только сохранённые значения, без пересчёта показателей.':
          'Checked blocks from all selected views will be included. Recipients can extract this content. Review names, rows and charts. Report slicers are fixed. Filtering is limited to saved values and does not recalculate measures.'}</p>
        </div><button className="screen-close" disabled={running} aria-label={t.cancel} onClick={close}><X size={18}/></button></div>
        <div className="go-views">{drafts.map((d,i)=><button key={i} disabled={running} aria-pressed={i===index} onClick={()=>setIndex(i)}>
          {i===saved.length?(ru?'Сейчас':'Current'):i+1} · {d.name} ({chosen(d).blocks.length})
        </button>)}</div>
        <div className="screen-list" key={index}>
          {saved.length>0 && <p>{ru?'Проверьте все вкладки. Ранее добавленные виды сохраняют свои фильтры, даже если сейчас фильтр изменён.':'Check every tab. Earlier views retain their own filters even after you change the current selection.'}</p>}
          <div className="go-name">
            <input aria-label={ru?'Название вида':'View name'} disabled={running} maxLength={120} value={active.name} onChange={e=>edit({...active,name:e.target.value})}/>
            {index<saved.length && <button onClick={()=>{setSaved(saved.filter((_,i)=>i!==index));setIndex(saved.length-1)}}>{ru?'Удалить вид':'Remove view'}</button>}
          </div>
          {index===saved.length && active.blocks.some(canUpdate) && active.blocks.some(canSlice) && <p>{ru?'Дополнительно можно рассчитать карточки по категориям диаграммы. Все новые значения появятся под карточками. Проверьте их перед сохранением.':'Optionally calculate cards by chart category. Review the additional values under each card before saving.'}</p>}
          {active.busy && <p role="alert">{ru?'Откройте видимую страницу отчёта. ': 'Open a visible report page. '}{t.screenBusy}</p>}
          {!!active.skipped && <p className="screen-skip">{ru?'Исключены срезы, неподдерживаемые блоки и диаграммы с итогами вне выделения. Пропущено блоков — ':'Slicers, unsupported blocks and charts with totals outside the selection are omitted. Skipped blocks — '}{active.skipped}</p>}
          {!active.busy && !active.blocks.length && <p role="alert">{t.screenEmpty}</p>}
          {active.blocks.map((block,i)=><section key={i} className="screen-card">
            <label><input type="checkbox" checked={active.checked[i]} disabled={running} onChange={()=>edit({...active,checked:active.checked.map((v,k)=>k===i?!v:v)})}/>
              <strong>{block.title||t.screenBlock+' '+(i+1)}</strong>
              <span>{t.screenRows} {block.rows.length-block.headerRows}</span></label>
            {index===saved.length && canSlice(block) && active.blocks.some(canUpdate) && active.checked[i] &&
              <button className="go-calc" disabled={running} onClick={()=>calculate(i)}>{ru?'Рассчитать карточки по категориям':'Calculate cards by category'}</button>}
            {block.plot && <div style={{height:220,background:block.background}}><GoPlot plot={block.plot}/></div>}
            {!!block.rows.length && <div className="screen-grid"><table><tbody>{block.rows.map((row,r)=><tr key={r}>
              {row.map(({text},j)=>r<block.headerRows?<th key={j}>{text}</th>:<td key={j}>{text}</td>)}
            </tr>)}</tbody></table></div>}
            {block.slices?.map((s,k)=>active.checked[i] && active.blocks.some((c,j)=>active.checked[j] && c.dims[0]===s.dim && c.plot?.marks.some(m=>m.label===s.label)) &&
              <div key={k} className="go-slice"><strong>{s.label}</strong> {s.values.join(' · ')}
                <button disabled={running} onClick={()=>edit({...active,blocks:active.blocks.map((b,j)=>i!==j?b:{...b,slices:b.slices?.filter(x=>x!==s)})})}>{ru?'Исключить':'Exclude'}</button>
              </div>)}
          </section>)}
        </div>
        <div className="screen-footer">
          <span>{sliceError?(ru?'Нет доступных расчётов':'No supported calculations'):running?'…':failed?t.screenFailed:(ru?'Видов':'Views')+' '+pages.length+' · '+t.screenChosen+' '+count}</span>
          <button className="button button-secondary" disabled={running} onClick={close}>{t.cancel}</button>
          <button className="button button-secondary go-add" disabled={running || !current?.checked.some(Boolean)}
            title={ru?'Добавьте вид, откройте другую страницу или измените фильтры и снова нажмите HTML Go':'Keep this view, change page or filters, then open HTML Go again'}
            onClick={()=>{setSaved(drafts.map(d=>({...d,blocks:d.blocks.map(b=>({...b}))})));close()}}>{ru?'+ Ещё вид':'+ Add view'}</button>
          <button className="button button-primary go-save" disabled={running||!count} onClick={save}>{ru?'Сохранить HTML Go':'Save HTML Go'}</button>
        </div>
      </>}
    </dialog>
  </>
}
