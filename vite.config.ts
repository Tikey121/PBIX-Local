import { defineConfig } from 'vite';
export default defineConfig({ root: 'demo', base: './', server: { fs: { strict: false } } });
