import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { createPbixView, type PbixFile, type PbixViewHandle } from 'pbixview'
import { Fullscreen, LockKeyhole, X } from 'lucide-react'
import { getShellStrings, RU, type Language } from './i18n'

import { allHtmlExports } from './exportModes'
import { offlineOnly } from './offline'
import { ReportExcel } from './ReportExcel'
import { ScreenExcel } from './ScreenExcel'
import { AuthorSignature } from './AuthorSignature'

export type OpenedFile = {
  id?: number
  bytes: Uint8Array
  embeddedImages?: ReadonlyMap<string,string>
  name: string
  size: number
}

type OnlinePrompt = {
  what: 'link' | 'images' | 'places'
  hosts: string[]
  sizeMb?: number
}

type EngineViewProps = {
  opened: OpenedFile
  language: Language
  workerFactory: () => Worker
  onLoaded?: (file: PbixFile | null) => void
  onReady?: (file: OpenedFile | null) => void
  onHasReport?: (has: boolean) => void
  reportOnly?: boolean
  stateRef?: React.RefObject<(() => string) | null>
  pictureRef?: React.RefObject<(() => string[]) | null>
  initialState?: string
}

export function EngineView({ opened, language, workerFactory, onLoaded, onReady, onHasReport, reportOnly = false, stateRef, pictureRef, initialState }: EngineViewProps) {
  const [excelSession,resetExcel] = useState(0)
  const [reportActive, setReportActive] = useState(false)
  const [footerStart] = useState(() => {
    const slot = document.createElement('div')
    slot.className = 'author-slot'
    return slot
  })
  const [onlinePrompt, setOnlinePrompt] = useState<OnlinePrompt | null>(null)
  const [mode, setCalendar] = useState<PbixFile['calendar']>()
  const [currentState, setReload] = useState(initialState)
  const viewerRef = useRef<HTMLDivElement>(null)
  const sectionRef = useRef<HTMLElement>(null)
  const handleRef = useRef<PbixViewHandle | null>(null)
  const promptResolver = useRef<((allow: boolean) => void) | null>(null)
  const t = getShellStrings(language)

  useEffect(() => {
    if (!viewerRef.current) return
    const container = viewerRef.current
    const handle = createPbixView(container, { bytes: opened.bytes, filename: opened.name }, {
      initialState: currentState,
      footerStart,
      embeddedImages: opened.embeddedImages,
      enableGo: allHtmlExports && !!onReady,
      onLoaded,
      onCalendar: setCalendar,
      onRoleChange: () => resetExcel(i=>i+1),
      reportOnly,
      onReportActive: setReportActive,
      onReady: hasReport => { onReady?.(opened); onHasReport?.(hasReport) },
      worker: workerFactory,
      allowOnline: (what, hosts, sizeMb) => offlineOnly ? Promise.resolve(false) : new Promise<boolean>((resolve) => {
        promptResolver.current?.(false)
        promptResolver.current = resolve
        setOnlinePrompt({ what, hosts, sizeMb })
      }),
      onFullscreen: () => {
        if (document.fullscreenElement) void document.exitFullscreen()
        else void sectionRef.current?.requestFullscreen()
      },
    })
    handleRef.current = handle
    if (stateRef) stateRef.current = handle.reportState
    if (pictureRef) pictureRef.current = handle.pictureLinks
    return () => {
      if (stateRef) stateRef.current = null
      if (pictureRef) pictureRef.current = null
      promptResolver.current?.(false)
      promptResolver.current = null
      handle.destroy()
      handleRef.current = null
      container.replaceChildren()
    }
  }, [opened, workerFactory, onLoaded, onReady, onHasReport, reportOnly, stateRef, pictureRef, currentState, footerStart])

  useEffect(() => {
    handleRef.current?.setLanguage(language, language === 'ru' ? RU : undefined)
  }, [language, opened, workerFactory, onLoaded, onReady, onHasReport, reportOnly, stateRef, pictureRef, currentState])

  const switchCalendar = () => {
    if (!handleRef.current) return
    const state = JSON.parse(handleRef.current.reportState())
    state.storedCalendar = mode !== 'stored'
    onReady?.(null)
    setReportActive(false)
    setCalendar(undefined)
    resetExcel(i=>i+1)
    setReload(JSON.stringify(state))
  }

  useEffect(() => {
    const syncFullscreen = () => handleRef.current?.setReadingMode(document.fullscreenElement === sectionRef.current)
    document.addEventListener('fullscreenchange', syncFullscreen)
    return () => document.removeEventListener('fullscreenchange', syncFullscreen)
  }, [])

  const resolvePrompt = (allow: boolean) => {
    promptResolver.current?.(allow)
    promptResolver.current = null
    setOnlinePrompt(null)
  }

  useEffect(() => {
    if (!onlinePrompt) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (sectionRef.current?.isConnected && event.key === 'Escape') resolvePrompt(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onlinePrompt])

  const placesDescription = `${t.placesText}${onlinePrompt?.sizeMb ? `, ${t.placesSize} ${onlinePrompt.sizeMb} ${language === 'ru' ? 'МБ' : 'MB'}` : ''}. ${t.placesTextEnd}`

  return (
    <>
      <section ref={sectionRef} className="viewer-shell" aria-label={`${t.viewerLabel} ${opened.name}`}>
        <div className="viewer-local-badge">
          <ReportExcel active={reportActive} key={excelSession} handle={handleRef} t={t} />
          {reportActive && <ScreenExcel viewer={viewerRef} t={t} />}
          {mode && <div className="calendar-mode">
            {mode === 'current' ? t.currentCalendar : mode === 'stored' ? t.storedCalendar : t.unavailableCalendar}
            {mode !== 'unavailable' && <button type="button" onClick={switchCalendar}>{mode === 'current' ? t.useStored : t.useCurrent}</button>}
          </div>}
          <span aria-hidden="true" /> {offlineOnly ? t.offlineOnly : t.localProcessing}
        </div>
        <div ref={viewerRef} className="pbix-viewer" />
        {createPortal(<AuthorSignature t={t} />, footerStart)}
      </section>

      {onlinePrompt && (
        <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) resolvePrompt(false) }}>
          <section className="online-dialog" role="alertdialog" aria-modal="true" aria-labelledby="online-title" aria-describedby="online-description">
            <button className="dialog-close" type="button" onClick={() => resolvePrompt(false)} aria-label={t.declineClose}><X size={19} /></button>
            <span className="dialog-icon" aria-hidden="true">
              {onlinePrompt.what === 'places' ? <Fullscreen size={24} /> : <LockKeyhole size={24} />}
            </span>
            <h2 id="online-title">
              {onlinePrompt.what === 'link' ? t.linkTitle : onlinePrompt.what === 'places' ? t.placesTitle : t.imagesTitle}
            </h2>
            <p id="online-description">
              {onlinePrompt.what === 'link' && t.linkText}
              {onlinePrompt.what === 'images' && t.imagesText}
              {onlinePrompt.what === 'places' && placesDescription}
            </p>
            <div className="dialog-hosts">{onlinePrompt.hosts.join(', ')}</div>
            <div className="dialog-actions">
              <button className="button button-secondary" type="button" onClick={() => resolvePrompt(false)}>{t.cancel}</button>
              <button className="button button-primary" type="button" onClick={() => resolvePrompt(true)} autoFocus>
                {onlinePrompt.what === 'link' ? t.openLink : t.allowDownload}
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  )
}
