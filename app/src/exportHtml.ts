import { embedPictures } from './embedPictures'
import { offlineOnly } from './offline'
import type { beginExport } from 'pbixview'
import type { Language } from './i18n'
import { type OpenedFile } from './EngineView'

function toBase64(bytes: Uint8Array) {
  let binary = ''
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
  }
  return btoa(binary)
}

function safeJsonString(value: string) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

// Only compress build-time assets. Report bytes, user strings and view
// state never enter executable code or the decompression bootstrap.
async function compactTemplate(template: string) {
  if (typeof CompressionStream === 'undefined') return template
  const script = /<script type="module"[^>]*>([\s\S]+?)<\/script>/.exec(template)
  const style = /<style rel="stylesheet"[^>]*>([\s\S]+?)<\/style>/.exec(template)
  if (!script || !style) return template
  const source = new Blob([JSON.stringify([style[1],script[1]])])
  const stream = source.stream().pipeThrough(new CompressionStream('gzip'))
  const encoded = toBase64(new Uint8Array(await new Response(stream).arrayBuffer()))
  const bootstrap = `<script type="module">
try {
  const bytes = Uint8Array.from(atob("${encoded}"), c => c.charCodeAt(0))
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))
  const [css,js] = await new Response(stream).json()
  const style = document.createElement("style")
  style.textContent = css
  document.head.append(style)
  const script = document.createElement("script")
  script.type = "module"
  script.textContent = js
  document.head.append(script)
} catch {
  document.getElementById("root").textContent = document.documentElement.lang === "ru"
    ? "Откройте файл в современном браузере с поддержкой gzip."
    : "Open this file in a modern browser with gzip support."
}
</script>`
  return template.replace(script[0], bootstrap).replace(style[0],'')
}

export async function exportInteractiveHtml(opened: OpenedFile, language: Language, task: ReturnType<typeof beginExport>, state?: string, light = false, links:string[] = []) {
  const { default: template } = await import('./assets/export-template.html?raw')
  const shell = light ? await compactTemplate(template) : template
  // A fresh key keeps browser preferences separate even for identically named exports.
  const id = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
  const parts = shell.replace('%%LIGHT_ID%%',id).split('%%PBIX_BASE64%%')
  if (parts.length !== 2) throw new Error('Invalid HTML template')
  const include=light&&!offlineOnly&&links.length>0
  const images=include ? await embedPictures(links,{
    signal:task.signal,progress:(done,total)=>task.progress(done,total*2)
  }) : []
  const prepare = (part: string) => part.replaceAll('%%PBIX_LANGUAGE%%', language).replaceAll('%%OFFLINE_ONLY%%', String(offlineOnly))
    .replaceAll('%%REPORT_ONLY%%', String(light))
    .replace(/%%PBIX_NAME%%|%%VIEW_STATE%%|%%PICTURES%%/g, token => token === '%%PICTURES%%' ? JSON.stringify(images).replace(/</g,'\\u003c') : token === '%%PBIX_NAME%%' ? safeJsonString(opened.name) : state ? safeJsonString(state) : 'null')
  const chunks: BlobPart[] = [prepare(parts[0])]
  // Multiples of three allow concatenation of independently encoded blocks.
  const block = 3 * 128 * 1024
  for (let start = 0; start < opened.bytes.length; start += block) {
    task.signal.throwIfAborted()
    const end = Math.min(start + block, opened.bytes.length)
    chunks.push(new Blob([toBase64(opened.bytes.subarray(start, end))]))
    task.progress(end+(include?opened.bytes.length:0), opened.bytes.length*(include?2:1))
    await new Promise(resolve => setTimeout(resolve, 0))
  }
  task.signal.throwIfAborted()
  chunks.push(prepare(parts[1]))
  const blob = new Blob(chunks, { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  const baseName = opened.name.replace(/\.(pbix|pbit|pbip|zip)$/i, '') || 'PBIX-report'
  anchor.href = url
  anchor.download = `${baseName}-${light ? 'light' : 'interactive'}.html`
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
  return images.length
}
