import { useEffect, useRef, useState, type RefObject } from 'react'
import { FileSpreadsheet, X } from 'lucide-react'
import { screenWorkbook } from 'pbixview'
import { snapshot, type Snapshot } from './visibleData'
import type { ShellStrings } from './i18n'

type Props = { viewer: RefObject<HTMLElement | null>; t: ShellStrings }

export function ScreenExcel({ viewer, t }: Props) {
  const [preview,setPreview] = useState<Snapshot | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const open = () => {
    const root = viewer.current
    if (!root) return
    try {
      setPreview(snapshot(root))
    } catch {
      setPreview({blocks:[],busy:true,skipped:0})
    }
  }
  return (
    <>
      <button ref={trigger} className="screen-excel" type="button" aria-haspopup="dialog" onClick={open} title={t.screenHint}>
        <FileSpreadsheet size={15} aria-hidden="true" />{t.screenExcel}
      </button>
      {preview && <Preview data={preview} t={t} dismiss={() => {
        setPreview(null)
        trigger.current?.focus()
      }} />}
    </>
  )
}

function Preview({data,t,dismiss}: {data: Snapshot; t: ShellStrings; dismiss: () => void}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const controller = useRef<AbortController | null>(null)
  const [checked,setChecked] = useState(() => data.blocks.map(() => true))
  const [progress,setProgress] = useState<number | null>(null)
  const [failed,setFailed] = useState(false)
  const chosen = data.blocks.filter((_,index) => checked[index])
  const running = progress !== null

  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => { controller.current?.abort(); el.close() }
  }, [])

  const exportFile = async () => {
    if (!chosen.length || running) return
    const job = new AbortController()
    controller.current = job
    setFailed(false)
    setProgress(0)
    try {
      const blob = await screenWorkbook(chosen,{
        signal: job.signal,
        progress: (done,total) => setProgress(Math.floor(done * 100 / total)),
      })
      if (job.signal.aborted) return
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.download = 'dashboard-visible.xlsx'
      link.href = url
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url),30000)
      dismiss()
    } catch {
      if (!job.signal.aborted) setFailed(true)
    } finally {
      if (!job.signal.aborted) setProgress(null)
    }
  }

  return (
    <dialog ref={dialog} className="screen-preview" onKeyDown={event => event.stopPropagation()} onCancel={e => { e.preventDefault(); dismiss() }}
      aria-labelledby="screen-title" aria-describedby="screen-note">
      <div className="screen-heading">
        <div>
          <h2 id="screen-title">{t.screenTitle}</h2>
          <p id="screen-note">{t.screenNote}</p>
        </div>
        <button type="button" aria-label={t.cancel} className="screen-close" onClick={dismiss}><X size={18} /></button>
      </div>
      <div className="screen-list">
        {!data.blocks.length && <p role="alert">{data.busy ? t.screenBusy : t.screenEmpty}</p>}
        {data.skipped > 0 && <p className="screen-skip">{t.screenSkipped} {data.skipped}</p>}
        {data.blocks.map(({ title, headerRows, rows },index) => (
          <section className="screen-card" key={index}>
            <label>
              <input type="checkbox" checked={checked[index]} disabled={running} onChange={() =>
                setChecked(prev => prev.map((item,i) => i === index ? !item : item))} />
              <strong>{title || t.screenBlock + ' ' + (index+1)}</strong>
              <span>{t.screenRows} {rows.length-headerRows}</span>
            </label>
            <div className="screen-grid" tabIndex={0}>
              <table><tbody>
                {rows.map((row,i)=><tr key={i}>{row.map(({text},j)=>
                  i < headerRows ? <th key={j}>{text}</th> : <td key={j}>{text}</td>
                )}</tr>)}
              </tbody></table>
            </div>
          </section>
        ))}
      </div>
      <div className="screen-footer">
        {failed ? <span role="alert">{t.screenFailed}</span> :
          running ? <progress value={progress} max={100} /> :
          <span>{t.screenChosen} {chosen.length} / {data.blocks.length}</span>}
        <button type="button" className="button button-secondary" onClick={dismiss}>{t.cancel}</button>
        <button type="button" className="button button-primary screen-save" disabled={running || !chosen.length} onClick={exportFile}>
          <FileSpreadsheet size={16}/>{t.screenSave}
        </button>
      </div>
    </dialog>
  )
}
