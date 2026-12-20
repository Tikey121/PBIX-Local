// Report pages, from either layout: the older Report/Layout, or the newer Report/definition folder.

export type FieldExpr =
  | { kind: 'column'; table: string; name: string }
  | { kind: 'measure'; table: string; name: string }
  | { kind: 'agg'; table: string; name: string; fn: number }
  | { kind: 'level'; table: string; hierarchy: string; level: string; column?: string }
  /** A visual calculation: a formula over the visual's own rows, such as RUNNINGSUM([Sales]). */
  | { kind: 'calc'; name: string; expression: string }
  | { kind: 'other' };
export interface Projection { field: FieldExpr; format?: string; defaultFormat?: string; ref: string; label: string; explicitLabel?: boolean; active?: boolean }
export type Json = any;
export interface Filter { field: FieldExpr; type: string; where: Json[]; from: Record<string, string>; sub?: { by: FieldExpr; desc: boolean; n: number } }
export interface Visual {
  id: string; type: string;
  x: number; y: number; w: number; h: number; z: number;
  hidden: boolean;
  group?: string;
  title?: string;
  /** The title is switched on (true) or off (false) in the file; unset means the default. */
  titleShown?: boolean;
  /** A title worked out by a measure, as "Sales in 2024". */
  titleExpr?: FieldExpr;
  roles: Record<string, Projection[]>;
  sort: { field: FieldExpr; desc: boolean }[];
  filters: Filter[];
  /** Slicers in the same group and bound to the same field share user choices. */
  syncGroup?: string;
  objects: Json;
  container: Json;
  /** Which branches were open: decomposition trees and matrices. */
  expansion?: Json;
  /** What a click on it does: a button, or a shape or picture with an action. */
  link?: Link;
  /** The report page shown as its tooltip. */
  tooltipPage?: string;
}
export interface Link { type: 'page' | 'bookmark' | 'back' | 'drillthrough' | 'url' | 'other'; target?: string; label?: string }
export interface Bookmark {
  name: string; title: string; group?: string; groupId?: string;
  page?: string;
  /** Display-only bookmarks must leave the reader's current selections intact. */
  displayOnly?: boolean;
  /** Filters in force: the report's, then each page's. Undefined where the bookmark keeps none. */
  reportFilters?: Filter[]; pageFilters: Map<string, Filter[]>;
  /** Visuals shown or hidden, by page and visual id. */
  display: Map<string, Map<string, boolean>>;
  /** What slicers have chosen, by visual id. */
  slicers: Map<string, Json>;
}
export interface Interaction { source:string; target:string; type:'DataFilter'|'HighlightFilter'|'NoFilter' }
function readInteractions(entries: Json): Interaction[] {
  if (!Array.isArray(entries)) return [];
  const modes = ['', 'DataFilter','HighlightFilter','NoFilter'];
  return entries.flatMap(entry => {
    const type = typeof entry?.type === 'number' ? modes[entry.type] : entry?.type;
    return typeof entry?.source === 'string' && typeof entry.target === 'string' && modes.slice(1).includes(type)
      ? [{source:entry.source,target:entry.target,type}] : [];
  });
}
export interface Page { interactions?:Interaction[]; name: string; title: string; w: number; h: number; hidden: boolean; visuals: Visual[]; filters: Filter[]; background?: string; backgroundOpacity?: number; /** The page colour as written (literal or theme colour). */ paint?: Json; backdrop?: { name: string; sizing: string; opacity: number }; kind: 'page' | 'tooltip' | 'drillthrough'; /** Fields a drillthrough page takes from the page it is reached from. */ drill: FieldExpr[] }
export interface Report { shapeMaps?: Map<string,Uint8Array>; bookmarks: Bookmark[]; pages: Page[]; filters: Filter[]; theme: string[]; baseTheme?: string; dataFilterActions?: boolean; styleThemes?: Json[]; images: Map<string, Uint8Array>; /** Custom visual packages by visual type. */ custom: Map<string, Uint8Array> }

/** Merge the raw theme properties in increasing order of specificity.
 * State-specific rules ($id) must not leak into the default appearance. */
export function themeProperties(themes: Json[] | undefined, type: string, object: string, preset = '*', state = 'default'): Json {
  const result: Json = Object.create(null);
  for (const theme of themes ?? []) {
    for (const kind of ['*', type]) for (const style of preset === '*' ? ['*'] : ['*', preset]) {
      const blocks = theme?.visualStyles?.[kind]?.[style];
      for (const key of ['*', object]) {
        const entries = blocks?.[key];
        if (!Array.isArray(entries)) continue;
        for (const entry of entries) if (entry && (entry.$id == null || entry.$id === 'default')) Object.assign(result, entry);
        if (state !== 'default') for (const entry of entries) if (entry?.$id === state) Object.assign(result, entry);
      }
    }
  }
  delete result.$id;
  return result;
}

const parseJson = (v: unknown): Json => { if (typeof v !== 'string') return v ?? undefined; try { return JSON.parse(v); } catch { return undefined; } };
export function decodeText(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b.subarray(2));
  if (b.length > 1 && b[1] === 0) return new TextDecoder('utf-16le').decode(b);
  return new TextDecoder().decode(b);
}

export function fieldOf(e: Json, from: Record<string, string> = {}): FieldExpr {
  const entity = (x: Json): string => x?.SourceRef?.Entity ?? from[x?.SourceRef?.Source] ?? '';
  if (e?.Column) return { kind: 'column', table: entity(e.Column.Expression), name: e.Column.Property };
  if (e?.Measure) return { kind: 'measure', table: entity(e.Measure.Expression), name: e.Measure.Property };
  if (e?.Aggregation) {
    const c = e.Aggregation.Expression?.Column;
    if (c) return { kind: 'agg', table: entity(c.Expression), name: c.Property, fn: e.Aggregation.Function };
  }
  if (e?.NativeVisualCalculation) return { kind: 'calc', name: e.NativeVisualCalculation.Name ?? '', expression: e.NativeVisualCalculation.Expression ?? '' };
  if (e?.HierarchyLevel) {
    const h = e.HierarchyLevel.Expression?.Hierarchy, v = h?.Expression?.PropertyVariationSource;
    return v ? { kind: 'level', table: entity(v.Expression), column: v.Property, hierarchy: h.Hierarchy, level: e.HierarchyLevel.Level }
      : { kind: 'level', table: entity(h?.Expression), hierarchy: h?.Hierarchy ?? '', level: e.HierarchyLevel.Level };
  }
  return { kind: 'other' };
}

/** A literal such as 'Red', 12L, 3D, true, datetime'…' or null. */
export function literal(v: string): string | number | boolean | Date | null {
  if (v === 'null') return null;
  if (v === 'true' || v === 'false') return v === 'true';
  const d = /^datetime'([^']+)'$/.exec(v);
  if (d) return new Date(/Z$|[+-]\d\d:\d\d$/.test(d[1]) ? d[1] : `${d[1]}Z`);
  if (v.startsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  const n = Number(v.replace(/[LDMdlm]$/, ''));
  return Number.isNaN(n) ? v : n;
}
export const lit = (e: Json) => { const v = e?.expr?.Literal?.Value ?? e?.Literal?.Value; return typeof v === 'string' ? literal(v) : undefined; };

/** The inner query of a "top N" filter. */
function subOf(list: Json): Filter['sub'] {
  const q = (list ?? []).find((s: Json) => s?.Expression?.Subquery)?.Expression.Subquery.Query;
  if (!q?.Top || !q.OrderBy?.[0]) return undefined;
  const from: Record<string, string> = {};
  for (const s of q.From ?? []) if (s.Name && s.Entity) from[s.Name] = s.Entity;
  return { by: fieldOf(q.OrderBy[0].Expression, from), desc: q.OrderBy[0].Direction === 2, n: q.Top };
}
/** What was chosen in a slicer when the file was saved. */
export function slicerFilter(v: Visual, raw?: Json): Filter | undefined {
  const f = raw ?? v.objects?.general?.[0]?.properties?.filter?.filter, p = (v.roles.Values ?? Object.values(v.roles)[0])?.[0];
  if (!f || !p) return undefined;
  return filtersOf([{ expression: undefined, filter: f }]).map(x => ({ ...x, field: p.field }))[0];
}

export function filtersOf(list: Json): Filter[] {
  const raw = parseJson(list);
  if (!Array.isArray(raw)) return [];
  return raw.filter(f => f?.filter).map(f => {
    const from: Record<string, string> = {};
    for (const s of f.filter.From ?? []) if (s.Name && s.Entity) from[s.Name] = s.Entity;
    return { field: fieldOf(f.expression ?? f.field, from), type: f.type ?? '', where: f.filter.Where ?? [], from, sub: subOf(f.filter.From) };
  });
}

function labelOf(f: FieldExpr, ref: string): string {
  switch (f.kind) {
    case 'column': case 'measure': return f.name;
    case 'agg': return f.fn === 0 ? f.name : `${['Sum', 'Average', 'Count', 'Min', 'Max', 'Count', 'Median', 'Standard deviation', 'Variance'][f.fn] ?? ''} of ${f.name}`;
    case 'level': return f.level;
    case 'calc': return f.name || ref;
    default: return ref;
  }
}
const shownOf = (c: Json): boolean | undefined => { const v = lit(c?.title?.[0]?.properties?.show); return typeof v === 'boolean' ? v : undefined; };
const titleExprOf = (c: Json): FieldExpr | undefined => { const e = c?.title?.[0]?.properties?.text?.expr; if (!e?.Measure && !e?.Aggregation) return undefined; const f = fieldOf(e); return f.kind === 'other' ? undefined : f; };
const titleOf = (c: Json): string | undefined => {
  const t = c?.title?.[0]?.properties;
  if (!t) return undefined;
  const v = lit(t.text);
  return typeof v === 'string' ? v : undefined;
};

// Chart defaults are layered from the base theme through the selected theme.
// Only import supported flags, leaving field expressions and visual overrides intact.
function applyChartDefaults(report: Report, themes: Json[]) {
  for (const page of report.pages) for (const v of page.visuals) {
    if (!/Chart$/i.test(v.type)) continue;
    for (const object of ['categoryAxis', 'valueAxis', 'legend']) {
      const property = object === 'legend' ? 'showGradientLegend' : 'showAxisTitle';
      let value: boolean | undefined;
      for (const theme of themes) for (const kind of ['*', v.type]) {
        const entries = theme?.visualStyles?.[kind]?.['*']?.[object];
        if (Array.isArray(entries)) for (const entry of entries) {
          if (typeof entry?.[property] === 'boolean') value = entry[property];
        }
      }
      if (value === undefined) continue;
      const fallback = { properties: { [property]: { expr: { Literal: { Value: String(value) } } } } };
      const own = v.objects[object];
      v.objects[object] = [fallback, ...(Array.isArray(own) ? own : [])];
    }
  }
}

/** Files by path inside the .pbix. */
export function readReport(files: Map<string, Uint8Array>): Report | undefined {
  const images = new Map<string, Uint8Array>(), theme: string[] = [], custom = new Map<string, Uint8Array>();
  for (const [k, v] of files) {
    if (/^Report\/StaticResources\/.*\.(png|jpe?g|gif|svg|bmp|webp)$/i.test(k)) images.set(k.split('/').at(-1)!, v);
    const cv = /^Report\/CustomVisuals\/([^/]+)\/resources\/[^/]+\.pbiviz\.json$/.exec(k);
    if (cv) custom.set(cv[1], v);
  }
  let report: Report | undefined;
  const old = files.get('Report/Layout');
  const layout = old ? parseJson(decodeText(old).replace(/^\ufeff/, '')) : undefined;
  if (old) report = fromLayout(layout);
  else if (files.has('Report/definition/report.json')) report = fromDefinition(files);
  if (!report) return undefined;
  report.images = images;
  report.custom = custom;
  // Shape maps are data resources, not theme definitions or remote URLs.
  const maps = new Set<string>();
  for (const page of report.pages) for (const v of page.visuals) if (v.type==='shapeMap') {
    for (const entry of v.objects.shape??[]) {
      const geo=entry.properties?.map?.geoJson;
      const ref=geo?.content?.expr?.ResourcePackageItem?.ItemName ?? geo?.content?.ResourcePackageItem?.ItemName ?? lit(geo?.name) ?? geo?.name;
      if (typeof ref==='string') maps.add(ref.toLowerCase().replace(/\.json$/i,''));
    }
  }
  if (maps.size) {
    report.shapeMaps = new Map();
    for (const [file,bytes] of files) if (/^Report\/StaticResources\//i.test(file)) {
      const key=file.split('/').at(-1)!.toLowerCase().replace(/\.json$/i,'');
      if(maps.has(key))report.shapeMaps.set(key,bytes);
    }
  }
  // Both shared built-in themes and user themes can override the base theme.
  const definition = files.get('Report/definition/report.json');
  const styles = layout ? parseJson(layout.config) : definition && parseJson(decodeText(definition).replace(/^\ufeff/, ''));
  const active = styles?.themeCollection?.customTheme?.name;
  const themeName = typeof active === 'string' ? active.toLowerCase().replace(/\.json$/, '') : '';
  const themes = [...files.keys()].filter(k => /^Report\/StaticResources\/.*\.json$/i.test(k));
  const own = themes.find(k => k.toLowerCase().endsWith('/' + themeName + '.json'));
  const baseName = String(styles?.themeCollection?.baseTheme?.name ?? '').toLowerCase().replace(/\.json$/, '');
  const bases = themes.filter(k => /\/BaseThemes\//i.test(k));
  const base = bases.find(k => k.toLowerCase().endsWith('/' + baseName + '.json')) ?? (bases.length === 1 ? bases[0] : undefined);
  const candidates = [own, ...themes.filter(k => /RegisteredResources|BuiltInThemes/i.test(k) && !/\.topo\.json$/i.test(k)), ...themes.filter(k => /BaseThemes/i.test(k))];
  const parsed = new Map<string, Json>();
  const readTheme = (key: string) => {
    if (!parsed.has(key)) parsed.set(key, parseJson(decodeText(files.get(key)!).replace(/^\ufeff/, '')));
    return parsed.get(key);
  };
  report.baseTheme = styles?.themeCollection?.baseTheme?.name;
  report.dataFilterActions = styles?.settings?.defaultFilterActionIsDataFilter === true;
  report.styleThemes = [...new Set([base, own])].flatMap(k => k ? [readTheme(k)] : []).filter(Boolean);
  applyChartDefaults(report, report.styleThemes);
  for (const key of new Set(candidates)) {
    if (!key) continue;
    const t = readTheme(key);
    if (Array.isArray(t?.dataColors)) theme.push(...t.dataColors.filter((c: Json) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)));
    if (theme.length) break;
  }
  if (!theme.length && old && styles?.themeCollection && !styles.themeCollection.baseTheme) {
    theme.push('#01B8AA', '#374649', '#FD625E', '#F2C80F', '#5F6B6D', '#8AD4EB', '#FE9666', '#A66999');
  }
  report.theme = theme;
  for (const p of report.pages) p.background = paintOf(p.paint, theme);
  return report;
}

function syncGroupOf(visual: Json): string | undefined {
  const group = visual?.syncGroup;
  return group?.filterChanges !== false && typeof group?.groupName === 'string' && group.groupName
    ? group.groupName : undefined;
}

function fromLayout(j: Json): Report | undefined {
  if (!Array.isArray(j?.sections)) return undefined;
  return {
    images: new Map(), custom: new Map(), theme: [], filters: filtersOf(j.filters), bookmarks: bookmarksOf(parseJson(j.config)?.bookmarks ?? []),
    pages: [...j.sections].sort((a, b) => (a.ordinal ?? 0) - (b.ordinal ?? 0)).map((s: Json) => {
      const cfg = parseJson(s.config) ?? {};
      return {
        name: s.name ?? '', title: s.displayName ?? s.name ?? '', w: s.width ?? 1280, h: s.height ?? 720,
        interactions: readInteractions(cfg.relationships), hidden: cfg.visibility === 1, filters: filtersOf(s.filters), paint: pageColor(cfg.objects), backgroundOpacity: pageOpacity(cfg.objects), backdrop: pageBackdrop(cfg.objects),
        // Tooltip pages are type 1; drillthrough pages keep their fields as filters made that way.
        kind: cfg.type === 1 ? 'tooltip' as const : (parseJson(s.filters) ?? []).some((f: Json) => f?.howCreated === 5) ? 'drillthrough' as const : 'page' as const,
        drill: (parseJson(s.filters) ?? []).filter((f: Json) => f?.howCreated === 5).map((f: Json) => fieldOf(f.expression)),
        visuals: (s.visualContainers ?? []).map((v: Json): Visual | null => {
          const c = parseJson(v.config);
          if (!c) return null;
          const p = c.layouts?.[0]?.position ?? {}, sv = c.singleVisual, q = sv?.prototypeQuery, from: Record<string, string> = {};
          for (const f of q?.From ?? []) if (f.Name && f.Entity) from[f.Name] = f.Entity;
          const select = new Map<string, FieldExpr>((q?.Select ?? []).map((x: Json) => [x.Name, fieldOf(x, from)]));
          const roles: Record<string, Projection[]> = {};
          const captions = new Map<string,string>();
          // Layout keeps the effective number format separately from the
          // field definition. Look it up by queryRef, never by caption.
          const selects = parseJson(v.dataTransforms)?.selects;
          const transforms = new Map<string,Json>();
          for (const entry of Array.isArray(selects) ? selects : []) {
            if (typeof entry?.queryName === 'string') transforms.set(entry.queryName,entry);
          }
          if (/^(tableEx|table|pivotTable)$/.test(sv?.visualType ?? '')) {
            for (const p of transforms.values()) if (typeof p.displayName === 'string') captions.set(p.queryName,p.displayName);
            for (const p of q?.Select ?? []) if (p.Aggregation && typeof p.NativeReferenceName === 'string' && !captions.has(p.Name)) captions.set(p.Name,p.NativeReferenceName);
          }
          for (const [r, list] of Object.entries<Json>(sv?.projections ?? {})) roles[r] = (list ?? []).map((x: Json) => {
            const field = select.get(x.queryRef) ?? { kind: 'other' as const };
            const override = sv.columnProperties?.[x.queryRef], transform = transforms.get(x.queryRef);
            const format = [override?.formatString,x.format,transform?.format].find(f=>typeof f==='string' && f.length);
            const numeric = transform?.type?.underlyingType === 259;
            return { active:x.active, ...(format ? {format} : {}), ...(numeric ? {defaultFormat:'#,0.00'} : {}),
              ...(typeof override?.displayName === 'string' ? {explicitLabel:true} : {}),
              field, ref:x.queryRef ?? '', label:override?.displayName ?? captions.get(x.queryRef) ?? labelOf(field,x.queryRef ?? '') };
          });
          return {
            id: c.name ?? String(v.id ?? ''), type: sv?.visualType ?? (c.singleVisualGroup ? 'group' : 'unknown'),
            x: p.x ?? v.x ?? 0, y: p.y ?? v.y ?? 0, w: p.width ?? v.width ?? 0, h: p.height ?? v.height ?? 0, z: p.z ?? v.z ?? 0,
            hidden: sv?.display?.mode === 'hidden' || c.singleVisualGroup?.display?.mode === 'hidden' || c.singleVisualGroup?.isHidden === true, group: c.parentGroupName,
            title: titleOf(sv?.vcObjects), titleExpr: titleExprOf(sv?.vcObjects), titleShown: shownOf(sv?.vcObjects), roles,
            sort: (q?.OrderBy ?? []).map((o: Json) => ({ field: fieldOf(o.Expression, from), desc: o.Direction === 2 })),
            filters: filtersOf(v.filters), syncGroup: syncGroupOf(sv), objects: sv?.objects ?? {}, container: sv?.vcObjects ?? c.singleVisualGroup?.objects ?? {}, expansion: sv?.expansionStates,
            link: linkOf(sv?.vcObjects), tooltipPage: tooltipOf(sv?.vcObjects),
          };
        }).filter((v: Visual | null) => v),
      };
    }),
  };
}

function linkOf(c: Json): Link | undefined {
  const p = c?.visualLink?.[0]?.properties;
  if (!p || lit(p.show) === false) return undefined;
  const type = String(lit(p.type) ?? ''), label = typeof lit(p.tooltip) === 'string' ? String(lit(p.tooltip)) : undefined;
  switch (type) {
    case 'PageNavigation': return { type: 'page', target: String(lit(p.navigationSection) ?? ''), label };
    case 'Bookmark': return { type: 'bookmark', target: String(lit(p.bookmark) ?? ''), label };
    case 'Back': return { type: 'back', label };
    case 'Drillthrough': return { type: 'drillthrough', target: String(lit(p.drillthroughSection) ?? ''), label };
    case 'WebUrl': return { type: 'url', target: String(lit(p.webUrl) ?? ''), label };
  }
  return undefined;
}
function tooltipOf(c: Json): string | undefined {
  const p = c?.visualTooltip?.[0]?.properties, s = lit(p?.section);
  return lit(p?.show) !== false && typeof s === 'string' && s ? s : undefined;
}

/** Bookmarks, groups opened out; each keeps the name of its group. */
function bookmarksOf(list: Json[], group?: string, groupId?: string): Bookmark[] {
  return (list ?? []).flatMap((b: Json): Bookmark[] => {
    if (Array.isArray(b?.children)) return bookmarksOf(b.children, b.displayName, b.name);
    const st = b?.explorationState, out: Bookmark = { name: b?.name ?? '', title: b?.displayName ?? b?.name ?? '', group, groupId, page: st?.activeSection, pageFilters: new Map(), display: new Map(), slicers: new Map() };
    if (!st) return [out];
    out.displayOnly = b?.options?.suppressData === true;
    if (b?.options?.suppressActiveSection === true) out.page = undefined;
    if (!out.displayOnly && st.filters?.byExpr) out.reportFilters = filtersOf(st.filters.byExpr);
    for (const [page, sec] of Object.entries<Json>(st.sections ?? {})) {
      if (!out.displayOnly && sec?.filters?.byExpr) out.pageFilters.set(page, filtersOf(sec.filters.byExpr));
      const shown = new Map<string, boolean>();
      for (const [id, vc] of Object.entries<Json>(sec?.visualContainers ?? {})) {
        const sv = vc?.singleVisual ?? vc?.singleVisualGroup;
        if (sv && b?.options?.suppressDisplay !== true) shown.set(id, sv.display?.mode !== 'hidden' && sv.isHidden !== true);
        const f = vc?.singleVisual?.objects?.merge?.general?.[0]?.properties?.filter?.filter;
        if (f && !out.displayOnly) out.slicers.set(id, f);
      }
      out.display.set(page, shown);
    }
    return [out];
  });
}
function definitionBookmarks(files: Map<string, Uint8Array>, read: (p: string) => Json): Bookmark[] {
  const meta = read('Report/definition/bookmarks/bookmarks.json'), all = new Map<string, Json>();
  for (const k of files.keys()) { const m = /^Report\/definition\/bookmarks\/([^/]+)\.bookmark\.json$/.exec(k); if (m) all.set(m[1], read(k)); }
  const tree = (items: Json[]): Json[] => (items ?? []).map((i: Json) => (Array.isArray(i.children) ? { name: i.name, displayName: i.displayName, children: i.children.map((n: string) => all.get(n)).filter(Boolean) } : all.get(i.name))).filter(Boolean);
  return bookmarksOf(meta?.items ? tree(meta.items) : [...all.values()]);
}

/** A theme colour: slots 0 and 1 are the page and text colours, then the theme's data colours; Percent lightens or darkens. */
export function themeColor(t: Json, palette: string[]): string | undefined {
  const id = Number(t?.ColorId ?? 0), pc = Number(t?.Percent ?? 0);
  const base = id === 0 ? '#ffffff' : id === 1 ? '#000000' : palette.length ? palette[(id - 2) % palette.length] : undefined;
  if (!base || !pc || !/^#[0-9a-f]{6}$/i.test(base)) return base;
  const to = pc > 0 ? 255 : 0, k = Math.min(1, Math.abs(pc));
  return `#${[1, 3, 5].map(i => { const v = parseInt(base.slice(i, i + 2), 16); return Math.round(v + (to - v) * k).toString(16).padStart(2, '0'); }).join('')}`;
}

/** A plain colour (literal or theme), as shapes, backgrounds and buttons use. */
export function paintOf(c: Json, palette: string[]): string | undefined {
  const e = c?.solid?.color?.expr ?? c?.solid?.color ?? c?.expr ?? c;
  if (e?.ThemeDataColor) return themeColor(e.ThemeDataColor, palette);
  const v = typeof e === 'string' ? e : e?.Literal ? lit({ Literal: e.Literal }) : undefined;
  return typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) ? v : undefined;
}

/** The page colour as written: a theme colour is worked out once the theme is read. */
function pageBackdrop(o: Json): Page['backdrop'] {
  const props = o?.background?.[0]?.properties;
  const image = props?.image?.image;
  const name = image?.url?.expr?.ResourcePackageItem?.ItemName;
  if (typeof name !== 'string' || !name) return undefined;
  const sizing = String(lit(image.scaling) ?? 'Fit').toLowerCase();
  const opacity = pageOpacity(o) ?? 1;
  return { name, sizing, opacity };
}
function pageColor(o: Json): Json { return o?.background?.[0]?.properties?.color; }
function pageOpacity(o: Json): number | undefined {
  const t = Number(lit(o?.background?.[0]?.properties?.transparency));
  return Number.isFinite(t) ? 1 - Math.min(100, Math.max(0, t)) / 100 : undefined;
}

function fromDefinition(files: Map<string, Uint8Array>): Report {
  const read = (p: string): Json => { const b = files.get(p); return b ? parseJson(decodeText(b).replace(/^\ufeff/, '')) : undefined; };
  const root = 'Report/definition/', meta = read(`${root}pages/pages.json`), rep = read(`${root}report.json`);
  const ids = [...new Set([...files.keys()].map(k => /^Report\/definition\/pages\/([^/]+)\/page\.json$/.exec(k)?.[1]).filter((x): x is string => !!x))];
  const order: string[] = meta?.pageOrder ?? [];
  ids.sort((a, b) => (order.indexOf(a) + 1 || 1e6) - (order.indexOf(b) + 1 || 1e6));
  return {
    images: new Map(), custom: new Map(), theme: [], filters: filtersOf(rep?.filterConfig?.filters), bookmarks: definitionBookmarks(files, read),
    pages: ids.map(id => {
      const p = read(`${root}pages/${id}/page.json`) ?? {};
      const visuals: Visual[] = [];
      for (const k of files.keys()) {
        if (!k.startsWith(`${root}pages/${id}/visuals/`) || !k.endsWith('/visual.json')) continue;
        const v = read(k);
        if (!v) continue;
        const pos = v.position ?? {}, sv = v.visual, roles: Record<string, Projection[]> = {};
        for (const [r, s] of Object.entries<Json>(sv?.query?.queryState ?? {})) roles[r] = (s?.projections ?? []).map((x: Json) => {
          const field = fieldOf(x.field);
          return { active: x.active, ...(typeof x.format === 'string' && x.format ? {format:x.format} : {}),
            ...(typeof x.displayName === 'string' ? {explicitLabel:true} : {}),
            field, ref: x.queryRef ?? '', label: x.displayName ?? labelOf(field, x.queryRef ?? '') };
        });
        visuals.push({
          id: v.name ?? k, type: sv?.visualType ?? (v.visualGroup ? 'group' : 'unknown'),
          x: pos.x ?? 0, y: pos.y ?? 0, w: pos.width ?? 0, h: pos.height ?? 0, z: pos.z ?? 0,
          hidden: !!v.isHidden, group: v.parentGroupName, title: titleOf(sv?.visualContainerObjects), titleExpr: titleExprOf(sv?.visualContainerObjects), titleShown: shownOf(sv?.visualContainerObjects), roles,
          sort: (sv?.query?.sortDefinition?.sort ?? []).map((s: Json) => ({ field: fieldOf(s.field), desc: s.direction === 'Descending' })),
          filters: filtersOf(v.filterConfig?.filters), syncGroup: syncGroupOf(sv), objects: sv?.objects ?? {}, container: sv?.visualContainerObjects ?? v.visualGroup?.objects ?? {}, expansion: sv?.expansionStates,
          link: linkOf(sv?.visualContainerObjects), tooltipPage: tooltipOf(sv?.visualContainerObjects),
        });
      }
      const binding = p.pageBinding, kind = p.type === 'Tooltip' || binding?.type === 'Tooltip' ? 'tooltip' as const : binding?.type === 'Drillthrough' || p.type === 'Drillthrough' ? 'drillthrough' as const : 'page' as const;
      return { name: id, title: p.displayName ?? id, w: p.width ?? 1280, h: p.height ?? 720, interactions: readInteractions(p.visualInteractions), hidden: p.visibility === 'HiddenInViewMode', filters: filtersOf(p.filterConfig?.filters), paint: pageColor(p.objects), backgroundOpacity: pageOpacity(p.objects), backdrop: pageBackdrop(p.objects), visuals, kind, drill: kind === 'drillthrough' ? (binding?.parameters ?? []).map((x: Json) => fieldOf(x.fieldExpr)) : [] };
    }),
  };
}
