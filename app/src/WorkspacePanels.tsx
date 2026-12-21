import { useState, type RefObject } from 'react'
import { FileChartColumn, Star, X } from 'lucide-react'
import { formatBytes, getShellStrings } from './i18n'
import { labels, type Item, type Profile } from './workspace'

type Controls = {profile:Profile; change:(p:Profile)=>void}

export function Preferences({profile,change,dialog,saved}:Controls & {dialog:RefObject<HTMLDialogElement|null>; saved:boolean}) {
  const [failed,setFailed] = useState(false)
  const l = labels(profile.language)
  const favorites = profile.items.filter(i=>i.favorite)
  return <dialog className="workspace-dialog online-dialog" ref={dialog} aria-labelledby="settings-title">
    <button className="dialog-close" aria-label={getShellStrings(profile.language).close} onClick={()=>dialog.current?.close()}><X size={18}/></button>
    <h2 id="settings-title">{l.settings}</h2>
    <h3>{l.theme}</h3>
    <div className="workspace-options">{(['light','dark','system'] as const).map(theme=>
      <button key={theme} onClick={()=>change({...profile,theme})} aria-pressed={theme===profile.theme}>{l[theme]}</button>)}</div>
    <h3><label><input type="checkbox" checked={profile.history} onChange={e=>change({...profile,history:e.target.checked,items:favorites})}/> {l.history}</label></h3>
    <p>{l.detail} {l.privacy}</p>
    <button className="workspace-link" disabled={favorites.length===profile.items.length} onClick={()=>change({...profile,items:favorites})}>{l.clear}</button>
    {!saved && <p role="alert">{l.failed}</p>}
    {window.pbixDesktop && <><h3>{l.defaultTitle}</h3><p>{l.defaultText}</p>
      <button className="workspace-link" onClick={async()=>setFailed(!await window.pbixDesktop!.defaults())}>{l.defaults}</button>
      {failed && <p role="alert">{l.defaultError}</p>}</>}
  </dialog>
}

export function Library({profile,change,open,pin}:Controls & {open:(item:Item)=>void;pin:(item:Item)=>void}) {
  const [stars,setStars] = useState(false)
  const l = labels(profile.language)
  const onlyStars = stars || !profile.history
  return <div className="library">
    <div className="workspace-options">
      {profile.history && <button aria-pressed={!onlyStars} onClick={()=>setStars(false)}>{l.recent}</button>}
      <button aria-pressed={onlyStars} onClick={()=>setStars(true)}>{l.favorite}</button>
    </div>
    <div className="library-list">
      {onlyStars && !profile.items.some(i=>i.favorite) && <p>{l.empty}</p>}
      {profile.items.filter(i=>!onlyStars || i.favorite).map(item=>{
        const hint = item.id.startsWith('pick:') ? l.again : item.name
        return <div className="library-row" key={item.id}>
          <button className="reopen" title={hint} onClick={()=>open(item)}>
            <FileChartColumn size={18}/><strong>{item.name}</strong><small>{formatBytes(item.size,profile.language)}</small>
          </button>
          <button className="star" title={item.favorite?l.unpin:l.pin} aria-pressed={!!item.favorite} onClick={()=>pin(item)}><Star size={17}/></button>
          <button title={l.remove} onClick={()=>change({...profile,items:profile.items.filter(i=>i.id!==item.id)})}><X size={16}/></button>
        </div>
      })}
    </div>
    <p>{l.privacy}</p>
  </div>
}
