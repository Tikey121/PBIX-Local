// Render a detached copy so that print layout changes and PNG styling
// cannot alter the interactive report or reset its filters.
function copyView(source: HTMLElement) {
  const copy = source.cloneNode(true) as HTMLElement
  const nodes = copy.querySelectorAll<HTMLElement>('*')
  source.querySelectorAll<HTMLElement>('*').forEach((el,i) => {
    const dest = nodes[i]
    if (el instanceof HTMLInputElement) {
      dest.setAttribute('value',el.value)
      dest.toggleAttribute('checked',el.checked)
    }
    if (el instanceof HTMLOptionElement) dest.toggleAttribute('selected',el.selected)
    if (el instanceof HTMLCanvasElement) {
      const image = document.createElement('img')
      image.src = el.toDataURL()
      image.style.cssText = el.style.cssText
      image.width = el.clientWidth
      image.height = el.clientHeight
      dest.replaceWith(image)
    }
    if (el.scrollLeft || el.scrollTop) {
      dest.style.overflow = 'hidden'
      const table = dest.querySelector<HTMLElement>(':scope > table')
      if (table) {
        table.style.marginTop = -el.scrollTop+'px'
        table.style.marginLeft = -el.scrollLeft+'px'
      } else {
        for (const child of dest.children) {
          if (child instanceof HTMLElement) child.style.translate = `${-el.scrollLeft}px ${-el.scrollTop}px`
        }
      }
    }
  })
  for (const el of copy.querySelectorAll('iframe,script,dialog,.pv-focusbtn,.pv-drillbar,.pv-tabletools,.pv-focushead button,.pv-flag,.pv-online')) {
    if (el instanceof HTMLElement && el.matches('.pv-tabletools')) el.style.visibility = 'hidden'
    else el.remove()
  }
  copy.style.cssText += `;position:relative;inset:auto;transform:none;zoom:1;margin:0;width:${source.offsetWidth}px;height:${source.offsetHeight}px`
  const root = document.createElement('div')
  root.className = 'pv-root'
  root.style.cssText = 'display:block;position:relative;background:white;color:#222'
  root.append(copy)
  return root
}

export async function savePng(visual: HTMLElement) {
  const w = visual.offsetWidth, h = visual.offsetHeight
  if (!w || !h || !visual.isConnected || visual.querySelector('iframe,.pv-wait,[aria-busy=true]')) throw Error()
  const root = copyView(visual)
  const style = document.createElement('style')
  style.textContent = document.getElementById('pv-styles')!.textContent +
    'button,input,select{font:inherit}table{border-collapse:collapse}svg{display:block}'
  root.prepend(style)
  const xml = new XMLSerializer().serializeToString(root)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="100%" height="100%">${xml}</foreignObject></svg>`
  const image = new Image()
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  await image.decode()
  const canvas = document.createElement('canvas')
  const scale = Math.min(2,4096/w,4096/h)
  canvas.width = Math.ceil(w*scale)
  canvas.height = Math.ceil(h*scale)
  canvas.getContext('2d')!.drawImage(image,0,0,canvas.width,canvas.height)
  const blob = await new Promise<Blob>((resolve,reject) => canvas.toBlob(b => b ? resolve(b) : reject()))
  const link = document.createElement('a')
  link.download = 'visual.png'
  link.href = URL.createObjectURL(blob)
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href),30000)
}

export function setupPrint() {
  let sheet: HTMLElement | undefined
  const clear = () => sheet?.remove()
  const prepare = () => {
    clear()
    const view = document.querySelector<HTMLElement>('.pv-focus') ?? document.querySelector<HTMLElement>('.pv-stage > .pv-canvas')
    if (!view) return
    sheet = copyView(view)
    sheet.classList.add('light-sheet')
    const phone = view.classList.contains('pv-narrow')
    // A4 landscape with room for printer margins. Let stacked phone
    // visuals paginate individually rather than shrinking the whole stack.
    sheet.style.zoom = String(Math.min(1000/view.offsetWidth,phone ? 1.5 : 675/view.offsetHeight))
    document.body.append(sheet)
  }
  window.addEventListener('beforeprint',prepare)
  window.addEventListener('afterprint',clear)
  return () => {
    clear()
    window.removeEventListener('beforeprint',prepare)
    window.removeEventListener('afterprint',clear)
  }
}
