import { useId } from 'react'
import { Github, X } from 'lucide-react'
import type { ShellStrings } from './i18n'
import { offlineOnly } from './offline'

const profile = 'https://github.com/Tikey121'

export function AuthorSignature({ t }: { t: ShellStrings }) {
  const id = useId()
  // The lettering is inline so a saved report needs no fonts or remote assets.
  const label = <>
    <span className="author-by">{t.author}</span>
    <svg className="author-ink" aria-hidden="true" viewBox="0 0 168 52" fill="none"
      stroke="currentColor" strokeWidth="3.3" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 17C4 4 47 10 65 3M36 9C31 16 17 39 22 39C24 39 30 33 35 28" />
      <path d="M44 20C42 24 36 34 41 34C47 34 70 6 64 5C59 4 54 18 48 34
        M52 27C68 11 72 20 56 26C58 31 62 36 71 29
        M70 28C83 25 84 16 77 19C69 22 63 37 77 32C81 31 85 27 89 21
        M89 21C77 43 94 30 101 18C94 36 84 51 77 49C70 46 97 35 111 26" />
      <path d="M47 14l1.4-2" strokeWidth="4.2" />
      <path d="M110 19L122 11L112 32M129 15C136 7 146 9 139 17L123 31Q130 29 141 29M146 17L157 10L148 30" />
      <path d="M13 47Q75 34 164 35Q150 35 130 40" strokeWidth="2.1" />
    </svg>
    <Github className="author-github" aria-hidden="true" size={15} strokeWidth={1.85} />
  </>
  if (!offlineOnly) {
    return <a className="author-signature" aria-label={t.authorProfile} title={t.authorProfile}
      href={profile} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{label}</a>
  }

  // A disabled anchor can still be opened by a middle click or a context menu.
  const hint = t.authorProfile + ' · ' + t.profileAddress
  return <>
    <button className="author-signature" type="button" aria-label={hint} title={hint} popoverTarget={id}>{label}</button>
    <div className="author-profile" id={id} popover="auto">
      <button type="button" className="dialog-close" aria-label={t.close} popoverTarget={id} popoverTargetAction="hide"><X size={17} /></button>
      <strong>{t.authorProfile}</strong>
      <input aria-label="GitHub" value={profile} readOnly onFocus={e => e.target.select()} />
      <small>{t.offlineOnly}</small>
    </div>
  </>
}
