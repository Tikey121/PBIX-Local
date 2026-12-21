import { useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { PackageCheck, X } from 'lucide-react'
import logo from './assets/pbix-local.png?inline'
import InlinePbixWorker from 'pbixview/worker?worker&inline'
import './index.css'
import './App.css'
import './exports.css'
import './light.css'
import { LightTools } from './LightTools'
import { EngineView, type OpenedFile } from './EngineView'
import { LanguageSwitcher } from './LanguageSwitcher'
import { formatBytes, getShellStrings, type Language } from './i18n'

declare global {
  interface Window {
    __PBIX_EXPORT__?: { id?: string; name: string; language: Language; state?: string; images?: [string,string][]; offline?: boolean; light?: boolean }
  }
}

function loadEmbeddedReport(): OpenedFile | null {
  const encoded = document.getElementById('pbix-report-data')?.textContent
  const name = window.__PBIX_EXPORT__?.name
  if (!encoded || !name || encoded.startsWith('%%PBIX_')) return null
  try {
    const base = encoded.trim()
    const bytes = new Uint8Array(base.length / 4 * 3 - (base.endsWith('==') ? 2 : base.endsWith('=') ? 1 : 0))
    let offset = 0
    for (let start = 0; start < base.length; start += 524288) {
      const binary = atob(base.slice(start, start + 524288))
      for (let index = 0; index < binary.length; index++) bytes[offset++] = binary.charCodeAt(index)
    }
    document.getElementById('pbix-report-data')?.remove()
    return { bytes, name, size: bytes.length, embeddedImages:new Map(window.__PBIX_EXPORT__?.images??[]) }
  } catch {
    return null
  }
}

function loadView(key: string) {
  const config = window.__PBIX_EXPORT__
  const language: Language = config?.language === 'en' ? 'en' : 'ru'
  const fallback = {language,state:config?.state || undefined,notice:''}
  try {
    const raw = key && localStorage.getItem(key)
    if (!raw) return fallback
    const saved = JSON.parse(raw)
    const view = JSON.parse(saved.state)
    if (typeof view.page !== 'string' || !['ru','en'].includes(saved.language) ||
        !['picks','sources','slicers','trees','text','drill','tableOrder'].every(k =>
          Array.isArray(view[k]) && view[k].every(Array.isArray))) throw Error()
    return {language:saved.language as Language,state:String(saved.state),notice:''}
  } catch {
    return {...fallback,notice:getShellStrings(language).storageError}
  }
}

export function ExportViewer() {
  const light = window.__PBIX_EXPORT__?.light === true
  const [opened] = useState<OpenedFile | null>(loadEmbeddedReport)
  const id = window.__PBIX_EXPORT__?.id
  const storageKey = light && id ? 'pbix-light-view:' + id : ''
  const [view] = useState(() => loadView(storageKey))
  const [language, setLanguage] = useState<Language>(view.language)
  const [notice, setNotice] = useState(view.notice)
  const stateRef = useRef<(() => string) | null>(null)
  const t = getShellStrings(language)
  const workerFactory = useCallback(() => new InlinePbixWorker(), [])

  useEffect(() => {
    document.documentElement.lang = language
    document.title = opened ? `${opened.name} — PBIX Local` : 'PBIX Local'
  }, [language, opened])

  return (
    <main className={light ? "app-shell is-open light-view" : "app-shell is-open"}>
      <header className="topbar">
        <div className="brand brand-static">
          <img className="brand-mark" src={logo} alt="" />
          <span className="brand-name">PBIX <strong>LOCAL</strong></span>
        </div>
        {opened && (
          <div className="file-summary" title={opened.name}>
            <span className="file-summary-name">{opened.name}</span>
            <span className="file-summary-size">{formatBytes(opened.size, language)}</span>
          </div>
        )}
        <div className="topbar-actions">
          <span className="standalone-badge"><PackageCheck size={15} /> {light ? 'HTML Light' : t.standalone}</span>
          {light && opened && <LightTools language={language} storageKey={storageKey} stateRef={stateRef} notify={setNotice} />}
          <LanguageSwitcher language={language} label={t.language} onChange={setLanguage} />
        </div>
      </header>

      {(notice || !opened) && (
        <div className="notice" role="alert">
          <span>{notice || t.payloadMissing}</span>
          {notice && <button type="button" onClick={() => setNotice('')} aria-label={t.dismissNotice}><X size={17} /></button>}
        </div>
      )}

      {opened && <EngineView opened={opened} language={language} workerFactory={workerFactory} reportOnly={light} initialState={view.state} stateRef={stateRef} />}
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<ExportViewer />)
