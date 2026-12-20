import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig(({ mode }) => ({
  base: './',
  publicDir: false,
  plugins: [react(), viteSingleFile()],
  optimizeDeps: {
    exclude: ['pbixview'],
  },
  worker: {
    format: 'iife',
  },
  build: {
    outDir: mode === 'go' ? 'dist-go' : 'dist-export',
    emptyOutDir: true,
    chunkSizeWarningLimit: 20_000,
    rollupOptions: {
      input: path.resolve(__dirname, mode === 'go' ? 'go.html' : 'export.html'),
      output: {
        inlineDynamicImports: true,
      },
    },
  },
}))
