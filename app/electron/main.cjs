const { app, BrowserWindow, shell } = require('electron')
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..', 'dist')
const appId = 'local.tikey.pbixviewer'
const icon = path.join(app.isPackaged ? process.resourcesPath : path.resolve(__dirname, '..', 'build'), 'PBIX-Local.ico')
if (process.platform === 'win32') app.setAppUserModelId(appId)
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
}

let server
let localOrigin
const offlineOnly = process.env.PBIX_OFFLINE_ONLY === '1' || process.argv.includes('--offline-only')

function startLocalServer() {
  return new Promise((resolve, reject) => {
    server = http.createServer((request, response) => {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        response.writeHead(405).end()
        return
      }
      try {
        const pathname = decodeURIComponent(new URL(request.url, localOrigin).pathname)
        const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '')
        const filename = path.resolve(root, relative)
        if (filename !== root && !filename.startsWith(`${root}${path.sep}`)) {
          response.writeHead(403).end()
          return
        }
        const stat = fs.statSync(filename)
        if (!stat.isFile()) {
          response.writeHead(404).end()
          return
        }
        response.writeHead(200, {
          'Content-Type': mime[path.extname(filename).toLowerCase()] || 'application/octet-stream',
          'Content-Length': stat.size,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        })
        if (request.method === 'HEAD') response.end()
        else fs.createReadStream(filename).pipe(response)
      } catch {
        response.writeHead(404).end()
      }
    })
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      localOrigin = `http://127.0.0.1:${address.port}`
      resolve()
    })
  })
}

async function createWindow() {
  await startLocalServer()
  const window = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 800,
    minHeight: 600,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#20282e',
    title: 'PBIX Local',
    icon,
    webPreferences: {
      offscreen: process.env.PBIX_TEST_HIDDEN === '1',
      backgroundThrottling: process.env.PBIX_TEST_HIDDEN !== '1',
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  if (process.platform === 'win32' && app.isPackaged) {
    // A portable EXE extracts to a different directory on every start. Keep
    // Windows shortcuts pointed at the launcher, not the temporary runtime.
    const launcher = process.env.PORTABLE_EXECUTABLE_FILE
    const portable = launcher && /^[a-z]:\\[^"\r\n]+\.exe$/i.test(launcher) && fs.existsSync(launcher)
    const file = portable ? launcher : process.execPath
    window.setAppDetails({
      appId,
      appIconPath: file,
      appIconIndex: 0,
      relaunchCommand: '"' + file + '"' + (offlineOnly ? ' --offline-only' : ''),
      relaunchDisplayName: 'PBIX Local',
    })
  }
  if (offlineOnly) {
    window.webContents.session.webRequest.onBeforeRequest(
      { urls: ['http://*/*','https://*/*','ws://*/*','wss://*/*'] },
      ({ url }, done) => done({ cancel: new URL(url).origin !== localOrigin }),
    )
  }
  if (process.env.PBIX_TEST_HIDDEN !== '1') window.once('ready-to-show', () => window.show())
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (!offlineOnly && /^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  window.webContents.on('will-navigate', (event, url) => {
    if (new URL(url).origin === localOrigin) return
    event.preventDefault()
    if (!offlineOnly && /^https?:\/\//i.test(url)) void shell.openExternal(url)
  })
  await window.loadURL(localOrigin + (offlineOnly ? '/?offline=1' : '/'))
}

app.whenReady().then(createWindow).catch((error) => {
  console.error(error)
  app.quit()
})

app.on('window-all-closed', () => {
  if (server) server.close()
  app.quit()
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) void createWindow()
})
