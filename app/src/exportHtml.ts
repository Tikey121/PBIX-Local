import template from './assets/export-template.html?raw'
import type { Language } from './i18n'
import type { OpenedFile } from './EngineView'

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

export async function exportInteractiveHtml(opened: OpenedFile, language: Language) {
  const base64 = toBase64(opened.bytes)
  const html = template
    .replaceAll('%%PBIX_BASE64%%', base64)
    .replaceAll('%%PBIX_NAME%%', () => safeJsonString(opened.name))
    .replaceAll('%%PBIX_LANGUAGE%%', language)

  if (['%%PBIX_BASE64%%', '%%PBIX_NAME%%', '%%PBIX_LANGUAGE%%'].some((placeholder) => html.includes(placeholder))) {
    throw new Error('Unresolved export placeholder')
  }

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  const baseName = opened.name.replace(/\.(pbix|pbit|pbip|zip)$/i, '') || 'PBIX-report'
  anchor.href = url
  anchor.download = `${baseName}-interactive.html`
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
