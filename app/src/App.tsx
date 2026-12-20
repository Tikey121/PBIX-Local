import { useCallback, useEffect, useRef, useState } from 'react'
import PbixWorker from 'pbixview/worker?worker'
import {
  ArrowUpRight,
  Bookmark,
  Check,
  ChevronRight,
  Download,
  FileBarChart,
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
import { EngineView, type OpenedFile } from './EngineView'
import { LanguageSwitcher } from './LanguageSwitcher'
import { exportInteractiveHtml } from './exportHtml'
import { formatBytes, getInitialLanguage, getShellStrings, type Language } from './i18n'

function App() {
  const [opened, setOpened] = useState<OpenedFile | null>(null)
  const [language, setLanguage] = useState<Language>(getInitialLanguage)
  const [dragging, setDragging] = useState(false)
  const [reading, setReading] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [notice, setNotice] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const exportDialog = useRef<HTMLDialogElement>(null)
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

  const openFile = useCallback(async (file?: File) => {
    if (!file) return
    if (!/\.(pbix|pbit|pbip|zip)$/i.test(file.name)) {
      setNotice(t.invalidType)
      return
    }
    if (!file.size) {
      setNotice(t.emptyFile)
      return
    }
    setNotice('')
    setReading(true)
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      setOpened({ bytes, name: file.name, size: file.size })
    } catch {
      setNotice(t.readFailed)
    } finally {
      setReading(false)
    }
  }, [t.invalidType, t.emptyFile, t.readFailed])

  const closeFile = useCallback(() => {
    setOpened(null)
    setNotice('')
    if (document.fullscreenElement) void document.exitFullscreen()
  }, [])

  const exportHtml = async () => {
    if (!opened || exporting) return
    setExporting(true)
    setNotice('')
    try {
      await exportInteractiveHtml(opened, language)
      setNotice(t.exportReady)
    } catch {
      setNotice(t.exportFailed)
    } finally {
      setExporting(false)
    }
  }

  const onDrop = (event: React.DragEvent) => {
    event.preventDefault()
    dragDepth.current = 0
    setDragging(false)
    void openFile(event.dataTransfer.files[0])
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

      <header className="topbar">
        <button className="brand" type="button" onClick={closeFile} aria-label={t.brandHome}>
          <span className="brand-mark" aria-hidden="true"><FileBarChart size={22} strokeWidth={1.8} /></span>
          <span className="brand-name">PBIX <strong>LOCAL</strong></span>
        </button>

        {opened ? (
          <div className="file-summary" title={opened.name}>
            <span className="file-summary-name">{opened.name}</span>
            <span className="file-summary-size">{formatBytes(opened.size, language)}</span>
          </div>
        ) : (
          <div className="local-status"><span aria-hidden="true" /> {t.localStatus}</div>
        )}

        <div className="topbar-actions">
          <LanguageSwitcher language={language} label={t.language} onChange={setLanguage} />
          {opened && (
            <>
              <button className="button button-quiet export-button" type="button" onClick={() => exportDialog.current?.showModal()} disabled={exporting || reading} title={t.exportHtml} aria-label={t.exportHtml} aria-haspopup="dialog">
                {exporting ? <LoaderCircle className="spin" size={17} /> : <Download size={17} />}
                <span>{exporting ? t.exportingHtml : t.exportHtml}</span>
              </button>
              <button className="button button-quiet close-button" type="button" onClick={closeFile} title={t.closeFile}>
                <X size={18} /><span>{t.close}</span>
              </button>
            </>
          )}
          <button className="button button-primary open-button" type="button" onClick={chooseFile} disabled={reading} aria-label={opened ? t.openAnother : t.open}>
            {reading ? <LoaderCircle className="spin" size={17} /> : <FolderOpen size={17} />}
            <span>{opened ? t.openAnother : t.open}</span>
          </button>
        </div>
      </header>

      {opened && (
        <dialog ref={exportDialog} className="online-dialog export-confirm" aria-labelledby="export-title" aria-describedby="export-warning export-privacy">
          <span className="dialog-icon" aria-hidden="true"><LockKeyhole size={24} /></span>
          <h2 id="export-title">{t.confirmTitle}</h2>
          <p id="export-warning">{t.confirmWarning}</p>
          <p id="export-privacy">{t.confirmPrivacy}</p>
          <div className="dialog-hosts">{opened.name}</div>
          <div className="dialog-actions">
            <button className="button button-secondary" type="button" onClick={() => exportDialog.current?.close()}>{t.cancel}</button>
            <button className="button button-primary" type="button" onClick={() => {
              exportDialog.current?.close()
              void exportHtml()
            }}>{t.confirmSave}</button>
          </div>
        </dialog>
      )}

      {notice && (
        <div className="notice" role="status">
          <span>{notice}</span>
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
              <b>.PBIX</b><b>.PBIT</b><b>.PBIP / ZIP</b>
            </div>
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
            <span className="fork-credit">
              {t.fork} · <a href="https://github.com/Tikey121" target="_blank" rel="noreferrer">{t.source} <ArrowUpRight size={14} /></a>
            </span>
          </footer>
        </section>
      ) : (
        <EngineView opened={opened} language={language} workerFactory={workerFactory} />
      )}
    </main>
  )
}

export default App
