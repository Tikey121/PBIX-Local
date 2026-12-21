import { useEffect, useRef, useState, type RefObject } from 'react'
import { ChevronDown, ChevronUp, Search, Settings2, X } from 'lucide-react'
import { getShellStrings, type Language, type ShellStrings } from './i18n'
import { savePng, setupPrint } from './lightCapture'

type Props = {
  language: Language
  stateRef: RefObject<(() => string) | null>
  storageKey: string
  notify: (msg: string) => void
}

function TableSearch({t,close}: {t: ShellStrings; close: () => void}) {
  const [query,setQuery] = useState('')
  const [position,setPosition] = useState(0)
  const [cells,setCells] = useState<HTMLElement[]>([])
  const current = position % (cells.length || 1)
  useEffect(() => {
    const viewer = document.querySelector('.pbix-viewer')!
    const term = query.trim().toLowerCase()
    let last: HTMLElement[] | undefined
    const update = () => {
      const area = viewer.querySelector('.pv-focus') ?? viewer.querySelector('.pv-stage')
      const matches = term && area ? [...area.querySelectorAll<HTMLElement>('.pv-table :is(td,th)')]
        .filter(cell => cell.textContent?.toLowerCase().includes(term) && cell.getClientRects().length &&
          cell.innerText.toLowerCase().includes(term)) : []
      // Scrolling also hides tooltips. Keep the active hit unless the
      // result list itself changed (filter, page or matrix expansion).
      if (last && matches.length === last.length && matches.every((v,i)=>v===last![i])) return
      last = matches
      setPosition(0)
      setCells(matches)
    }
    const observer = new MutationObserver(update)
    observer.observe(viewer,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['hidden']})
    const timer = window.setTimeout(update,100)
    return () => { clearTimeout(timer); observer.disconnect() }
  },[query])
  useEffect(() => {
    const match = cells[current]
    if (!match) return
    match.classList.add('light-found')
    match.scrollIntoView({block:'center',inline:'center'})
    return () => { match.classList.remove('light-found') }
  },[cells,current])
  const move = (delta: number) => setPosition((current+delta+cells.length) % (cells.length || 1))
  return <div className="light-search">
    <input autoFocus type="search" aria-label={t.findTable} placeholder={t.findTable} value={query}
      onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{
        if (e.key==='Enter') move(e.shiftKey ? -1 : 1)
        if (e.key==='Escape') { e.preventDefault(); e.stopPropagation(); close() }
      }} />
    <output>{cells.length ? current+1 : 0} / {cells.length}</output>
    <button disabled={!cells.length} aria-label={t.previousMatch} onClick={()=>move(-1)}><ChevronUp /></button>
    <button disabled={!cells.length} aria-label={t.nextMatch} onClick={()=>move(1)}><ChevronDown /></button>
    <button aria-label={t.close} onClick={close}><X /></button>
  </div>
}

export function LightTools({language,stateRef,storageKey,notify}: Props) {
  const t = getShellStrings(language)
  const menu = useRef<HTMLDivElement>(null)
  const picker = useRef<HTMLDialogElement>(null)
  const [search,setSearch] = useState(false)
  const [visuals,setVisuals] = useState<HTMLElement[]>([])
  useEffect(setupPrint,[])
  const persist = (save: boolean) => {
    menu.current?.hidePopover()
    try {
      if (save) {
        const state = stateRef.current?.()
        if (!state || !JSON.parse(state).page || !storageKey) throw Error()
        localStorage.setItem(storageKey, JSON.stringify({language,state}))
      } else localStorage.removeItem(storageKey)
      notify(save ? t.remembered : t.forgotten)
    } catch { notify(t.storageError) }
  }
  const download = async (visual: HTMLElement) => {
    picker.current?.close()
    try { await savePng(visual) } catch { notify(t.pngError) }
  }
  const choose = () => {
    menu.current?.hidePopover()
    const focus = document.querySelector<HTMLElement>('.pv-focus')
    if (focus) return void download(focus)
    const list = [...document.querySelectorAll<HTMLElement>('.pv-stage > .pv-canvas > .pv-v:not(.pv-plain)')]
      .filter(v=>v.offsetWidth && v.offsetHeight && !v.querySelector('iframe'))
    if (!list.length) return notify(t.pngError)
    setVisuals(list)
    picker.current?.showModal()
  }
  return <>
    <button className="light-trigger" aria-label={t.findTable} title={t.findTable} aria-expanded={search}
      onClick={()=>setSearch(!search)}><Search size={18}/></button>
    <button className="light-trigger" popoverTarget="light-menu" aria-label={t.lightTools} title={t.lightTools}>
      <Settings2 size={19}/> <span>{t.lightTools}</span>
    </button>
    <div ref={menu} popover="auto" id="light-menu">
      <button onClick={choose}>{t.choosePng}</button>
      <button onClick={()=>{menu.current?.hidePopover(); window.print()}}>{t.printPage}</button>
      <button title={t.rememberHint} onClick={()=>persist(true)}>{t.rememberView}</button>
      <button onClick={()=>persist(false)}>{t.forgetView}</button>
    </div>
    {search && <TableSearch t={t} close={()=>setSearch(false)}/>}
    <dialog className="screen-preview png-picker" ref={picker} aria-labelledby="png-heading" onClose={()=>setVisuals([])}>
      <div className="screen-heading"><h2 id="png-heading">{t.choosePng}</h2>
        <button aria-label={t.cancel} onClick={()=>picker.current?.close()}><X/></button></div>
      <div className="screen-list">
        {visuals.map((v,i)=><button key={i} onClick={()=>download(v)}>
          {i+1}. {v.querySelector<HTMLElement>('.pv-title,.pv-label,.pv-value,.pv-slicehead')?.innerText.trim() ||
            v.innerText.trim().slice(0,70) || t.screenBlock}
        </button>)}
      </div>
    </dialog>
  </>
}
