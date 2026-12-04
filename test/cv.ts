import { readFileSync } from 'node:fs';
import { readPbix } from '../src/file.js';
import { readPackage } from '../src/custom.js';
for (const f of process.argv.slice(2)) { const p = readPbix(readFileSync(f)); p.report!.pages.forEach((pg, i) => { for (const v of pg.visuals) { const k = p.report!.custom.get(v.type); if (k || /qna|aiNarr/.test(v.type)) { const pk = k && readPackage(k); console.log(f.split('/').at(-1), i, pg.title, v.type.slice(0, 30), v.hidden ? 'HIDDEN' : '', pk ? `${pk.name} api=${pk.apiVersion} r=${pk.r}` : ''); } } }); }
