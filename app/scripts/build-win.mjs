import { createRequire } from 'node:module'
import path from 'node:path'

// Kimi Work runs npm scripts through Electron's Node mode; ASAR files are build inputs, not modules.
process.noAsar = true

const require = createRequire(import.meta.url)
const { build, Platform } = require('electron-builder')
const root = path.resolve(import.meta.dirname, '..')
// SignTool uses this thumbprint only to locate the non-exportable key in My.
// The signature, RFC 3161 timestamp and publisher pin all use SHA-256.
const certificateSha1 = process.env.PBIX_SIGN_CERT_SHA1
if (certificateSha1 && !/^[a-f0-9]{40}$/i.test(certificateSha1)) throw new Error('Invalid Windows certificate selector')

await build({
  targets: Platform.WINDOWS.createTarget(['portable']),
  config: {
    forceCodeSigning: Boolean(certificateSha1) || process.env.PBIX_REQUIRE_SIGNED === '1',
    ...(certificateSha1 && {
      win: {
        signtoolOptions: {
          certificateSha1,
          signingHashAlgorithms: ['sha256'],
          rfc3161TimeStampServer: 'http://timestamp.digicert.com',
        },
      },
    }),
    electronDist: path.dirname(require('electron')),
    directories: {
      output: path.resolve(root, process.env.PBIX_BUILD_OUTPUT || 'release-current'),
    },
  },
})
