import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { abfFiles, inflateModel } from '../src/abf.js';
import { Sqlite } from '../src/sqlite.js';
const f = process.argv[2]; const z = unzipSync(readFileSync(f), { filter: e => e.name === 'DataModel' });
const db = new Sqlite(abfFiles(inflateModel(z.DataModel)).get('metadata.sqlitedb')!);
for (const t of db.table('Table')) if (!/^[HUR]\$/.test(String(t.Name))) { const p = db.table('Partition').filter(p => p.TableID === t.ID)[0]; console.log(t.ID, t.Name, 'flags', t.SystemFlags, 'part', p?.Type, p?.Mode, String(p?.QueryDefinition).slice(0, 80).replace(/\s+/g,' '), db.table('Column').filter(c => c.TableID === t.ID).map(c => `${c.ExplicitName ?? c.InferredName}:${c.Type}`).slice(0, 8).join()); }
for (const t of ['Variation']) console.log(JSON.stringify(db.table(t).slice(0, 2)));
