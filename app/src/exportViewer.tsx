import { useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { FileBarChart, PackageCheck, X } from 'lucide-react'
import InlinePbixWorker from 'pbixview/worker?worker&inline'
import './index.css'
import './App.css'
import './exports.css'
import { EngineView, type OpenedFile } from './EngineView'
import { LanguageSwitcher } from './LanguageSwitcher'
import { formatBytes, getShellStrings, type Language } from './i18n'

declare global {
  interface Window {
    __PBIX_EXPORT__?: { name: string; language: Language; state?: string; images?: [string,string][]; offline?: boolean; light?: boolean }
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

export function ExportViewer() {
  const light = window.__PBIX_EXPORT__?.light === true
  const [opened] = useState<OpenedFile | null>(loadEmbeddedReport)
  const [language, setLanguage] = useState<Language>(window.__PBIX_EXPORT__?.language === 'en' ? 'en' : 'ru')
  const [notice, setNotice] = useState('')
  const t = getShellStrings(language)
  const workerFactory = useCallback(() => new InlinePbixWorker(), [])

  useEffect(() => {
    document.documentElement.lang = language
    document.title = opened ? `${opened.name} — PBIX Local` : 'PBIX Local'
  }, [language, opened])

  return (
    <main className="app-shell is-open">
      <header className="topbar">
        <div className="brand brand-static">
          <span className="brand-mark" aria-hidden="true"><FileBarChart size={22} strokeWidth={1.8} /></span>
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
          <LanguageSwitcher language={language} label={t.language} onChange={setLanguage} />
        </div>
      </header>

      {(notice || !opened) && (
        <div className="notice" role="alert">
          <span>{notice || t.payloadMissing}</span>
          {notice && <button type="button" onClick={() => setNotice('')} aria-label={t.dismissNotice}><X size={17} /></button>}
        </div>
      )}

      {opened && <EngineView opened={opened} language={language} workerFactory={workerFactory} reportOnly={light} initialState={window.__PBIX_EXPORT__?.state || undefined} />}
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<ExportViewer />)
