import { defineConfig } from 'vitest/config';
export default defineConfig({ root: 'demo', base: './', test: { root: '.' }, server: { fs: { strict: false } } });
