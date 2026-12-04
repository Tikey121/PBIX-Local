import { unzipSync } from 'fflate';
import { readMashup, type MQuery } from './mashup.js';
import { readModel, type PbixModel } from './model.js';
import { decodeText, readReport, type Report } from './report.js';
import { modelFromTmdl, modelFromTmsl } from './tmsl.js';
import { fillCalculated } from './fill.js';

export interface PbixFile {
  model?: PbixModel; modelError?: string; report?: Report; queries: MQuery[];
  /** The data is on a server (a live connection). */
  live: boolean;
  /** A template or a project without its data cache: the tables have no rows. */
  noData?: 'template' | 'project';
}

const MAX_PART = 1e9;

export class Protected extends Error {}

export function readPbix(bytes: Uint8Array): PbixFile {
  // A file protected by a sensitivity label is an encrypted OLE container, not a zip.
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) throw new Protected('This file is protected by a sensitivity label (it is encrypted). Only Power BI, signed in with an account that may read it, can open it.');
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    // A .pbip on its own only points to the folders beside it.
    if (/"artifacts"\s*:/.test(new TextDecoder().decode(bytes.subarray(0, 4000)))) throw new Error('This .pbip file only points to the folders beside it. Open the whole project folder instead: drop the folder onto the window.');
    throw new Error('This is not a Power BI file.');
  }
  let total = 0;
  const z = unzipSync(bytes, {
    filter: f => {
      total += f.originalSize;
      if (total > MAX_PART) throw new Error('This file is too large to open here.');
      return true;
    },
  });
  const files = new Map(Object.entries(z));
  // A zipped Power BI project folder.
  if ([...files.keys()].some(k => /(^|\/)[^/]+\.(Report|SemanticModel)\//.test(k) || /\.pbip$/i.test(k))) return readProject(files);
  return fromParts(files);
}

function fromParts(files: Map<string, Uint8Array>, noData?: PbixFile['noData']): PbixFile {
  const out: PbixFile = { queries: [], live: false, noData };
  const part = files.get('DataModel'), schema = files.get('DataModelSchema');
  if (part) try { out.model = readModel(part); } catch (e) { out.modelError = (e as Error).message; }
  else if (schema) {
    try { out.model = modelFromTmsl(JSON.parse(decodeText(schema).replace(/^﻿/, ''))); out.noData ??= 'template'; } catch (e) { out.modelError = (e as Error).message; }
  }
  out.live = !part && !schema && !out.model;
  if (out.noData && out.model && fillCalculated(out.model)) out.noData = undefined;
  try { out.report = readReport(files); } catch { /* shown as having no pages */ }
  if (out.model) {
    out.queries.push(...out.model.tables.filter(t => t.query).map(t => ({ name: t.name, text: t.query! })), ...out.model.expressions.map(e => ({ name: e.name, text: e.text })));
  }
  const mash = files.get('DataMashup');
  if (mash) try { for (const q of readMashup(mash)) if (!out.queries.some(x => x.name === q.name)) out.queries.push(q); } catch { /* none */ }
  if (!out.report && !out.model && !out.queries.length && !out.modelError) throw new Error('This is not a Power BI file.');
  return out;
}

/**
 * A Power BI project (.pbip): a folder with Name.Report and Name.SemanticModel beside it.
 * Paths are relative to any folder above them.
 */
export function readProject(files: Map<string, Uint8Array>): PbixFile {
  const keys = [...files.keys()].map(k => k.replace(/\\/g, '/'));
  const get = (k: string) => files.get(k) ?? files.get(k.replace(/\//g, '\\'));
  const report = keys.find(k => /(^|\/)[^/]+\.Report\/definition\.pbir$/i.test(k))?.replace(/definition\.pbir$/i, '') ?? keys.find(k => /(^|\/)[^/]+\.Report\//i.test(k))?.replace(/(\.Report\/).*$/i, '$1');
  // The report names its model; the first model folder otherwise.
  let modelDir: string | undefined;
  if (report) {
    const pbir = get(`${report}definition.pbir`);
    const ref = pbir ? JSON.parse(decodeText(pbir).replace(/^﻿/, '') || '{}')?.datasetReference : undefined;
    const path = ref?.byPath?.path as string | undefined;
    if (path) modelDir = normalize(`${report}${path}/`);
    else if (ref?.byConnection) modelDir = undefined;
  }
  modelDir ??= keys.find(k => /(^|\/)[^/]+\.SemanticModel\//i.test(k))?.replace(/(\.SemanticModel\/).*$/i, '$1');
  const parts = new Map<string, Uint8Array>();
  if (report) for (const k of keys) {
    if (!k.startsWith(report)) continue;
    const rest = k.slice(report.length), b = get(k)!;
    if (/^report\.json$/i.test(rest)) parts.set('Report/Layout', b);
    else if (/^(definition|StaticResources|CustomVisuals)\//i.test(rest)) parts.set(`Report/${rest}`, b);
  }
  let noData: PbixFile['noData'];
  if (modelDir) {
    // The data cache Power BI Desktop keeps beside the project; without it the tables are empty.
    const cache = get(`${modelDir}.pbi/cache.abf`);
    if (cache) parts.set('DataModel', cache);
    else {
      noData = 'project';
      const bim = get(`${modelDir}model.bim`);
      if (bim) parts.set('DataModelSchema', bim);
      else {
        const tmdl = new Map<string, string>();
        for (const k of keys) if (k.startsWith(`${modelDir}definition/`) && /\.tmdl$/i.test(k)) tmdl.set(k, decodeText(get(k)!).replace(/^﻿/, ''));
        if (tmdl.size) {
          const out = fromParts(parts, noData);
          try { out.model = modelFromTmdl(tmdl); out.live = false; if (fillCalculated(out.model)) out.noData = undefined; out.queries.push(...out.model.tables.filter(t => t.query).map(t => ({ name: t.name, text: t.query! })), ...out.model.expressions.map(e => ({ name: e.name, text: e.text }))); } catch (e) { out.modelError = (e as Error).message; }
          return out;
        }
      }
    }
  }
  return fromParts(parts, noData);
}

function normalize(p: string): string {
  const out: string[] = [];
  for (const s of p.split('/')) { if (s === '..') out.pop(); else if (s !== '.' && s !== '') out.push(s); }
  return `${out.join('/')}/`;
}
