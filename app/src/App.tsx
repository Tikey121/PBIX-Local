import { offlineOnly } from './offline'
import { beginExport, type PbixFile } from 'pbixview'
import { useCallback, useEffect, useLayoutEffect, useEffectEvent, useRef, useState } from 'react'
import PbixWorker from 'pbixview/worker?worker'
import {
  Settings, Star, Activity, House,
  Bookmark,
  Check,
  ChevronRight,
  Download,
  PanelsTopLeft,
  FileUp,
  FolderOpen,
  HardDrive,
  Layers3,
  LoaderCircle,
  LockKeyhole,
  MousePointer2,
  ShieldCheck,
  SlidersHorizontal,
  Table2,
  X,
} from 'lucide-react'
import './App.css'
import './exports.css'
import './workspace.css'
import { createPortal } from 'react-dom'
import { Library, Preferences } from './WorkspacePanels'
import { diagnostics, initialProfile, launch, labels, persist, remember, type Item } from './workspace'
import { EngineView, type OpenedFile } from './EngineView'
import { AuthorSignature } from './AuthorSignature'
import logo from './assets/pbix-local.png?inline'
import { LanguageSwitcher } from './LanguageSwitcher'
import { allHtmlExports } from './exportModes'
import { GoExport } from './GoExport'
import { SelectionPreview } from './SelectionPreview'
import { snapshot, type Snapshot } from './visibleData'
import { exportInteractiveHtml } from './exportHtml'
import { formatBytes, getShellStrings, type ShellStrings } from './i18n'
import { droppedFolder, ProjectError, selectedFolder } from './project'

type Session = {
  id:number
  opened:OpenedFile
  item:Item
  host:HTMLDivElement
  loaded?:PbixFile|null
  ready?:boolean
  saveState:boolean
  stateRef:{current:(()=>string)|null}
  pictureRef:{current:(()=>string[])|null}
  onLoaded:(model:PbixFile|null)=>void
  onReady:(file:OpenedFile|null)=>void
}

const workerFactory = () => new PbixWorker()

function App() {
  const [profile,change] = useState(initialProfile)
  const [saved,setSaved] = useState(true)
  const {language,theme} = profile
  const l = labels(language)
  const [tabs,setTabs] = useState<Session[]>([])
  const [active,activate] = useState<number>()
  const tab = tabs.find(entry=>entry.id===active)
  const opened = tab?.opened
  const hasReport = !!tab?.loaded?.report?.pages.length
  const [results,setResults] = useState<ReturnType<typeof diagnostics>>([])
  const settings = useRef<HTMLDialogElement>(null)
  const check = useRef<HTMLDialogElement>(null)
  const dock = useRef<HTMLDivElement>(null)
  const [missing,setMissing] = useState(false)
  const [progress,setProgress] = useState<number>()
  const [dragging, setDragging] = useState(false)
  const [reading, setReading] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [light, setLight] = useState(true)
  const [notice, setNotice] = useState<keyof ShellStrings | ''>('')
  const request = useRef(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const folderRef = useRef<HTMLInputElement>(null)
  const exportDialog = useRef<HTMLDialogElement>(null)
  const [links,setLinks] = useState<string[]>([])
  const [includeImages,setIncludeImages] = useState(false)
  const [selection, setSelection] = useState<Snapshot | null>(null)
  const shellRef = useRef<HTMLElement>(null)
  const dragDepth = useRef(0)
  const t = getShellStrings(language)

  const capabilities = [
    { icon: SlidersHorizontal, title: t.capFilters, text: t.capFiltersText },
    { icon: MousePointer2, title: t.capLinked, text: t.capLinkedText },
    { icon: Layers3, title: t.capDrill, text: t.capDrillText },
    { icon: Bookmark, title: t.capBookmarks, text: t.capBookmarksText },
    { icon: Table2, title: t.capData, text: t.capDataText },
  ]

  useLayoutEffect(()=>{
    const media = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => { document.documentElement.dataset.theme = theme==='system' ? (media.matches?'dark':'light') : theme }
    apply()
    media.addEventListener('change',apply)
    return ()=>media.removeEventListener('change',apply)
  },[theme])

  useEffect(()=>{
    document.documentElement.lang = profile.language
    const success = persist(profile)
    const timer = setTimeout(()=>setSaved(success),0)
    return ()=>clearTimeout(timer)
  },[profile])

  const host = tab?.host
  // Keep each React tree and its worker alive. Only the active report belongs
  // to the document, including for focus, screen export and permission prompts.
  useLayoutEffect(()=>{
    if (!host || !dock.current) return
    dock.current.append(host)
    document.querySelector('.workspace-tabs [aria-current=true]')?.scrollIntoView({block:'nearest',inline:'nearest'})
    return ()=>host.remove()
  },[host])

  const chooseFile = () => inputRef.current?.click()

  useEffect(() => {
    if (notice !== 'exportReady') return
    const timer = window.setTimeout(() => setNotice(''), 3600)
    return () => window.clearTimeout(timer)
  }, [notice])

  const switchTo = (id?:number) => {
    setNotice('')
    setMissing(false)
    setSelection(null)
    setLinks([])
    setIncludeImages(false)
    activate(id)
  }

  const update = useCallback((id:number,patch:Partial<Session>)=>{
    setTabs(list=>list.map(entry=>entry.id===id ? {...entry,...patch} : entry))
  },[])

  const read = async (load:()=>Promise<OpenedFile & {source?:string}>, reopening=false) => {
    const id = ++request.current
    setNotice('')
    setMissing(false)
    setProgress(undefined)
    setReading(true)
    try {
      const {source,...file} = await load()
      if (request.current !== id) return
      const {name,size} = file
      if (!size) return setNotice('emptyFile')
      const item = {id:source || 'pick:'+name+':'+size,name,size}
      const opened = {...file,id}
      const host = document.createElement('div')
      host.className = 'report-host'
      let firstLoad = true
      const entry:Session = {
        id,opened,host,item,saveState:true,
        stateRef:{current:null},pictureRef:{current:null},
        onLoaded:loaded=>update(id,{loaded}),
        onReady:ready=>{
          update(id,ready?{ready:true}:{ready:false,loaded:undefined})
          if (ready && firstLoad) {
            firstLoad = false
            change(previous=>remember(previous,item))
          }
        },
      }
      setTabs(list=>[...list.filter(t=>t.id!==active || t.loaded!==null),entry])
      switchTo(id)
    } catch (e) {
      if (request.current !== id) return
      if (reopening) setMissing(true)
      else setNotice(e instanceof ProjectError ? e.code : 'readFailed')
    } finally {
      if (request.current === id) setReading(false)
    }
  }

  const openFile = (file?: File) => {
    if (!file) return
    if (/\.pbip$/i.test(file.name)) return setNotice('projectPointer')
    if (!/\.(pbix|pbit|zip)$/i.test(file.name)) return setNotice('invalidType')
    if (!file.size) return setNotice('emptyFile')
    void read(async () => {
      const source = window.pbixDesktop?.identify(file)
      const bytes = await new Promise<Uint8Array>((resolve,reject)=>{
        const reader = new FileReader()
        reader.onprogress = e=>{ if (e.lengthComputable) setProgress(e.loaded/e.total) }
        reader.onerror = reader.onabort = reject
        reader.onload = ()=>resolve(new Uint8Array(reader.result as ArrayBuffer))
        reader.readAsArrayBuffer(file)
      })
      return {bytes, name:file.name, size:file.size, source}
    })
  }

  const reopen = (id:string) => {
    const existing = tabs.find(t=>t.item.id===id && t.ready)
    if (existing) return switchTo(existing.id)
    void read(async()=>{
      const file = await window.pbixDesktop?.reopen(id)
      if (!file) throw new Error()
      return {...file,size:file.bytes.byteLength,source:id}
    },true)
  }
  const startup = useEffectEvent(()=>{ if (launch) reopen(launch) })
  useEffect(()=>{
    const timer = setTimeout(startup,0)
    return ()=>clearTimeout(timer)
  },[])

  const closeFile = () => {
    const rest = tabs.filter(t=>t!==tab)
    setTabs(rest)
    switchTo(rest.at(-1)?.id)
    if (document.fullscreenElement) void document.exitFullscreen()
  }

  const pin = (item:Item)=>change(old=>remember(old,item,true))
  const favorite = profile.items.some(i=>i.id===tab?.item.id && i.favorite)
  const busy = reading || exporting

  const askExport = (reportOnly: boolean) => {
    setIncludeImages(false)
    setLinks(reportOnly ? tab?.pictureRef.current?.() ?? [] : [])
    setLight(reportOnly || !allHtmlExports)
    exportDialog.current?.showModal()
  }

  const exportHtml = async () => {
    if (!opened || !tab?.ready || reading || exporting || (light && !hasReport)) return
    const task = beginExport(shellRef.current!, light ? 'HTML Light' : 'HTML', t.cancel)
    setExporting(true)
    setNotice('')
    try {
      const permitted = new Set(tab?.pictureRef.current?.() ?? [])
      const images=includeImages ? links.filter(url=>permitted.has(url)) : []
      const count=await exportInteractiveHtml(opened, language, task, tab.saveState ? tab.stateRef.current?.() : undefined, light,images)
      setNotice(count<images.length?'partialImages':'exportReady')
    } catch {
      if (!task.signal.aborted) setNotice('exportFailed')
    } finally {
      task.close()
      setExporting(false)
    }
  }

  const onDrop = (event: React.DragEvent) => {
    event.preventDefault()
    dragDepth.current = 0
    setDragging(false)
    if (busy) return
    const entry = event.dataTransfer.items[0]?.webkitGetAsEntry?.()
    if (entry?.isDirectory) void read(() => droppedFolder(entry as FileSystemDirectoryEntry))
    else openFile(event.dataTransfer.files[0])
  }

  return (
    <main ref={shellRef} className={`app-shell ${opened ? 'is-open' : ''}`}>
      <input
        ref={inputRef}
        className="visually-hidden"
        type="file"
        accept=".pbix,.pbit,.pbip,.zip"
        onChange={(event) => {
          void openFile(event.target.files?.[0])
          event.target.value = ''
        }}
      />

      <input
        ref={el => { folderRef.current = el; if (el) el.webkitdirectory = true }}
        type="file"
        hidden
        aria-label={t.openProject}
        onChange={event => {
          const files = Array.from(event.target.files ?? [])
          if (files.length) void read(() => selectedFolder(files))
          event.target.value = ''
        }}
      />

      <header className="topbar">
        <button className="brand" type="button" disabled={busy} onClick={()=>switchTo()} aria-label={t.brandHome}>
          <img className="brand-mark" src={logo} alt="" />
          <span className="brand-name">PBIX <strong>LOCAL</strong></span>
        </button>

        {opened ? (
          <div className="file-summary" title={opened.name}>
            {tab.ready && <button className="star" title={favorite?l.unpin:l.pin} aria-pressed={favorite} onClick={()=>pin(tab.item)}><Star size={17}/></button>}
            <span className="file-summary-name">{opened.name}</span>
            <span className="file-summary-size">{formatBytes(opened.size, language)}</span>
          </div>
        ) : (
          <div className="local-status"><span aria-hidden="true" /> {offlineOnly ? t.offlineOnly : t.localStatus}</div>
        )}

        <div className="topbar-actions">
          <button className="button button-quiet settings-button" aria-haspopup="dialog" title={l.settings} aria-label={l.settings} onClick={()=>settings.current?.showModal()}><Settings size={18}/></button>
          <LanguageSwitcher language={language} label={t.language} onChange={language=>change({...profile,language})} />
          {tab && <button className="button button-quiet compatibility" aria-haspopup="dialog" disabled={tab.loaded===undefined} title={l.check} aria-label={l.check} onClick={()=>{
            setResults(diagnostics(tab.loaded ?? null,tab.host,language))
            check.current?.showModal()
          }}><Activity size={18}/><span>{l.check}</span></button>}
          {opened && (
            <>
              {allHtmlExports && <button className="button button-quiet export-button" type="button" onClick={() => askExport(false)} disabled={exporting || reading || !tab?.ready} title={t.exportHtml} aria-label={t.exportHtml} aria-haspopup="dialog">
                {exporting && !light ? <LoaderCircle className="spin" size={17} /> : <Download size={17} />}
                <span>{exporting && !light ? t.exportingHtml : t.exportHtml}</span>
              </button>}
              <button className="button button-quiet export-light" type="button" onClick={() => askExport(true)} disabled={exporting || reading || !tab?.ready || !hasReport} title={t.lightHint} aria-label="HTML Light" aria-haspopup="dialog">
                {exporting && light ? <LoaderCircle className="spin" size={17} /> : <PanelsTopLeft size={17} />}
                <span>HTML Light</span>
              </button>
              {allHtmlExports && <GoExport key={opened.id} disabled={exporting || reading || !tab?.ready || !hasReport} language={language} t={t} />}
              <button className="button button-quiet close-button" type="button" onClick={closeFile} aria-label={t.closeFile} disabled={busy} title={t.closeFile}>
                <X size={18} /><span>{t.close}</span>
              </button>
            </>
          )}
          <button className="button button-primary open-button" type="button" onClick={chooseFile} disabled={reading || exporting} aria-label={opened ? t.openAnother : t.open}>
            {reading ? <LoaderCircle className="spin" size={17} /> : <FolderOpen size={17} />}
            <span>{opened ? t.openAnother : t.open}</span>
          </button>
        </div>
      </header>
      <Preferences profile={profile} change={change} dialog={settings} saved={saved}/>
      <dialog className="workspace-dialog online-dialog" aria-labelledby="check-title" ref={check} onClose={()=>setResults([])}>
        <button className="dialog-close" aria-label={t.close} onClick={()=>check.current?.close()}><X size={18}/></button>
        <h2 id="check-title">{l.check}</h2>
        <p><b>{opened?.name}</b><br/> {language==='ru'?'Проверены структура файла и предупреждения в текущем виде. Сверяйте важные итоги с Power BI.':'Based on file structure and warnings in the current view. Values have not been compared with Power BI.'}</p>
        {results.map(({icon:Icon,label,lines})=><section key={label}><h3><Icon size={18}/>{label}</h3>
          {lines.length ? <ul>{lines.map((text,i)=><li key={i}>{text}</li>)}</ul> : <p>—</p>}</section>)}
      </dialog>
      {(tabs.length>1 || (!tab && tabs.length>0)) && <nav className="workspace-tabs" aria-label={l.tabs}>
        <button disabled={busy} title={l.home} aria-current={!tab} onClick={()=>switchTo()}><House size={16}/></button>
        {tabs.map(entry=><button key={entry.id} disabled={busy} title={entry.opened.name} aria-current={entry===tab}
          onClick={()=>switchTo(entry.id)}>{entry.opened.name}{tabs.some(other=>other!==entry && other.opened.name===entry.opened.name) && ' · '+entry.id}</button>)}
      </nav>}
      {(reading || (tab && tab.loaded===undefined)) && <div className="load-progress" role="status">
        {reading?t.reading:l.loading}<progress aria-label={reading?t.reading:l.loading} value={reading?progress:undefined} max={1}/>
      </div>}
      {missing && <div role="alert" className="notice">{l.missing}<button aria-label={t.close} onClick={()=>setMissing(false)}><X size={16}/></button></div>}

      {opened && (
        <dialog key={tab.id} ref={exportDialog} className="online-dialog export-confirm" aria-labelledby="export-title" aria-describedby="export-warning export-privacy">
          <span className="dialog-icon" aria-hidden="true"><LockKeyhole size={24} /></span>
          <h2 id="export-title">{light ? t.lightTitle : t.confirmTitle}</h2>
          <p id="export-warning">{light ? t.lightWarning : t.confirmWarning}</p>
          <p id="export-privacy">{t.confirmPrivacy}</p>
          <div className="dialog-hosts">{opened.name}</div>
          <label className="save-state"><input type="checkbox" checked={tab.saveState} onChange={e=>update(tab.id,{saveState:e.target.checked})} />{t.saveState}</label>
          {light && links.length>0 && <label className="save-state">
            <input type="checkbox" checked={includeImages} onChange={e=>setIncludeImages(e.target.checked)} />
            <span>{t.includeImages} ({links.length>256?'256+':links.length})<br/>{[...new Set(links.map(url=>new URL(url).host))].join(', ')}</span>
          </label>}
          {light && <button type="button" className="selection-open" onClick={() => {
            exportDialog.current?.close()
            const viewer = tab.host.querySelector<HTMLElement>('.pbix-viewer')
            try {
              if (viewer) setSelection(snapshot(viewer))
            } catch {
              setSelection({blocks: [], busy: true, skipped: 0})
            }
          }}>{t.selectionOpen}</button>}
          <div className="dialog-actions">
            <button className="button button-secondary" type="button" autoFocus onClick={() => exportDialog.current?.close()}>{t.cancel}</button>
            <button className="button button-primary" type="button" onClick={() => {
              exportDialog.current?.close()
              void exportHtml()
            }}>{light ? t.lightSave : t.confirmSave}</button>
          </div>
        </dialog>
      )}

      {opened && selection && <SelectionPreview data={selection} language={language} dismiss={() => setSelection(null)} />}

      {notice && (
        <div className="notice" role={notice === 'exportReady' ? 'status' : 'alert'}>
          <span>{t[notice]}</span>
          {notice === 'projectPointer' && <button type="button" className="folder-action" onClick={() => folderRef.current?.click()}>{t.openProject}</button>}
          <button type="button" onClick={() => setNotice('')} aria-label={t.dismissNotice}><X size={17} /></button>
        </div>
      )}

      {!opened ? (
        <section
          className={`welcome ${dragging ? 'is-dragging' : ''}`}
          onDragEnter={(event) => {
            event.preventDefault()
            dragDepth.current += 1
            setDragging(true)
          }}
          onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy' }}
          onDragLeave={(event) => {
            event.preventDefault()
            dragDepth.current -= 1
            if (dragDepth.current <= 0) { dragDepth.current = 0; setDragging(false) }
          }}
          onDrop={onDrop}
        >
          <div className="welcome-main">
            <div className="intro">
              <div className="eyebrow"><HardDrive size={15} /> {t.eyebrow}</div>
              <h1>{t.heroA}<br /><span>{t.heroB}</span></h1>
              <p>{t.intro}</p>
            </div>

            <button className="dropzone" type="button" onClick={chooseFile} disabled={reading}>
              <span className="dropzone-icon" aria-hidden="true">
                {reading ? <LoaderCircle className="spin" size={30} /> : <FileUp size={30} strokeWidth={1.6} />}
              </span>
              <span className="dropzone-copy">
                <strong>{reading ? t.reading : t.drop}</strong>
                <span>{t.choose}</span>
              </span>
              <span className="dropzone-arrow" aria-hidden="true"><ChevronRight size={22} /></span>
            </button>

            <div className="format-row" aria-label={t.formats}>
              <span>{t.supported}</span>
              <b>.PBIX</b><b>.PBIT</b><b>PBIP / ZIP</b>
            </div>
            <button className="button button-secondary project-button" type="button" disabled={reading} onClick={() => folderRef.current?.click()}>
              <FolderOpen size={17} aria-hidden="true" /> {t.openProject}
            </button>
          </div>

          <aside className="capabilities" aria-label={t.capabilities}>
            {profile.items.length>0 ? <Library profile={profile} change={change} pin={pin} open={item=>{
              if (busy) return
              if (item.id.startsWith('pick:')) {
                if (/\.pbip$/i.test(item.name)) folderRef.current?.click()
                else chooseFile()
              } else reopen(item.id)
            }}/> : <>
            <div className="capabilities-heading">
              <span>{t.capabilitiesEyebrow}</span>
              <h2>{t.capabilitiesTitle}</h2>
            </div>
            <div className="capability-list">
              {capabilities.map(({ icon: Icon, title, text }) => (
                <div className="capability" key={title}>
                  <Icon size={19} strokeWidth={1.7} aria-hidden="true" />
                  <div><h3>{title}</h3><p>{text}</p></div>
                  <Check className="capability-check" size={16} aria-hidden="true" />
                </div>
              ))}
            </div>
            </>}
            <div className="privacy-note">
              <ShieldCheck size={22} strokeWidth={1.6} aria-hidden="true" />
              <div><strong>{t.privacy}</strong><p>{t.privacyText}</p></div>
            </div>
          </aside>

          <footer className="welcome-footer">
            <span><LockKeyhole size={14} /> {t.memory}</span>
            <AuthorSignature t={t} />
          </footer>
        </section>
      ) : (
        <div className="report-dock" ref={dock}/>
      )}
      {tabs.map(entry=>createPortal(
        <EngineView opened={entry.opened} language={language} workerFactory={workerFactory}
          onReady={entry.onReady} onLoaded={entry.onLoaded} stateRef={entry.stateRef} pictureRef={entry.pictureRef}/>,
        entry.host,entry.id))}
    </main>
  )
}

export default App
