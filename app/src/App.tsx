import { offlineOnly } from './offline'
import { beginExport } from 'pbixview'
import { useCallback, useEffect, useRef, useState } from 'react'
import PbixWorker from 'pbixview/worker?worker'
import {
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
import { EngineView, type OpenedFile } from './EngineView'
import { AuthorSignature } from './AuthorSignature'
import logo from './assets/pbix-local.png?inline'
import { LanguageSwitcher } from './LanguageSwitcher'
import { allHtmlExports } from './exportModes'
import { GoExport } from './GoExport'
import { SelectionPreview } from './SelectionPreview'
import { snapshot, type Snapshot } from './visibleData'
import { exportInteractiveHtml } from './exportHtml'
import { formatBytes, getInitialLanguage, getShellStrings, type Language, type ShellStrings } from './i18n'
import { droppedFolder, ProjectError, selectedFolder } from './project'

function App() {
  const [opened, setOpened] = useState<OpenedFile | null>(null)
  const [language, setLanguage] = useState<Language>(getInitialLanguage)
  const [dragging, setDragging] = useState(false)
  const [reading, setReading] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [light, setLight] = useState(true)
  const [hasReport, setHasReport] = useState(false)
  const [notice, setNotice] = useState<keyof ShellStrings | ''>('')
  const [ready, setReady] = useState<OpenedFile | null>(null)
  const htmlTask = useRef<ReturnType<typeof beginExport> | null>(null)
  const request = useRef(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const folderRef = useRef<HTMLInputElement>(null)
  const exportDialog = useRef<HTMLDialogElement>(null)
  const stateRef = useRef<(() => string) | null>(null)
  const pictureRef = useRef<(() => string[]) | null>(null)
  const [links,setLinks] = useState<string[]>([])
  const [includeImages,setIncludeImages] = useState(false)
  const [selection, setSelection] = useState<Snapshot | null>(null)
  const saveState = useRef<HTMLInputElement>(null)
  const shellRef = useRef<HTMLElement>(null)
  const dragDepth = useRef(0)
  const workerFactory = useCallback(() => new PbixWorker(), [])
  const t = getShellStrings(language)

  const capabilities = [
    { icon: SlidersHorizontal, title: t.capFilters, text: t.capFiltersText },
    { icon: MousePointer2, title: t.capLinked, text: t.capLinkedText },
    { icon: Layers3, title: t.capDrill, text: t.capDrillText },
    { icon: Bookmark, title: t.capBookmarks, text: t.capBookmarksText },
    { icon: Table2, title: t.capData, text: t.capDataText },
  ]

  useEffect(() => {
    document.documentElement.lang = language
    try {
      localStorage.setItem('pbix-language', language)
    } catch {
      // Language still works when browser storage is unavailable.
    }
  }, [language])

  const chooseFile = () => inputRef.current?.click()

  useEffect(() => {
    if (notice !== 'exportReady') return
    const timer = window.setTimeout(() => setNotice(''), 3600)
    return () => window.clearTimeout(timer)
  }, [notice])

  const read = async (load: () => Promise<OpenedFile>) => {
    const id = ++request.current
    setNotice('')
    setReading(true)
    try {
      const next = await load()
      if (request.current !== id) return
      setReady(null)
      setHasReport(false)
      setOpened({ ...next, id })
    } catch (e) {
      if (request.current === id) setNotice(e instanceof ProjectError ? e.code : 'readFailed')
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
      const bytes = new Uint8Array(await file.arrayBuffer())
      return { bytes, name: file.name, size: file.size }
    })
  }

  const closeFile = useCallback(() => {
    htmlTask.current?.cancel()
    request.current++
    setReading(false)
    setReady(null)
    setSelection(null)
    setOpened(null)
    setNotice('')
    if (document.fullscreenElement) void document.exitFullscreen()
  }, [])

  const askExport = (reportOnly: boolean) => {
    setIncludeImages(false)
    setLinks(reportOnly ? pictureRef.current?.() ?? [] : [])
    setLight(reportOnly || !allHtmlExports)
    exportDialog.current?.showModal()
  }

  const exportHtml = async () => {
    if (!opened || ready !== opened || reading || exporting || (light && !hasReport)) return
    const task = beginExport(shellRef.current!, light ? 'HTML Light' : 'HTML', t.cancel)
    htmlTask.current = task
    setExporting(true)
    setNotice('')
    try {
      const permitted = new Set(pictureRef.current?.() ?? [])
      const images=includeImages ? links.filter(url=>permitted.has(url)) : []
      const count=await exportInteractiveHtml(opened, language, task, saveState.current?.checked ? stateRef.current?.() : undefined, light,images)
      setNotice(count<images.length?'partialImages':'exportReady')
    } catch {
      if (!task.signal.aborted) setNotice('exportFailed')
    } finally {
      task.close()
      htmlTask.current = null
      setExporting(false)
    }
  }

  const onDrop = (event: React.DragEvent) => {
    event.preventDefault()
    dragDepth.current = 0
    setDragging(false)
    if (reading) return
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
        <button className="brand" type="button" onClick={closeFile} aria-label={t.brandHome}>
          <img className="brand-mark" src={logo} alt="" />
          <span className="brand-name">PBIX <strong>LOCAL</strong></span>
        </button>

        {opened ? (
          <div className="file-summary" title={opened.name}>
            <span className="file-summary-name">{opened.name}</span>
            <span className="file-summary-size">{formatBytes(opened.size, language)}</span>
          </div>
        ) : (
          <div className="local-status"><span aria-hidden="true" /> {offlineOnly ? t.offlineOnly : t.localStatus}</div>
        )}

        <div className="topbar-actions">
          <LanguageSwitcher language={language} label={t.language} onChange={setLanguage} />
          {opened && (
            <>
              {allHtmlExports && <button className="button button-quiet export-button" type="button" onClick={() => askExport(false)} disabled={exporting || reading || ready !== opened} title={t.exportHtml} aria-label={t.exportHtml} aria-haspopup="dialog">
                {exporting && !light ? <LoaderCircle className="spin" size={17} /> : <Download size={17} />}
                <span>{exporting && !light ? t.exportingHtml : t.exportHtml}</span>
              </button>}
              <button className="button button-quiet export-light" type="button" onClick={() => askExport(true)} disabled={exporting || reading || ready !== opened || !hasReport} title={t.lightHint} aria-label="HTML Light" aria-haspopup="dialog">
                {exporting && light ? <LoaderCircle className="spin" size={17} /> : <PanelsTopLeft size={17} />}
                <span>HTML Light</span>
              </button>
              {allHtmlExports && <GoExport key={opened.id} disabled={exporting || reading || ready !== opened || !hasReport} language={language} t={t} />}
              <button className="button button-quiet close-button" type="button" onClick={closeFile} title={t.closeFile}>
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

      {opened && (
        <dialog ref={exportDialog} className="online-dialog export-confirm" aria-labelledby="export-title" aria-describedby="export-warning export-privacy">
          <span className="dialog-icon" aria-hidden="true"><LockKeyhole size={24} /></span>
          <h2 id="export-title">{light ? t.lightTitle : t.confirmTitle}</h2>
          <p id="export-warning">{light ? t.lightWarning : t.confirmWarning}</p>
          <p id="export-privacy">{t.confirmPrivacy}</p>
          <div className="dialog-hosts">{opened.name}</div>
          <label className="save-state"><input type="checkbox" defaultChecked ref={saveState} />{t.saveState}</label>
          {light && links.length>0 && <label className="save-state">
            <input type="checkbox" checked={includeImages} onChange={e=>setIncludeImages(e.target.checked)} />
            <span>{t.includeImages} ({links.length>256?'256+':links.length})<br/>{[...new Set(links.map(url=>new URL(url).host))].join(', ')}</span>
          </label>}
          {light && <button type="button" className="selection-open" onClick={() => {
            exportDialog.current?.close()
            const viewer = shellRef.current?.querySelector<HTMLElement>('.pbix-viewer')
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
        <EngineView key={opened.id} opened={opened} language={language} workerFactory={workerFactory} onReady={setReady} onHasReport={setHasReport} stateRef={stateRef} pictureRef={pictureRef} />
      )}
    </main>
  )
}

export default App
