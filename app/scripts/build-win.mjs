import { createRequire } from 'node:module'
import path from 'node:path'

// Kimi Work runs npm scripts through Electron's Node mode; ASAR files are build inputs, not modules.
process.noAsar = true

const require = createRequire(import.meta.url)
const { build, Platform } = require('electron-builder')
const root = path.resolve(import.meta.dirname, '..')

await build({
  targets: Platform.WINDOWS.createTarget(['portable']),
  config: {
    forceCodeSigning: process.env.PBIX_REQUIRE_SIGNED === '1',
    electronDist: path.dirname(require('electron')),
    directories: {
      output: path.resolve(root, process.env.PBIX_BUILD_OUTPUT || 'release-current'),
    },
  },
})
