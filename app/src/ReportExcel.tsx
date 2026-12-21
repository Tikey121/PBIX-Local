import { useEffect, useRef, useState, type RefObject } from 'react'
import { BookOpen, X } from 'lucide-react'
import { combinedXlsx, type ExcelPart, type ExcelSource, type PbixViewHandle } from 'pbixview'
import type { ShellStrings } from './i18n'

type Props = { active: boolean; handle: RefObject<PbixViewHandle | null>; t: ShellStrings }

export function ReportExcel({active,handle,t}: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const controller = useRef<AbortController | null>(null)
  const [sources,setSources] = useState<ExcelSource[]>([])
  const [selected,setSelected] = useState<ExcelSource[]>([])
  const [parts,setParts] = useState<(ExcelPart & {caption:string})[]>([])
  const [progress,setProgress] = useState<number | null>(null)
  const [error,setError] = useState('')
  const running = progress !== null
  useEffect(()=>()=>controller.current?.abort(),[])

  const close = () => {
    controller.current?.abort()
    setProgress(null)
    setError('')
    setSources([])
    setSelected([])
    dialog.current?.close()
  }

  function caption(source: ExcelSource) {
    const repeated = sources.filter(s=>s.title===source.title)
    const suffix = repeated.length > 1 ? ' · '+(repeated.indexOf(source)+1)+'/'+repeated.length : ''
    return source.page+' · '+source.title+suffix
  }

  async function run(save: boolean) {
    if (running) return
    const job = new AbortController()
    controller.current = job
    setProgress(0)
    setError('')
    try {
      const added: typeof parts = []
      for (const source of selected) {
        added.push({...await source.capture(job.signal),caption:caption(source)})
        job.signal.throwIfAborted()
        setProgress(added.length / selected.length * (save ? 30 : 100))
      }
      const next = [...parts,...added]
      if (!save) {
        setParts(next)
        setSelected([])
        return
      }
      const start = added.length ? 30 : 0
      const blob = await combinedXlsx(next,{ signal:job.signal,
        progress:(n,total)=>setProgress(start + n/total*(100-start)) })
      job.signal.throwIfAborted()
      const link = document.createElement('a')
      const url = URL.createObjectURL(blob)
      link.href = url
      link.download = 'dashboard-tables.xlsx'
      document.body.append(link)
      link.click()
      link.remove()
      setTimeout(()=>URL.revokeObjectURL(url),30000)
      setParts([])
      close()
    } catch (e) {
      if (!job.signal.aborted) setError(e instanceof Error ? e.message : t.screenFailed)
    } finally {
      if (!job.signal.aborted) setProgress(null)
    }
  }

  if (!active) return null
  return <>
    <button type="button" className="report-excel" aria-haspopup="dialog" onClick={()=>{
      setSources(handle.current?.excelSources() ?? [])
      dialog.current?.showModal()
    }}><BookOpen size={15} aria-hidden="true"/>{t.bookTitle}{parts.length ? ' · '+parts.length : ''}</button>
    <dialog ref={dialog} className="screen-preview report-book" aria-labelledby="book-title" aria-describedby="book-note"
      onKeyDown={event=>event.stopPropagation()} onCancel={event=>{event.preventDefault();close()}}>
      <div className="screen-heading">
        <div><h2 id="book-title">{t.bookTitle}</h2><p id="book-note">{t.bookNote}</p></div>
        <button type="button" className="screen-close" aria-label={t.bookClose} onClick={close}><X size={18}/></button>
      </div>
      <div className="screen-list">
        {sources.length ? <>
          <p>{t.bookHint}</p>
          <section className="screen-card">
            {sources.map((source,i)=><label key={i}>
              <input type="checkbox" disabled={running} checked={selected.includes(source)}
                onChange={e=>setSelected(e.target.checked ? [...selected,source] : selected.filter(x=>x!==source))}/>
              <div><strong>{caption(source)}</strong><p>{source.fields}</p></div>
            </label>)}
          </section>
          <button type="button" className="button button-secondary book-add" disabled={running || !selected.length}
            onClick={()=>void run(false)}>{t.bookAdd} · {selected.length}</button>
        </> : <p>{t.bookEmpty}</p>}
        {!!parts.length && <section className="screen-card">
          <h3>{t.bookSheets} · {parts.length}</h3>
          {parts.map(({metadata:m,count,caption},i)=><div className="book-row" key={i}>
            <div>{i+1}. {caption}<p>{t.screenRows} {count} {m.truncated && t.bookPartial}</p></div>
            <button type="button" className="screen-close" disabled={running} aria-label={t.bookRemove+' '+(i+1)}
              onClick={()=>setParts(parts.filter((_,j)=>i!==j))}><X size={16}/></button>
          </div>)}
        </section>}
      </div>
      <div className="screen-footer">
        {error ? <span role="alert">{error}</span> : running ? <progress value={progress} max={100}/> :
          <span>{t.bookSheets} · {parts.length+selected.length}</span>}
        <button type="button" className="button button-secondary" onClick={close}>{running ? t.cancel : t.bookClose}</button>
        <button type="button" className="button button-primary book-save" disabled={running || !(parts.length+selected.length)}
          onClick={()=>void run(true)}>{t.screenSave}</button>
      </div>
    </dialog>
  </>
}
