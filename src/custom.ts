// Custom visuals: their own code, run in a sealed frame (no network, no access to the page),
// fed with a data view built here, as Power BI's visual host would.
import { DateTime, type Value } from 'daxlang';
import { decodeText, lit, themeColor, type Json } from './report.js';

export interface Package { name: string; js: string; css: string; capabilities: Json; apiVersion?: string; stringResources?: Record<string, Record<string,string>>; r: boolean }

export function readPackage(b: Uint8Array): Package | undefined {
  try {
    const j = JSON.parse(decodeText(b).replace(/^﻿/, ''));
    const maps: Json[] = j.capabilities?.dataViewMappings ?? [];
    // Some PBIX packages store the SDK's ellipsis as a literal question
    // mark, making its removeEllipses regular expression invalid.
    const js = String(j.content?.js ?? '').replaceAll(String.raw`/(?)|(\.\.\.)/g`, String.raw`/(…)|(\.\.\.)/g`);
    return { name: j.visual?.displayName ?? j.visual?.name ?? '', js, css: String(j.content?.css ?? ''), capabilities: j.capabilities ?? {}, apiVersion: j.apiVersion, stringResources:j.stringResources, r: maps.some(m => m.scriptResult) };
  } catch { return undefined; }
}

export interface Field { role: string; label: string; measure: boolean; type: string; format?: string; values: Value[] }

/** Power BI's object values: plain literals and colours. */
export function plainObjects(o: Json, palette: string[]): Json {
  const out: Json = {};
  for (const [name, list] of Object.entries<Json>(o ?? {})) {
    const props = list?.[0]?.properties ?? {}, p: Json = {};
    for (const [k, v] of Object.entries<Json>(props)) {
      const c = v?.solid?.color;
      if (c) { const t = c.expr?.ThemeDataColor, x = t ? themeColor(t, palette) : lit(c); p[k] = { solid: { color: typeof x === 'string' ? x : '#118DFF' } }; continue; }
      const x = lit(v);
      if (x !== undefined) p[k] = x instanceof Date ? x.toISOString() : x;
    }
    out[name] = p;
  }
  return out;
}

const js = (v: Value) => (v instanceof DateTime ? new Date(Math.round((v.v - 25569) * 86400000)) : v);

/** A data view with the shapes visuals ask for: categorical, table and single. */
/** Roles a part of a data view mapping takes: for.in, bind.to and select lists. */
export function rolesIn(x: Json, out = new Set<string>()): Set<string> {
  if (!x || typeof x !== 'object') return out;
  if (typeof x.for?.in === 'string') out.add(x.for.in);
  if (typeof x.bind?.to === 'string') out.add(x.bind.to);
  for (const [k, v] of Object.entries<Json>(x)) if (k !== 'dataReductionAlgorithm' && typeof v === 'object') rolesIn(v, out);
  return out;
}

export function dataView(fields: Field[], rows: number, objects: Json, seriesRole?: string, mapping?: Json): Json {
  // Where each role goes, as the visual's mapping says; otherwise columns are categories and measures values.
  const catRoles = mapping?.categorical?.categories ? rolesIn(mapping.categorical.categories) : undefined;
  const valRoles = mapping?.categorical?.values ? rolesIn(mapping.categorical.values) : undefined;
  const columns = fields.map((f, index) => ({
    displayName: f.label, queryName: `${f.role}.${f.label}`, roles: { [f.role]: true }, index, isMeasure: f.measure, format: f.format,
    type: { numeric: f.type === 'int' || f.type === 'double' || f.type === 'decimal' || f.measure, integer: f.type === 'int', text: f.type === 'string', dateTime: f.type === 'dateTime', bool: f.type === 'boolean' },
  }));
  const inCats = (f: Field) => f.role !== seriesRole && (catRoles ? catRoles.has(f.role) && !f.measure : !f.measure);
  const inVals = (f: Field) => f.role !== seriesRole && (valRoles ? valRoles.has(f.role) : f.measure);
  const cats = fields.map((f, i) => ({ f, i })).filter(x => inCats(x.f)), meas = fields.map((f, i) => ({ f, i })).filter(x => inVals(x.f));
  const ser = fields.findIndex(f => !f.measure && f.role === seriesRole);
  const categories = cats.map(({ f, i }) => ({ source: columns[i], values: f.values.map(js), identity: f.values.map((_, r) => ({ key: `c${i}:${r}` })) }));
  let values: Json[];
  if (ser >= 0) {
    // One column per series and measure, with rows that have one category each.
    const names = [...new Set(fields[ser].values.map(v => String(v ?? '')))];
    values = names.flatMap(n => meas.map(({ f, i }) => ({ source: { ...columns[i], groupName: n }, values: f.values.map((v, r) => (String(fields[ser].values[r] ?? '') === n ? js(v) : null)), identity: { key: `s${n}` } })));
  } else values = meas.map(({ f, i }) => ({ source: columns[i], values: f.values.map(js) }));
  return {
    metadata: { columns, objects },
    categorical: { categories, values },
    tree: { root: { childIdentityFields: [], children: Array.from({ length: rows }, (_, r) => ({ name: String(fields.find(f => !f.measure)?.values[r] ?? ''), value: js(meas[0]?.f.values[r] ?? null), values: Object.fromEntries(meas.map(({ f }, k) => [k, { value: js(f.values[r]) }])), identity: { key: `t${r}` } })) } },
    matrix: { rows: { root: { children: Array.from({ length: rows }, (_, r) => ({ value: js(cats[0]?.f.values[r] ?? null), level: 0, values: Object.fromEntries(meas.map(({ f }, k) => [k, { value: js(f.values[r]), valueSourceIndex: k }])) })) }, levels: [{ sources: cats.slice(0, 1).map(({ i }) => columns[i]) }] }, columns: { root: { children: meas.map((_, k) => ({ level: 0, levelSourceIndex: k })) }, levels: [{ sources: meas.map(({ i }) => columns[i]) }] }, valueSources: meas.map(({ i }) => columns[i]) },
    table: { columns, rows: Array.from({ length: rows }, (_, r) => fields.map(f => js(f.values[r]))), identity: Array.from({ length: rows }, (_, r) => ({ key: `t${r}` })) },
    single: meas[0] ? { value: js(meas[0].f.values[0]) } : undefined,
  };
}

// The host side, run inside the frame before the visual's own code.
const HOST = String.raw`
(function () {
  // An optional worker in an embedded editor must not load any code.
  // Mirror the asynchronous failure of a worker refused by the frame
  // policy. Some packages instantiate the editor even in read-only mode.
  class UnavailableWorker extends EventTarget {
    constructor() {
      super();
      this.timer = setTimeout(() => {
        const event = new ErrorEvent('error', {message:'Workers are unavailable in this visual.'});
        this.dispatchEvent(event);
        if (typeof this.onerror === 'function') this.onerror(event);
      }, 0);
    }
    postMessage() {}
    terminate() { clearTimeout(this.timer); }
  }
  Object.defineProperty(window, 'Worker', {value:UnavailableWorker});
  var noop = function () {};
  function stub(name) { return new Proxy(function () { return stub(name); }, { get: function (t, k) { if (k === 'then') return undefined; if (k === Symbol.toPrimitive) return function () { return ''; }; return stub(k); }, apply: function () { return stub(name); } }); }
  function id(key) { return { key: key, getKey: function () { return key; }, getSelector: function () { return { key: key }; }, getSelectorsByColumn: function () { return {}; }, equals: function (o) { return o && o.key === key; }, includes: function (o) { return o && o.key === key; }, hasIdentity: function () { return true; } }; }
  function builder() { var parts = []; var b = { withCategory: function (c, i) { parts.push(c && c.identity && c.identity[i] ? c.identity[i].key : 'c' + i); return b; }, withSeries: function (s, g) { parts.push(g && g.identity ? g.identity.key : 's'); return b; }, withMeasure: function (m) { parts.push('m' + m); return b; }, withTable: function (t, r) { parts.push('t' + r); return b; }, withMatrixNode: function () { return b; }, createSelectionId: function () { return id(parts.join('|')); } }; return b; }
  var selected = [];
  window.__host = new Proxy({
    createSelectionIdBuilder: builder,
    createSelectionManager: function () { return { hostServices: {}, select: function (ids, multi) { ids = [].concat(ids); selected = multi ? selected.concat(ids) : ids; parent.postMessage({ pv: 'select', keys: selected.map(function (x) { return x.key; }) }, '*'); return Promise.resolve(selected); }, clear: function () { selected = []; parent.postMessage({ pv: 'select', keys: [] }, '*'); return Promise.resolve(); }, getSelectionIds: function () { return selected; }, hasSelection: function () { return selected.length > 0; }, registerOnSelectCallback: noop, showContextMenu: function () { return Promise.resolve({}); }, toggleExpandCollapse: function () { return Promise.resolve({}); } }; },
    colorPalette: (function () { var used = {}, n = 0, pal = window.__palette; return { colors: pal.map(function (value) { return { value: value }; }), getColor: function (k) { if (!(k in used)) used[k] = pal[n++ % pal.length]; return { value: used[k] }; }, reset: function () { used = {}; n = 0; return this; }, isHighContrast: false, foreground: { value: '#252423' }, background: { value: '#ffffff' }, foregroundLight: { value: '#666666' }, foregroundDark: { value: '#000000' }, foregroundNeutralSecondary: { value: '#605E5C' }, backgroundLight: { value: '#f3f2f1' }, hyperlink: { value: '#0078d4' }, selection: { value: '#0078d4' } }; })(),
    tooltipService: { enabled: function () { return false; }, show: noop, move: noop, hide: noop },
    eventService: { renderingStarted: noop, renderingFinished: noop, renderingFailed: function (o, r) { parent.postMessage({ pv: 'error', message: String(r || 'failed') }, '*'); } },
    persistProperties: noop, applyJsonFilter: noop, fetchMoreData: function () { return false; }, refreshHostData: noop, launchUrl: function (u) { parent.postMessage({ pv: 'link', url: String(u) }, '*'); }, displayWarningIcon: noop,
    locale: window.__visualLocale, allowInteractions: true, hostCapabilities: { allowInteractions: true }, instanceId: 'pv',
    createLocalizationManager: function () { return { getDisplayName: function (k) { return Object.prototype.hasOwnProperty.call(window.__visualStrings,k) ? window.__visualStrings[k] : k; } }; },
    storageService: { get: function () { return Promise.reject(); }, set: function () { return Promise.resolve(0); }, remove: noop },
    licenseManager: { getAvailableServicePlans: function () { return Promise.resolve({ plans: [], isLicenseUnsupportedEnv: false, isLicenseInfoAvailable: false }); }, notifyLicenseRequired: function () { return Promise.resolve(false); }, notifyFeatureBlocked: function () { return Promise.resolve(false); } },
    downloadService: { exportStatus: function () { return Promise.resolve(2); }, exportVisualsContent: function () { return Promise.resolve(false); } }
  }, { get: function (t, k) { return k in t ? t[k] : stub(k); } });
  window.powerbi = window.powerbi || {};
  window.powerbi.visuals = window.powerbi.visuals || {};
  window.powerbi.visuals.plugins = window.powerbi.visuals.plugins || {};
  window.powerbi.extensibility = window.powerbi.extensibility || {};
  window.powerbi.extensibility.visual = window.powerbi.extensibility.visual || {};
  window.powerbi.extensibility.visualApiVersions = ['1.0.0','1.1.0','1.2.0','1.3.0','1.4.0','1.5.0','1.6.0','1.7.0','1.8.0','1.9.0','1.10.0','1.11.0','1.12.0','1.13.0'].map(function (v) { return { version: v, overloads: undefined }; });
  window.powerbi.visuals.SelectionIdBuilder = function () { return builder(); };
  window.powerbi.visuals.SelectionId = { createNull: function () { return id(''); }, createWithId: function (x) { return id(JSON.stringify(x)); } };
  window.powerbi.VisualUpdateType = { Data: 2, Resize: 4, ViewMode: 8, Style: 16, ResizeEnd: 32, All: 62 };
  window.powerbi.VisualDataChangeOperationKind = { Create: 0, Append: 1 };
  document.addEventListener('securitypolicyviolation', function (e) { if (/^img-src/.test(e.violatedDirective) && /^https:/.test(e.blockedURI)) parent.postMessage({ pv: 'blocked', url: e.blockedURI }, '*'); });
  window.onerror = function (m, s, l, c, err) { parent.postMessage({ pv: 'error', message: String(m) + (err && err.stack ? '\n' + String(err.stack).slice(0, 1500) : '') }, '*'); };
  window.addEventListener('unhandledrejection', function (e) { parent.postMessage({ pv: 'error', message: String(e.reason) }, '*'); });
})();
`;

const BOOT = String.raw`
(function () {
  var plugins = window.powerbi.visuals.plugins, key = Object.keys(plugins).find(function (k) { return k.indexOf(window.__guid) === 0; }) || Object.keys(plugins)[0];
  if (!key) { parent.postMessage({ pv: 'error', message: 'no visual' }, '*'); return; }
  var el = document.getElementById('v'), visual, vp = { width: innerWidth, height: innerHeight };
  function addGrouped(dv) {
    var c = dv.categorical; if (!c || !c.values) return dv;
    var vals = c.values;
    vals.grouped = function () {
      var g = {}, order = [];
      vals.forEach(function (v) { var n = v.source.groupName !== undefined ? v.source.groupName : ''; if (!(n in g)) { g[n] = { name: n, values: [], identity: v.identity || { key: 'g' + n } }; order.push(n); } g[n].values.push(v); });
      return order.map(function (n) { return g[n]; });
    };
    vals.source = vals[0] && vals[0].source.groupName !== undefined ? { displayName: 'Series' } : undefined;
    return dv;
  }
  window.addEventListener('message', function (e) {
    var d = e.data; if (!d || d.pv !== 'data') return;
    try {
      // A sandboxed iframe may report zero innerWidth before its first layout.
      if (d.viewport && d.viewport.width > 0 && d.viewport.height > 0) vp = d.viewport;
      var dv = addGrouped(d.dataView);
      if (!visual) {
        var made = plugins[key].create({ element: el, host: window.__host });
        // Version 1 visuals are wrapped by the adapter of their interface version.
        var api = (window.powerbi.extensibility.visualApiVersions || []).find(function (a) { return a.version === plugins[key].apiVersion; });
        visual = api && typeof api.overloads === 'function' ? api.overloads(made, window.__host) : made;
        // Modern plugins initialise in create(). Their private init methods (e.g. WordCloud)
        // may expect a DOM element, not the jQuery wrapper of the legacy lifecycle.
        var modern = parseInt(plugins[key].apiVersion, 10) >= 2;
        if (!modern && visual && typeof visual.init === 'function') visual.init({ element: window.jQuery ? window.jQuery(el) : el, host: window.__host, viewport: vp, style: {} });
      }
      var opts = { dataViews: [dv], viewport: vp, type: 62, viewMode: 0, editMode: 0, operationKind: 0, jsonFilters: [], isInFocus: false };
      if (visual.update.length === 0 || visual.onDataChanged) { if (visual.onDataChanged) visual.onDataChanged({ dataViews: [dv] }); if (visual.onResizing) visual.onResizing(vp); else visual.update(opts); }
      else visual.update(opts);
      parent.postMessage({ pv: 'ok' }, '*');
    } catch (err) { parent.postMessage({ pv: 'error', message: String(err && err.message || err) + (err && err.stack ? '\n' + String(err.stack).slice(0, 1500) : '') }, '*'); }
  });
  parent.postMessage({ pv: 'ready' }, '*');
})();
`;

/** Old visuals use the jQuery that Power BI's host gave them. */
export const needsLodash = (p: Package) => /(^|[^\w.$])_\.(isMatch|extend|assign|merge|each|map|filter|find|debounce|throttle|cloneDeep|isEqual|keys|values|uniq|sortBy|groupBy)\(/.test(p.js) && !/lodash\.com\/license|var _ = require\(['"]lodash/.test(p.js);
export const needsJQuery = (p: Package) => /(^|[^\w.$])(\$|jQuery)\s*[.(]/.test(p.js) && !/jQuery JavaScript Library/.test(p.js);

const esc = (s: string) => s.replace(/<\/(script|style)/gi, '<\\/$1');

// Resolve only translations already embedded in this report's package.
export function visualStrings(p: Package, language: string) {
  const all=p.stringResources ?? {};
  const requested=language.toLowerCase().split('-')[0];
  const locale=Object.keys(all).find(k=>k.toLowerCase()===language.toLowerCase()) ??
    Object.keys(all).find(k=>k.toLowerCase().split('-')[0]===requested) ?? 'en-US';
  const entries={...all['en-US'],...all[locale]};
  const strings=Object.fromEntries(Object.entries(entries).filter(([,value])=>typeof value==='string'));
  return {locale,strings};
}

/** The frame's whole document. */
export function frameDocument(p: Package, guid: string, palette: string[], extra = '', imageHosts: string[] = [], language='en-US'): string {
  // Pictures from the web only from the hosts allowed; the frame says which ones it was refused.
  const img = ['data:', 'blob:', ...imageHosts.map(x => `https://${x}`)].join(' ');
  const resources=visualStrings(p,language);
  const json=(x:unknown)=>JSON.stringify(x).replace(/</g,'\\u003c');
  const csp = `default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; worker-src 'none'; img-src ${img}; font-src data:; media-src data: blob:`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><style>html,body{margin:0;height:100%;overflow:hidden;font-family:'Segoe UI',system-ui,sans-serif;font-size:12px;background:transparent}#v{position:absolute;inset:0}${esc(p.css)}</style></head><body><div id="v"></div>`
    + `<script>window.__palette=${json(palette)};window.__guid=${json(guid)};window.__visualLocale=${json(resources.locale)};window.__visualStrings=${json(resources.strings)};${esc(HOST)}</script>${extra ? `<script>${esc(extra)}</script>` : ''}<script>${esc(p.js)}</script><script>${esc(BOOT)}</script></body></html>`;
}
