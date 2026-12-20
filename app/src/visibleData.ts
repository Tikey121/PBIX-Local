import type { ScreenBlock, ScreenCell } from 'pbixview'

export type Snapshot = { blocks: ScreenBlock[]; skipped: number; busy: boolean }

type Bounds = { left: number; top: number; right: number; bottom: number }
type Visible = (el: Element) => Bounds | undefined

// Measure the rendered viewport at click time, including scroll containers,
// browser zoom, the focused visual and clipping by the report page.
export function visibility(): Visible {
  const cache = new Map<Element, Bounds | undefined>()
  const screen = { left: 0, top: 0, right: innerWidth, bottom: innerHeight }
  const bounds: Visible = el => {
    if (cache.has(el)) return cache.get(el)
    const parent = el.parentElement ? bounds(el.parentElement) : screen
    const style = getComputedStyle(el)
    if (!parent || el.hasAttribute('hidden') || el.getAttribute('aria-hidden') === 'true' ||
      style.display === 'none' || style.visibility !== 'visible' || Number(style.opacity) < 0.05 ||
      style.contentVisibility === 'hidden' || style.clipPath !== 'none' || style.maskImage !== 'none') {
      cache.set(el,undefined)
      return
    }
    const limits = { ...parent }
    if (style.overflowX !== 'visible' || style.overflowY !== 'visible') {
      const r = el.getBoundingClientRect()
      if (style.overflowX !== 'visible') {
        limits.left = Math.max(limits.left,r.left)
        limits.right = Math.min(limits.right,r.right)
      }
      if (style.overflowY !== 'visible') {
        limits.top = Math.max(limits.top,r.top)
        limits.bottom = Math.min(limits.bottom,r.bottom)
      }
    }
    const value = limits.right > limits.left && limits.bottom > limits.top ? limits : undefined
    cache.set(el,value)
    return value
  }
  return bounds
}

function transparent(css: string) {
  return css === 'transparent' || css === 'none' || /^rgba\(.+,\s*0(?:\.0+)?\)$/.test(css)
}

/** Read only direct, fully painted text nodes. Never fall back to innerText
 * on a container, aria-label, SVG title, data attributes or source values. */
export function textShown(el: Element | null, visible: Visible, inset = 1): string {
  if (!el) return ''
  const bounds = visible(el)
  if (!bounds) return ''
  const area = el.getBoundingClientRect()
  if (!area.width || !area.height || area.bottom <= bounds.top || area.top >= bounds.bottom ||
    area.right <= bounds.left || area.left >= bounds.right) return ''
  const style = getComputedStyle(el)
  const svg = el instanceof SVGElement
  const ink = svg ? style.fill : style.color
  if (transparent(ink) || Number(style.fontSize.replace('px','')) < 3 ||
    (svg && Number(style.fillOpacity) < 0.05) || (!svg && transparent(style.webkitTextFillColor))) return ''
  if (!svg && style.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth) return ''
  for (let node: Element | null = el; node; node = node.parentElement) {
    const bg = getComputedStyle(node).backgroundColor
    if (!transparent(bg)) {
      if (bg === ink && !(svg && !transparent(style.stroke))) return ''
      break
    }
  }
  const range = document.createRange()
  const parts: string[] = []
  for (const node of el.childNodes) {
    // Pie and category labels may be split across SVG tspan lines.
    // Inspect each line's actual paint and clipping independently. Do
    // not read nested title/desc, metadata or off-screen alternatives.
    if (svg && node instanceof SVGTSpanElement) {
      const line = textShown(node,visible,inset)
      if (!line) return ''
      parts.push(line)
      continue
    }
    if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) continue
    range.selectNodeContents(node)
    const regions = [...range.getClientRects()]
    if (!regions.length) return ''
    for (const rect of regions) {
      if (!rect.width || !rect.height || rect.left < bounds.left - 0.5 || rect.top < bounds.top - 0.5 ||
        rect.right > bounds.right + 0.5 || rect.bottom > bounds.bottom + 0.5) return ''
      // Reject text covered by another visual, a sticky header, or a dialog.
      for (const x of [rect.left+Math.min(inset,rect.width/2), (rect.left+rect.right)/2, rect.right-Math.min(inset,rect.width/2)]) {
        const hit = document.elementFromPoint(x, (rect.top+rect.bottom)/2)
        if (!hit || !(el.contains(hit) || (svg && hit.closest('svg') === el.ownerSVGElement))) return ''
      }
    }
    parts.push(node.textContent)
  }
  return parts.join(svg ? ' ' : '').trim()
}

function screenTable(table: HTMLTableElement, title: string, visible: Visible, meta?: {columns: number[]; depths: number[]}): ScreenBlock | undefined {
  const rows: ScreenCell[][] = []
  const cols = new Set<number>()
  let headerRows = 0, bodyRows = 0
  for (const tr of table.rows) {
    if (tr.hidden || !visible(tr)) continue
    const rect = tr.getBoundingClientRect()
    const limits = visible(tr)!
    const heading = tr.parentElement?.tagName === 'THEAD'
    if (!heading && (rect.bottom <= limits.top || rect.top >= limits.bottom)) continue
    const row: ScreenCell[] = []
    for (const td of tr.cells) {
      const text = textShown(td,visible)
      row.push({text, numeric: td.classList.contains('pv-num')})
      for (let j=1; j<td.colSpan; j++) row.push({text:''})
    }
    if (!row.some(c => c.text)) continue
    if (heading) headerRows++
    else {
      bodyRows++
      row.forEach((c,i) => { if (c.text) cols.add(i) })
    }
    if (meta && !heading) meta.depths.push(Number(tr.dataset.depth ?? -1))
    rows.push(row)
  }
  if (!bodyRows || !cols.size) return
  const indexes = [...cols].sort((a,b) => a-b)
  if (meta) meta.columns = indexes
  return { title, headerRows, rows:rows.map(row => indexes.map(i=>row[i] ?? {text:''})) }
}

export function snapshotVisual(box: Element, visible: Visible, meta?: {columns: number[]; depths: number[]}): ScreenBlock | undefined {
  const title = textShown(box.querySelector(':scope > .pv-title, :scope > .pv-focushead .pv-title'),visible)
  const table = box.querySelector<HTMLTableElement>('table.pv-table')
  if (table) return screenTable(table, title, visible, meta)
  // Charts and cards contribute only their printed labels. In particular,
  // a point without a label has no numeric value in this workbook.
  const rows: ScreenCell[][] = []
  for (const card of box.querySelectorAll('.pv-card')) {
    const number = textShown(card.querySelector('.pv-value'),visible)
    const label = textShown(card.querySelector('.pv-label'),visible)
    if (number) rows.push([...(label ? [{text:label}] : []),{text:number,numeric:true}])
  }
  for (const node of box.querySelectorAll('.pv-treenode')) {
    const label = textShown(node.querySelector('.pv-treelabel'),visible)
    const value = textShown(node.querySelector('.pv-treeval'),visible)
    if (label && value) rows.push([{text:label},{text:value,numeric:true}])
  }
  if (!rows.length) {
    for (const chart of box.querySelectorAll<SVGSVGElement>('svg.pv-svg:not(.pv-back)')) {
      // Indices pair *printed* category and legend labels with printed marks.
      // They never select a row in the model. Axis tick values are not data.
      const categories = new Map<string, string>()
      const series = new Map<string, string>()
      for (const el of chart.querySelectorAll<SVGTextElement>('text[data-category-index]')) {
        categories.set(el.dataset.categoryIndex!,textShown(el,visible))
      }
      for (const el of chart.querySelectorAll<SVGTextElement>('text[data-series-index]')) {
        series.set(el.dataset.seriesIndex!,textShown(el,visible))
      }
      for (const el of chart.querySelectorAll<SVGTextElement>('text[data-label-index],text.pv-big')) {
        if (el.closest('defs,mask,clipPath')) continue
        const value = textShown(el,visible)
        if (!value) continue
        const row: ScreenCell[] = []
        if (categories.size) row.push({text:categories.get(el.dataset.labelIndex ?? '') ?? ''})
        if (series.size) row.push({text:series.get(el.dataset.labelSeries ?? '') ?? ''})
        row.push({text:value,numeric:true})
        rows.push(row)
      }
    }
  }
  if (rows.length) return {title,headerRows:0,rows}
}

export function snapshot(viewer: HTMLElement): Snapshot {
  const focus = viewer.querySelector('.pv-focus')
  const stage = viewer.querySelector('.pv-stage')
  const result: Snapshot = {blocks:[], skipped:0, busy:false}
  if (!stage) return result
  const area = focus || stage
  if (area.querySelector('.pv-wait, [aria-busy="true"]') || viewer.querySelector('.pv-missed:not([hidden]),.pv-rolebar .pv-warn:not(:empty)')) {
    result.busy = true
    return result
  }
  const visible = visibility()
  const visuals = focus ? [focus] : Array.from(stage.querySelectorAll('.pv-canvas > .pv-v:not(.pv-plain)'))
  for (const box of visuals) {
    if (box.querySelector('.pv-slicer, .pv-qna')) continue
    const block = box.querySelector('.pv-warn, iframe') ? undefined : snapshotVisual(box,visible)
    if (block) result.blocks.push({...block, numberLocale: document.documentElement.lang.startsWith('ru') ? 'ru' : 'en'})
    else result.skipped++
  }
  return result
}
