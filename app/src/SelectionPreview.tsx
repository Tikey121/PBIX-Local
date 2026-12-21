import { useEffect, useRef, useState } from 'react'
import { getShellStrings, type Language } from './i18n'
import type { Snapshot } from './visibleData'

type Selection = { heading: string; headers: string[][]; rows: string[][] }

// Deliberately independent of the interactive template. The only variable
// report content in this document is text in checked headings and cells.
function saveSelection(items: Selection[], language: Language) {
  const t = getShellStrings(language)
  const escape = (s: string) => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  const rows = (values: string[][], tag: 'td' | 'th') => values.map(row =>
    '<tr>' + row.map(cell => `<${tag}>${escape(cell)}</${tag}>`).join('') + '</tr>').join('')
  const body = items.map(({heading,headers,rows: data}) => `<section>
    ${heading ? '<h2>'+escape(heading)+'</h2>' : ''}
    <div><table><thead>${rows(headers,'th')}</thead><tbody>${rows(data,'td')}</tbody></table></div>
  </section>`).join('')
  const html = `<!doctype html><html lang="${language}"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>HTML Light · ${t.selectionName}</title>
<style>
body{font:15px/1.45 system-ui;color:#173938;background:#f1f6f5;max-width:1080px;margin:auto;padding:3vw}
h1{font-size:22px}h2{font-size:17px;padding:0 14px;overflow-wrap:anywhere}
header{display:flex;flex-wrap:wrap;gap:10px}input,button{font:inherit;padding:10px 14px;border:1px solid #9bb7b3;border-radius:8px;min-width:0}
input{flex:auto}button{background:#104341;color:white;cursor:pointer}
section{margin:18px 0;border-radius:10px;background:white;border:1px solid #dae4e3}div{overflow:auto;border-radius:inherit}
table{border-collapse:collapse;width:100%;text-align:left}
th,td{padding:8px 14px;white-space:pre-wrap;overflow-wrap:anywhere;min-width:80px;border-bottom:1px solid #dae4e3}
th{background:#dbece8}tr:nth-child(even){background:#f7fafa}
@media print{header{display:none}body{padding:0;background:white}div{overflow:visible}th,td{min-width:0;padding:4px;font-size:10pt}tr{break-inside:avoid}}
</style>
<h1>HTML Light · ${t.selectionName}</h1>
<header><input type="search" aria-label="${t.findTable}" placeholder="${t.findTable}"><button>${t.printPage}</button></header>
${body}
<script>
document.querySelector('button').onclick=()=>window.print()
document.querySelector('input').oninput=event=>{
 const query=event.target.value.trim().toLowerCase()
 for(const row of document.querySelectorAll('tbody tr'))
   row.hidden=![...row.cells].some(cell=>cell.textContent.toLowerCase().includes(query))
}
</script></html>`
  const link = document.createElement('a')
  link.download = 'selection-light.html'
  link.href = URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href),30000)
}

export function SelectionPreview({data,language,dismiss}: {data: Snapshot; language: Language; dismiss: () => void}) {
  const t = getShellStrings(language)
  const dialog = useRef<HTMLDialogElement>(null)
  // Index 0 toggles the title. All data, including headers, is opt-in.
  const [checked,setChecked] = useState(() => data.blocks.map(b => [false,...b.rows.map(() => false)]))
  const [columns,setColumns] = useState(() => data.blocks.map(block =>
    Array.from({length:block.rows.reduce((n,row)=>Math.max(n,row.length),0)},()=>true)))
  const [failed,setFailed] = useState(false)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  const toggle = (i: number, j?: number) => setChecked(prev => prev.map((flags,k) =>
    i !== k ? flags : flags.map((flag,n) => j === undefined ? !flags.every(Boolean) : n === j ? !flag : flag)))
  const selected: Selection[] = []
  for (const [i,block] of data.blocks.entries()) {
    const item: Selection = {heading: checked[i][0] ? block.title : '', headers: [], rows: []}
    block.rows.forEach((row,j) => {
      if (checked[i][j+1]) {
        const target = j < block.headerRows ? item.headers : item.rows
        const texts = row.filter((_,k)=>columns[i][k]).map(cell => cell.text)
        if (texts.some(Boolean)) target.push(texts)
      }
    })
    if (item.rows.length) selected.push(item)
  }
  return <dialog className="screen-preview selection-preview" ref={dialog} aria-labelledby="selection-title"
    onCancel={dismiss} onKeyDown={event => event.stopPropagation()}>
    <div className="screen-heading"><div><h2 id="selection-title">{t.selectionTitle}</h2><p>{t.selectionNote}</p></div></div>
    <div className="screen-list">
      {!data.blocks.length && <p role="alert">{data.busy ? t.screenBusy : t.screenEmpty}</p>}
      {!!data.skipped && <p>{t.screenSkipped} {data.skipped}</p>}
      {data.blocks.map(({title,rows,headerRows},i) => <section key={i} className="screen-card">
        <label><input type="checkbox" checked={checked[i].every(Boolean)} onChange={() => toggle(i)} />
          <strong>{t.selectionBlock} {i+1}</strong></label>
        {title && <label><input type="checkbox" checked={checked[i][0]} onChange={() => toggle(i,0)} />{title}</label>}
        <div className="screen-grid"><table>
          <thead><tr><th />{columns[i].map((include,k)=><th key={k}><label>
            <input type="checkbox" checked={include} onChange={()=>setColumns(prev=>prev.map((cols,n)=>
              n===i ? cols.map((v,c)=>c===k ? !v : v) : cols))} />
            {t.selectionColumn} {k+1}
          </label></th>)}</tr></thead>
          <tbody>
          {rows.map((row,j) => <tr key={j}>
            <td><input type="checkbox" aria-label={row.map(c=>c.text).join(' ')} checked={checked[i][j+1]} onChange={() => toggle(i,j+1)} /></td>
            {row.map(({text},k) => {
              const Cell = j < headerRows ? 'th' : 'td'
              return <Cell key={k} className={columns[i][k] ? '' : 'selection-omit'}>{text}</Cell>
            })}
          </tr>)}
        </tbody></table></div>
      </section>)}
    </div>
    <div className="screen-footer">
      {failed ? <span role="alert">{t.screenFailed}</span> : <span>{t.screenChosen} {selected.reduce((n,b)=>n+b.rows.length,0)}</span>}
      <button type="button" className="button button-secondary" onClick={dismiss}>{t.cancel}</button>
      <button type="button" className="button button-primary selection-save" disabled={!selected.length} onClick={() => {
        try { saveSelection(selected,language); dismiss() } catch { setFailed(true) }
      }}>{t.selectionSave}</button>
    </div>
  </dialog>
}
