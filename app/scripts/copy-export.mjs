import { copyFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const destination = path.join(root, 'src', 'assets', 'export-template.html')
await mkdir(path.dirname(destination), { recursive: true })
await copyFile(path.join(root, 'dist-export', 'export.html'), destination)
console.log('Standalone HTML template copied to src/assets/export-template.html')

await copyFile(path.join(root, 'dist-go', 'go.html'), path.join(root, 'src', 'assets', 'go-template.html'))
