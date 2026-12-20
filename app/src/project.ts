import { zipSync } from 'fflate'
import type { OpenedFile } from './EngineView'

type ProjectEntry = { path: string; file: File }

export class ProjectError extends Error {
  readonly code: 'projectInvalid' | 'projectLarge'
  constructor(code: ProjectError['code']) {
    super(code)
    this.code = code
  }
}

// Only include project resources read by the engine. A folder can contain
// unrelated documents, build outputs, credentials or a local Git checkout.
const report = /^[^/]+\.Report\/(?:definition\.pbir|report\.json|definition\/.+\.json|(?:StaticResources|CustomVisuals)\/.+)$/i
const model = /^[^/]+\.SemanticModel\/(?:model\.bim|definition\/.+\.tmdl|\.pbi\/cache\.abf)$/i

export async function projectFile(entries: ProjectEntry[]): Promise<OpenedFile> {
  const selected = entries.filter(e => report.test(e.path) || model.test(e.path) || /^[^/]+\.pbip$/i.test(e.path))
  const folders = (pattern: RegExp) => new Set(selected.filter(e => pattern.test(e.path)).map(e => e.path.split('/')[0]))
  if (folders(report).size !== 1 || folders(model).size > 1) throw new ProjectError('projectInvalid')
  if (selected.reduce((sum, e) => sum + e.file.size, 0) > 1e9) throw new ProjectError('projectLarge')
  const files: Record<string, Uint8Array> = Object.create(null)
  for (const entry of selected) files[entry.path] = new Uint8Array(await entry.file.arrayBuffer())
  const name = selected.find(e => /\.pbip$/i.test(e.path))?.file.name
    ?? [...folders(report)][0].replace(/\.Report$/i, '.pbip')
  const bytes = zipSync(files, { level: 0 })
  return { name, bytes, size: bytes.length }
}

export function selectedFolder(files: File[]) {
  return projectFile(files.map(file => ({ file, path: file.webkitRelativePath.split('/').slice(1).join('/') })))
}

export async function droppedFolder(root: FileSystemDirectoryEntry) {
  const files: ProjectEntry[] = []
  async function walk(dir: FileSystemDirectoryEntry, prefix: string) {
    const reader = dir.createReader()
    for (;;) {
      const entries = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject))
      if (!entries.length) break
      for (const entry of entries) {
        const path = prefix + entry.name
        if (entry.isDirectory) {
          if (!prefix && !/\.(Report|SemanticModel)$/i.test(entry.name)) continue
          await walk(entry as FileSystemDirectoryEntry, path + '/')
        } else if (report.test(path) || model.test(path) || /^[^/]+\.pbip$/i.test(path)) {
          const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject))
          files.push({ path, file })
        }
      }
    }
  }
  await walk(root, '')
  return projectFile(files)
}
