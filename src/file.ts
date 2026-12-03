import { unzipSync } from 'fflate';
import { readMashup, type MQuery } from './mashup.js';
import { readModel, type PbixModel } from './model.js';
import { readReport, type Report } from './report.js';

export interface PbixFile { model?: PbixModel; modelError?: string; report?: Report; queries: MQuery[]; live: boolean }

const MAX_PART = 1e9;

export function readPbix(bytes: Uint8Array): PbixFile {
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error('This is not a Power BI file.');
  let total = 0;
  const z = unzipSync(bytes, {
    filter: f => {
      if (!/^(DataModel|DataMashup|DataModelSchema|Connections|Report\/.*)$/.test(f.name)) return false;
      total += f.originalSize;
      if (total > MAX_PART) throw new Error('This file is too large to open here.');
      return true;
    },
  });
  const files = new Map(Object.entries(z));
  const out: PbixFile = { queries: [], live: false };
  const part = files.get('DataModel');
  if (part) try { out.model = readModel(part); } catch (e) { out.modelError = (e as Error).message; }
  out.live = !part && !files.has('DataModelSchema');
  try { out.report = readReport(files); } catch { /* shown as having no pages */ }
  if (out.model) {
    out.queries.push(...out.model.tables.filter(t => t.query).map(t => ({ name: t.name, text: t.query! })), ...out.model.expressions.map(e => ({ name: e.name, text: e.text })));
  }
  const mash = files.get('DataMashup');
  if (mash) try { for (const q of readMashup(mash)) if (!out.queries.some(x => x.name === q.name)) out.queries.push(q); } catch { /* none */ }
  if (!out.report && !out.model && !out.queries.length && !out.modelError) throw new Error('This is not a Power BI file.');
  return out;
}
