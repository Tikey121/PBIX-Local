import { barTable, formatTextFilter, isTextFilter, remotePictures, withholdPictures } from './customPresentation.js';
import { influencePanel } from './influencePanel.js';
import { embeddedMap, mapSource } from './shapeMap.js';
import { partChart, type Part } from './partChart.js';
import { drawKpi, drawGauge } from './indicators.js';
import { styleSlicer, styleSlicerBody, slicerValue, numberTest, rangeControl, describePeriod, periodLabel } from './slicerVisual.js';
import { cardExtras, cardValue, legacyCards, modernCards } from './cards.js';
import { visualHeading } from './visualHeading.js';
import { narrativeValues } from './narrativeText.js';
import { drawAction, drawShape, frameStyle, imageFit, imagePadding, pageBackground, plainTitle, presetOf, styleNavigator, renderTextbox, reportImage, stateProperties, type DecorOptions } from './decor.js';
import { tableField, fallbackTableFormat, tableFormat, tableProjection, matrixColumnLayout, matrixChildKey, alignTableTools, separateTools, tableIcon, tableStyle, tableLayout, sortHeading, dataBar, tableNumber, type TableColumn } from './tableVisual.js';
import { gantt, schedule } from './gantt.js';
import { connectTree, treeLevels, treeMetrics, type TreeStep } from './decomposition.js';
import { Ctx, DateTime, DaxError, compare, type Value } from 'daxlang';
import { Binding, filterParts, pickKey, type ColumnRef, type Data, type Picks } from './bind.js';
import { calendarAxis, chartNumber, linearScale, waterfallSteps } from './axisLayout.js';
import { seriesExtent, PALETTE, waterfall, axisChart, scatter, show, toNum, type BarOptions, type RefLine, type ChartData, type Dot, type Series } from './charts.js';
import { Protected, type PbixFile } from './file.js';
import { openFile } from './open.js';
import { Need, Remote } from './remote.js';
import { drawMap, geographyOf } from './map.js';
import { findPlaces, hasPlaces, loadPlaces, PLACES_MB, PLACES_URL } from './gazetteer.js';
import { dataView, frameDocument, needsJQuery, needsLodash, plainObjects, readPackage, type Field } from './custom.js';
import { keyInfluencers, type Influencers } from './influencers.js';
import { fieldOf, lit, paintOf, slicerFilter, type Bookmark, type Filter, type Link, type Json, type Page, type Visual } from './report.js';
import type { PbixTable } from './model.js';
import { forecast } from './forecast.js';
import { askModel, suggestedQuestions } from './qna.js';
import { csvPart, tableRows, tableSizes } from './rows.js';
import { chartStyle, savedExpansion, visualStyle } from './formatVisual.js';
import { beginExport } from './progress.js';
import { colorOf, gradientOf, gradientTheme, iconOf, inputsOf, keyOf, valueOf, type Lookup } from './rules.js';
import { EN, FR, type Strings } from './strings.js';
import { ensureStyles } from './styles.js';
import { multipleChoices } from './multiSelect.js';
import { combinedXlsx, matrixPart, tablePart, filterText, color, appearance, effects, type MatrixRow, type ExcelSource, type Effects, type XlsxFilter } from './xlsx.js';

// Kept outside the DOM and the serialized report. Only allow a precomputed
// category result for a visible numeric measure from the same live page.
type ChartChoices = { ref: ColumnRef; values: Value[] };
// The only connection to model values is a weak reference in the authoring
// session. Exports can ask for another rendering, never a copy of the model.
const goViews = new WeakMap<Element, View>();
const goSearch = new WeakMap<Element, () => void>();
const slicerChoices = new WeakMap<Element, ChartChoices & { labels: string[]; active: boolean; initial?: number; parameter?: Visual }>();
export function goChoices(inner: Element) {
  goSearch.get(inner)?.();
  const c = slicerChoices.get(inner);
  return c && { labels: c.labels.slice(), active: c.active, initial:c.initial };
}
type GoPick = { inner: Element; indices: number[] };
export async function renderGoSelection(canvas: Element, stage: HTMLElement, picks: GoPick[], keep: Element[], signal: AbortSignal) {
  const view = goViews.get(canvas);
  if (!view || !canvas.isConnected) throw new Error('Report changed');
  return view.previewSelection(canvas, stage, picks, keep, signal);
}
const chartChoices = new WeakMap<Element, ChartChoices>();
const cardQueries = new WeakMap<Element, (ref: ColumnRef, value: Value) => Promise<string[] | undefined>>();
export function previewCardValues(chart: Element, index: number, card: Element) {
  const choices = chartChoices.get(chart);
  if (!chart.isConnected || !card.isConnected || chart.closest('.pv-canvas') !== card.closest('.pv-canvas') ||
      !choices || index < 0 || index >= choices.values.length) return;
  return cardQueries.get(card)?.(choices.ref, choices.values[index]);
}

export interface PbixViewOptions {
  /** Only the authoring app enables reviewed, local filter calculations. */
  enableGo?: boolean;
  /** Presentation UI. The full source file is still required for interactive queries. */
  reportOnly?: boolean;
  onReportActive?: (active: boolean) => void;
  initialState?: string;
  /** In-memory images from a user-approved Light export; no host permissions. */
  embeddedImages?: ReadonlyMap<string,string>;
  onLoaded?: (file: PbixFile | null) => void;
  onCalendar?: (mode: PbixFile['calendar']) => void;
  /** Called only after the viewer has opened a usable file. */
  onReady?: (hasReport: boolean) => void;
  language?: string;
  i18n?: Partial<Strings>;
  /** Save a CSV. Without it the browser downloads the file. */
  onExport?: (name: string, data: Blob) => void;
  /** Asked before going online: a web link, pictures, the list of places (one download of sizeMb, nothing sent). True allows it. */
  allowOnline?: (what: 'link' | 'images' | 'places', hosts: string[], sizeMb?: number) => Promise<boolean>;
  /** Where the list of places is downloaded from (PLACES_URL by default). */
  placesUrl?: string;
  /** Makes the worker that reads the file (pbixview/worker), so the page stays responsive. */
  worker?: () => Worker;
  /** Shows a full screen button that calls this; the host then reports the state with setReadingMode. */
  onFullscreen?: () => void;
  /** Optional host content in the bottom toolbar, outside the report and its exports. */
  footerStart?: HTMLElement;
  onRoleChange?: () => void;
}
export interface PbixViewHandle {
  excelSources(): ExcelSource[];
  reportState(): string;
  pictureLinks(): string[];
  setLanguage(language: string, i18n?: Partial<Strings>): void;
  destroy(): void;
  setReadingMode(on: boolean): void;
  /** For a host's back button: closes the open menu or focused visual; false when nothing was open. */
  back(): boolean;
}

type Attr = Record<string, string | number | boolean | ((e: any) => void) | undefined>;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, a: Attr = {}, ...kids: (Node | string | null | undefined)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(a)) {
    if (v === undefined || v === false) continue;
    if (typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = String(v);
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  e.append(...kids.filter((x): x is Node | string => x != null));
  return e;
}
/** Errors that only mean the worker has yet to answer go on up, to draw again later. */
const passOn = (e: unknown) => { if (e instanceof Need) throw e; };
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));

/** The countries the reader's languages point to, for postal codes that fit several. */
const regions = (langs: (string | undefined)[]) => langs.flatMap(l => { try { return l ? new Intl.Locale(l).maximize().region ?? [] : []; } catch { return []; } });

export function createPbixView(container: HTMLElement, input: { bytes: Uint8Array; filename?: string }, options: PbixViewOptions = {}): PbixViewHandle {
  ensureStyles();
  const dictionary = (lang: string, overrides?: Partial<Strings>): Strings => ({ ...(lang.startsWith('fr') ? FR : EN), ...overrides });
  const s = dictionary(options.language ?? navigator.language, options.i18n);
  const root = h('div', { class: 'pv-root' });
  container.append(root);
  root.append(h('p', { class: 'pv-msg', role: 'status' }, s.opening));
  const config = { ...options };
  const view = new View(root, s, config, input.filename ?? '');
  // Touch has no hover: a tap shows what a mouse would read in the chart's tooltip.
  const bubble = h('div', { class: 'pv-touchtip', role: 'status', hidden: true });
  container.append(bubble);
  let hide = 0;
  root.addEventListener('pointerup', e => {
    if (e.pointerType !== 'touch') return;
    let text = '';
    for (let n = e.target as Element | null; n && n !== root && !text; n = n.parentElement) {
      const t = [...n.children].find(c => c.tagName.toLowerCase() === 'title');
      if (t) text = t.textContent ?? '';
    }
    clearTimeout(hide);
    bubble.hidden = !text;
    if (!text) return;
    bubble.textContent = text;
    const r = bubble.getBoundingClientRect();
    bubble.style.left = `${Math.max(4, Math.min(innerWidth - r.width - 4, e.clientX - r.width / 2))}px`;
    bubble.style.top = `${e.clientY - r.height - 16 < 4 ? e.clientY + 24 : e.clientY - r.height - 16}px`;
    hide = window.setTimeout(() => { bubble.hidden = true; }, 4000);
  });
  root.addEventListener('scroll', () => { bubble.hidden = true; }, true);
  let gone = false, ready = false;
  let error: keyof Strings | undefined;
  const showError = (e: unknown) => {
    options.onLoaded?.(null);
    error = e instanceof Protected ? 'protectedFile'
      : e instanceof Error && e.message === 'This file is too large to open here.' ? 'tooLarge'
      : /\.(pbip|zip)$/i.test(input.filename ?? '') ? 'invalidProject' : 'invalidReport';
    root.replaceChildren(h('p', { class: 'pv-msg', role: 'alert' }, s[error]));
  };
  // Let the message show before the work starts.
  const timer = setTimeout(() => {
    let stored = false;
    try { stored = !!options.initialState && JSON.parse(options.initialState)?.storedCalendar === true; }
    catch (e) { showError(e); return; }
    openFile(input.bytes, options.worker, !!stored).then(({ file, worker }) => {
      if (gone) { worker?.terminate(); return; }
      if (!file.model && !file.report?.pages.length && !file.queries.length) {
        worker?.terminate();
        throw new Error('Empty report');
      }
      view.open(file, worker);
      options.onCalendar?.(file.calendar);
      ready = true;
      options.onLoaded?.(file);
      if (!file.modelError && !file.reportError) options.onReady?.(!!file.report?.pages.length);
    }).catch(e => { if (!gone) showError(e); });
  }, 30);
  return {
    excelSources: () => view.excelSources(),
    reportState: () => view.reportState(),
    pictureLinks: () => view.pictureLinks(),
    setLanguage(language, i18n) {
      config.language = language;
      Object.assign(s, dictionary(language, i18n));
      if (ready) view.translate();
      else if (root.firstElementChild) root.firstElementChild.textContent = s[error ?? 'opening'];
    },
    back: () => view.closeLayer(),
    setReadingMode(on: boolean) {
      const b = view.fullBtn;
      if (!b) return;
      b.setAttribute('aria-pressed', String(on));
      b.innerHTML = (on ? b.dataset.exit : b.dataset.enter) ?? '';
      b.title = on ? s.exitFullscreen : s.fullscreen;
      b.setAttribute('aria-label', b.title);
    },
    destroy() { gone = true; clearTimeout(timer); clearTimeout(hide); view.destroy(); root.remove(); bubble.remove(); } };
}

interface CellRules { by: Map<string, Json>; extra: { key: string; expression: string }[] }
interface VisualFilters { filters: XlsxFilter[]; picks: Picks; missed: number }

class View {
  private file!: PbixFile;
  private binding?: Binding;
  private remote?: Remote;
  private roleChoice?: string;
  private roleUser = '';
  private roleWarn: HTMLElement = h('span');
  /** What the person allowed to come from the web: picture hosts, and place lookups. */
  private allowed = { images: new Set<string>(), places: false };
  /** Picture hosts met on the page, asked about together. */
  private imageHosts = new Set<string>();
  private pictureURLs = new Set<string>();
  pictureLinks() { return [...this.pictureURLs]; }
  private pictureURL(source:string) {
    const data=this.o.embeddedImages?.get(source);
    if(data && /^data:image\/(?:jpeg|png|gif|webp|bmp);base64,/i.test(data))return data;
    if(this.allowed.images.size && this.pictureURLs.size<257 && source.length<=4096){
      try {
        const url=new URL(source);
        if(url.protocol==='https:'&&!url.username&&!url.password&&this.allowed.images.has(url.host))
          this.pictureURLs.add(source);
      } catch { /* Invalid image field */ }
    }
    return source;
  }
  private redrawPage?: () => void;
  private readonly urls = new Map<string, string>();
  private picks: Picks = new Map();
  // Missing = use the PBIX preset. Null = the reader explicitly chose All.
  // Keep that distinction outside Picks: [] means zero rows to the engine.
  private slicers = new Map<string, { values: Value[] | null; text?: string; child?: {key:string;values:Value[]} }>();
  private body = h('div', { class: 'pv-body' });
  private page = 0;
  private queue: (() => void)[] = [];
  private running = false;
  private alive = true;
  private observer?: ResizeObserver;
  private menu?: () => void;
  private unfocus?: () => void;
  fullBtn?: HTMLButtonElement;
  /** The report page area while it is shown, and its zoom (1 = fit). */
  private stage?: HTMLElement;
  private zoom = 1;
  private relayout = 0;
  private revealed = new Set<string>();
  private revealButton = h('button', { type:'button', class:'pv-btn pv-reveal', hidden:true });
  private zoomBox = h('span', { class: 'pv-zoombox' });
  private zoomSlider = h('input', { type: 'range', class: 'pv-zoom', min: 30, max: 300, step: 5, value: 100 }) as HTMLInputElement;
  private zoomLabel = h('span', { class: 'pv-zoomlabel' }, '100%');
  private pageSeen = '';
  private history: number[] = [];
  /** Which visual each pick came from: charts are highlighted by picks made in other charts. */
  private pickFrom = new Map<string, string>();
  private hl?: Ctx;
  /** Drill level and the values drilled into, by visual. */
  private drill = new Map<string, { level: number; into: { key: string; ref: ColumnRef; value: Value }[] }>();
  /** The bookmark last applied: its filters, slicer choices and shown visuals win over the file's. */
  private mark?: Bookmark;
  private goTo: (i: number, carry?: Picks) => void = () => {};
  private tip?: HTMLElement;
  private tipTimer = 0;
  private clearTip() {
    clearTimeout(this.tipTimer);
    this.tipTimer = 0;
    this.tip?.remove();
    this.tip = undefined;
  }
  private frames: (() => void)[] = [];
  private typed = new Map<string, string>();
  private missedNote = h('p');
  constructor(private readonly root: HTMLElement, private readonly s: Strings, private readonly o: PbixViewOptions, private readonly sourceName: string) {}

  private excel = new WeakMap<Element, ExcelSource>();
  excelSources() {
    const root = this.body.querySelector('.pv-focus') ?? this.body;
    return [...root.querySelectorAll('.pv-xlsx,.pv-matrix-export')].flatMap(button=>{
      const source = this.excel.get(button);
      return source && button.getClientRects().length && !button.closest('[hidden]') ? [source] : [];
    }).sort((a,b)=>a.y-b.y || a.x-b.x);
  }

  private exporting?: ReturnType<typeof beginExport>;
  destroy() { this.exporting?.cancel(); this.alive = false; clearTimeout(this.relayout); this.stop(); this.remote?.destroy(); for (const f of this.frames.splice(0)) f(); for (const u of this.urls.values()) URL.revokeObjectURL(u); }

  translate = () => {};
  private focused?: { v: Visual; page: Page; title?: string };
  private tableState?: { table: PbixTable; sorted: number; desc: boolean };
  private trees = new Map<string, TreeStep[]>();
  private expanded = new Set<string>();
  private collapsed = new Set<string>();
  private flatCustomTables = new Set<string>();
  private tableOrder = new Map<string,{ ref:string; desc:boolean }>();

  /** Report navigation only. Never serialise role impersonation, expressions or permissions. */
  reportState() {
    return JSON.stringify({
      page: this.file.report?.pages[this.page]?.name, zoom: this.zoom, bookmark: this.mark?.name,
      storedCalendar: this.file.calendar === 'stored', revealed:[...this.revealed],
      slicers: [...this.slicers], picks: [...this.picks], sources: [...this.pickFrom], drill: [...this.drill], trees: [...this.trees],
      text: [...this.typed], expanded: [...this.expanded], collapsed: [...this.collapsed], tableOrder:[...this.tableOrder],
    }, (_, value) => value instanceof DateTime ? { dateSerial: value.v } : value);
  }

  private restoreState(raw: string) {
    const state = JSON.parse(raw, (_, v) => typeof v?.dateSerial === 'number' ? new DateTime(v.dateSerial) : v);
    const report = this.file.report;
    if (!report) return;
    const index = report.pages.findIndex(p => p.name === state.page);
    if (index < 0) return;
    this.page = index;
    this.pageSeen = state.page;
    this.mark = report.bookmarks.find(x => x.name === state.bookmark);
    this.slicers = new Map(state.slicers ?? []);
    this.picks = new Map(state.picks);
    this.pickFrom = new Map(state.sources);
    this.drill = new Map(state.drill);
    this.trees = new Map(state.trees ?? []);
    this.typed = new Map(state.text);
    this.expanded = new Set(state.expanded);
    this.collapsed = new Set(state.collapsed);
    this.tableOrder = new Map(state.tableOrder ?? []);
    this.revealed = new Set(state.revealed ?? []);
    if (Number.isFinite(state.zoom)) this.setZoom(state.zoom);
  }

  open(file: PbixFile, worker?: Worker) {
    this.file = file;
    if (this.o.initialState) this.restoreState(this.o.initialState);
    if (file.model) try { this.binding = new Binding(file.model); } catch (e) { file.modelError = (e as Error).message; }
    const b = this.binding;
    if (b && worker) this.remote = b.remote = new Remote(worker, () => b.engine); else worker?.terminate();
    const tabs: [keyof Strings, () => void][] = [];
    if (file.report?.pages.length) tabs.push(['pages', () => this.showPages()]);
    if (!this.o.reportOnly) {
      if (file.model || file.modelError || file.live) tabs.push(['data', () => this.showData()]);
      if (file.model) tabs.push(['model', () => this.showFormulas()]);
      tabs.push(['queries', () => this.showQueries()]);
    } else if (!tabs.length) {
      this.translate = () => this.root.replaceChildren(h('p', { class: 'pv-msg', role: 'alert' }, this.s.noReport));
      this.translate();
      return;
    }
    let active = 0;
    const bar = this.o.reportOnly ? null : h('div', { class: 'pv-tabs', role: 'tablist' });
    const go = (i: number) => {
      active = i;
      this.stop();
      if (bar) [...bar.children].forEach((b, k) => { b.setAttribute('aria-selected', String(k === i)); (b as HTMLElement).tabIndex = k === i ? 0 : -1; });
      this.body.replaceChildren();
      if (file.reportError) this.body.append(h('p', { class: 'pv-note pv-warn', role: 'alert' }, this.s.layoutUnavailable));
      // Zoom is for the report pages; the other tabs are lists and text.
      this.stage = undefined;
      tabs[i][1]();
      this.o.onReportActive?.(!!this.stage && !file.modelError && !file.reportError);
      this.zoomBox.hidden = !this.stage;
      if(!this.stage)this.revealButton.hidden=true;
      // Nothing left to show (no report, no full screen): no bar.
      (this.zoomBox.parentElement as HTMLElement).hidden = !this.stage && !this.fullBtn;
    };
    if (bar) tabs.forEach(([label], i) => bar.append(h('button', { type: 'button', role: 'tab', class: 'pv-tab', onclick: () => go(i), onkeydown: (e: KeyboardEvent) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (d) { const k = (i + d + tabs.length) % tabs.length; go(k); (bar.children[k] as HTMLElement).focus(); }
    } }, this.s[label])));
    this.root.replaceChildren(...(bar ? [bar] : []), this.body, this.bottomBar());
    this.translate = () => {
      if (bar) tabs.forEach(([key], i) => { bar.children[i].textContent = this.s[key]; });
      this.zoomSlider.title = this.s.zoom;
      this.zoomSlider.setAttribute('aria-label', this.s.zoom);
      if (this.fullBtn) {
        this.fullBtn.title = this.fullBtn.getAttribute('aria-pressed') === 'true' ? this.s.exitFullscreen : this.s.fullscreen;
        this.fullBtn.setAttribute('aria-label', this.fullBtn.title);
      }
      // Redraw the active tab with the same model, worker and query context.
      const focus = this.focused;
      const opened = [...this.body.querySelectorAll('details')].map(d => d.open);
      const formula = this.body.querySelector<HTMLTextAreaElement>('.pv-try')?.value;
      const answer = this.body.querySelector('.pv-result');
      const scrolls = [...this.body.querySelectorAll('.pv-stage,.pv-doc,.pv-side,.pv-big-scroll')].map(el => [el.scrollLeft, el.scrollTop]);
      go(active);
      this.body.querySelectorAll('details').forEach((d, i) => { d.open = opened[i] ?? false; });
      const area = this.body.querySelector<HTMLTextAreaElement>('.pv-try');
      if (area && formula !== undefined) area.value = formula;
      if (answer) this.body.querySelector('.pv-result')?.replaceChildren(...answer.childNodes);
      if (focus) this.focusOn(focus.v, focus.page, focus.title);
      this.body.querySelectorAll('.pv-stage,.pv-doc,.pv-side,.pv-big-scroll').forEach((el, i) => {
        const pos = scrolls[i];
        if (pos) requestAnimationFrame(() => el.scrollTo(pos[0], pos[1]));
      });
    };
    go(0);
  }

  // ---- report pages

  /** Draws a visual; when the worker has yet to answer, shows it is busy and draws again once it has. */
  private offload(box: HTMLElement, run: () => void, tries = 0) {
    const r = this.remote;
    if (!r) { run(); return; }
    const gen = r.gen, was = r.drawing;
    r.drawing = true;
    try { run(); } catch (e) {
      if (!(e instanceof Need)) throw e;
      box.replaceChildren(h('div', { class: 'pv-wait', role: 'status', 'aria-label': this.s.opening }));
      const again = () => { if (this.alive && r.gen === gen && tries < 40) this.later(() => { box.replaceChildren(); this.offload(box, run, tries + 1); }); };
      e.wait.then(again, () => undefined);
    } finally { r.drawing = was; }
  }

  /** Work sent to the worker outside drawing, as on a click: resolves once the answer is in. */
  private async away<T>(f: () => T): Promise<T> {
    const r = this.remote;
    if (!r) return f();
    for (let i = 0; ; i++) {
      if (!this.alive) throw new Error('Viewer closed');
      const was = r.drawing;
      r.drawing = true;
      let wait: Promise<unknown>;
      try { return f(); } catch (e) { if (!(e instanceof Need) || i > 40) throw e; wait = e.wait; } finally { r.drawing = was; }
      await wait.catch(() => undefined);
    }
  }

  private stop() { this.clearTip(); this.queue = []; this.menu?.(); this.unfocus?.(); this.observer?.disconnect(); this.observer = undefined; }
  private later(f: () => void) {
    this.queue.push(f);
    if (this.running) return;
    this.running = true;
    const step = () => {
      if (!this.alive) return;
      const end = performance.now() + 24;
      while (this.queue.length && performance.now() < end) this.queue.shift()!();
      if (this.queue.length) setTimeout(step, 0); else this.running = false;
    };
    setTimeout(step, 0);
  }

  private showPages() {
    const pages = this.file.report!.pages, list = h('div', { class: 'pv-pages' }), stage = h('div', { class: 'pv-stage' });
    this.stage = stage;
    this.pinchOn(stage);
    if (this.page >= pages.length) this.page = 0;
    if (!this.pageSeen && pages[this.page].hidden) this.page = Math.max(0, pages.findIndex(p => !p.hidden));
    const pick = (i: number, carry?: Picks) => {
      if (i !== this.page) this.history.push(this.page);
      this.page = i;
      // As in Power BI, hidden pages get no tab: the report's own buttons lead there.
      tabsOf().forEach((b, k) => { b.setAttribute('aria-current', String(k === i)); b.hidden = pages[k].kind === 'tooltip' || pages[k].hidden; });
      list.style.display = tabsOf().filter(b => !b.hidden).length < 2 ? 'none' : '';
      fit();
      if (carry) {
        this.loadPageChoices(pages[i]);
        for (const [key, values] of carry) this.picks.set(key, values);
      }
      this.drawPage(pages[i], stage);
    };
    this.goTo = pick;
    this.redrawPage = () => this.drawPage(pages[this.page], stage);
    // Tooltip pages are shown on hover only.
    pages.forEach((p, i) => list.append(h('button', { type: 'button', class: 'pv-page', hidden: p.kind === 'tooltip', onclick: () => { this.mark = undefined; pick(i); } }, p.title)));
    // Tabs that do not fit go behind a "…" button, one per line.
    const tabsOf = () => [...list.querySelectorAll<HTMLElement>('button.pv-page:not(.pv-more)')];
    const more = h('button', { type: 'button', class: 'pv-page pv-more', hidden: true, title: this.s.morePages, 'aria-label': this.s.morePages, 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: () => this.pageMenu(more, tabsOf().filter(b => b.classList.contains('pv-spill')).map(b => ({ b, i: tabsOf().indexOf(b) })), i => { this.mark = undefined; pick(i); }) }, '…');
    list.append(more);
    const fit = () => {
      const tabs = tabsOf().filter(b => !b.hidden);
      tabs.forEach(b => b.classList.remove('pv-spill'));
      more.hidden = true;
      if (!list.clientWidth || list.scrollWidth <= list.clientWidth + 1) return;
      more.hidden = false;
      const cur = tabsOf()[this.page], cs = getComputedStyle(list);
      let room = list.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - more.offsetWidth - 4 - (cur && !cur.hidden ? cur.offsetWidth + 2 : 0);
      let full = false;
      for (const b of tabs) {
        if (b === cur) continue;
        if (!full && b.offsetWidth + 2 <= room) room -= b.offsetWidth + 2; else { full = true; b.classList.add('pv-spill'); }
      }
      more.setAttribute('aria-current', 'false');
    };
    // Only what the reader needs to know: no data, or no model to read.
    const note = this.file.modelError ? this.s.modelUnavailable : this.file.noData ? this.s[this.file.noData === 'template' ? 'templateNote' : 'projectNote'] : this.file.model ? '' : this.s.noModel;
    // Power BI refuses a model with two equal paths between tables; say which one is taken.
    const ties = this.binding?.engine.ambiguous() ?? [];
    const tieNotes = ties.slice(0, 3).map(([x, y]) => h('p', { class: 'pv-note pv-warn' }, fill(this.s.equalPaths, { a: x, b: y })));
    this.body.append(list, ...(note ? [h('p', { class: 'pv-note' }, note)] : []), ...tieNotes, ...this.roleBar(() => pick(this.page)), stage);
    pick(this.page);
    let width = stage.clientWidth, height = stage.clientHeight;
    this.observer = new ResizeObserver(() => {
      // An inactive host may be parked outside the document until its tab returns.
      if (!stage.isConnected) { width = -1; this.clearTip(); return; }
      fit();
      if (Math.abs(stage.clientWidth - width) > 4 || Math.abs(stage.clientHeight - height) > 4) {
        width = stage.clientWidth;
        height = stage.clientHeight;
        this.drawPage(pages[this.page], stage);
      }
    });
    this.observer.observe(stage);
    this.observer.observe(list);
  }

  /** Closes the page menu or the focused visual, whichever is open. */
  closeLayer(): boolean {
    if (this.menu) { this.menu(); return true; }
    if (this.unfocus) { this.unfocus(); return true; }
    return false;
  }

  /** One visual over the whole report area, as Power BI's focus mode. */
  private focusOn(v: Visual, p: Page, title: string | undefined) {
    this.unfocus?.();
    this.focused = { v, page: p, title };
    const inner = h('div', { class: 'pv-inner' });
    const back = h('button', { type: 'button', class: 'pv-btn', onclick: () => close() }, `← ${this.s.backToReport}`);
    const layer = h('div', { class: 'pv-focus', role: 'dialog', 'aria-label': title?.trim() || this.s.focus }, h('div', { class: 'pv-focushead' }, back, title?.trim() ? h('span', { class: 'pv-title' }, title) : ''), inner);
    let width = 0;
    const draw = () => {
      if (!layer.isConnected) return;
      width = inner.clientWidth;
      inner.replaceChildren();
      this.offload(inner, () => this.drawVisual(v, p, inner, Math.max(20, inner.clientWidth - 12), Math.max(20, inner.clientHeight - 10), draw));
    };
    const seen = new ResizeObserver(() => { if (Math.abs(inner.clientWidth - width) > 4) draw(); });
    const key = (e: KeyboardEvent) => { if (layer.isConnected && e.key === 'Escape') { e.preventDefault(); close(); } };
    const close = () => {
      seen.disconnect(); layer.remove(); document.removeEventListener('keydown', key); this.unfocus = undefined;
      this.focused = undefined;
      if (!this.alive) return;
      // Choices made while focused show on the page too.
      this.redrawPage?.();
      requestAnimationFrame(() => this.stage?.querySelector<HTMLElement>(`[data-vid="${CSS.escape(v.id)}"] .pv-focusbtn`)?.focus());
    };
    this.body.append(layer);
    document.addEventListener('keydown', key);
    seen.observe(inner);
    this.unfocus = close;
    back.focus();
  }

  /** The pages that did not fit, as a list under the "…" button. */
  private pageMenu(at: HTMLElement, items: { b: HTMLElement; i: number }[], go: (i: number) => void) {
    this.menu?.();
    if (!items.length) return;
    const r = at.getBoundingClientRect(), menu = h('div', { class: 'pv-menu', role: 'menu' });
    menu.style.top = `${r.bottom + 2}px`;
    menu.style.right = `${Math.max(4, document.documentElement.clientWidth - r.right)}px`;
    const close = () => { menu.remove(); at.setAttribute('aria-expanded', 'false'); document.removeEventListener('pointerdown', away, true); window.removeEventListener('resize', close); this.menu = undefined; };
    const away = (e: Event) => { if (!menu.contains(e.target as Node) && e.target !== at) close(); };
    for (const { b, i } of items) menu.append(h('button', { type: 'button', role: 'menuitem', class: 'pv-menuitem', 'aria-current': String(i === this.page), onclick: () => { close(); go(i); } }, b.textContent ?? ''));
    menu.addEventListener('keydown', e => {
      const list = [...menu.children] as HTMLElement[], k = list.indexOf(document.activeElement as HTMLElement);
      if (e.key === 'Escape') { e.preventDefault(); close(); at.focus(); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); list[(k + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus(); }
    });
    this.root.append(menu);
    at.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', away, true);
    window.addEventListener('resize', close);
    this.menu = close;
    (menu.querySelector('[aria-current=true]') as HTMLElement ?? menu.firstElementChild as HTMLElement)?.focus();
  }

  /** "View as": the report as one of the model's roles sees it. */
  private roleBar(redraw: () => void): HTMLElement[] {
    const roles = this.file.model?.roles.filter(r => r.filters.length) ?? [], b = this.binding;
    if (!roles.length || !b) return [];
    const wantsUser = (i: number) => roles[i]?.filters.some(f => /USER(NAME|PRINCIPALNAME|OBJECTID)\s*\(/i.test(f.expression)) ?? false;
    const warn = h('span', { class: 'pv-small pv-warn' });
    const user = h('input', { type: 'text', class: 'pv-select', 'aria-label': this.s.asUser, placeholder: this.s.asUser, hidden: true, onchange: () => apply() }) as HTMLInputElement;
    const pick = h('select', { class: 'pv-select', 'aria-label': this.s.viewAs, onchange: () => apply() }, h('option', { value: '' }, this.s.everyone), ...roles.map((r, i) => h('option', { value: String(i) }, r.name))) as HTMLSelectElement;
    const apply = () => {
      this.o.onRoleChange?.();
      this.roleChoice = pick.value;
      this.roleUser = user.value;
      const i = pick.value === '' ? -1 : Number(pick.value);
      user.hidden = !wantsUser(i);
      warn.textContent = '';
      this.slicers.clear();
      this.trees.clear();
      this.clearPicks();
      if (!user.hidden && !user.value) { warn.textContent = this.s.typeUser; b.viewAs(); redraw(); return; }
      try { b.viewAs(i < 0 ? undefined : roles[i].filters, user.value || undefined); } catch (e) { b.viewAs(); warn.textContent = fill(this.s.roleFailed, { why: (e as Error).message }); }
      redraw();
      // With a worker the role is tried there: its failure comes back later.
      if (this.remote) this.away(() => b.off('role', [], () => '')).then(why => { if (why) this.roleWarn.textContent = fill(this.s.roleFailed, { why }); }, () => undefined);
    };
    this.roleWarn = warn;
    if (this.roleChoice) { pick.value = this.roleChoice; user.hidden = !wantsUser(Number(pick.value)); user.value = this.roleUser; }
    return [h('label', { class: 'pv-rolebar' }, this.s.viewAs, ' ', pick, user, warn)];
  }

  private slicerId(v: Visual, page: Page, key: string) {
    return JSON.stringify(v.syncGroup ? ['sync', v.syncGroup, key] : ['local', page.name, v.id, key]);
  }

  private slicerKey(v: Visual) {
    if (!/slicer/i.test(v.type) && !isTextFilter(v)) return;
    const field = (v.roles.Values ?? Object.values(v.roles)[0])?.[0]?.field;
    const ref = field && this.binding?.columnOf(field);
    return ref && pickKey(ref);
  }

  private clearPicks() {
    this.picks = new Map();
    this.pickFrom.clear();
    this.typed.clear();
  }

  private loadPageChoices(page: Page) {
    this.pageSeen = page.name;
    this.clearPicks();
    for (const v of page.visuals) {
      const key = this.slicerKey(v);
      if (!key) continue;
      const choice = this.slicers.get(this.slicerId(v, page, key));
      if (choice?.values) this.picks.set(key, choice.values);
      if (choice?.text) this.typed.set(key, choice.text);
      if (choice?.child) this.picks.set(choice.child.key,choice.child.values);
    }
  }

  private setSlicer(v: Visual, page: Page, key: string, values?: Value[], text?: string) {
    const id=this.slicerId(v,page,key);
    const prior=this.slicers.get(id)?.child;
    if (prior) this.picks.delete(prior.key);
    this.slicers.set(id, { values: values ?? null, text });
    this.pickFrom.delete(key);
    if (values) this.picks.set(key, values);
    else this.picks.delete(key);
    if (text) this.typed.set(key, text);
    else this.typed.delete(key);
  }

  private resettable(v: Visual) {
    // A fixed relative date window or a what-if parameter is not a choice
    // of rows. Restoring the parameter should keep the slider usable.
    const data = visualStyle(v, 'data');
    if (String(lit(data.mode) ?? '').startsWith('Relative')) return false;
    if (!data.numericStart || data.numericEnd || lit(visualStyle(v, 'slider').show) !== true) return true;
    const preset = slicerFilter(v, this.mark?.slicers.get(v.id));
    const condition = preset?.where.length === 1 ? preset.where[0].Condition : undefined;
    return condition?.Comparison?.ComparisonKind !== 0;
  }

  private resetChoices(page: Page, visible: Visual[]) {
    this.clearPicks();
    for (const v of visible) {
      const key = this.slicerKey(v);
      if (!key) continue;
      const id = this.slicerId(v, page, key);
      if (this.resettable(v)) this.slicers.set(id, { values: null });
      else this.slicers.delete(id);
    }
  }

  /** Choices saved in the slicers of a page. */
  private saved(p: Page, excluded?: Set<string>): Filter[] {
    if (this.fixedFilters) return this.fixedFilters;
    return p.visuals.filter(v => /slicer/i.test(v.type) && !excluded?.has(v.id) && !this.hasPick(v, p)).map(v => slicerFilter(v, this.mark?.slicers.get(v.id))).filter((f): f is Filter => !!f);
  }
  private reportFilters(): Filter[] { return this.mark?.reportFilters ?? this.file.report!.filters; }
  private pageFilters(p: Page): Filter[] { return this.mark?.pageFilters.get(p.name) ?? p.filters; }

  private hasPick(v: Visual, page: Page): boolean {
    const key = this.slicerKey(v);
    return !!key && (this.picks.has(key) || this.slicers.has(this.slicerId(v, page, key)));
  }

  /** The bar under every tab, as in Omnitext's other editors: zoom, then full screen. */
  private bottomBar(): HTMLElement {
    const icon = (d: string) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    this.zoomSlider.title = this.s.zoom;
    this.zoomSlider.setAttribute('aria-label', this.s.zoom);
    this.zoomSlider.addEventListener('input', () => this.setZoom(Number(this.zoomSlider.value) / 100));
    this.zoomBox.append(this.zoomSlider, this.zoomLabel);
    const bar = h('div', { class: 'pv-bottombar' }, this.o.footerStart, this.revealButton, h('span', { class: 'pv-grow' }), this.zoomBox);
    if (this.o.onFullscreen) {
      const b = h('button', { type: 'button', class: 'pv-bbtn', 'aria-pressed': 'false', title: this.s.fullscreen, 'aria-label': this.s.fullscreen, onclick: () => this.o.onFullscreen!() });
      b.innerHTML = icon('<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" x2="14" y1="3" y2="10"/><line x1="3" x2="10" y1="21" y2="14"/>');
      b.dataset.exit = icon('<polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" x2="21" y1="10" y2="3"/><line x1="3" x2="10" y1="21" y2="14"/>');
      b.dataset.enter = b.innerHTML;
      bar.append(this.fullBtn = b);
    }
    return bar;
  }

  /** Zooms the page drawn, about a point (the middle of the area by default), without drawing it again. */
  private setZoom(z: number, at?: { x: number; y: number }) {
    const next = Math.max(0.3, Math.min(3, Math.round(z * 100) / 100)), stage = this.stage;
    this.zoomSlider.value = String(Math.round(next * 100));
    this.zoomLabel.textContent = `${Math.round(next * 100)}%`;
    if (next === this.zoom || !stage) { this.zoom = next; return; }
    const r = stage.getBoundingClientRect(), px = at ? at.x - r.left : r.width / 2, py = at ? at.y - r.top : r.height / 2;
    const lx = (stage.scrollLeft + px) / this.zoom, ly = (stage.scrollTop + py) / this.zoom;
    const old = this.zoom;
    this.zoom = next;
    const c = stage.querySelector<HTMLElement>(':scope > .pv-canvas');
    if (c) c.style.zoom = next === 1 ? '' : String(next);
    // Below 100 % the layout width changes: lay the page out again once the zoom settles.
    if (old < 1 || next < 1) { clearTimeout(this.relayout); this.relayout = window.setTimeout(() => this.redrawPage?.(), 300); }
    stage.scrollLeft = Math.max(0, lx * next - px);
    stage.scrollTop = Math.max(0, ly * next - py);
  }

  /** Two fingers zoom the page about the point between them. */
  private pinchOn(stage: HTMLElement) {
    // While the fingers move only a transform changes (cheap); the zoom is applied when they lift.
    let start: { d: number; z: number; c: HTMLElement | null; ox: number; oy: number } | undefined, want = 0, at = { x: 0, y: 0 };
    const dist = (e: TouchEvent) => Math.hypot(e.touches[0]!.clientX - e.touches[1]!.clientX, e.touches[0]!.clientY - e.touches[1]!.clientY) || 1;
    const mid = (e: TouchEvent) => ({ x: (e.touches[0]!.clientX + e.touches[1]!.clientX) / 2, y: (e.touches[0]!.clientY + e.touches[1]!.clientY) / 2 });
    stage.addEventListener('touchstart', e => {
      if (e.touches.length !== 2) return;
      const c = stage.querySelector<HTMLElement>(':scope > .pv-canvas'), m = mid(e);
      // The pinch point in the canvas's own (unzoomed) pixels, as transform-origin wants.
      const r = c?.getBoundingClientRect();
      start = { d: dist(e), z: this.zoom, c, ox: r ? (m.x - r.left) / this.zoom : 0, oy: r ? (m.y - r.top) / this.zoom : 0 };
      want = this.zoom; at = m;
      if (c) { c.style.transformOrigin = `${start.ox}px ${start.oy}px`; c.style.willChange = 'transform'; }
    }, { passive: true });
    stage.addEventListener('touchmove', e => {
      if (!start || e.touches.length !== 2) return;
      e.preventDefault();
      want = Math.max(0.3, Math.min(3, start.z * dist(e) / start.d)); at = mid(e);
      if (start.c) start.c.style.transform = `scale(${want / start.z})`;
      this.zoomLabel.textContent = `${Math.round(want * 100)}%`;
    }, { passive: false });
    const end = (e: TouchEvent) => {
      if (e.touches.length >= 2 || !start) return;
      const s0 = start;
      start = undefined;
      if (s0.c) { s0.c.style.transform = ''; s0.c.style.transformOrigin = ''; s0.c.style.willChange = ''; }
      if (want !== s0.z) this.setZoom(want, at);
    };
    stage.addEventListener('touchend', end, { passive: true });
    stage.addEventListener('touchcancel', end, { passive: true });
  }

  private previewOnly?: Set<string>;
  private previewOffset?: boolean;
  private fixedFilters?: Filter[];

  // An independent rendering with the current bindings, role, calendar and
  // selections. Never navigate, click a bookmark, or reset the live viewer.
  async previewSelection(canvas: Element, stage: HTMLElement, inputs: GoPick[], keep: Element[], signal: AbortSignal) {
    const p = this.file.report?.pages[this.page];
    if (!p || p.hidden || p.kind === 'tooltip' || !this.alive || !this.stage?.contains(canvas) ||
        this.roleWarn.textContent || !this.binding) throw new Error('Unavailable page');
    const copy = new View(stage, this.s, {reportOnly:true, allowOnline:async()=>false}, '');
    copy.file = this.file;
    copy.binding = this.binding;
    copy.remote = this.remote;
    copy.page = this.page;
    copy.pageSeen = p.name;
    copy.mark = this.mark;
    copy.drill = new Map(this.drill);
    copy.expanded = new Set(this.expanded);
    copy.collapsed = new Set(this.collapsed);
    copy.tableOrder = new Map(this.tableOrder);
    copy.dimensions = new Map(this.dimensions);
    copy.fixedFilters = this.saved(p);
    copy.picks = new Map(this.picks);
    copy.previewOnly = new Set(keep.filter(el=>canvas.contains(el)).map(el=>el.getAttribute('data-vid')!));
    for (const {inner,indices} of inputs) {
      const options = slicerChoices.get(inner) ?? chartChoices.get(inner);
      if (!canvas.contains(inner) || !options || !indices.length || indices.some(i=>!Number.isInteger(i) || i<0 || i>=options.values.length)) throw new Error('Invalid selection');
      const key = pickKey(options.ref);
      const parameter = slicerChoices.get(inner)?.parameter;
      if (parameter) {
        const filtered = p.visuals.filter(v => /slicer/i.test(v.type) && v !== parameter && !this.hasPick(v, p));
        copy.fixedFilters = filtered.map(v=>slicerFilter(v,this.mark?.slicers.get(v.id))).filter((f):f is Filter=>!!f);
      }
      const allowed = copy.picks.get(key);
      const values = indices.map(i=>options.values[i]);
      if (allowed && values.some(x=>!allowed.some(a=>compare(a,x)===0))) throw new Error('Selection outside view');
      copy.picks.set(key, values);
    }
    copy.previewOffset = !!this.stage.querySelector('.pv-reset .pv-clear-choices');
    copy.zoom = this.zoom;
    const started = performance.now();
    try {
      copy.drawPage(p,stage);
      do {
        await new Promise(resolve=>setTimeout(resolve,6));
        signal.throwIfAborted();
        if (!canvas.isConnected || !this.alive || this.roleWarn.textContent || performance.now()-started>15000) throw new Error('Report changed');
      } while (copy.running || stage.querySelector('.pv-wait,[aria-busy=true],.pv-mapbox:empty'));
      if (!copy.missedNote.hidden) throw new Error('Unapplied filter');
      stage.scrollTo(this.stage.scrollLeft,this.stage.scrollTop);
    } finally {
      // The worker belongs to the original viewer.
      copy.remote = undefined;
      copy.destroy();
    }
  }

  private drawPage(p: Page, stage: HTMLElement) {
    this.clearTip();
    this.queue = [];
    if (!this.previewOnly) this.remote?.cancel();
    for (const f of this.frames.splice(0)) f();
    if (this.pageSeen !== p.name) this.loadPageChoices(p);
    // Zoomed out, the page is laid out for the room that frees (a phone then shows the real layout).
    const width = (stage.clientWidth ? stage.clientWidth - 16 : 800) / Math.min(1, this.zoom), narrow = width < 620;
    const groups = new Map(p.visuals.filter(v => v.type === 'group').map(v => [v.id, v]));
    const shown = this.mark?.display.get(p.name);
    const off = (v: Visual) => shown?.has(v.id) ? !shown.get(v.id) : v.hidden;
    const at = (v: Visual): { x: number; y: number; hidden: boolean; z: number } => {
      let x = v.x, y = v.y, hidden = off(v), z = v.z, g = v.group, n = 0;
      while (g && n++ < 20) { const k = groups.get(g); if (!k) break; x += k.x; y += k.y; hidden ||= off(k); z = k.z + z / 1e5; g = k.group; }
      return { x, y, hidden, z };
    };
    const layers=p.visuals.filter(v=>v.type==='group' && !narrow &&
      ['background','border','dropShadow'].some(key=>lit(v.container?.[key]?.[0]?.properties?.show)===true));
    let list = [...layers,...p.visuals.filter(v => v.type !== 'group')].map(v => ({ v, ...at(v) })).filter(k => !k.hidden);
    const controls = list.map(k => k.v).filter(v => this.slicerKey(v));
    const canClear = this.previewOffset ?? (this.picks.size > 0 || controls.some(v =>
      this.resettable(v) && !this.hasPick(v, p) && slicerFilter(v, this.mark?.slicers.get(v.id))?.where.length));
    const room = stage.clientHeight - 18 - (canClear || p.kind === 'drillthrough' ? 36 : 0);
    // Power BI lays out the visuals in logical page pixels. Fit the whole
    // page afterwards so labels, line widths, matrices and scroll areas
    // all scale together. Phone layout deliberately reflows its contents.
    const fit = narrow ? 1 : Math.min(1.4, width / p.w, room > 320 ? room / p.h : Infinity);
    const canvas = h('div', { class: narrow ? 'pv-canvas pv-narrow' : 'pv-canvas' });
    // A set width, so zooming scales the page like a picture instead of reflowing it.
    canvas.style.width = `${narrow ? width : p.w * fit}px`;
    if (!narrow) canvas.style.height = `${p.h * fit}px`;
    const background = pageBackground(p,this.file.report!);
    if (background) canvas.style.background = background;
    if (this.o.enableGo) goViews.set(canvas,this);
    if (!this.previewOnly && !narrow && p.backdrop) {
      const url = this.image(p.backdrop.name);
      if (url) {
        const layer = h('div', { class: 'pv-page-image', 'aria-hidden': true });
        layer.style.cssText = 'position:absolute;inset:0;pointer-events:none;background-position:center;background-repeat:no-repeat';
        layer.style.backgroundImage = 'url("' + url + '")';
        // Desktop fits a page backdrop to both canvas dimensions. Images
        // placed as individual visuals have a different Fit policy.
        layer.style.backgroundSize = p.backdrop.sizing === 'fill' ? 'cover' :
          p.backdrop.sizing === 'normal' ? 'auto' :
          p.backdrop.sizing === 'fit' ? '100% 100%' : 'contain';
        if (p.backdrop.sizing === 'normal') {
          // Normal means native pixels in the logical report, before page fit.
          layer.style.width=p.w+'px';
          layer.style.height=p.h+'px';
          layer.style.transformOrigin='0 0';
          layer.style.transform='scale('+fit+')';
        }
        layer.style.opacity = String(p.backdrop.opacity);
        canvas.append(layer);
      }
    }
    canvas.dataset.fit = String(fit);
    if (this.zoom !== 1) canvas.style.zoom = String(this.zoom);
    list.sort((a, b) => (narrow ? Math.round(a.y / 60) - Math.round(b.y / 60) || a.x - b.x : a.z - b.z));
    // A report can contain an opaque preview image above real tables.
    // Preserve the original page, but offer a way to reach the live visuals
    // and their Excel actions without removing unrelated or hidden elements.
    const tables=list.filter(k=>/^(table|tableEx|pivotTable)$/.test(k.v.type));
    const covers=list.filter(k=>k.v.type==='image' && !k.v.link && tables.some(t=>
      t.z < k.z && k.x<=t.x+1 && k.y<=t.y+1 && k.x+k.v.w>=t.x+t.v.w-1 && k.y+k.v.h>=t.y+t.v.h-1));
    const revealed=this.revealed.has(p.name);
    this.revealButton.hidden=narrow||covers.length===0;
    this.revealButton.textContent=this.o.language==='ru'
      ? (revealed?'Вернуть изображение':'Показать таблицы под изображением')
      : (revealed?'Restore image':'Show tables behind image');
    this.revealButton.setAttribute('aria-pressed',String(revealed));
    this.revealButton.onclick=()=>{
      if (revealed) this.revealed.delete(p.name); else this.revealed.add(p.name);
      this.drawPage(p,stage);
    };
    if (revealed) list=list.filter(k=>!covers.includes(k));
    // Shapes are dropped on a phone; text that sat on one keeps its colour behind it.
    const shapes = narrow ? list.filter(k => /^(shape|basicShape)$/.test(k.v.type)) : [];
    const under = (k: { v: Visual; x: number; y: number; z: number }) => {
      const cx = k.x + k.v.w / 2, cy = k.y + k.v.h / 2;
      const s0 = shapes.filter(o => o.z < k.z && cx >= o.x && cx <= o.x + o.v.w && cy >= o.y && cy <= o.y + o.v.h).sort((a, b) => b.z - a.z)[0];
      const f = s0?.v.objects?.fill?.find((x: Json) => x.properties?.show);
      return s0 && (backOf(s0.v, this.colors()) ?? (!(f && lit(f.properties.show) === false) ? hex(s0.v.objects?.fill, this.colors()) : undefined));
    };
    if (narrow) list = list.filter(k => !/^(shape|basicShape|image)$/.test(k.v.type));
    const top = h('div', { class: 'pv-reset' });
    this.missedNote = h('p', { class: 'pv-note pv-missed', role: 'status', hidden: true }, this.s.filtersMissed);
    if (canClear) top.append(h('button', { type: 'button', class: 'pv-btn pv-clear-choices', onclick: () => {
      this.resetChoices(p, controls);
      this.drawPage(p, stage);
    } }, this.s.resetPicks));
    if (p.kind === 'drillthrough' && this.history.length) top.append(h('button', { type: 'button', class: 'pv-btn', onclick: () => this.back() }, this.s.back));
    // Values picked on this page that a drillthrough page takes: offer to go there.
    for (const [i, d] of this.file.report!.pages.entries()) {
      if (d === p || d.kind !== 'drillthrough') continue;
      const carry = this.carry(d);
      if (carry) top.append(h('button', { type: 'button', class: 'pv-btn pv-drill', onclick: () => this.goTo(i, carry) }, fill(this.s.drillTo, { page: d.title })));
    }
    for (const k of list) {
      const { v, x, y } = k;
      const plain = /^(group|shape|basicShape|image|textbox|actionButton|pageNavigator|bookmarkNavigator)$/.test(v.type);
      // Preserve occlusion even for omitted controls and unchecked visuals.
      const placeholder = this.previewOnly && (!this.previewOnly.has(v.id) || /slicer|navigator|image|actionButton/i.test(v.type));
      // On a phone a table is as tall as its rows, up to a limit.
      const box = h('div', { class: plain ? 'pv-v pv-plain' : narrow && /^(table|tableEx|pivotTable|multiRowCard)$/.test(v.type) ? 'pv-v pv-fit' : 'pv-v' });
      let w = v.w, ht = v.h;
      if (narrow) { w = width - 18; ht = Math.max(/card|kpi/i.test(v.type) ? 80 : /slicer/i.test(v.type) ? 160 : 240, Math.min(360, (v.h / Math.max(1, v.w)) * w)); if (plain) ht = 0; } else {
        // Desktop rounds the origin at display resolution and scales the
        // original visual as one unit, including all text and embedded SVG.
        box.style.left = Math.round(x * fit) + 'px';
        box.style.top = Math.round(y * fit) + 'px';
        box.style.transformOrigin = '0 0';
        if (fit !== 1) box.style.transform = `scale(${fit})`;
      }
      box.style.width = `${w}px`;
      if (ht) box.style.height = `${ht}px`;
      const frame = frameStyle(v,this.file.report!,this.colors(),1,plain);
      box.style.borderRadius=frame.radius;
      if (plain && frame.border) {
        const inset=Math.ceil(parseFloat(frame.radius)*(1-Math.SQRT1_2));
        if (inset) box.style.padding=inset+'px';
      }
      if (frame.border && frame.overlayBorder) {
        box.classList.add('pv-frame-border');
        box.style.setProperty('--pv-frame-border',frame.border);
      } else if (frame.border) box.style.border=frame.border;
      if (frame.shadow) box.style.boxShadow=frame.shadow;
      if (frame.background) {
        box.style.backgroundColor=frame.background;
        if (frame.background!=='transparent' && frame.color && dark(frame.color)) box.style.color='#fff';
      } else if (!plain) box.classList.add('pv-flat');
      else if (narrow && v.type !== 'image') {
        const c = under(k);
        if (c) { box.style.backgroundColor=c; box.style.padding='4px 8px'; box.style.borderRadius='3px'; }
      }
      if (v.type==='group') {
        box.classList.add('pv-group-backdrop');
        box.style.pointerEvents='none';
        box.setAttribute('aria-hidden','true');
        canvas.append(box);
        continue;
      }
      box.dataset.vid = v.id;
      box.dataset.visualType = v.type;
      canvas.append(box);
      if (placeholder) { box.classList.add('pv-placeholder'); continue; }
      const title = plain ? v.title : visualHeading(box,v,this.file.report!,this.colors(),this.o.language);
      if (!plain && !/card|kpi|slicer/i.test(v.type)) {
        const f = h('button', { type: 'button', class: 'pv-focusbtn', title: this.s.focus, 'aria-label': this.s.focus, onclick: (e: Event) => { e.stopPropagation(); this.focusOn(v, p, title); } });
        f.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" x2="14" y1="3" y2="10"/><line x1="3" x2="10" y1="21" y2="14"/></svg>';
        box.append(f);
      }
      const inner = h('div', { class: 'pv-inner' });
      box.append(inner);
      if (v.link) {
        const l = v.link;
        box.classList.add('pv-linked');
        box.setAttribute('role', 'button');
        box.tabIndex = 0;
        if (l.label) box.title = l.label;
        box.addEventListener('click', e => { if ((e.target as HTMLElement).closest('button, input, select, a')) return; this.follow(l); });
        box.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.follow(l); } });
      }
      if (v.tooltipPage) this.tooltips(box, v, p);
      if (plain) this.offload(inner, () => { try { this.drawPlain(v, inner, 1, p); } catch (e) { passOn(e); } }); else this.later(() => this.offload(inner, () => this.drawVisual(v, p, inner, Math.max(20, inner.clientWidth || w - 10), Math.max(20, inner.clientHeight || ht - 10), () => this.drawPage(p, stage))));
    }
    if (p.hidden || p.kind === 'tooltip') canvas.dataset.privatePage = 'true';
    stage.replaceChildren(this.missedNote, top, canvas);
  }

  /** A report page shown small beside the pointer, for the data point under it. */
  private tooltips(box: HTMLElement, v: Visual, p: Page) {
    const page = this.file.report!.pages.find(x => x.name === v.tooltipPage), b = this.binding;
    if (!page || !b) return;
    const catProj = ['Category', 'Group', 'Rows', 'Axis', 'Details', 'Values'].flatMap(r => v.roles[r] ?? []).find(x => b.columnOf(x.field)), ref = catProj && b.columnOf(catProj.field);
    if (!ref) return;
    let shown = '';
    const hide = () => { this.clearTip(); shown = ''; };
    box.addEventListener('mouseleave', hide);
    box.addEventListener('mousemove', e => {
      const t = (e.target as Element).closest('rect, path, circle, tr');
      const label = t?.querySelector(':scope > title')?.textContent?.split('\n')[0] ?? (t?.tagName === 'TR' ? (t as HTMLTableRowElement).cells?.[0]?.textContent ?? '' : '');
      if (!label) { hide(); return; }
      if (label === shown) { if (this.tip) this.place(this.tip, e); return; }
      clearTimeout(this.tipTimer);
      const timer = this.tipTimer = window.setTimeout(async () => {
        if (!this.alive || !box.isConnected) return;
        const data = await this.away(() => b.query([ref], [], new Ctx(), { max: 5000 })).catch(() => undefined);
        if (!data || !this.alive || !box.isConnected || timer !== this.tipTimer) return;
        const val = data.rows.map(r => r[0]).find(x => (show(x, b.col(ref)?.format) || '(blank)') === label);
        if (val === undefined) return;
        this.tip?.remove();
        shown = label;
        const panel = h('div', { class: 'pv-tip', role: 'tooltip' });
        const scale = Math.min(320 / page.w, 260 / page.h), canvas = h('div', { class: 'pv-canvas' });
        canvas.style.width = `${page.w * scale}px`;
        canvas.style.height = `${page.h * scale}px`;
        panel.append(canvas);
        document.body.append(panel);
        this.tip = panel;
        this.place(panel, e);
        // Drawn now, with this point picked, then the page's own picks put back.
        const tipPicks: Picks = new Map([...this.picks, [pickKey(ref), [val]]]);
        const as = (f: () => void) => () => { const saved = this.picks; this.picks = tipPicks; try { f(); } finally { this.picks = saved; } };
        {
          for (const x of page.visuals) {
            if (x.hidden || x.type === 'group') continue;
            const plain = /^(shape|basicShape|image|textbox|actionButton)$/.test(x.type), w = x.w * scale, ht = x.h * scale;
            const vb = h('div', { class: plain ? 'pv-v pv-plain' : 'pv-v pv-flat' });
            vb.style.cssText = `left:${x.x * scale}px;top:${x.y * scale}px;width:${w}px;height:${ht}px;font-size:${Math.max(9, 12 * scale)}px`;
            const inner = h('div', { class: 'pv-inner' });
            vb.append(inner);
            canvas.append(vb);
            this.offload(inner, as(() => { if (plain) { try { this.drawPlain(x, inner, scale, page); } catch (e) { passOn(e); } } else this.drawVisual(x, page, inner, Math.max(20, w - 8), Math.max(20, ht - 8), () => {}); }));
          }
        }
      }, 350);
    });
    void p;
  }
  private place(panel: HTMLElement, e: MouseEvent) {
    const r = panel.getBoundingClientRect(), x = e.clientX + 16 + r.width > innerWidth ? e.clientX - r.width - 12 : e.clientX + 16, y = Math.min(innerHeight - r.height - 8, e.clientY + 12);
    panel.style.left = `${Math.max(4, x)}px`;
    panel.style.top = `${Math.max(4, y)}px`;
  }

  /** The picks a drillthrough page takes from this page, if it gets all its fields. */
  private carry(d: Page): Picks | undefined {
    const b = this.binding;
    if (!b || !d.drill.length) return undefined;
    const out: Picks = new Map();
    for (const f of d.drill) {
      const ref = b.columnOf(f), got = ref && this.picks.get(pickKey(ref));
      if (ref && got) out.set(pickKey(ref), got);
    }
    return out.size ? out : undefined;
  }
  private back() { const i = this.history.pop(); if (i !== undefined) { this.goTo(i); this.history.pop(); } }

  /** What a button, or a shape with an action, does when clicked. */
  private follow(l: Link) {
    const pages = this.file.report!.pages, find = (name?: string) => pages.findIndex(p => p.name === name);
    switch (l.type) {
      case 'page': { const i = find(l.target); if (i >= 0) { this.mark = undefined; this.goTo(i); } return; }
      case 'back': this.back(); return;
      case 'bookmark': { const b = this.file.report!.bookmarks.find(x => x.name === l.target); if (b) this.applyMark(b); return; }
      case 'drillthrough': { const i = find(l.target), carry = i >= 0 ? this.carry(pages[i]) : undefined; if (i >= 0 && carry) this.goTo(i, carry); return; }
      case 'url': if (l.target) void this.openUrl(l.target); return;
    }
  }
  applyMark(b: Bookmark) {
    this.mark = b;
    const i = this.file.report!.pages.findIndex(p => p.name === b.page);
    if (!b.displayOnly) {
      const page = this.file.report!.pages[i >= 0 ? i : this.page];
      for (const v of page.visuals) {
        const key = this.slicerKey(v);
        if (key) this.slicers.delete(this.slicerId(v, page, key));
      }
      this.loadPageChoices(page);
    }
    this.goTo(i >= 0 ? i : this.page);
  }
  /** Asks before anything comes from the web; hosts allowed once stay allowed while the file is open. */
  private async askOnline(what: 'images' | 'places', hosts: string[]): Promise<boolean> {
    const left = what === 'images' ? hosts.filter(x => !this.allowed.images.has(x)) : this.allowed.places ? [] : hosts;
    if (!left.length) return true;
    const ok = this.o.allowOnline ? await this.o.allowOnline(what, left, what === 'places' ? PLACES_MB : undefined) : confirm(fill(what === 'images' ? this.s.askImages : this.s.askPlaces, { hosts: left.join(', '), mb: PLACES_MB }));
    if (ok) { if (what === 'images') for (const x of left) this.allowed.images.add(x); else this.allowed.places = true; }
    return ok;
  }
  /** A message with a button that asks, then goes online. */
  private onlineNote(text: string, label: string, go: () => void): HTMLElement {
    return h('div', { class: 'pv-online' }, h('span', {}, text), ' ', h('button', { type: 'button', class: 'pv-btn', onclick: go }, label));
  }
  /** A picture on the web: shown when its host is allowed, else a button that asks for all on the page. */
  private webImage(url: string, cls: string): HTMLElement {
    const cached=this.pictureURL(url);
    if(cached!==url)return h('img',{src:cached,class:cls,alt:'',loading:'lazy'});
    let host = '';
    try { host = new URL(url).host; } catch { return h('span', {}, url); }
    if (this.allowed.images.has(host)) return h('img', { src: url, class: cls, alt: '', referrerpolicy: 'no-referrer', loading: 'lazy' });
    this.imageHosts.add(host);
    return h('button', { type: 'button', class: 'pv-link pv-webimg', title: fill(this.s.webPictures, { hosts: host }), onclick: async () => { if (await this.askOnline('images', [...this.imageHosts])) this.redrawPage?.(); } }, '🖼');
  }

  private async openUrl(url: string) {
    if (!/^https?:\/\//i.test(url)) return;
    const ok = this.o.allowOnline ? await this.o.allowOnline('link', [new URL(url).host]) : confirm(fill(this.s.openLink, { url }));
    if (ok) window.open(url, '_blank', 'noopener,noreferrer');
  }

  private drawPlain(v: Visual, box: HTMLElement, scale: number, page: Page) {
    if (v.type === 'pageNavigator' || v.type === 'bookmarkNavigator') {
      const row = h('div', { class: 'pv-navrow' }), pages = this.file.report!.pages;
      const lay = v.objects?.layout?.[0]?.properties ?? {}, orient = String(lit(lay.orientation) ?? ''), tabs = /tab/i.test(String(lit(v.objects?.shape?.[0]?.properties?.tileShape) ?? ''));
      if (tabs || /^tab$/i.test(presetOf(v))) row.classList.add('pv-navtabs');
      if (/^fluent/i.test(this.file.report!.baseTheme ?? '')) row.classList.add('pv-fluent-nav');
      // The navigator's own colours, for its buttons and the selected one.
      const pal = this.colors(), pick = (obj: string, prop: string, sel: string) => paintOf(v.objects?.[obj]?.find((o: Json) => (o.selector?.id ?? 'default') === sel && o.properties?.[prop])?.properties?.[prop], pal);
      const nb = pick('fill', 'fillColor', 'default'), ns = pick('fill', 'fillColor', 'selected');
      const nf = pick('text', 'fontColor', 'default') ?? (nb ? (dark(nb) ? '#fff' : '#222') : undefined), nsf = pick('text', 'fontColor', 'selected') ?? (ns ? (dark(ns) ? '#fff' : '#222') : undefined);
      const lines = v.objects?.outline?.find((o: Json) => !o.selector && o.properties?.show), nl = lines && lit(lines.properties.show) === false ? 'transparent' : pick('outline', 'lineColor', 'default');
      for (const [k, c] of [['--nv-bg', nb], ['--nv-sel', ns], ['--nv-fg', nf], ['--nv-selfg', nsf], ['--nv-line', nl]] as const) if (c) row.style.setProperty(k, c);
      const group = String(lit(v.objects?.bookmarks?.[0]?.properties?.bookmarkGroup) ?? '');
      const objs: any[] = v.objects?.pages ?? [], base = objs.find(o => !o.selector?.id)?.properties ?? {};
      const own = new Map<string, unknown>(objs.filter(o => o.selector?.id && o.properties?.showPage !== undefined).map(o => [o.selector.id, lit(o.properties.showPage)]));
      const listed = (p: (typeof pages)[number]) => (own.has(p.name) ? own.get(p.name) === true : (p.kind === 'page' || p.kind === 'drillthrough' && lit(base.showDrillthroughPages) !== false) && lit(base.showByDefault) !== false && (!p.hidden || lit(base.showHiddenPages) === true));
      if (v.type === 'pageNavigator') pages.forEach((p, i) => { if ((p.kind === 'tooltip' ? lit(base.showTooltipPages)===true && own.get(p.name)!==false : listed(p))) row.append(h('button', { type: 'button', class: 'pv-tile', 'aria-pressed': String(p === page), onclick: () => { this.mark = undefined; this.goTo(i); } }, p.title)); });
      else {
        const chosen = String(lit(v.objects?.bookmarks?.[0]?.properties?.selectedBookmark) ?? '');
        for (const b of this.file.report!.bookmarks.filter(x => !group || x.group === group || x.groupId === group || x.name === group)) row.append(h('button', { type: 'button', class: 'pv-tile', title: b.title, 'aria-pressed': String(this.mark ? this.mark === b : b.name === chosen), onclick: () => this.applyMark(b) }, b.title));
      }
      // Power BI fills the box with equal tiles: one row unless set otherwise.
      const n = row.children.length, cols = Number(lit(lay.columnCount)) || 0, rows = Number(lit(lay.rowCount)) || 0;
      const vertical = /vert|^1$/i.test(orient), grid = /grid|^2$/i.test(orient);
      const c = grid ? cols || Math.ceil(n / (rows || 1)) : vertical ? 1 : n;
      if (row.classList.contains('pv-fluent-nav') && n && c) {
        const rowCount = Math.ceil(n/c);
        const gap = Math.max(0,Number(lit(lay.padding) ?? 8));
        row.style.gap = gap*scale+'px';
        row.style.gridAutoRows = Math.max(1,Math.floor((v.h - gap*(rowCount-1))/rowCount))*scale+'px';
        row.style.width = Math.max(1,Math.floor((v.w - gap*(c-1))/c)*c + gap*(c-1))*scale+'px';
      }
      row.style.gridTemplateColumns = `repeat(${Math.max(1, c)}, minmax(0, 1fr))`;
      styleNavigator(v,row,this.file.report!,scale,c);
      box.append(row);
      return;
    }
    const lookup: Lookup = e => {
      const b=this.binding, expression=b?.expressionOf(fieldOf(e));
      if (!b || !expression) return;
      try {
        const { ctx, missed }=b.context([...this.reportFilters(),...this.pageFilters(page),...this.saved(page)],this.picks);
        if (this.previewOnly && missed) this.missedNote.hidden=false;
        return { value:b.scalar(expression,ctx,3000), min:0, max:0 };
      } catch (err) { passOn(err); return; }
    };
    const options: DecorOptions = { report:this.file.report!, palette:this.colors(), scale, image:name=>this.image(name), lookup };
    box=plainTitle(box,v,options);
    if (v.type === 'textbox') {
      const summaries = this.binding && v.objects?.values?.some((x:Json)=>x?.properties?.expr?.propertyDefinitionKind==='ExprContext')
        ? narrativeValues(v,this.binding,[...this.reportFilters(),...this.pageFilters(page),...this.saved(page)],this.picks,this.o.language ?? 'en') : undefined;
      renderTextbox(box,v,this.file.report!,scale,ref=>summaries?.get(ref?.selector?.id) ?? this.liveText(v,ref,page),url=>void this.openUrl(url));
      return;
    }
    if (v.type === 'image') {
      const general = stateProperties(v.objects?.general), picture = stateProperties(v.objects?.image);
      box.style.padding=imagePadding(v,this.file.report!,scale);
      const name = reportImage(picture.sourceFile) ?? reportImage(general.imageUrl);
      const src = name && this.image(name);
      const field = picture.sourceField?.expr;
      const url = field?.Measure || field?.Aggregation ? lookup(field)?.value : lit(general.imageUrl);
      const data = typeof url === 'string' && /^data:image\/(?:png|gif|bmp|webp|jpe?g|svg\+xml)[;,]/i.test(url) ? url : undefined;
      if (src || data) {
        const img = h('img', { src:src || data, class:'pv-img', alt:String(lit(v.container?.general?.[0]?.properties?.altText) ?? '') });
        const fit = lit(stateProperties(v.objects?.imageScaling).imageScalingType) ?? lit(general.imageFit);
        img.style.objectFit = imageFit(fit);
        box.append(img);
      } else if (typeof url === 'string' && /^https:\/\//i.test(url)) box.append(this.webImage(url,'pv-img'));
      return;
    }
    if (v.type === 'shape' || v.type === 'basicShape') {
      drawShape(box,v,options);
      return;
    }
    const icon = stateProperties(v.objects?.icon);
    const ask = String(lit(icon.shapeType) ?? '').toLowerCase()==='qna' && lit(icon.show)!==false;
    const link = stateProperties(v.container?.visualLink);
    const clear = lit(link.show)!==false && lit(link.type)==='ClearAllSlicers';
    const hint = ask ? this.s.qnaHint : this.s.resetPicks;
    const action = ask || clear ? h('button', { type:'button', class:'pv-ask', title:hint, 'aria-label':hint, disabled:!this.binding, onclick:()=>{
      if (ask) this.focusOn({ ...v, type:'qnaVisual', link:undefined },page,this.s.qnaHint);
      else {
        const visible = new Set(Array.from(box.closest('.pv-canvas')?.querySelectorAll<HTMLElement>('[data-vid]') ?? [],el=>el.dataset.vid));
        this.resetChoices(page,page.visuals.filter(x=>visible.has(x.id)));
        this.redrawPage?.();
      }
    } }) : undefined;
    const target=v.link?.type==='drillthrough' && this.file.report!.pages.find(p=>p.name===v.link?.target);
    drawAction(box,v,options,action,!!target && !this.carry(target));
  }
  /** A value shown inside a text box, such as a measure. Empty when it cannot be worked out. */
  private liveText(v: Visual, ref: Json, page: Page): string {
    const b = this.binding;
    if (!b) return '';
    const id = ref?.selector?.id, item = (v.objects?.values ?? []).find((x: Json) => x?.selector?.id === id) ?? v.objects?.values?.[0];
    const e = item?.properties?.expr?.expr ?? item?.properties?.expr;
    const agg=e?.Aggregation ?? e?.Min ?? e?.Max;
    const sub = agg?.Expression?.Column?.Expression?.Subquery?.Query;
    const field = sub?.Select?.length === 1 ? fieldOf(sub.Select[0], Object.fromEntries((sub.From ?? []).map((f: Json) => [f.Name,f.Entity]))) : e && fieldOf(e);
    const x = field && b.expressionOf(field.kind==='column' && agg ? { ...field, kind:'agg', fn:agg.Function ?? (e.Max ? 4 : 3) } : field);
    if (!x) return '';
    try {
      const { ctx,missed } = b.context([...this.reportFilters(), ...this.pageFilters(page), ...this.saved(page)], this.picks);
      if (this.previewOnly && missed) this.missedNote.hidden=false;
      const val = b.scalar(x, ctx, 3000);
      const format=lit(item?.properties?.formatString);
      if (typeof val === 'number' && !format && (e.Min || e.Max)) return new Intl.NumberFormat(this.o.language ?? 'en-US',{maximumFractionDigits:2}).format(val);
      return show(val, typeof format==='string' ? format : field ? b.formatOf(field) : undefined);
    } catch (e) { passOn(e); return ''; }
  }

  private image(name: string): string | undefined {
    const hit = this.urls.get(name);
    if (hit) return hit;
    const bytes = this.file.report!.images.get(name);
    if (!bytes) return undefined;
    const type = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', bmp: 'image/bmp', webp: 'image/webp' }[name.split('.').at(-1)!.toLowerCase()];
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
    this.urls.set(name, url);
    return url;
  }

  // Opaque identifiers only. The shared field can link visible categories in
  // a snapshot without disclosing a table/column name or its underlying keys.
  private dimensions = new Map<string, number>();
  private dimension(ref: ColumnRef) {
    const key = pickKey(ref);
    if (!this.dimensions.has(key)) this.dimensions.set(key, this.dimensions.size + 1);
    return String(this.dimensions.get(key));
  }

  private drawVisual(v: Visual, p: Page, box: HTMLElement, w: number, ht: number, redraw: () => void) {
    if (!this.binding) { box.append(h('p', { class: 'pv-small' }, v.type)); return; }
    let note: string | undefined;
    try {
      const own = /slicer/i.test(v.type) || isTextFilter(v) ? (v.roles.Values ?? Object.values(v.roles)[0])?.[0]?.field : undefined, ref = own && this.binding.columnOf(own);
      const picks: Picks = new Map(this.picks);
      if (ref) {
        picks.delete(pickKey(ref));
        const nested=this.slicers.get(this.slicerId(v,p,pickKey(ref)))?.child;
        if (nested) picks.delete(nested.key);
      }
      // The chart a pick was made in keeps all its values and marks the picked one.
      box.removeAttribute('data-mixed');
      for (const [k, from] of this.pickFrom) if (from === v.id && picks.delete(k)) box.dataset.mixed = 'true';
      // Interactions apply to the source visual, never to independent
      // report/page filters even when they constrain the same column.
      const interactions = p.interactions?.filter(x => x.target === v.id) ?? [];
      const excluded = new Set(interactions.filter(x => x.type === 'NoFilter').map(x => x.source));
      for (const k of picks.keys()) {
        const from = this.pickFrom.get(k);
        if (from ? excluded.has(from) : excluded.size && p.visuals.some(other => excluded.has(other.id) && this.slicerKey(other) === k))
          picks.delete(k);
      }
      // A slicer lists its values whatever it has chosen itself.
      const saved = this.saved(p, excluded).filter(f => { const r = this.binding!.columnOf(f.field); return !(ref && r && pickKey(r) === pickKey(ref)); });
      const scoped = [
        ...this.reportFilters().map(filter => ({ scope: this.s.exportReportFilters, filter })),
        ...[...this.pageFilters(p), ...saved].map(filter => ({ scope: this.s.exportPageFilters, filter })),
        ...v.filters.map(filter => ({ scope: this.s.exportVisualFilters, filter })),
      ];
      const filters = scoped.map(x => x.filter);
      const { ctx, after, missed } = this.binding.context(filters, picks);
      // A title a measure works out, in the visual's own filters.
      const head = box.parentElement?.querySelector(':scope > .pv-title'), te = v.titleExpr && this.binding.expressionOf(v.titleExpr);
      if (head && te && v.titleShown !== false) { const r = this.binding.query([], [{ name: 't', expression: te }], ctx); head.textContent = r.errors[0] ? v.title ?? '' : show(r.rows[0]?.[0] ?? null); }
      // A chart picked in another chart shows the picked part over its faded whole.
      this.hl = undefined;
      const others = [...picks.keys()].filter(k => this.pickFrom.has(k) && this.pickFrom.get(k) !== v.id &&
        !interactions.some(x => x.source === this.pickFrom.get(k) && x.type === 'DataFilter'));
      if (AXIS[v.type] && others.length) {
        const rest: Picks = new Map([...picks].filter(([k]) => !others.includes(k)));
        box.dataset.mixed = 'true';
        this.hl = ctx;
        const base = this.binding.context(filters, rest);
        const r = this.render(this.withParams(v, base.ctx), box, w, ht, base.ctx, after, redraw, p, { filters: scoped, picks: rest, missed: base.missed });
        this.hl = undefined;
        if (missed + r.missed) this.missedNote.hidden = false;
        return;
      }
      const r = this.render(/slicer/i.test(v.type) ? v : this.withParams(v, ctx), box, w, ht, ctx, after, redraw, p, { filters: scoped, picks, missed });
      // Said once for the page, not on every visual.
      if (missed + r.missed) this.missedNote.hidden = false;
      if (r.cut) note = this.s.cut;
    } catch (e) { passOn(e);
      if (!(e instanceof DaxError) && !(e instanceof RangeError)) console.error(e);
      box.replaceChildren(h('p', { class: 'pv-small pv-warn' }, fill(this.s.formulaFailed, { why: (e as Error).message })));
    }
    if (note) box.append(h('span', { class: 'pv-flag', title: note, role: 'img', 'aria-label': note }, '!'));
  }

  /** A field parameter in a visual stands for the fields chosen in its slicer. */
  private withParams(v: Visual, ctx: Ctx): Visual {
    const b = this.binding!;
    let changed = false;
    const roles: Visual['roles'] = {};
    for (const [role, list] of Object.entries(v.roles)) {
      roles[role] = list.flatMap(p => {
        const f = p.field;
        if (f.kind !== 'column' || b.paramColumn(f.table) < 0) return [p];
        const t = b.engine.store.tab(f.table), names = t.cols[b.paramColumn(f.table)], shown = t.byName.get(f.name.toLowerCase()) ?? names;
        const out = [...ctx.visible(t)].filter(r => r < t.rows).flatMap(r => {
          const field = b.fieldNamed(String(names.value(r)));
          return field ? [{ field, ref: p.ref, label: String(shown.value(r) ?? ''), active: p.active }] : [];
        });
        changed = true;
        return out;
      });
    }
    return changed ? { ...v, roles } : v;
  }

  /** A map: shapes filled by value, or bubbles. Undefined when its places cannot be placed. */
  private mapVisual(v: Visual, box: HTMLElement, w: number, ht: number, ctx: Ctx, after: Filter[], redraw: () => void): { missed: number; cut: boolean } | undefined {
    const b = this.binding!, role = (...names: string[]) => names.find(n => v.roles[n]?.length);
    const placeRole = role('Category', 'Location', 'category'), latRole = role('Latitude', 'latitude'), lonRole = role('Longitude', 'longitude');
    const sizeRole = role('Size', 'Values', 'size'), colorRole = role('Value', 'Color', 'Gradient', 'color'), seriesRole = role('Series', 'Legend');
    const filled = /^(filledMap|shapeMap)$/.test(v.type);
    const by = [placeRole, seriesRole].filter((x): x is string => !!x);
    // Latitude and longitude, as columns to group by or as numbers to average.
    const latCol = latRole && b.columnOf(v.roles[latRole][0].field), lonCol = lonRole && b.columnOf(v.roles[lonRole][0].field);
    const vv: Visual = { ...v, roles: { ...v.roles } };
    if (latCol && lonCol) { vv.roles.__lat = v.roles[latRole!]; vv.roles.__lon = v.roles[lonRole!]; by.push('__lat', '__lon'); }
    const measureRoles = [sizeRole, colorRole, latCol ? undefined : latRole, lonCol ? undefined : lonRole].filter((x): x is string => !!x);
    const rules = this.pointRules(v);
    const d = b.data(vv, by, measureRoles, ctx, after, { levels: 1, max: 5000, extra: rules.extra });
    const look = this.looker(d.rows,d.extra).at;
    if (d.measures.some(m => m.error) && d.measures.every(m => m.error)) { box.append(h('p', { class: 'pv-small pv-warn' }, fill(this.s.formulaFailed, { why: d.measures[0].error! }))); return { missed: d.missed, cut: false }; }
    const gi = (r: string) => { let k = 0; for (const x of by) { const n = (vv.roles[x] ?? []).filter(p => b.columnOf(p.field)).length ? 1 : 0; if (x === r) return n ? k : -1; k += n; } return -1; };
    const mi = (r: string | undefined) => (r ? d.measures.findIndex(m => m.role === r) : -1), k = d.groups.length;
    const pi = placeRole ? gi(placeRole) : -1, si = seriesRole ? gi(seriesRole) : -1, lai = latCol ? gi('__lat') : -1, loi = lonCol ? gi('__lon') : -1;
    const num = (r: Value[], i: number, m: boolean) => (i < 0 ? null : toNum(r[m ? k + i : i]));
    const spots = d.rows.map(r => ({
      place: pi >= 0 ? show(r[pi]) : undefined,
      fill: filled ? colorOf((si>=0 ? rules.byValue.get(show(r[si])) : undefined) ??
        (pi>=0 ? rules.byValue.get(show(r[pi])) : undefined) ?? rules.rule,look(r),this.colors()) : undefined,
      lat: lai >= 0 ? num(r, lai, false) : num(r, mi(latRole), true), lon: loi >= 0 ? num(r, loi, false) : num(r, mi(lonRole), true),
      size: num(r, mi(sizeRole), true), color: num(r, mi(colorRole), true), series: si >= 0 ? show(r[si]) : undefined,
      tip: [...d.groups.map((g, i) => (i === lai || i === loi ? '' : `${show(r[i], g.format)}`)).filter(x => x), ...d.measures.map((m, i) => `${m.label}: ${show(r[k + i], m.format)}`)].join('\n'),
    }));
    const shapeName = mapSource(v);
    const usa = v.type === 'shapeMap' && typeof shapeName === 'string' && /^usa\.states/i.test(shapeName);
    if (!spots.length && !usa && !this.file.report?.shapeMaps?.has(shapeName??'')) { this.empty(box, d); return { missed: d.missed, cut: d.truncated }; }
    const hasPoints = spots.some(s => s.lat != null && s.lon != null);
    const holder = h('div', { class: 'pv-mapbox' });
    box.append(holder);
    const places = [...new Set(spots.map(s => s.place).filter((x): x is string => !!x))];
    const key = pi >= 0 ? pickKey(d.groups[pi].ref) : '';
    void (async () => {
      try {
        const onPick = key ? (place:string) => { const val = d.rows.find(r => show(r[pi]) === place)?.[pi] ?? null; const now = this.picks.get(key); if (now?.length === 1 && compare(now[0], val) === 0) { this.picks.delete(key); this.pickFrom.delete(key); } else { this.picks.set(key, [val]); this.pickFrom.set(key,v.id); } redraw(); } : undefined;
        if (v.type==='shapeMap' && this.file.report?.shapeMaps?.size) {
          const map=await embeddedMap(v,this.file.report,spots,w,ht,this.colors(),onPick);
          if (map) { if(this.alive && holder.isConnected)holder.append(map); return; }
        }
        const geo = usa ? 'usa' : await geographyOf(places);
        if (!geo && !hasPoints) {
          // Placed from the list on the device; until it is there, a message with a button that asks for the download.
          const url = this.o.placesUrl ?? PLACES_URL;
          const place = async () => {
            holder.replaceChildren(h('p', { class: 'pv-small', role: 'status' }, this.s.placing));
            try {
              const ref = pi >= 0 ? d.groups[pi].ref : undefined, context = await this.away(() => this.placeContext(ref, ctx));
              if (!this.alive || !holder.isConnected) return;
              const at = findPlaces(await loadPlaces(url), places, context, regions([this.o.language, ...(navigator.languages ?? [])]));
              for (const s of spots) { const ll = s.place ? at.get(s.place) : undefined; if (ll) { s.lat = ll[0]; s.lon = ll[1]; } }
              const missing = places.filter(x => !at.get(x));
              const svg = await drawMap(spots.filter(s => s.lat != null), { w, h: ht - (missing.length ? 40 : 20), filled: false, colors: this.colors(), geo: null });
              if (!this.alive) return;
              holder.replaceChildren(svg);
              if (missing.length) holder.append(h('p', { class: 'pv-small' }, fill(this.s.notFound, { list: missing.slice(0, 8).join(', ') + (missing.length > 8 ? '…' : '') })));
              holder.append(h('p', { class: 'pv-small' }, this.s.placesFrom));
            } catch (e) { holder.replaceChildren(h('p', { class: 'pv-small pv-warn' }, fill(this.s.placeFailed, { why: (e as Error).message }))); }
          };
          if (!this.previewOnly && (this.allowed.places || await hasPlaces(url))) { void place(); return; }
          holder.append(this.onlineNote(this.s.noPlaces, fill(this.s.placeOnline, { mb: PLACES_MB }), async () => { if (await this.askOnline('places', [new URL(url, location.href).host])) void place(); }));
          const open = h('button', { type: 'button', class: 'pv-link', onclick: () => { open.remove(); holder.append(this.grid(d, [])); } }, this.s.showData);
          holder.append(open);
          return;
        }
        const svg = await drawMap(spots, { w, h: ht, filled: filled && !!geo, colors: this.colors(), geo, onPick });
        if (this.alive) holder.append(svg);
      } catch (e) { holder.append(h('p', { class: 'pv-small pv-warn' }, (e as Error).message)); }
    })();
    return { missed: d.missed, cut: d.truncated };
  }

  /** For each place, the state and country beside it in its table, when the model marks such columns. */
  private placeContext(ref: ColumnRef | undefined, ctx: Ctx): Map<string, string> {
    const b = this.binding!, out = new Map<string, string>();
    if (!ref) return out;
    const t = this.file.model?.tables.find(x => x.name === ref.table);
    const own = t?.columns.find(c => c.name === ref.column)?.category;
    const wider = [...(own === 'PostalCode' ? ['City'] : []), 'StateOrProvince', 'Country'].flatMap(cat => t?.columns.filter(c => c.category === cat && c.name !== ref.column).slice(0, 1) ?? []);
    if (!wider.length) return out;
    try {
      for (const r of b.query([ref, ...wider.map(c => ({ table: ref.table, column: c.name }))], [], ctx, { max: 2000 }).rows) {
        const k = show(r[0]);
        if (!out.has(k)) out.set(k, r.slice(1).filter(x => x !== null && x !== '').map(x => show(x)).join(', '));
      }
    } catch (e) { passOn(e); /* no context */ }
    return out;
  }

  /** A custom visual's own code, in a sealed frame. */
  private customVisual(v: Visual, raw: Uint8Array, box: HTMLElement, w: number, ht: number, ctx: Ctx, after: Filter[], redraw: () => void, page: Page) {
    const b = this.binding!, p = readPackage(raw), proj = Object.entries(v.roles).filter(([, l]) => l.length);
    const fallback = (why: string) => {
      box.dataset.unsupported = v.type;
      box.replaceChildren(h('p', { class: 'pv-small' }, `${p?.name || this.s.custom}: ${why}`));
      if (proj.length) { const open = h('button', { type: 'button', class: 'pv-link', onclick: () => { open.remove(); const holder = h('div'); box.append(holder); this.offload(holder, () => { try { const d = b.data({ ...v, roles: { Values: proj.flatMap(([, l]) => l) } }, ['Values'], ['Values'], ctx, after, { max: 500 }); holder.append(this.grid(d, [])); } catch (e) { passOn(e); holder.append(h('p', { class: 'pv-small pv-warn' }, (e as Error).message)); } }); } }, this.s.showData); box.append(open); }
    };
    if (!p || !p.js) { fallback(this.s.notShown); return { missed: 0, cut: false }; }
    if (p.r) { fallback(this.s.needsR); return { missed: 0, cut: false }; }
    if (isTextFilter(v)) {
      const result=this.textSlicer(v,box,ctx,redraw,page);
      formatTextFilter(box,v,this.s.search,this.s.clear);
      return result;
    }
    // Columns group, measures are worked out; both in the order of their roles.
    const by = proj.map(([r]) => r), d = b.data(v, by, by, ctx, after, { max: 30000 });
    const fields: Field[] = [];
    let gi = 0;
    for (const [role, list] of proj) for (const x of list) {
      const ref = b.columnOf(x.field);
      if (ref) { const i = gi++; fields.push({ role, label: x.label, measure: false, type: b.col(ref)?.type ?? 'string', format: d.groups[i]?.format, values: d.rows.map(r => r[i]) }); }
    }
    d.measures.forEach((m, j) => fields.push({ role: m.role, label: m.label, measure: true, type: 'double', format: m.format, values: d.rows.map(r => r[d.groups.length + j]) }));
    for(const field of fields)if(/imageurl$/i.test(field.role)){
      field.values=field.values.map(x=>typeof x==='string'&&/^https:\/\//i.test(x)?this.pictureURL(x):x);
    }
    if (/^(simpleImage|ImageGrid)/i.test(v.type)) {
      const remote=remotePictures(fields,this.allowed.images);
      if (remote) {
        // Only remote images exist in this visual. Do not run an empty
        // grid full of broken thumbnails when the report is offline.
        const text=fill(this.s.webPictures,{hosts:remote.hosts.join(', ')});
        const note=remote.https.length ? this.onlineNote(text,this.s.loadPictures,async()=>{
          if (await this.askOnline('images',remote.https)) this.redrawPage?.();
        }) : h('p',{class:'pv-small'},text);
        note.style.cssText='font:12px "Segoe UI",sans-serif;color:#606060;text-align:center;justify-content:center;overflow-wrap:anywhere';
        const wrapper=h('div',{class:'pv-remote-image'},note);
        wrapper.style.cssText='display:grid;height:100%;align-items:center;padding:6px';
        box.append(wrapper);
        return {missed:d.missed,cut:d.truncated};
      }
    }
    const blocked = withholdPictures(fields, this.allowed.images);
    const series = p.capabilities?.dataViewMappings?.[0]?.categorical?.values?.group?.by;
    const view = dataView(fields, d.rows.length, plainObjects(v.objects, this.colors()), series, p.capabilities?.dataViewMappings?.[0]);
    const frame = h('iframe', { class: 'pv-frame', sandbox: 'allow-scripts', title: p.name, referrerpolicy: 'no-referrer' }) as HTMLIFrameElement;
    frame.style.width = `${w}px`;
    frame.style.height = `${ht}px`;
    let settled = false, note: HTMLElement | undefined, extra = '';
    const showBlocked = () => {
      note?.remove();
      note = this.onlineNote(fill(this.s.webPictures, { hosts: [...blocked].join(', ') }), this.s.loadPictures, async () => {
        if (!(await this.askOnline('images', [...blocked]))) return;
        // Every visual on the page may use the same sites.
        this.redrawPage?.();
      });
      note.classList.add('pv-online-over');
      // Keep the chart's controls and card descriptions usable. The
      // existing permission prompt still lists every requested host.
      if (/^(CardBrowser|ClusterMap)/i.test(v.type)) {
        note.title=note.textContent ?? '';
        note.style.cssText='position:absolute;left:5px;right:auto;bottom:3px;max-width:55%;padding:0';
        const message=note.querySelector('span');
        if (message) message.hidden=true;
      }
      box.append(note);
    };
    const listen = (e: MessageEvent) => {
      if (e.source !== frame.contentWindow || !e.data?.pv) return;
      if (e.data.pv === 'ready') frame.contentWindow!.postMessage({ pv: 'data', dataView: view, viewport: { width:w, height:ht } }, '*');
      else if (e.data.pv === 'ok') settled = true;
      else if (e.data.pv === 'error' && !settled) { settled = true; console.warn(`Custom visual ${p.name}: ${e.data.message}`); window.removeEventListener('message', listen); fallback(this.s.customFailed); }
      else if (e.data.pv === 'link') void this.openUrl(String(e.data.url));
      else if (e.data.pv === 'blocked') {
        let host = '';
        try { host = new URL(String(e.data.url)).host; } catch { return; }
        if (this.allowed.images.has(host) || blocked.has(host)) return;
        blocked.add(host);
        showBlocked();
      }
      else if (e.data.pv === 'select') {
        // A click in the visual filters the page by its first category.
        const cat = fields.find(f => !f.measure), ref = cat && proj.flatMap(([, l]) => l).map(x => b.columnOf(x.field)).find(x => x);
        const rows = (e.data.keys as string[]).map(k => /^c\d+:(\d+)/.exec(k)?.[1]).filter((x): x is string => !!x).map(Number);
        if (!cat || !ref) return;
        if (rows.length) this.picks.set(pickKey(ref), [...new Set(rows.map(r => cat.values[r]))]); else this.picks.delete(pickKey(ref));
        window.removeEventListener('message', listen);
        redraw();
      }
    };
    window.addEventListener('message', listen);
    this.frames.push(() => window.removeEventListener('message', listen));
    box.append(frame);
    if (blocked.size) showBlocked();
    void (async () => {
      extra = (needsJQuery(p) ? (await import('./vendor/jquery.js')).default : '') + '\n' + (needsLodash(p) ? (await import('./vendor/lodash.js')).default : '');
      if (this.alive) frame.srcdoc = frameDocument(p, v.type, this.colors(), extra, [...this.allowed.images], this.o.language);
    })();
    return { missed: d.missed, cut: d.truncated };
  }

  /** Q&A: the saved question, or one typed here, answered from the names of fields. */
  private qna(v: Visual, box: HTMLElement, w: number, ht: number, ctx: Ctx, after: Filter[], redraw: () => void, page: Page, applied: VisualFilters) {
    const saved = lit(v.objects?.hiddenProperties?.[0]?.properties?.savedUtterance) ?? lit(v.objects?.general?.[0]?.properties?.question);
    const out = h('div', { class: 'pv-qnaout' });
    const ru=this.o.language==='ru';
    const input = h('input', { type: 'search', class: 'pv-select pv-qna', value: typeof saved === 'string' ? saved : '', placeholder: ru?'Задать вопрос о своих данных':'Ask a question about your data', 'aria-label': this.s.qnaHint }) as HTMLInputElement;
    const suggestions=suggestedQuestions(this.file.model!,this.file.report!.pages);
    const examples=h('div',{class:'pv-questions'});
    const tiles=h('div',{class:'pv-question-tiles'});
    const more=h('button',{type:'button',class:'pv-link'},ru?'Показать все предложения':'Show all suggestions');
    const answer = () => this.offload(out, () => {
      out.replaceChildren();
      const q = input.value.trim();
      examples.hidden=!!q;
      if (!q) return;
      const asked = askModel(this.file.model!, q);
      if (!asked) { out.append(h('p', { class: 'pv-small' }, this.s.qnaNone)); return; }
      try {
        // Values named in the question ("in Midwest") filter the answer.
        const c = asked.filters.length ? this.binding!.context(asked.filters, new Map(), ctx) : { ctx, after: [], missed: 0 };
        this.render(asked, out, w, Math.max(60, ht - 108), c.ctx, [...after, ...c.after], redraw, page, {
          filters: [...applied.filters, ...asked.filters.map(filter => ({ scope: this.s.exportVisualFilters, filter }))],
          picks: applied.picks, missed: applied.missed + c.missed,
        });
      } catch (e) { passOn(e); out.append(h('p', { class: 'pv-small pv-warn' }, (e as Error).message)); }
    });
    input.addEventListener('keydown', e => { if (e.key === 'Enter') answer(); });
    input.addEventListener('search', answer);
    const color=paintOf(visualStyle(v,'suggestions').cardBackground,this.colors())??this.colors()[1];
    for(const [i,text] of suggestions.entries()){
      const question=h('button',{type:'button',hidden:i>=3,onclick:()=>{input.value=text;answer();}},text);
      question.style.backgroundColor=color;
      question.style.color=dark(color)?'#fff':'#242424';
      tiles.append(question);
    }
    more.onclick=()=>{
      for(const tile of tiles.children)(tile as HTMLElement).hidden=false;
      more.hidden=true;
    };
    if(suggestions.length)examples.append(h('p',{},ru?'Попробуйте для начала один из этих вариантов':'Try one of these to get started'),tiles);
    if(suggestions.length>3)examples.append(more);
    const hint=h('div',{class:'pv-qa-hint'},ru?'Вопросы по полям модели обрабатываются локально.':'Questions about model fields are processed locally.');
    const search=h('div',{class:'pv-qa-input'},input,h('button',{type:'button','aria-label':this.s.search,onclick:answer},'→'));
    box.append(hint,search,examples,out);
    answer();
    return { missed: 0, cut: false };
  }

  /** "revenue by region": the measures named, by the columns named after "by". */
  /** A summary of the page in plain sentences, from its own visuals. */
  private narrative(page: Page, box: HTMLElement, ctx: Ctx) {
    const b = this.binding!, lines: string[] = [];
    for (const v of page.visuals) {
      if (v.hidden || lines.length >= 6) continue;
      try {
        if (v.type === 'decompositionTreeVisual' && v.roles.Analyze?.length) {
          const d = b.data(v, [], ['Analyze'], ctx, [], { max:1 });
          const m = d.measures[0], value = d.rows[0]?.[0];
          if (m && !m.error && value != null) lines.push(fill(this.s.narrValue, { what:m.label, value:show(value,m.format) }));
        } else if (/^(card|cardVisual|multiRowCard)$/.test(v.type)) {
          const d = b.data(v, [], Object.keys(v.roles), ctx, [], { max: 1 });
          d.measures.forEach((m, i) => { if (!m.error && d.rows[0]?.[i] != null && lines.length < 6) lines.push(fill(this.s.narrValue, { what: m.label, value: show(d.rows[0][i], m.format) })); });
        } else if (AXIS[v.type] || /^(pieChart|donutChart|treemap|funnel|scatterChart)$/.test(v.type)) {
          const cat = v.roles.Category?.length ? 'Category' : v.roles.Group?.length ? 'Group' : '';
          if (!cat) continue;
          const d = b.data(v, [cat], ['Y', 'Values'], ctx, [], { levels: 1, max: 500 });
          const m = d.measures[0];
          if (!m || m.error || d.rows.length < 2) continue;
          const rows = d.rows.filter(r => typeof r[1] === 'number').sort((x, y) => (y[1] as number) - (x[1] as number));
          const top = rows[0], low = rows.at(-1)!, total = rows.reduce((t, r) => t + (r[1] as number), 0);
          const share = total > 0 && (top[1] as number) > 0 ? ` (${Math.round(((top[1] as number) / total) * 100)}%)` : '';
          lines.push(fill(this.s.narrTop, { what: m.label, by: d.groups[0].label, top: show(top[0], d.groups[0].format) || '(blank)', value: show(top[1], m.format), share, low: show(low[0], d.groups[0].format) || '(blank)', lowValue: show(low[1], m.format) }));
        }
      } catch (e) { passOn(e); /* left out of the summary */ }
    }
    box.append(...(lines.length ? lines.map(l => h('p', { class: 'pv-para pv-narr' }, l)) : [h('p', { class: 'pv-small' }, this.s.noRows)]));
    return { missed: 0, cut: false };
  }

  /** What makes the target go up: each group of each field against the rest. */
  private influencers(v: Visual, box: HTMLElement, ctx: Ctx) {
    const b = this.binding!, target = (v.roles.Target ?? [])[0];
    if (!target) { box.append(h('p', { class: 'pv-small' }, this.s.noRows)); return { missed: 0, cut: false }; }
    const raw = lit(v.objects?.keyDrivers?.[0]?.properties?.targetValue), tv = typeof raw === 'string' ? raw.replace(/^'(.*)'$/, '$1') : raw == null ? undefined : String(raw);
    const seen = new Set<string>(), explain = (v.roles.ExplainBy ?? []).filter(p => { const k = JSON.stringify(p.field); if (seen.has(k)) return false; seen.add(k); return true; }).map(p => ({ field: p.field, label: p.label.replace(/^(Sum|Average|Count|Min|Max) of /, '') }));
    let res: Influencers;
    try { const args = [target.field, target.label, b.columnOf(target.field) ? tv : undefined, explain, ctx] as const; res = b.off('influencers', [...args], () => keyInfluencers(b, ...args)); } catch (e) { passOn(e); box.append(h('p', { class: 'pv-small pv-warn' }, fill(this.s.formulaFailed, { why: (e as Error).message }))); return { missed: 0, cut: false }; }
    box.append(influencePanel(res,this.colors(),this.o.language));
    return { missed: 0, cut: false };
  }

  /** A measure split by one field after another; a click opens a branch. */
  private decomposition(v: Visual, box: HTMLElement, ctx: Ctx, after: Filter[]) {
    const b = this.binding!, measure = (v.roles.Analyze ?? [])[0], expr = measure && b.expressionOf(measure.field), fmt = measure && b.formatOf(measure.field);
    if (!expr) { box.append(h('p', { class: 'pv-small' }, this.s.noRows)); return { missed: 0, cut: false }; }
    const tree = h('div', { class: 'pv-tree' }), props = v.objects.tree?.[0]?.properties ?? {};
    const palette = this.colors(), key = JSON.stringify([this.page, v.id]);
    const fields = (v.roles.ExplainBy ?? []).filter(f => b.columnOf(f.field));
    tree.style.setProperty('--tree-accent', colorOf(props.accentColor, () => undefined, palette) ?? palette[0]);
    tree.style.setProperty('--tree-line', colorOf(props.connectorDefaultColor, () => undefined, palette) ?? '#888');
    const ru = this.o.language === 'ru';
    const bars=visualStyle(v,'dataBars');
    const metrics=treeMetrics(v);
    const positive=paintOf(bars.positiveBarColor,palette)??palette[0], negative=paintOf(bars.negativeBarColor,palette)??palette[1];
    tree.style.setProperty('--track-bg',paintOf(bars.dataBarBackgroundColor,palette)??'#ededed');
    const draw = (manual?: TreeStep[]) => {
      const total = b.query([], [{ name: 'v', expression: expr }], ctx);
      if (total.errors[0]) throw new DaxError(total.errors[0]);
      const { levels, cut } = treeLevels(v, b, expr, ctx, manual);
      const steps = levels.map(l => l.step);
      const terminalAI = !manual && levels.at(-1)?.step.ai;
      const redraw = (next: TreeStep[]) => this.offload(tree, () => {
        try {
          draw(next);
          this.trees.set(key, next);
        } catch (e) {
          passOn(e);
          tree.replaceChildren(h('p', { class: 'pv-small pv-warn' }, fill(this.s.formulaFailed, { why: (e as Error).message })));
        }
      });
      const column = (k: number) => {
        const body = h('div', { class: 'pv-treebody' }), head = h('div', { class: 'pv-treehead' });
        if (k >= 0) {
          const { field, step } = levels[k], title = this.s.clear + ' ' + field.label;
          head.append(h('div', { class: 'pv-treeheading' },
            step.ai ? h('span', { class: 'pv-treeai', title: step.ai }) : null,
            h('span', { class: 'pv-treelabel', title: field.label }, field.label),
            h('button', { type: 'button', title, 'aria-label': title, onclick: () => redraw(steps.slice(0,k).map((s,i) => i === k-1 ? { ...s, selected: undefined } : s)) }, '×')));
          if (step.selected !== undefined && lit(v.objects.levelHeader?.[0]?.properties?.showSubtitles) !== false)
            head.append(h('div', { class: 'pv-treelabel' }, show(step.selected, b.col(b.columnOf(field.field)!)?.format)));
        }
        tree.append(h('div', { class: 'pv-treecol' }, head, body));
        return body;
      };
      const node = (body: HTMLElement, k: number, label: string, val: Value, top: number, mixed: boolean, selected?: Value) => {
        const on = k < 0 ? steps.length > 0 : steps[k].selected !== undefined && compare(steps[k].selected!, selected!) === 0;
        const prefix = steps.slice(0,k+1).map((s,i) => i === k ? { ...s, selected } : s);
        const options = fields.filter(f => !prefix.some(s => s.ref === f.ref));
        const split = (ref: string) => redraw([...prefix, { ref }]);
        const click = () => {
          if (on) redraw(prefix.map((s,i) => i === k ? { ...s, selected: undefined } : s));
          else if (steps[k+1]) split(steps[k+1].ref);
          else if (k < 0 && options.length) split(options[0].ref);
          else redraw(prefix);
        };
        const n = toNum(val) ?? 0, bar = h('span', { class: 'pv-treebar' });
        bar.style.backgroundColor = n < 0 ? negative : positive;
        bar.style.width = (top ? Math.abs(n) / top * (mixed ? 50 : 100) : 0) + '%';
        if (mixed) bar.style[n < 0 ? 'right' : 'left'] = '50%';
        const raw = !fmt && typeof val === 'number' && !Number.isInteger(val) ? val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : show(val, fmt);
        const text = ru && typeof val === 'number' ? raw.replace(/,(?=\d{3}(?:\D|$))/g, '\u00a0').replace(/(\d)\.(?=\d)/g, '$1,') : raw;
        const row = h('div', { class: 'pv-treerow' }, h('button', { type: 'button', class: 'pv-treenode', title: label + ': ' + text, 'aria-pressed': String(on), onclick: click },
          h('span', { class: mixed ? 'pv-treetrack pv-mixed' : 'pv-treetrack' }, bar),
          h('span', { class: 'pv-treelabel' }, label), h('span', { class: 'pv-treeval' }, text)));
        if (terminalAI && k===steps.length-1 && !body.children.length) row.classList.add('pv-tree-suggested');
        if (options.length && !steps[k+1]) {
          const title = (ru ? 'Разбить по полю' : 'Explain by') + ' · ' + label;
          row.append(h('label', { class: 'pv-treesplit', title }, '+', h('select', { 'aria-label': title,
            onchange: e => split(e.target.value) }, h('option', { disabled: true, selected: true }, title),
            ...options.map(f => h('option', { value: f.ref }, f.label)))));
        }
        body.append(row);
      };
      tree.replaceChildren();
      const root = total.rows[0]?.[0] ?? null;
      node(column(-1), -1, measure.label, root, Math.abs(toNum(root) ?? 0), false);
      levels.forEach(({ field, rows }, k) => {
        const body = column(k), mixed = rows.some(r => (toNum(r[1]) ?? 0) < 0);
        const max = Math.max(0, ...rows.map(r => Math.abs(toNum(r[1]) ?? 0)));
        for (const r of rows) node(body, k, show(r[0], b.col(b.columnOf(field.field)!)?.format) || '(blank)', r[1], max, mixed, r[0]);
      });
      connectTree(tree, lit(props.connectorType) !== 'straight', metrics);
      return cut;
    };
    void after;
    try {
      const cut = draw(this.trees.get(key));
      box.append(tree);
      return { missed: 0, cut };
    } catch (e) {
      passOn(e);
      box.append(h('p', { class: 'pv-small pv-warn' }, fill(this.s.formulaFailed, { why: (e as Error).message })));
      return { missed: 0, cut: false };
    }
  }

  private orderBy(cat: ColumnRef, by: ColumnRef, ctx: Ctx): Map<string, Value> | undefined {
    try {
      // A column ordered by another, as month names by month numbers, sorts by that one.
      const sortBy = this.binding!.col(by)?.sortBy, col = sortBy ? sortBy : by.column;
      const q = (t: string) => `'${t.replace(/'/g, "''")}'`, r = this.binding!.query([cat], [{ name: 'o', expression: `MIN(${q(by.table)}[${col.replace(/]/g, ']]')}])` }], ctx);
      return r.errors[0] ? undefined : new Map(r.rows.map(x => [show(x[0]), x[1]]));
    } catch (e) { passOn(e); return undefined; }
  }

  private colors(): string[] { return this.file.report!.theme.length ? this.file.report!.theme : PALETTE; }

  private render(v: Visual, box: HTMLElement, w: number, ht: number, ctx: Ctx, after: Filter[], redraw: () => void, page: Page, applied: VisualFilters): { missed: number; cut: boolean } {
    const b = this.binding!, done = (d: { missed: number; truncated: boolean }) => ({ missed: d.missed, cut: d.truncated });
    const col = this.colors();
    const failed = (d: Data) => { const e = d.measures.find(m => m.error)?.error; if (e) box.append(h('p', { class: 'pv-small pv-warn' }, fill(this.s.formulaFailed, { why: e }))); return !!e && d.measures.every(m => m.error); };
    // Some legacy packages contain irreversibly lost Unicode identifiers.
    // A standard grid keeps the projected values and filtered XLSX available.
    if (v.type.startsWith('ZebraBITables') && v.roles.Values?.length) {
      const raw = this.file.report!.custom.get(v.type);
      if (raw && readPackage(raw)?.js.includes(',?:"?"')) {
        box.dataset.fallback = 'Zebra BI Tables';
        const fields=[...(v.roles.Category??[]),...(v.roles.Group??[]),...v.roles.Values];
        const grid={...v,type:'tableEx',roles:{Values:fields}};
        const key=JSON.stringify([page.name,v.id]), flat=this.flatCustomTables.has(key),ru=this.o.language==='ru';
        const switchView=h('button',{type:'button',class:'pv-btn',onclick:()=>{
          if (flat) this.flatCustomTables.delete(key); else this.flatCustomTables.add(key);
          redraw();
        }},flat ? (ru?'Диаграмма':'Bars') : (ru?'Таблица':'Table'));
        const note=h('span',{},ru?'Альтернативное представление':'Alternative view');
        note.style.cssText='margin-right:auto;color:#606060;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
        if (!flat && fields.length===3 && v.roles.Category?.length===1 && v.roles.Group?.length===1 && v.roles.Values.length===1) {
          const data=b.data(v,['Category','Group'],['Values'],ctx,after,{max:2000});
          const chart=barTable(data,this.o.language??'en');
          if (chart) {
            const button=this.tableButton(grid,page,ctx,after,applied);
            const tools=this.tableTools(button,grid,applied);
            tools.prepend(note,switchView);
            chart.append(tools);
            box.append(chart);
            return done(data);
          }
        }
        const result=this.render(grid,box,w,ht,ctx,after,redraw,page,applied);
        const tools=box.querySelector('.pv-tabletools');
        if (tools) tools.prepend(note,...(flat?[switchView]:[]));
        return result;
      }
    }
    switch (v.type) {
      case 'card': case 'cardVisual': case 'multiRowCard': {
        const modern = v.type === 'cardVisual' && !!v.roles.Data?.length;
        const roles = modern ? ['Data'] : Object.keys(v.roles);
        const by = modern ? ['Rows'] : ['Values'];
        const cr = this.pointRules(v, 'labels', 'color'), rule = cr.rule ?? [...cr.byRef.values()][0] ?? v.objects?.labels?.find((o: Json) => o.properties?.color)?.properties?.color;
        const extra = rule ? inputsOf(rule).filter(i => !i.ref).flatMap(i => { const expression = b.ruleExpression(i.field); return expression ? [{ key: i.key, expression }] : []; }) : [];
        if (modern) extra.push(...cardExtras(v,b));
        const d = b.data(v, by, roles, ctx, after, { max: 60, extra });
        const look = this.looker(d.rows, d.extra).at;
        if (!d.groups.length && d.rows.length === 1 && !d.missed && !applied.missed &&
            d.measures.length && d.measures.every((m,i) => !m.error && typeof d.rows[0][i] === 'number')) {
          cardQueries.set(box, async (ref, value) => {
            const key = pickKey(ref);
            if (applied.picks.has(key) || value == null) return;
            const picks = new Map(applied.picks);
            picks.set(key, [value]);
            return this.away(() => {
              const filtered = b.context(applied.filters.map(f => f.filter), picks);
              if (filtered.missed) return;
              const result = b.data(v, by, roles, filtered.ctx, filtered.after, {max: 2});
              if (result.missed || result.truncated || result.groups.length || result.rows.length !== 1 ||
                  result.measures.length !== d.measures.length ||
                  result.measures.some((m,i) => m.error || m.label !== d.measures[i].label || typeof result.rows[0][i] !== 'number')) return;
              return result.measures.map((_,i) => {
                const x = result.rows[0][i] as number, format = this.fmtOf(result,i,result.rows[0]);
                return cardValue(v,x,format,this.o.language);
              });
            });
          });
          box.dataset.cardMeasures = String(d.measures.length);
        }
        const display = {
          w, h:ht, lang:this.o.language, colors:col, report:this.file.report!,
          fmt:(i:number,row:Value[])=>this.fmtOf(d,i,row),
          color:(row:Value[])=>rule ? colorOf(rule,look(row),col) : undefined,
          picture:(url:string)=>this.webImage(url,'pv-card-image')
        };
        if (modern) {
          const trend = v.roles.TrendVisualCategory?.length ?
            b.data(v,['Rows','TrendVisualCategory'],roles,ctx,after,{max:5000}) : undefined;
          box.append(modernCards(v,d,trend,b,display));
        } else box.append(legacyCards(v,d,display));
        return done(d);
      }
      case 'kpi': {
        const trend = b.data(v,['TrendLine'],['Indicator','Goal'],ctx,after);
        if (failed(trend)) return done(trend);
        if (trend.groups.length) {
          const order=b.sorter(trend.groups[0].ref);
          trend.rows.sort((a,b)=>order(a[0],b[0]));
        }
        const kpi=drawKpi(v,trend,{w,h:ht,colors:col,lang:this.o.language,fluent:/^Fluent/i.test(this.file.report?.baseTheme??'')});
        if(kpi)box.append(kpi);
        return done(trend);
      }
      case 'gauge': {
        const point=visualStyle(v,'dataPoint');
        const extra=inputsOf(point.fill).filter(i=>!i.ref).flatMap(i=>{
          const expression=b.ruleExpression(i.field);
          return expression?[{key:i.key,expression}]:[];
        });
        const d=b.data(v,[],['Y','MinValue','MaxValue','TargetValue'],ctx,after,{extra});
        if(failed(d))return done(d);
        box.append(drawGauge(v,d,{w,h:ht,colors:col,lang:this.o.language,fluent:/^Fluent/i.test(this.file.report?.baseTheme??'')},this.looker(d.rows,d.extra).at(d.rows[0]??[])));
        return done(d);
      }
      case 'slicer': case 'advancedSlicerVisual': case 'listSlicer': return this.slicer(v, box, ctx, redraw, page);
      case 'textSlicer': return this.textSlicer(v, box, ctx, redraw, page);
      case 'table': case 'tableEx': {
        const proj = Object.values(v.roles).flat().map(p=>tableField(p,b,this.o.language));
        v = { ...v, roles:{Values:proj} };
        const rules = this.cellRules(v);
        const sortKey = JSON.stringify([page.name,v.id]), order = this.tableOrder.get(sortKey);
        const selected = order && proj.find(p=>p.ref === order.ref);
        if (selected) v = { ...v,sort:[{field:selected.field,desc:order!.desc}] };
        // Bounded by the engine group limit and a cell budget for wide reports.
        const max = v.sort.length ? Math.max(2000,Math.min(60001,Math.floor(1e6 / Math.max(1,proj.length + rules.extra.length)))) : 2000;
        const d = b.data({ ...v, roles: { Values: proj } }, ['Values'], ['Values'], ctx, after, { max, tablePreview:2000, extra:rules.extra });
        const projection = tableProjection(proj,b);
        const button = this.tableButton(v,page,ctx,after,applied);
        box.append(this.tableTools(button,v,applied,choice=>{
          if (choice) this.tableOrder.set(sortKey,choice);
          else this.tableOrder.delete(sortKey);
          redraw();
        }));
        // Query the grand total in its own context so ratios and distinct counts remain meaningful.
        let total: Data | undefined;
        if (d.groups.length && d.measures.length && d.rows.length && lit(visualStyle(v,'total').totals) !== false) {
          try {
            const result = b.data({ ...v, roles:{ Values:proj } }, [], ['Values'], ctx, after, { max:1 });
            if (!result.missed && !result.measures.some(m=>m.error)) {
              // A blank scalar result still has a visible (empty) total band.
              total = result.rows.length ? result : {...result, rows:[result.measures.map(()=>null)]};
            }
          } catch (e) { passOn(e); }
        }
        const grid = this.grid(d, proj.map(x => x.label), this.painter(rules, d, d.extra, ref => projection.refs.indexOf(ref)), projection.positions, v, total);
        box.append(grid);
        return done(d);
      }
      case 'pivotTable': return this.matrix(v, box, ctx, after, applied, redraw, page);
      case 'pieChart': case 'donutChart': case 'treemap': case 'funnel': {
        const pr=this.pointRules(v), tree=v.type==='treemap';
        const by=tree ? ['Group','Details'] : v.roles.Category?.length ? ['Category'] : ['Series'];
        const d=b.data(v,by,['Y','Values'],ctx,after,{levels:1,max:tree && v.roles.Details?.length ? 30000:1000,extra:pr.extra});
        if (failed(d)) return done(d);
        const k=d.groups.length;
        if (!d.rows.length) {
          if (v.type==='funnel') {
            box.setAttribute('aria-label',this.s.noRows);
            return done(d);
          }
          return this.empty(box,d);
        }
        // Integer clientWidth can change the row break of a nested treemap.
        const surface=getComputedStyle(box);
        const options={width:parseFloat(surface.width)||w,height:parseFloat(surface.height)||ht,format:d.measures[0]?.format,
          language:this.o.language ?? 'en',report:this.file.report!,visual:v,palette:col};
        if (!k) {
          const parts=d.measures.map((m,index)=>{
            const ref=Object.values(v.roles).flat().find(p=>p.label===m.label)?.ref;
            const color=ref && colorOf(pr.byRef.get(ref),()=>undefined,col);
            return {label:m.label,amount:toNum(d.rows[0][index])??0,color:color || col[index%col.length],index};
          });
          box.append(partChart(parts,options));
          return done(d);
        }
        if (v.type==='funnel' && !v.sort.length) d.rows.sort((x,y)=>b.sorter(d.groups[0].ref)(x[0],y[0]));
        else this.sortRows(v,d,true);
        const look=this.looker(d.rows,d.extra).at, gradient=gradientTheme(pr.rule,this.file.report);
        const fallback=paintOf(visualStyle(v,'dataPoint').defaultColor,col);
        const parts:Part[]=[], groups=new Map<string,Part>();
        for (const r of d.rows) {
          const label=show(r[0],d.groups[0].format)||'(blank)', amount=toNum(r[k])??0;
          let part=groups.get(label);
          if (!part) {
            const index=parts.length;
            const color=colorOf(pr.byValue.get(String(r[0])) ?? gradient,look(r),col) ?? fallback ?? '';
            part={label,amount:0,color,index};
            groups.set(label,part); parts.push(part);
          }
          part.amount+=amount;
          if (tree && k>1) (part.children??=[]).push({label:show(r[1],d.groups[1].format)||'(blank)',amount});
        }
        if (tree) parts.sort((a,b)=>b.amount-a.amount);
        parts.forEach((part,i)=>{ if (!part.color) part.color=col[v.type==='funnel'?0:i%col.length]; });
        box.dataset.dimension=this.dimension(d.groups[0].ref);
        if (k===1) chartChoices.set(box,{ref:d.groups[0].ref,values:d.rows.map(r=>r[0])});
        box.append(partChart(parts,{...options,...this.picker(d,redraw,v)}));
        return done(d);
      }
      case 'scatterChart': {
        const style = (key: string) => chartStyle(v, this.file.report?.styleThemes, key);
        const axes = ['X', 'Y', 'Size'];
        const by = ['Category', 'Series', ...axes, 'Play'].filter(role => v.roles[role]?.some(p => b.columnOf(p.field)));
        const pr = this.pointRules(v);
        pr.rule = gradientTheme(pr.rule, this.file.report);
        const play = by.indexOf('Play');
        // A timeline can span many years with no X/Y values. Read available
        // frames first, then query bounded batches. This avoids evaluating
        // conditional colours for years which cannot contribute any point.
        const query = (c: Ctx) => b.data(v, by, axes, c, after, { levels: 1, max: 4000, extra: pr.extra });
        const playData = play < 0 ? undefined : b.data(v, ['Play'], ['X', 'Y'], ctx, [], { levels: 1, max: 500 });
        let d: ReturnType<typeof query>;
        if (playData?.groups.length && !playData.truncated && playData.measures.length === 2 && !playData.measures.some(m => m.error)) {
          const ref = playData.groups[0].ref;
          const values = playData.rows.filter(r => r[0] != null && r[1] != null && r[2] != null).map(r => r[0]);
          if (values.length && values.length <= 160) {
            const parts: ReturnType<typeof query>[] = [];
            for (let i = 0; i < values.length; i += 6) {
              const frameCtx = b.engine.context([{ ...ref, values: values.slice(i, i + 6) }], ctx);
              parts.push(query(frameCtx));
            }
            const invalid = parts.find(p => p.measures.some(m => m.error));
            if (invalid && failed(invalid)) return done(invalid);
            d = { ...parts[0], rows: parts.flatMap(p => p.rows), truncated: parts.some(p => p.truncated), missed: Math.max(...parts.map(p => p.missed)) };
          } else d = query(ctx);
        } else d = query(ctx);
        if (failed(d)) return done(d);
        const k = d.groups.length,
          at = (role: string) => {
            const i = d.measures.findIndex(m => m.role === role);
            return i < 0 ? by.indexOf(role) : k + i;
          };
        const ix = at('X'),
          iy = at('Y'),
          iz = at('Size'),
          series = by.indexOf('Series'),
          category = by.indexOf('Category');
        if (ix < 0 || iy < 0 || !d.rows.length) return this.empty(box, d);
        const fields = [...d.groups, ...d.measures];
        const categories = [...new Set(d.rows.map(r => r[ix]))];
        const labels = categories.every(x => typeof x === 'string') ? categories.map(String) : undefined;
        if (labels) {
          const totals = new Map<string, number>();
          for (const r of d.rows) totals.set(String(r[ix]), (totals.get(String(r[ix])) ?? 0) + (toNum(r[iy]) ?? 0));
          const f = v.sort[0],
            order = f?.desc ? -1 : 1;
          if (f && b.expressionOf(f.field)) labels.sort((a, z) => order * (totals.get(a)! - totals.get(z)!));
          else labels.sort((a, z) => order * a.localeCompare(z));
        }
        const ser = series < 0 ? [] : [...new Set(d.rows.map(r => show(r[series])))].sort((a, z) => a.localeCompare(z));
        const fixed = paintOf(style('dataPoint').fill, col);
        // Categories shared by a pie and a scatter retain their colour slots
        // even when the scatter legend itself is alphabetic. Derive the order
        // from the report so opening a saved Light page works independently.
        const slots = new Map<string, number>();
        if (series >= 0 && !pr.byValue.size) {
          const ref = d.groups[series].ref;
          const prior = this.file
            .report!.pages.filter(p => !p.hidden && p.kind !== 'tooltip')
            .flatMap(p => p.visuals)
            .find(
              chart =>
                !chart.hidden &&
                /^(pieChart|donutChart)$/.test(chart.type) &&
                chart.roles.Category?.some(p => {
                  const r = b.columnOf(p.field);
                  return r?.table === ref.table && r.column === ref.column;
                })
            );
          if (prior) {
            const priorData = b.data(prior, ['Category'], ['Y', 'Values'], ctx, [], { levels: 1, max: 1000 });
            if (!priorData.truncated && !priorData.missed && priorData.groups.length === 1 && !priorData.measures.some(m => m.error)) {
              this.sortRows(prior, priorData, true);
              priorData.rows.forEach((row, i) => slots.set(show(row[0]), i));
            }
          }
        }
        let free = 0;
        const colors = new Map(ser.map(name => [name, colorOf(pr.byValue.get(name), () => undefined, col) ?? col[(slots.get(name) ?? free++) % col.length]]));
        const look = this.looker(d.rows, d.extra, ref =>
          fields.findIndex(f =>
            Object.values(v.roles)
              .flat()
              .some(p => p.ref === ref && p.label === f.label)
          )
        ).at;
        const playValues = play < 0 ? [] : [...new Map(d.rows.filter(r => r[play] != null).map(r => [String(r[play]), r[play]])).values()].sort(compare);
        const frames = new Map(playValues.map((v, i) => [String(v), i]));
        const ids = category < 0 ? [] : [...new Set(d.rows.map(r => show(r[category])))];
        const dots: Dot[] = [],
          marker = style('markers');
        const zeroX = play < 0 && style('categoryAxis').treatNullsAsZero === true;
        const zeroY = play < 0 && style('valueAxis').treatNullsAsZero === true;
        const border = style('colorBorder').show === true;
        const darken = (c: string) => {
          const rgb = /^#([\da-f]{6})$/i.exec(c);
          if (!rgb) return c;
          return (
            'rgb(' +
            rgb[1]
              .match(/../g)!
              .map(x => Math.max(0, parseInt(x, 16) - 63))
              .join(',') +
            ')'
          );
        };
        for (const r of d.rows) {
          const x = labels ? labels.indexOf(String(r[ix])) : (toNum(r[ix] ?? null) ?? (zeroX ? 0 : null));
          const y = toNum(r[iy] ?? null) ?? (zeroY ? 0 : null);
          const frame = frames.get(String(r[play]));
          if (x === null || y === null || (play >= 0 && frame == null)) continue;
          const label = category < 0 ? '' : show(r[category], d.groups[category].format);
          const color = colors.get(show(r[series])) ?? colorOf(pr.byValue.get(label) ?? pr.rule, look(r), col, this.file.report) ?? fixed ?? col[0];
          const stroke = marker.borderColorMatchFill === false ? paintOf(marker.borderColor, col) : border ? darken(color) : color;
          dots.push({
            x,
            y,
            size: iz < 0 ? null : toNum(r[iz]),
            frame,
            label,
            color,
            stroke,
            category: category < 0 ? undefined : ids.indexOf(label),
            tip: fields.map((m, i) => m.label + ': ' + show(r[i], m.format)).join('\n'),
          });
        }
        if (!dots.length) return this.empty(box, d);
        const framesWithData = new Set(dots.map(d => d.frame));
        const available = playValues.filter((_, i) => framesWithData.has(i));
        if (play >= 0 && available.length !== playValues.length) {
          const remap = new Map(available.map((v, i) => [frames.get(String(v)), i]));
          for (const dot of dots) dot.frame = remap.get(dot.frame);
        }
        const legend = style('legend'),
          bubbles = style('bubbles'),
          catLabels = style('categoryLabels');
        const options = this.axisOptions(v, fields[ix].label, fields[iy].label, true);
        const shade = style('plotAreaShading');
        const shading = (v.objects?.plotAreaShading ?? []).find((p: Json) => lit(p.properties?.show) === true)?.properties ?? shade;
        const gradient = !ser.length && (legend.showGradientLegend ?? options.fluent) ? gradientOf(pr.rule, look(d.rows[0]), col) : undefined;
        const playFormat = play >= 0 ? d.groups[play].format : undefined;
        box.append(
          scatter(dots, w, ht, fields[ix].format, fields[iy].format, {
            ...options,
            ...(category === 0 ? this.picker(d, redraw, v) : {}),
            xLabels: labels,
            legend: legend.show === false ? [] : ser.map(name => ({ name, color: colors.get(name)! })),
            play: available.map(x => this.axisMember(x, playFormat)),
            labels: catLabels.show === true,
            labelColor: paintOf(catLabels.color, col),
            labelSize: ((Number(catLabels.fontSize) || 9) * 4) / 3,
            gradient: gradient && { stops: gradient, below: true },
            bubbleSize: Number(bubbles.bubbleSize) || 0,
            preventOverflow: bubbles.preventOverflow === true,
            refs: this.refLines(v, [], [], col),
            xLines: (v.objects?.xAxisReferenceLine ?? []).flatMap((x: Json) =>
              lit(x.properties?.show) === true ? [{ value: Number(lit(x.properties.value)) || 0, color: paintOf(x.properties.lineColor, col) ?? '#666' }] : []
            ),
            shades:
              lit(shading.show) === true || shading.show === true
                ? { upper: paintOf(shading.upperShadingColor, col) ?? '#fcf7e3', lower: paintOf(shading.lowerShadingColor, col) ?? '#e3f2ff' }
                : undefined,
          })
        );
        return done(d);
      }
    }
    const kind = AXIS[v.type];
    if (kind && v.roles.Category?.length && v.roles.Rows?.some(p => b.columnOf(p.field))) return this.multiples(v, box, w, ht, ctx, after, redraw, kind);
    if (kind) return this.axis(v, box, w, ht, ctx, after, redraw, kind);
    if (MAPS.test(v.type) || (v.roles.latitude && v.roles.longitude)) { const r = this.mapVisual(v, box, w, ht, ctx, after, redraw); if (r) return r; }
    const pkg = this.file.report!.custom.get(v.type);
    if (pkg && this.previewOnly) return {missed:0,cut:false};
    if (pkg) return this.customVisual(v, pkg, box, w, ht, ctx, after, redraw,page);
    if (v.type === 'qnaVisual') return this.qna(v, box, w, ht, ctx, after, redraw, page, applied);
    if (v.type === 'aiNarratives') return this.narrative(page, box, ctx);
    if (v.type === 'keyDriversVisual') return this.influencers(v, box, ctx);
    if (v.type === 'decompositionTreeVisual') return this.decomposition(v, box, ctx, after);
    if (v.type === 'ganttChart') {
      const roles = ['Task', 'Category', 'StartDate', 'EndDate', 'Progress'];
      const groups = roles.flatMap(role => (v.roles[role] ?? []).filter(p => b.columnOf(p.field)).map(() => role));
      const d = b.data(v, roles, roles.slice(2), ctx, after, { max: 2000 });
      if (failed(d)) return done(d);
      this.sortRows(v, d);
      const rows = schedule(d, groups);
      if (!rows.length) return this.empty(box, d);
      box.append(gantt(v, rows, w, ht, col, this.picker(d, redraw, v)));
      return done(d);
    }
    if (v.type === 'waterfallChart') {
      const d = b.data(v, ['Category'], ['Y'], ctx, after, { levels: 1, max: 500 });
      if (failed(d)) return done(d);
      if (!d.rows.length || !d.measures.length) return this.empty(box, d);
      if (d.groups.length) this.sortRows(v, d);
      const k = d.groups.length,
        group = d.groups[0],
        measure = d.measures[0];
      if (group && !v.sort.length && !after.length && b.col(group.ref)?.sortBy) {
        // Ordered dimensions (e.g. fiscal periods) retain empty steps.
        const ordered = b.query([group.ref], [], ctx, { max: 500 });
        if (!ordered.truncated) {
          const keys = new Set(d.rows.map(row => String(row[0])));
          for (const [x] of ordered.rows) if (x != null && !keys.has(String(x))) d.rows.push([x, 0]);
          this.sortRows(v, d);
        }
      }
      const names = d.rows.map(r => (k ? this.axisMember(r[0], group.format) : measure.label));
      const values = d.rows.map(r => toNum(r[k]) ?? 0);
      const hasBreakdown = group && v.roles.Breakdown?.some(x => b.columnOf(x.field));
      let breakdown: Map<string, number>[] | undefined;
      if (hasBreakdown) {
        const detail = b.data(v, ['Category', 'Breakdown'], ['Y'], ctx, after, { levels: 1, max: 4000 });
        if (!failed(detail) && detail.groups.length === 2 && !detail.truncated) {
          const by = new Map(d.rows.map((r, i) => [String(r[0]), i]));
          breakdown = d.rows.map(() => new Map<string, number>());
          for (const row of detail.rows) {
            const i = by.get(String(row[0]));
            if (i != null) breakdown[i].set(this.axisMember(row[1], detail.groups[1].format), toNum(row[2]) ?? 0);
          }
        }
      }
      const options = this.axisOptions(v, group?.label ?? '', measure.label, false);
      const style = (key: string) => chartStyle(v, this.file.report?.styleThemes, key);
      const sentiment = style('sentimentColors'),
        labels = style('labels');
      const palette = this.file.report?.styleThemes?.at(-1);
      const ru = this.o.language?.startsWith('ru');
      const titles = ru
        ? { increase: 'Увеличение', decrease: 'Уменьшение', total: 'Всего', other: 'Другое' }
        : { increase: 'Increase', decrease: 'Decrease', total: this.s.total, other: 'Other' };
      const colors = {
        increase: paintOf(sentiment.increaseFill, col) ?? paintOf(palette?.good, col) ?? (options.fluent ? '#9FD89F' : '#3BB44A'),
        decrease: paintOf(sentiment.decreaseFill, col) ?? paintOf(palette?.bad, col) ?? (options.fluent ? '#EEACB2' : '#E81123'),
        total: paintOf(sentiment.totalFill, col) ?? col[0],
        other: paintOf(sentiment.otherFill, col) ?? '#FDCFB4',
      };
      const steps = waterfallSteps(names, values, titles.total, breakdown, Math.max(1, Number(style('breakdown').maxBreakdowns) || 5), titles.other);
      box.append(
        waterfall(steps, w, ht, measure.format, {
          ...options,
          ...this.picker(d, redraw, v),
          colors,
          names: titles,
          breakdown: !!breakdown,
          labels: labels.show === true,
          precision: typeof labels.labelPrecision === 'number' ? labels.labelPrecision : undefined,
          displayUnits: Number(labels.labelDisplayUnits) || undefined,
        })
      );
      return done(d);
    }
    box.dataset.unsupported = v.type;
    // Anything else with data: its numbers as a table.
    const seen = new Set<string>(), proj = Object.entries(v.roles).filter(([r]) => r !== 'Tooltips').flatMap(([, l]) => l).filter(p => { const id = JSON.stringify(p.field); if (seen.has(id)) return false; seen.add(id); return true; });
    const map = /map|Map|esri/.test(v.type), name = NAMES[v.type] ?? this.s.custom;
    box.append(h('p', { class: 'pv-small' }, `${name}: ${this.s.notShown}`));
    if (this.o.reportOnly) return { missed: 0, cut: false };
    if (proj.length && map) {
      // Behind a map there are often other visuals: the table waits to be asked for.
      const open = h('button', { type: 'button', class: 'pv-link', onclick: () => {
        open.remove();
        const holder = h('div');
        box.append(holder);
        this.offload(holder, () => { try { const d = b.data({ ...v, roles: { Values: proj } }, ['Values'], ['Values'], ctx, after, { max: 500 }); holder.append(this.grid(d, proj.map(x => x.label))); } catch (e) { passOn(e); holder.append(h('p', { class: 'pv-small pv-warn' }, (e as Error).message)); } });
      } }, this.s.showData);
      box.append(open);
    }
    return { missed: 0, cut: false };
  }

  private empty(box: HTMLElement, d: { missed: number; truncated: boolean }) { box.append(h('p', { class: 'pv-small' }, this.s.noRows)); return { missed: d.missed, cut: d.truncated }; }

  private sortRows(v: Visual, d: Data, byValue = false) {
    const b = this.binding!, k = d.groups.length, f = v.sort[0];
    const key = f && JSON.stringify(f.field);
    if (f) {
      const proj = Object.values(v.roles).flat().find(p => JSON.stringify(p.field) === key), ref = b.columnOf(f.field);
      const g = ref ? d.groups.findIndex(x => x.ref.table === ref.table && x.ref.column === ref.column) : -1, m = proj ? d.measures.findIndex(x => x.label === proj.label) : -1, sign = f.desc ? -1 : 1;
      if (g >= 0) { const c = b.sorter(d.groups[g].ref); d.rows.sort((x, y) => c(x[g], y[g]) * sign); return; }
      if (m >= 0) { d.rows.sort((x, y) => compare(x[k + m], y[k + m]) * sign); return; }
    }
    if (byValue && d.measures.length) { d.rows.sort((x, y) => compare(y[k], x[k])); return; }
    const cs = d.groups.map(g => b.sorter(g.ref));
    d.rows.sort((x, y) => { for (let i = 0; i < k; i++) { const c = cs[i](x[i], y[i]); if (c) return c; } return 0; });
  }

  /** Clicking a bar filters the page by it. */
  private picker(d: Data, redraw: () => void, v: Visual): BarOptions {
    const g = d.groups[0];
    if (!g) return {};
    const key = pickKey(g.ref), now = this.picks.get(key), labels = [...new Map(d.rows.map(r => [show(r[0]), r[0]])).values()];
    // The visual picked in keeps all its parts and marks the picked one, as the bar charts do.
    const picked = now ? new Set(labels.map((x, i) => (now.some(n => compare(n, x) === 0) ? i : -1)).filter(i => i >= 0)) : undefined;
    return {
      picked,
      onPick: i => { const val = labels[i]; if (now?.length === 1 && compare(now[0], val) === 0) { this.picks.delete(key); this.pickFrom.delete(key); } else { this.picks.set(key, [val]); this.pickFrom.set(key, v.id); } redraw(); },
    };
  }

  private axisMember(x: Value, format?: string) {
    if (x instanceof DateTime && this.o.language?.startsWith('ru') && /^(?:Short Date|Long Date|General Date|G|m\/d\/yyyy)$/i.test(format ?? 'G'))
      return new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' }).format(x.date);
    const label = show(x, format) || '(blank)';
    return x instanceof DateTime && this.o.language?.startsWith('ru') ? label.replaceAll('/', '.') : label;
  }

  /** Axes and legends on the two chart families which don't use category bands. */
  private axisOptions(v: Visual, xLabel: string, yLabel: string, points: boolean): BarOptions {
    const report = this.file.report!,
      col = this.colors();
    const fluent = /^fluent/i.test(report.baseTheme ?? '');
    const style = (key: string) => chartStyle(v, report.styleThemes, key);
    const legend = style('legend'),
      x = style('categoryAxis'),
      y = style('valueAxis');
    const base = fluent ? 10.5 : report.baseTheme ? 9 : 8;
    const prop = (p: Json) => ({
      start: typeof p.start === 'number' ? p.start : undefined,
      end: typeof p.end === 'number' ? p.end : undefined,
      size: Math.min(((Number(p.fontSize) || base) * 4) / 3, htLimit),
      color: paintOf(p.labelColor, col),
      grid: p.gridlineShow,
      gridColor: paintOf(p.gridlineColor, col),
      gridStyle: p.gridlineStyle ?? (fluent ? 'solid' : 'dotted'),
      units: Number(p.labelDisplayUnits) || undefined,
      precision: typeof p.labelPrecision === 'number' && p.labelPrecision >= 0 ? p.labelPrecision : undefined,
    });
    const htLimit = v.h < 280 ? 12 : 24;
    const ru = this.o.language?.startsWith('ru');
    const caption = (p: Json, label: string, role: string) => {
      if (!(p.showAxisTitle ?? points)) return;
      const field = v.roles[role]?.[0]?.field;
      let name = label;
      if (ru) {
        if (field?.kind === 'agg' && field.fn === 0 && field.name === label) name = 'Сумма ' + label;
        name = name.replace(/^Average of /, 'Среднее значение ');
      }
      return {
        text: String(p.titleText || name),
        size: ((Number(p.titleFontSize) || (fluent || !report.baseTheme ? 8 : 9)) * 4) / 3,
        color: paintOf(p.titleColor, col) ?? '#252423',
        bold: /bold/i.test(p.titleFontFamily ?? ''),
      };
    };
    return {
      fluent,
      language: this.o.language,
      categoryAxis: prop(x),
      valueAxis: prop(y),
      categoryTitle: caption(x, xLabel, points ? 'X' : 'Category'),
      valueTitle: caption(y, yLabel, 'Y'),
      hideValues: y.show === false,
      hideCategory: x.show === false,
      preferredWidth: Number(x.preferredCategoryWidth) || 20,
      padding: typeof x.innerPadding === 'number' ? x.innerPadding / 100 : fluent ? 0.5 : 0.2,
      initialEnd: x.initialScrollPosition === 'end',
      legendStyle:
        legend.show === false
          ? undefined
          : {
              position: legend.position ?? (fluent ? 'Bottom' : 'Top'),
              size: Math.min(((Number(legend.fontSize) || (fluent ? 10.5 : 9)) * 4) / 3, htLimit),
              color: paintOf(legend.labelColor, col),
              title: legend.showTitle === false ? undefined : legend.titleText,
            },
    };
  }

  private drillOn?: (value: Value) => void;
  /** Small multiples: the same chart once per value of a field, in a grid. */
  private multiples(v: Visual, box: HTMLElement, w: number, ht: number, ctx: Ctx, after: Filter[], redraw: () => void, kind: AxisKind) {
    const b = this.binding!,
      p = v.roles.Rows!.find(x => b.columnOf(x.field))!,
      ref = b.columnOf(p.field)!;
    const layout = chartStyle(v, this.file.report?.styleThemes, 'smallMultiplesLayout');
    const sort = v.sort[0],
      sortRef = sort && b.columnOf(sort.field);
    const direction = sortRef?.table === ref.table && sortRef.column === ref.column && sort.desc ? -1 : 1;
    const sorter = b.sorter(ref),
      result = b.query([ref], [], ctx, { max: 500 });
    const vals = result.rows
      .map(r => r[0])
      .sort((a, z) => direction * sorter(a, z))
      .slice(0, Math.max(1, Math.floor(Number(layout.maxSmallMultiples) || 500)));
    const horizontalGrid = kind.horizontal && /^Fluent2/i.test(this.file.report?.baseTheme ?? '');
    const cols = Math.max(1, Math.min(8, vals.length, Math.floor(Number(layout.columnCount) || (horizontalGrid ? 4 : 2))));
    const rows = Math.max(1, Math.min(Math.floor(24 / cols), Math.ceil(vals.length / cols), Math.floor(Number(layout.rowCount) || (horizontalGrid ? 1 : 2))));
    const most = cols * rows;
    const rowCount = Math.ceil(vals.length / cols);
    if (rowCount > rows) w -= 18;
    const render = (first: number) => {
      const grid = h('div', { class: 'pv-multi' });
      const gap = Math.max(0, Math.min(30, Number(layout.gridPadding) || 12));
      const rowLabels = kind.horizontal && cols > 1 ? Math.min(124, w * 0.25) : 0;
      const width = Math.max(60, Math.floor((w - rowLabels - 3) / cols));
      const height = Math.max(72, ht / rows);
      grid.style.gridTemplateColumns = Array.from({ length: cols }, (_, i) => width + (i ? 0 : rowLabels) + 'px').join(' ');
      grid.style.gap = '0';
      grid.style.overflowX = 'hidden';
      const cells: { inner: HTMLElement; c: ChartData; o: BarOptions; i: number }[] = [];
      let missed = 0,
        cut = result.truncated;
      const fluent = /^Fluent2/i.test(this.file.report?.baseTheme ?? '');
      const separator = paintOf(layout.gridLineColor, this.colors()) ?? '#DADADA';
      const style = layout.gridLineStyle === 'dotted' ? 'dotted' : 'solid';
      const header = fluent ? 30 : 24;
      const foot = kind.horizontal ? 0 : cols === 1 ? Math.min(120, height * 0.65) : 22;
      const plotHeight = Math.max(42, Math.floor(height - header - gap - foot / rows - 1));
      const shown = vals.slice(first * cols, first * cols + most);
      shown.forEach((x, i) => {
        const cell = h('div', { class: 'pv-multicell' }),
          inner = h('div');
        const left = i % cols === 0 && rowLabels;
        const head = h('div', { class: 'pv-multihead' }, show(x, b.col(ref)?.format) || '(blank)');
        head.style.cssText =
          'font-size:' +
          (fluent ? 12.7 : 12) +
          'px;height:' +
          header +
          'px;line-height:' +
          header +
          'px;text-align:' +
          (fluent || cols > 1 ? 'left' : 'center') +
          ';font-weight:' +
          (fluent ? 500 : 600) +
          ';white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding-left:' +
          (left || 0) +
          'px';
        cell.style.padding = '0 ' + gap + 'px';
        if (i % cols) cell.style.borderLeft = '1px ' + style + ' ' + separator;
        if (i >= cols) cell.style.borderTop = '1px ' + style + ' ' + separator;
        cell.append(head, inner);
        grid.append(cell);
        const last = i + cols >= shown.length;
        try {
          const r = this.axis(
            { ...v, id: v.id + '#' + i, roles: { ...v.roles, Rows: [] } },
            inner,
            width + (left || 0) - 2 * gap,
            plotHeight + (last ? foot : 0),
            b.engine.context([{ ...ref, values: [x] }], ctx),
            after,
            redraw,
            kind,
            (c, o) => cells.push({ inner, c, o, i })
          );
          missed = Math.max(missed, r.missed);
          cut ||= r.cut;
        } catch (e) {
          passOn(e);
          inner.append(h('p', { class: 'pv-small pv-warn' }, fill(this.s.formulaFailed, { why: (e as Error).message })));
        }
      });
      // Shared value scales make the same quantity occupy the same space in
      // every panel. A single copy of the legend and outer categories suffices.
      const limits = cells.map(cell => seriesExtent(cell.c, cell.o));
      const min = Math.min(0, ...limits.map(r => r[0])),
        max = Math.max(0, ...limits.map(r => r[1]));
      const shared = linearScale([min, max], 4);
      const secondary = cells.flatMap(cell => cell.c.series.filter(s => s.second).flatMap(s => s.values.filter((x): x is number => x != null)));
      const secondaryScale = linearScale([Math.min(0, ...secondary), Math.max(0, ...secondary)], 4);
      const scroll: ((value: number) => void)[] = [];
      for (const { inner, c, o, i } of cells) {
        const last = i + cols >= shown.length;
        o.valueAxis = { ...o.valueAxis, start: o.valueAxis?.start ?? shared.lo, end: o.valueAxis?.end ?? shared.hi };
        if (secondary.length)
          o.secondaryAxis = { ...o.secondaryAxis, start: o.secondaryAxis?.start ?? secondaryScale.lo, end: o.secondaryAxis?.end ?? secondaryScale.hi };
        if (!kind.horizontal) {
          o.hidePrimaryTicks = i % cols !== 0;
          o.hideSecondaryTicks = i % cols !== cols - 1;
          if (cols === 1) {
            o.scroll = scroll;
            o.hideScroll = !last;
          }
        }
        o.compact = true;
        o.categoryTitle = o.valueTitle = o.secondaryTitle = undefined;
        o.hideCategory ||= kind.horizontal ? i % cols !== 0 : !last;
        c.legend &&= last && i % cols === 0;
        if (c.legend && !o.legendStyle?.position) o.legendStyle = { ...o.legendStyle, position: 'Bottom' };
        inner.append(axisChart(c, o));
      }
      return { grid, missed, cut };
    };
    const view = render(0);
    if (rowCount <= rows) box.append(view.grid);
    else {
      // Only query the visible rows. This keeps long grids below the worker
      // request limit and allows every group to be reached by scrolling.
      const viewport = h('div', { tabindex: 0, class: 'pv-multiples-scroll' }),
        page = h('div'),
        spacer = h('div');
      viewport.style.cssText = 'height:100%;overflow-y:auto;overflow-x:hidden;position:relative';
      spacer.style.height = (ht * rowCount) / rows + 'px';
      page.style.cssText = 'position:sticky;top:0;height:' + ht + 'px;overflow:hidden';
      page.append(view.grid);
      spacer.append(page);
      viewport.append(spacer);
      box.append(viewport);
      let first = 0;
      viewport.addEventListener('scroll', () => {
        const next = Math.min(rowCount - rows, Math.round(viewport.scrollTop / (ht / rows)));
        if (next === first) return;
        first = next;
        const holder = h('div');
        holder.style.height = '100%';
        page.replaceChildren(holder);
        this.offload(holder, () => {
          if (!holder.isConnected) return;
          try {
            const nextView = render(next);
            if (nextView.missed) this.missedNote.hidden = false;
            holder.append(nextView.grid);
          } catch (e) {
            passOn(e);
            holder.append(h('p', { class: 'pv-small pv-warn' }, fill(this.s.formulaFailed, { why: (e as Error).message })));
          }
        });
      });
    }
    return { missed: view.missed, cut: view.cut };
  }

  private axis(
    v: Visual,
    box: HTMLElement,
    w: number,
    ht: number,
    ctx: Ctx,
    after: Filter[],
    redraw: () => void,
    kind: AxisKind,
    panel?: (chart: ChartData, options: BarOptions) => void
  ) {
    const b = this.binding!,
      col = this.colors();
    const style = (key: string, name?: string, ref?: string) => chartStyle(v, this.file.report?.styleThemes, key, name, ref);
    const categoryAxis = style('categoryAxis');
    const theme = this.file.report?.baseTheme;
    const fluent = /^Fluent2/i.test(theme ?? '');
    const classic = !theme || /^CY1[78]/i.test(theme);
    const responsive = !panel && (ht < 200 || (ht < 250 && !!v.roles.Y2?.length));
    const preset = lit(v.container?.stylePreset?.[0]?.properties?.name);
    const withLabels = fluent && preset === 'Data labels';
    const bound = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
    const number = (x: unknown) => (typeof x !== 'object' && Number.isFinite(Number(x)) && Number(x) >= 0 ? Number(x) : undefined);
    const points = (x: unknown, fallback: number) => Math.max(8, Math.min(28, ((number(x) || fallback) * 4) / 3));
    const cat = v.roles.Category?.length ? 'Category' : v.roles.Rows?.length ? 'Rows' : 'Category';
    const levels = (v.roles[cat] ?? []).filter(p => b.columnOf(p.field)),
      active = levels.filter(p => p.active);
    // A hierarchy on the axis can be drilled: up and down a level, or into one value by double click.
    const dr = this.drill.get(v.id) ?? { level: Math.max(0, active.length ? levels.indexOf(active.at(-1)!) : 0), into: [] };
    const hlCtx = this.hl;
    for (const x of dr.into) {
      ctx = b.engine.context([{ ...x.ref, values: [x.value] }], ctx);
    }
    // Retain expanded parent levels when children with identical captions
    // occur under several parents. A matching legend already supplies them.
    const parents = !v.roles.Series?.length && active.length > 1 && !this.drill.has(v.id) ? active.slice(0, -1) : [];
    const vv: Visual = { ...v, roles: { ...v.roles, [cat]: levels.length ? [levels[Math.min(dr.level, levels.length - 1)]] : [] } };
    if (parents.length) vv.roles.AxisParents = parents;
    const by = parents.length ? [cat, 'AxisParents'] : [cat, 'Series'];
    const depth = parents.length ? undefined : 1;
    if (levels.length > 1) {
      const set = (n: typeof dr) => {
        this.drill.set(v.id, n);
        redraw();
      };
      box.append(
        h(
          'div',
          { class: 'pv-drillbar' },
          h(
            'button',
            {
              type: 'button',
              class: 'pv-link',
              disabled: dr.level === 0,
              title: this.s.drillUp,
              'aria-label': this.s.drillUp,
              onclick: () => set({ level: dr.level - 1, into: dr.into.slice(0, Math.max(0, dr.into.length - 1)) }),
            },
            '↑'
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'pv-link',
              disabled: dr.level >= levels.length - 1,
              title: this.s.drillDown,
              'aria-label': this.s.drillDown,
              onclick: () => set({ level: dr.level + 1, into: dr.into }),
            },
            '↓'
          ),
          h('span', { class: 'pv-small' }, [...dr.into.map(x => show(x.value)), levels[Math.min(dr.level, levels.length - 1)].label].join(' › '))
        )
      );
      this.drillOn = (value: Value) => {
        const ref = b.columnOf(levels[dr.level].field)!;
        if (dr.level < levels.length - 1) set({ level: dr.level + 1, into: [...dr.into, { key: pickKey(ref), ref, value }] });
      };
    } else this.drillOn = undefined;
    const pr = this.pointRules(v);
    pr.rule = gradientTheme(pr.rule, this.file.report);
    const d = b.data(vv, by, ['Y', 'Y2'], ctx, after, { levels: depth, max: 4000, extra: pr.extra });
    let hld: typeof d | undefined, highlight: Ctx | undefined;
    if (hlCtx) {
      let hc = hlCtx;
      for (const x of dr.into) hc = b.engine.context([{ ...x.ref, values: [x.value] }], hc);
      highlight = hc;
      hld = b.data(vv, by, ['Y', 'Y2'], hc, after, { levels: depth, max: 4000 });
    }
    const splitLegend = vv.roles.Y2?.length && vv.roles.Series?.some(p => b.columnOf(p.field));
    const secondaryData = splitLegend ? b.data(vv, [cat], ['Y2'], ctx, after, { levels: 1, max: 4000 }) : undefined;
    const secondaryHl = splitLegend && highlight ? b.data(vv, [cat], ['Y2'], highlight, after, { levels: 1, max: 4000 }) : undefined;
    const errs = d.measures.filter(m => m.error);
    if (errs.length) box.append(h('p', { class: 'pv-small pv-warn' }, fill(this.s.formulaFailed, { why: errs[0].error! })));
    if (errs.length && errs.length === d.measures.length) return { missed: d.missed, cut: false };
    if (!d.rows.length) {
      const valueAxis = style('valueAxis');
      if (valueAxis.showAxisTitle && valueAxis.titleText) {
        const label = h('div', { class: 'pv-small' }, String(valueAxis.titleText));
        label.style.cssText = 'position:absolute;bottom:0;width:100%;text-align:center';
        box.append(label);
        return { missed: d.missed, cut: d.truncated };
      }
      return this.empty(box, d);
    }
    const hasCat = (vv.roles[cat] ?? []).some(p => b.columnOf(p.field)),
      hasSer = (v.roles.Series ?? []).some(p => b.columnOf(p.field)),
      k = d.groups.length;
    const series: Series[] = [];
    const legendValues: Value[] = [];
    const keyOfCategory = (r: Value[]) => (hasCat ? JSON.stringify(r.slice(0, parents.length + 1)) : '');
    let labels: string[], cats: Value[], keys: string[];
    let parentValues: Value[][] = [];
    let tiers: string[][] | undefined;
    if (hasCat) {
      const c = b.sorter(d.groups[0].ref),
        type = b.col(d.groups[0].ref)?.type,
        f = v.sort[0],
        fr = f && b.columnOf(f.field),
        onCat = fr && fr.table === d.groups[0].ref.table && fr.column === d.groups[0].ref.column;
      const sums = new Map<string, { key: string; v: Value; parent: Value[]; sum: number }>();
      const m =
        f && !onCat
          ? Math.max(
              0,
              d.measures.findIndex(x =>
                Object.values(v.roles)
                  .flat()
                  .some(p => p.label === x.label && JSON.stringify(p.field) === JSON.stringify(f.field))
              )
            )
          : 0;
      for (const r of d.rows) {
        const l = keyOfCategory(r),
          s = sums.get(l),
          n = toNum(r[k + m]) ?? 0;
        if (s) s.sum += n;
        else sums.set(l, { key: l, v: r[0], parent: r.slice(1, parents.length + 1), sum: n });
      }
      const list = [...sums.values()],
        line = kind.line === 'all' || kind.area,
        steady =
          categoryAxis.axisType !== 'Categorical' &&
          (type === 'dateTime' || ((line || /columnchart$/i.test(v.type) || categoryAxis.axisType === 'Scalar') && !parents.length && (type === 'int' || type === 'double'))),
        along = steady || onCat || (!f && (line || type === 'dateTime' || type === 'int' || !!b.col(d.groups[0].ref)?.sortBy));
      // Expanded categories are tuples. A leaf can occur under more than
      // one parent and must stay within its branch, including when labels
      // are displayed on separate rows of the axis.
      const parentOrder = parents.map((_, i) => {
        const ref = d.groups[i + 1].ref;
        const order = b.sorter(ref);
        const direction = v.sort.find(s => {
          const key = b.columnOf(s.field);
          return key?.table === ref.table && key.column === ref.column;
        })?.desc ? -1 : 1;
        return (x: Value, y: Value) => direction * order(x, y);
      });
      // Sorted by a column that is not on the axis: by its smallest value in each category.
      const other = !parents.length && !panel && f && !onCat && (f.field.kind === 'column' || f.field.kind === 'level') && fr ? this.orderBy(d.groups[0].ref, fr, ctx) : undefined;
      if (parents.length && (!f || fr)) {
        const reverse = v.sort.some(s => {
          const key = b.columnOf(s.field);
          return key?.table === d.groups[0].ref.table && key.column === d.groups[0].ref.column && s.desc;
        });
        list.sort((x, y) => {
          for (let i = 0; i < parentOrder.length; i++) {
            const order = parentOrder[i](x.parent[i], y.parent[i]);
            if (order) return order;
          }
          return (reverse ? -1 : 1) * c(x.v, y.v);
        });
      }
      else if (panel) list.sort((x, y) => c(x.v, y.v));
      else if (other && !steady) list.sort((x, y) => compare(other.get(show(x.v)) ?? null, other.get(show(y.v)) ?? null) * (f.desc ? -1 : 1));
      else list.sort((x, y) => (along ? c(x.v, y.v) * (onCat && f.desc && !steady ? -1 : 1) : (y.sum - x.sum) * (f && !f.desc ? -1 : 1) || c(x.v, y.v)));
      keys = list.map(x => x.key);
      cats = list.map(x => x.v);
      labels = cats.map(x => show(x, d.groups[0].format) || '(blank)');
      if (parents.length) {
        parentValues = list.map(x => x.parent);
        const grouped = parents.map((_, i) => parentValues.map(row => show(row[i], d.groups[i + 1].format) || '(blank)'));
        if (kind.horizontal || categoryAxis.concatenateLabels !== false) labels = labels.map((l, i) => [...grouped.map(t => t[i]), l].join(' '));
        else tiers = grouped.reverse();
      }
    } else {
      cats = [null];
      labels = [''];
      keys = [''];
    }
    const index = new Map(keys.map((l, i) => [l, i])),
      lab = keyOfCategory;
    const palette = this.colors(),
      refOfSeries: string[] = [];
    const refsByColumn = [...d.groups, ...d.measures].map(
      x =>
        Object.values(vv.roles)
          .flat()
          .find(p => p.label === x.label)?.ref
    );
    const look = this.looker(d.rows, d.extra, ref => refsByColumn.indexOf(ref)).at;
    const add = (name: string, mi: number, pick: (r: Value[]) => boolean, color: string) => {
      const m = d.measures[mi],
        values = new Array<number | null>(labels.length).fill(null);
      for (const r of d.rows)
        if (pick(r)) {
          const i = index.get(lab(r));
          if (i !== undefined) values[i] = toNum(r[k + mi]);
        }
      const second = m.role === 'Y2';
      let hl: (number | null)[] | undefined;
      if (hld) {
        hl = new Array<number | null>(labels.length).fill(0);
        for (const r of hld.rows)
          if (pick(r)) {
            const i = index.get(lab(r));
            if (i !== undefined) hl[i] = toNum(r[k + mi]);
          }
      }
      // A colour per point from a rule, when the chart has no legend to colour by.
      let colors: (string | undefined)[] | undefined;
      if ((pr.rule || pr.byValue.size) && !hasSer && !second) {
        colors = new Array(labels.length);
        for (const r of d.rows)
          if (pick(r)) {
            const i = index.get(lab(r));
            if (i !== undefined) colors[i] = colorOf(pr.byValue.get(String(r[0])) ?? pr.rule, look(r), palette, this.file.report);
          }
      }
      // The line in a combo is evaluated over the category, not over the
      // last member of the column legend. Re-query rather than adding ratios.
      if (second && secondaryData) {
        const at = secondaryData.measures.findIndex(x => x.label === m.label);
        const replace = (data: Data, dest: (number | null)[]) => {
          dest.fill(null);
          for (const r of data.rows) {
            const i = index.get(lab(r));
            if (i !== undefined) dest[i] = toNum(r[data.groups.length + at]);
          }
        };
        if (at >= 0 && !secondaryData.measures[at].error) {
          replace(secondaryData, values);
          if (hl && secondaryHl) replace(secondaryHl, hl);
        }
      }
      const own = [...(vv.roles.Y ?? []), ...(vv.roles.Y2 ?? [])].find(p => p.label === m.label)?.ref;
      const fixed = (!hasSer || second) && own && pr.byRef.get(own);
      if (fixed) color = colorOf(fixed, () => undefined, palette) ?? color;
      else if (!hasSer && !second && (kind.line !== 'all' || d.measures.length === 1)) color = paintOf(style('dataPoint').fill, palette) ?? color;
      const line = style('lineStyles', name, own);
      const stroke = String(line.lineStyle ?? '').toLowerCase();
      const dash = stroke === 'dashed' ? '6 4' : stroke === 'dotted' ? '2 3' : undefined;
      const strokeWidth = number(line.strokeWidth);
      const marker = line.showMarker ?? withLabels;
      const stepped = line.stepped === true;
      const label = style('labels', name, own);
      const error = style('error', name, own);
      const range = (v.objects?.error ?? []).find((entry: Json) => entry.selector?.metadata === own && entry.properties?.errorRange)?.properties.errorRange
        ?.percentage;
      const pct = number(lit(range?.upperBoundDelta));
      const dp = style('dataPoint', name, own);
      const isLine = kind.line === 'all' || (kind.line === 'second' && second);
      const transparency = number(isLine ? line.strokeTransparency : (dp.fillTransparency ?? dp.transparency));
      refOfSeries.push(own ?? '');
      series.push({
        hl,
        colors,
        name,
        values,
        color,
        marker,
        stepped,
        dash,
        strokeWidth,
        line: isLine,
        markerShape: line.markerShape,
        markerSize: number(line.markerSize) ?? (fluent ? 5 : 4),
        join: line.strokeLineJoin,
        smooth: fluent && !stepped && !line.segmentGradient,
        shade: line.areaShow || line.shadeArea,
        segmentGradient: line.segmentGradient,
        border: dp.borderShow ? (paintOf(dp.borderColor, palette) ?? '#616161') : undefined,
        opacity: transparency != null ? Math.max(0, 1 - transparency / 100) : undefined,
        labelStyle: {
          show: label.showSeries ?? label.show,
          position: /^auto$/i.test(label.labelPosition ?? '') ? undefined : label.labelPosition,
          size: points(label.fontSize, fluent ? 9.5 : 9),
          color: paintOf(label.color, palette),
          background: label.enableBackground,
          precision: number(label.labelPrecision),
          units: number(label.labelDisplayUnits),
        },
        error: error.enabled && pct != null ? { percent: pct, shade: error.shadeShow, opacity: 1 - (number(error.shadeTransparency) ?? 70) / 100 } : undefined,
        format: this.fmtOf(d, mi, d.rows.find(pick)),
        second: second && d.measures.some(x => x.role === 'Y'),
      });
    };
    const si = hasCat ? 1 : 0;
    d.measures.forEach((m, mi) => {
      if (m.error) return;
      if (hasSer && !(kind.line === 'second' && m.role === 'Y2')) {
        const c = b.sorter(d.groups[si].ref),
          names = [...new Map(d.rows.map(r => [show(r[si]), r[si]])).values()].sort(c).slice(0, 40);
        // A rule on the legend gives each series one colour, from its first row.
        for (const n of names) {
          legendValues.push(n);
          const rule = pr.byValue.get(String(n)),
            first = rule && d.rows.find(r => compare(r[si], n) === 0);
          add(
            show(n, d.groups[si].format) || '(blank)',
            mi,
            r => compare(r[si], n) === 0,
            (first && colorOf(rule, look(first), palette)) || col[series.length % col.length]
          );
        }
      } else add(m.label, mi, () => true, col[series.length % col.length]);
    });
    const refs = this.refLines(v, series, refOfSeries, palette);
    // A forecast carries the line on past the last category.
    const fc = hasCat && !hasSer ? this.forecastOf(v) : undefined,
      first = series.find(s => s.line);
    if (fc && first && kind.line === 'all') {
      const n = labels.length,
        upto = n - Math.min(fc.ignore, n - 3),
        known = first.values.slice(0, upto).filter((x): x is number => x !== null);
      const f = known.length === upto ? forecast(known, fc.length + n - upto, fc.confidence, fc.season) : undefined;
      if (f) {
        labels = [...labels, ...futureLabels(cats, fc.length, d.groups[0].format)];
        for (const s of series) s.values = [...s.values, ...new Array<number | null>(fc.length).fill(null)];
        const at = (list: number[]) => labels.map((_, i) => (i === upto - 1 ? known.at(-1)! : i >= upto ? (list[i - upto] ?? null) : null));
        refs.push({
          values: at(f.values),
          band: { lo: at(f.lo), hi: at(f.hi) },
          color: paintOf(style('forecast', first.name, refOfSeries[0]).lineColor, palette) ?? first.color,
          label: this.s.forecast,
        });
      }
    }
    const legend = style('legend'),
      valueAxis = style('valueAxis'),
      dataLabels = style('labels'),
      totals = style('totals');
    const axisTitle = (props: Json, fallback: string) => {
      const custom = props.titleText;
      if ((props.showAxisTitle ?? !!custom) !== true) return;
      const text = typeof custom === 'string' && custom.trim() ? custom : fallback;
      return text
        ? { text, size: points(props.titleFontSize, 9), color: paintOf(props.titleColor, palette) ?? '#252423', bold: /bold/i.test(props.titleFontFamily ?? '') }
        : undefined;
    };
    const readAxis = (props: Json) => ({
      bold: props.bold === true || /bold/i.test(props.fontFamily ?? ''),
      italic: props.italic === true,
      size: Math.min(responsive ? 12 : 28, points(props.fontSize, fluent ? 10.5 : classic ? 8 : 9)),
      color: paintOf(props.labelColor, palette) ?? (fluent ? '#616161' : undefined),
      units: number(props.labelDisplayUnits),
      precision: number(props.labelPrecision),
      grid: props.gridlineShow,
      gridColor: paintOf(props.gridlineColor, palette) ?? (fluent ? '#F0F0F0' : undefined),
      gridStyle: props.gridlineStyle ?? (fluent ? 'solid' : undefined),
      gridWidth: number(props.gridlineThickness),
      invert: props.invertAxis,
      start: bound(props.start),
      end: bound(props.end),
    });
    const sec: Json = {};
    for (const [key, value] of Object.entries(valueAxis)) if (/^sec[A-Z]/.test(key)) sec[key[3].toLowerCase() + key.slice(4)] = value;
    const gradient =
      !hasSer && !kind.line && legend.show !== false && (legend.showGradientLegend ?? (fluent && /barChart|columnChart/i.test(v.type)))
        ? gradientOf(pr.rule, look(d.rows[0]), palette)
        : undefined;
    const gradientInput = gradient && inputsOf(pr.rule)[0];
    const gradientFormat = gradientInput && !gradientInput.ref ? b.formatOf(gradientInput.field) : undefined;
    const c: ChartData = { labels, series, w, h: ht, legend: legend.show !== false && (hasSer || d.measures.length > 1) };
    const title = legend.titleText ?? v.roles.Series?.[0]?.label;
    const o: BarOptions = {
      horizontal: kind.horizontal,
      stack: kind.stack,
      area: kind.area,
      ribbon: v.type === 'ribbonChart',
      labels: dataLabels.show ?? withLabels,
      refs,
      fluent,
      categoryTiers: tiers,
      logarithmic: valueAxis.logAxisScale === true,
      hideValues: valueAxis.show === false || (withLabels && valueAxis.show !== true),
      hideCategory: categoryAxis.show === false || !hasCat,
      language: this.o.language,
      categoryAxis: readAxis(categoryAxis),
      valueAxis: readAxis(valueAxis),
      secondaryAxis: readAxis(sec),
      categoryTitle: axisTitle(categoryAxis, vv.roles[cat]?.[0]?.label ?? ''),
      valueTitle: axisTitle(
        valueAxis,
        d.measures
          .filter(m => m.role === 'Y')
          .map(m => m.label)
          .join(', ')
      ),
      secondaryTitle: axisTitle(
        sec,
        d.measures
          .filter(m => m.role === 'Y2')
          .map(m => m.label)
          .join(', ')
      ),
      separate: typeof sec.show === 'boolean' ? sec.show : kind.line === 'all' && v.roles.Y2?.length ? true : fluent && !(panel && !withLabels) ? false : undefined,
      preferredWidth: number(categoryAxis.preferredCategoryWidth) ?? (fluent ? 22 : 20),
      initialEnd: categoryAxis.initialScrollPosition === 'end',
      padding: (number(categoryAxis.innerPadding) ?? (fluent ? (v.type === 'ribbonChart' ? 60 : 50) : 20)) / 100,
      maxMargin: (number(categoryAxis.maxMarginFactor) ?? (fluent ? 40 : kind.horizontal ? 25 : 30)) / 100,
      legendStyle: {
        size: Math.min(responsive ? 12 : 28, points(legend.fontSize, fluent ? 10.5 : classic ? 8 : 9)),
        position: legend.position ?? (fluent ? 'Bottom' : 'Top'),
        color: paintOf(legend.labelColor, palette),
        title: legend.showTitle === false || !title || (fluent && !legend.showTitle) ? undefined : title,
        lineIcons: legend.legendMarkerRendering === 'lineAndMarker',
      },
      gradient: gradient && {
        stops: gradient,
        format: fluent ? undefined : (gradientFormat ?? series[0]?.format),
        below: legend.position === 'Bottom' || (fluent && !legend.position),
      },
      precision: number(dataLabels.labelPrecision),
      displayUnits: number(dataLabels.labelDisplayUnits),
      totalLabels: totals.show === true,
      totalStyle: { units: number(totals.labelDisplayUnits), precision: number(totals.labelPrecision) },
    };
    const scalarCandidate = hasCat && !kind.horizontal && categoryAxis.axisType !== 'Categorical' && cats.length > 1;
    let calendar: number[] | undefined;
    if (scalarCandidate && parents.length && (kind.line === 'all' || kind.area || categoryAxis.axisType === 'Scalar') &&
        active.every(p => p.field.kind === 'level' && p.field.column)) {
      const groups = [...d.groups.slice(1, parents.length + 1), d.groups[0]];
      if (groups.every(g => g.ref.table === groups[0].ref.table)) {
        const order = groups.map(g => b.orderKey(g.ref));
        const dates = cats.map((x, i) => [...parentValues[i], x].map((part, j) => {
          const key = order[j]?.(part) ?? part;
          return typeof key === 'number' ? key : null;
        }));
        calendar = calendarAxis(groups.map(g => g.ref.column), dates, labels.length - cats.length);
        if (calendar) {
          o.categoryTiers = undefined;
          o.categoryTitle = axisTitle(categoryAxis, parents[0].label);
          c.labels = calendar.map(value => show(new DateTime(value), 'Short Date'));
        }
      }
    }
    if (calendar || (scalarCandidate && !parents.length && cats.every(x => x instanceof DateTime || typeof x === 'number') &&
      (cats[0] instanceof DateTime || kind.line === 'all' || kind.area || /columnchart$/i.test(v.type) || categoryAxis.axisType === 'Scalar'))) {
      const values = calendar ?? cats.map(x => toNum(x)!);
      const gap = values.at(-1)! - values.at(-2)!;
      while (values.length < labels.length) values.push(values.at(-1)! + gap);
      o.scalar = { values, date: !!calendar || cats[0] instanceof DateTime, calendar: !!calendar };
      o.referenceDates = (v.objects?.xAxisReferenceLine ?? []).flatMap((entry: Json) => {
        const p = entry.properties ?? {},
          raw = lit(p.value),
          value = raw instanceof Date ? raw.getTime() / 86400000 + 25569 : bound(raw);
        if (value == null || lit(p.show) === false) return [];
        return [
          {
            value,
            color: paintOf(p.lineColor, palette) ?? '#605E5C',
            labelColor: paintOf(p.dataLabelColor, palette),
            label: lit(p.dataLabelShow) === true ? String(lit(p.displayName) ?? '') : undefined,
            right: lit(p.dataLabelHorizontalPosition) === 'right',
            after: lit(p.shadeRegion) === 'after',
            shade: lit(p.shadeShow) === true ? paintOf(p.shadeColor, palette) : undefined,
            opacity: 1 - (number(lit(p.transparency)) ?? 0) / 100,
            shadeOpacity: 1 - (number(lit(p.shadeTransparency)) ?? 80) / 100,
          },
        ];
      });
    }
    // An expanded hierarchy can use the same parent as the legend. Keep a
    // separate band for each (parent, child), rather than stacking all parents.
    const grouped =
      hasCat &&
      hasSer &&
      dr.level > 0 &&
      !dr.into.length &&
      !this.drill.has(v.id) &&
      active.length > 1 &&
      active[0].ref === v.roles.Series[0]?.ref &&
      d.measures.length === 1 &&
      series.length === legendValues.length &&
      !kind.horizontal &&
      !kind.area &&
      !series.some(s => s.line);
    if (grouped) {
      const bands = series.flatMap((s, group) => cats.flatMap((_, child) => (s.values[child] == null ? [] : [{ group, child }])));
      o.scalar = undefined;
      c.labels = bands.map(band => labels[band.child]);
      o.categoryGroups = bands.map(band => series[band.group].name);
      c.series = series.map((s, group) => ({
        ...s,
        values: bands.map(band => (group === band.group ? s.values[band.child] : null)),
        hl: s.hl && bands.map(band => (group === band.group ? s.hl![band.child] : null)),
      }));
      const keys = [pickKey(d.groups[0].ref), pickKey(d.groups[1].ref)];
      o.onPick = i => {
        const band = bands[i];
        const values = [cats[band.child], legendValues[band.group]];
        const clear = keys.every((key, j) => this.picks.get(key)?.length === 1 && compare(this.picks.get(key)![0], values[j]) === 0);
        keys.forEach((key, j) => {
          if (clear) {
            this.picks.delete(key);
            this.pickFrom.delete(key);
          } else {
            this.picks.set(key, [values[j]]);
            this.pickFrom.set(key, v.id);
          }
        });
        redraw();
      };
    } else if (hasCat) {
      const key = pickKey(d.groups[0].ref),
        now = this.picks.get(key);
      if (now) o.picked = new Set(cats.map((x, i) => (now.some(n => compare(n, x) === 0) ? i : -1)).filter(i => i >= 0));
      o.onPick = i => {
        if (i >= cats.length) return;
        const chosen = [cats[i], ...(parentValues[i] ?? [])];
        const keys = chosen.map((_, j) => pickKey(d.groups[j].ref));
        const clear = keys.every((k, j) => this.picks.get(k)?.length === 1 && compare(this.picks.get(k)![0], chosen[j]) === 0);
        keys.forEach((k, j) => {
          if (clear) {
            this.picks.delete(k);
            this.pickFrom.delete(k);
          } else {
            this.picks.set(k, [chosen[j]]);
            this.pickFrom.set(k, v.id);
          }
        });
        redraw();
      };
    }
    if (panel) {
      panel(c, o);
      return { missed: d.missed, cut: d.truncated };
    }
    const chart = axisChart(c, o);
    if (hasCat && !grouped && d.groups[0]) {
      box.dataset.dimension = this.dimension(d.groups[0].ref);
      chartChoices.set(box, { ref: d.groups[0].ref, values: cats });
    }
    if (this.drillOn && hasCat) {
      const go = this.drillOn;
      chart.addEventListener('dblclick', e => {
        const g = (e.target as Element).closest('g.pv-click') as SVGGElement | null;
        const i = g ? Number(g.dataset.i) : NaN;
        if (Number.isFinite(i)) go(cats[i]);
      });
    }
    box.append(chart);
    return { missed: Math.max(d.missed, secondaryData?.missed ?? 0), cut: d.truncated || !!secondaryData?.truncated };
  }

  private slicer(v: Visual, box: HTMLElement, ctx: Ctx, redraw: () => void, page: Page) {
    const b = this.binding!, p = (v.roles.Values ?? Object.values(v.roles)[0])?.[0], ref = p && b.columnOf(p.field), col = ref && b.col(ref);
    if (!ref || !col) { box.dataset.unsupported = v.type; box.append(h('p', { class: 'pv-small' }, this.s.notShown)); return { missed: 0, cut: false }; }
    const key = pickKey(ref), res = b.query([ref], [], ctx, { max: 5000 }), fmt = col.format, c = b.sorter(ref), all = res.rows.map(r => r[0]);
    all.sort(c);
    let now = this.picks.get(key);
    if (!now && !this.hasPick(v, page)) now = this.savedChoice(v, ref, all);
    const set = (list: Value[] | undefined) => {
      this.setSlicer(v, page, key, list && (res.truncated || list.length < all.length) ? list : undefined);
      redraw();
    };
    const config=visualStyle(v,'data'), items=visualStyle(v,'items'), selection=visualStyle(v,'selection');
    const headerStyle=visualStyle(v,'header');
    const has = (x: Value) => !!now?.some(n => compare(n,x) === 0);
    const title=lit(headerStyle.text);
    const name=typeof title==='string'?title:(v.roles.Values??[p]).map(p=>p.label).join(', ');
    const label=(x:Value)=>slicerValue(x,fmt,this.o.language);
    const ru=this.o.language==='ru';
    const fluent=/^fluent/i.test(this.file.report?.baseTheme??'');
    const advanced=v.type==='advancedSlicerVisual';
    const wrap = h('div', { class: 'pv-slicer', role: 'group', 'aria-label': name });
    // A preset or user selection is a hard boundary. A numeric what-if
    // slider is handled separately by its displayed parameter values.
    if (this.o.enableGo) {
      const permitted = now ? all.filter(has) : all;
      slicerChoices.set(box,{ref,values:permitted,labels:permitted.map(label),active:!!now});
    }
    const mode = lit(config.dropdownMode)===true?'Dropdown':String(lit(config.mode)??'');
    const numeric = col.type==='int'||col.type==='double'||col.type==='decimal';
    const parameter=numeric && !mode && config.numericStart && !config.numericEnd;
    const header = lit(headerStyle.show)!==false && !advanced && v.type!=='listSlicer';
    const head = h('div',{class:'pv-title pv-slicehead'},header?h('span',{},name):null);
    styleSlicer(v,wrap,head,this.colors(),fluent);
    const dropdown = mode==='Dropdown';
    if(now&&!dropdown&&!parameter&&!lit(selection.strictSingleSelect)) head.append(h('button',{
      type:'button',class:'pv-link pv-slicer-clear','aria-label':this.s.clear,title:this.s.clear,onclick:()=>set(undefined)
    },'×'));
    if(head.textContent)wrap.append(head);
    const horizontal = String(lit(visualStyle(v,'general').orientation)??'0')==='1'||advanced;
    if (/^Relative/.test(mode)) {
      const f=slicerFilter(v,this.mark?.slicers.get(v.id)), bounds=f&&b.bounds(f);
      const values=all.filter(x=>x instanceof DateTime);
      const explicit=this.hasPick(v,page);
      const status=h('div',{class:'pv-period-status'});
      const first=values[0],last=values.at(-1);
      if(first&&last && mode==='RelativeDatePicker') {
        const a=!explicit&&bounds&&compare(bounds[0],first)>0?bounds[0]:now?.[0]??first;
        const z=!explicit&&bounds&&compare(bounds[1],last)<0?bounds[1]:now?.at(-1)??last;
        const day=(x:Value)=>periodLabel(x,col.format,this.o.language);
        const summary=h('span',{class:'pv-period-label'},day(a)+' – '+day(z));
        const phrase=explicit?this.s.all:describePeriod(f?.where,ru);
        const edit=h('button',{class:'pv-period-open',type:'button','aria-expanded':'false'},summary,
          !explicit&&phrase?h('span',{class:'pv-period-caption'},phrase):null);
        const ui=rangeControl(values,now?.length?now:values,'Between',true,name,this.s.from,this.s.to,day,set,true);
        ui.classList.add('pv-period-edit');
        edit.onclick=()=>{
          const open=wrap.classList.toggle('pv-period-opened');
          edit.setAttribute('aria-expanded',String(open));
        };
        status.append(edit,ui);
      }else if(first&&last) {
        const options=[{days:0,label:this.s.all},{days:7,label:ru?'Последние 7 дней':'Last 7 days'},
          {days:30,label:ru?'Последние 30 дней':'Last 30 days'},{days:90,label:ru?'Последние 90 дней':'Last 90 days'},
          {days:365,label:ru?'Последний год':'Last year'}];
        const select=h('select',{class:'pv-select','aria-label':name},...options.map(({days,label})=>h('option',{value:days},label)));
        if(now?.length)select.append(h('option',{selected:true,disabled:true,value:-1},periodLabel(now[0],fmt,this.o.language)+' – '+periodLabel(now.at(-1)!,fmt,this.o.language)));
        select.onchange=()=>{
          const days=Number(select.value);
          // Anchor the relative range to the latest imported date in this offline model.
          set(days?values.filter(x=>x.v>last.v-days):undefined);
        };
        status.append(select,h('small',{},now?.length?describePeriod(f?.where,ru)??'':ru?'Нет применённых фильтров':'No filters applied'));
      }else status.append(h('span',{},describePeriod(f?.where,ru)??this.s.all));
      wrap.append(status);box.append(wrap);
      return {missed:0,cut:res.truncated};
    }
    if (['Between','Before','After'].includes(mode) || (!mode && (col.type === 'dateTime' || (numeric && v.objects?.data?.[0]?.properties?.numericStart)))) {
      // A range: two boxes, from and to.
      const values = all.filter(x => x !== null), date = col.type === 'dateTime';
      if (!values.length) { box.append(wrap); return { missed: 0, cut: false }; }
      const chosen = now?.filter(x=>x!==null)??values;
      const preset=lit(config.numericStart);
      const lo = parameter ? (now?.[0]??values.find(x=>x===preset)??values[0]) : chosen[0]??values[0];
      const iso = (x: Value) => (x instanceof DateTime ? String(x).slice(0, 10) : String(x));
      if (this.o.enableGo) slicerChoices.set(box,{ref,values:chosen,labels:chosen.map(iso),active:!!now});
      // One value chosen, as in a what-if slider: one box.
      if (parameter && !date) {
        const one = h('input', { type: 'number', class: 'pv-range', value: iso(lo), min: iso(values[0]), max: iso(values.at(-1)!), 'aria-label': name, onchange: () => {
          const n = Number(one.value), best = values.reduce((a, x) => (Math.abs(Number(x) - n) < Math.abs(Number(a) - n) ? x : a), values[0]);
          set([best]);
        } });
        const slider = visualStyle(v,'slider');
        if (lit(slider.show)!==false && values.length > 1) {
          // Only vary an unmodified disconnected what-if parameter with
          // printed ticks. An explicit user choice remains locked.
          if (this.o.enableGo && !this.picks.has(key) && !this.mark && values.length<=16 &&
              !this.file.model?.relationships.some(r=>r.fromTable===ref.table || r.toTable===ref.table)) {
            slicerChoices.set(box,{ref,values,labels:values.map(iso),active:false,initial:values.indexOf(lo),parameter:v});
          }
          const track = h('input',{type:'range',min:0,max:values.length-1,step:1,value:values.indexOf(lo),'aria-label':name,'aria-valuetext':label(lo)});
          if (!header) head.remove();
          wrap.classList.add('pv-slider-control');
          track.style.width = '100%';
          track.classList.add('pv-parameter');
          track.oninput = () => {
            const item = values[Number(track.value)];
            one.value = iso(item);
            track.setAttribute('aria-valuetext',label(item));
          };
          track.onchange = () => set([values[Number(track.value)]]);
          wrap.append(h('div',{class:'pv-rangebox'},one),track);
        } else wrap.append(h('div',{class:'pv-rangebox'},one));
      } else wrap.append(rangeControl(values,chosen,mode,date,name,this.s.from,this.s.to,label,set,lit(visualStyle(v,'slider').show)!==false));
      box.append(wrap);
      return { missed: 0, cut: res.truncated };
    }
    if (mode === 'Dropdown') {
      const sel = h('select', { class: 'pv-select', 'aria-label': name });
      wrap.classList.add('pv-dropdown');
      sel.style.backgroundColor = paintOf(items.background,this.colors()) ?? '';
      sel.style.color = paintOf(items.fontColor,this.colors()) ?? '';
      sel.append(h('option', { value: -1 }, v.type==='listSlicer'?(ru?'Выбрать ':'Select ')+name:this.s.all));
      const single = now?.length === 1 ? all.findIndex(x => compare(now[0], x) === 0) : -1;
      all.slice(0, 2000).forEach((x, k) => sel.append(h('option', { value: k, selected: k === single }, label(x))));
      if (single >= 2000) sel.append(h('option', { value: single, selected: true }, label(all[single])));
      if (now && now.length > 1) sel.append(h('option', { value: -2, selected: true, disabled: true }, ru ? `Выбрано · ${now.length}` : `${now.length}`));
      const prior = sel.value;
      const multi = all.length > 1 && !lit(selection.strictSingleSelect) && !lit(selection.singleSelect)
        ? multipleChoices(name, () => ({ items: all.map(label), initial: all.flatMap((value, i) => has(value) ? [i] : []) }), this.o.language,
          ids => set(ids.length ? ids.map(i => all[i]) : undefined))
        : undefined;
      if (multi) sel.insertBefore(multi.option, sel.options[1]);
      sel.onchange = () => {
        if (sel.value === 'multi' && multi) {
          sel.value = prior;
          multi.open(sel);
          return;
        }
        const k = Number(sel.value);
        set(k < 0 ? undefined : [all[k]]);
      };
      wrap.append(sel);
      box.append(wrap);
      styleSlicerBody(v,wrap,this.colors(),fluent);
      return { missed: 0, cut: res.truncated };
    }
    const toggle = (x: Value, on: boolean) => {
      if (lit(selection.strictSingleSelect) || lit(selection.singleSelect)) {
        if (on || !lit(selection.strictSingleSelect)) set(on?[x]:undefined);
        return;
      }
      const cur = now ?? [];
      const next = on ? [...cur, x] : cur.filter(n => compare(n, x) !== 0);
      set(next.length ? next : undefined);
    };
    if (horizontal) {
      const row=h('div',{class:'pv-tiles'+(advanced?' pv-button-slicer':'')});
      if(lit(selection.selectAllCheckboxEnabled)===true)row.append(h('button',{
        type:'button',class:'pv-tile pv-all-tile','aria-pressed':String(!now),onclick:()=>set(undefined)
      },h('span',{},ru?'Выбрать все':'Select all')));
      const pictures=(v.objects?.image??[]).filter((x:Json)=>x.properties?.image?.expr);
      const extra=pictures.flatMap((entry:Json,i:number)=>{
        const expression=b.expressionOf(fieldOf(entry.properties.image.expr));
        return expression?[{key:'icon'+i,expression}]:[];
      });
      const tiles=advanced && (v.roles.Label?.length||extra.length)?b.data(v,['Values'],['Label'],ctx,[],{max:200,extra}):undefined;
      const tileRows=new Map(tiles?.rows.map(r=>[show(r[0]),r]));
      for (const x of all.slice(0,200)) {
        const selected=has(x);
        const el=h('button',{type:'button',class:'pv-tile','aria-pressed':String(selected),onclick:()=>toggle(x,!selected)});
        const item=tileRows.get(show(x));
        if (tiles && item) {
          const pos=Math.max(0,pictures.findIndex((entry:Json)=>entry.selector?.id===(selected?'selection:selected':'default')));
          const icon=item[tiles.extra['icon'+pos]];
          if(typeof icon==='string'&&/^data:image\/(?:svg\+xml|jpeg|png|webp)[;,]/i.test(icon)){
            el.append(h('img',{src:icon.replace(/^data:image\/svg\+xml;utf8,/i,'data:image/svg+xml,'),alt:''}));
          }
        }
        el.append(h('span',{},label(x)));
        if(item && tiles?.measures.length)el.append(h('small',{},slicerValue(item[1],tiles.measures[0].format,this.o.language)));
        row.append(el);
      }
      wrap.append(row);
    } else {
      const list=h('div',{class:'pv-sliceitems'});
      if(lit(selection.selectAllCheckboxEnabled)===true)list.append(h('label',{class:'pv-all-opt'},
        h('input',{type:'checkbox',checked:!now,onchange:()=>set(undefined)}),ru?'Выбрать все':'Select all'));
      const child=v.roles.Values?.[1], nested=child && b.columnOf(child.field);
      const selected=this.slicers.get(this.slicerId(v,page,key))?.child;
      const members=nested?b.query([ref,nested],[],ctx,{max:5000}).rows:[];
      for(const x of all.slice(0,500)){
        const text=label(x);
        const item=h('label',{class:'pv-opt'},h('input',{type:'checkbox',checked:has(x),onchange:(e:Event)=>toggle(x,(e.target as HTMLInputElement).checked)}),
          h('span',{title:text},text));
        if (!nested || x===null) {list.append(item);continue;}
        const children=members.filter(r=>compare(x,r[0])===0).map(r=>r[1]).sort(b.sorter(nested));
        if (!children.length) {list.append(item);continue;}
        const branch=h('div',{class:'pv-slice-branch'});
        const open=has(x)&&!!selected;
        const sub=h('div',{class:'pv-slice-children',hidden:!open});
        const expander=h('button',{type:'button','aria-label':text+' · '+child.label,'aria-expanded':String(open)},open?'⌄':'›');
        expander.onclick=()=>{sub.hidden=!sub.hidden;expander.textContent=sub.hidden?'›':'⌄';expander.setAttribute('aria-expanded',String(!sub.hidden));};
        branch.append(expander,item);list.append(branch,sub);
        const childKey=pickKey(nested);
        const current=has(x)&&selected?.key===childKey?selected.values:undefined;
        for(const value of children){
          const check=h('input',{type:'checkbox',checked:has(x)&&!!current&&current.some(m=>compare(value,m)===0)});
          check.onchange=()=>{
            const active=current??[];
            const next=check.checked?[...active,value]:active.filter(m=>compare(value,m)!==0);
            // A nested selection is scoped to this parent. Choosing the
            // parent or clearing it removes the child constraint as well.
            this.setSlicer(v,page,key,next.length?[x]:undefined);
            if(next.length&&next.length<children.length){
              this.slicers.get(this.slicerId(v,page,key))!.child={key:childKey,values:next};
              this.picks.set(childKey,next);
            }
            redraw();
          };
          sub.append(h('label',{class:'pv-opt'},check,h('span',{},slicerValue(value,b.col(nested)?.format,this.o.language))));
        }
      }
      wrap.append(list);
    }
    box.append(wrap);
    styleSlicerBody(v,wrap,this.colors(),fluent);
    return { missed: 0, cut: false };
  }

  /** A search box: the page keeps the values that contain the text typed. */
  private textSlicer(v: Visual, box: HTMLElement, ctx: Ctx, redraw: () => void, page: Page) {
    const b = this.binding!, p = (v.roles.Values ?? Object.values(v.roles)[0])?.[0], ref = p && b.columnOf(p.field);
    if (!p) {
      // An unbound input has no filter target. Keep its text local.
      const input = h('input', { type:'text', class:'pv-select', placeholder:this.o.language==='ru'?'Ввести значение':'Enter a value', 'aria-label':v.title || this.s.search });
      box.append(input);
      return { missed:0, cut:false };
    }
    if (!ref || !b.col(ref)) { box.append(h('p', { class: 'pv-small' }, this.s.notShown)); return { missed: 0, cut: false }; }
    const key = pickKey(ref), typed = this.typed.get(key) ?? '';
    const isNumber = ['double','int','decimal'].includes(b.col(ref)!.type), ru = this.o.language==='ru';
    const input = h('input', { type: 'search', class: 'pv-select', value: typed, placeholder: (ru?'ВВОД ':'Enter ')+p.label, 'aria-label': v.title ?? p.label }) as HTMLInputElement;
    if (this.o.enableGo) goSearch.set(box,()=>{
      // Never export the dictionary behind a free-text search field.
      const values = this.picks.get(key);
      const visibleValues:Value[] = [];
      for(const el of box.closest('.pv-canvas')?.querySelectorAll('.pv-inner') ?? []) {
        const choices = chartChoices.get(el);
        if (choices && pickKey(choices.ref) === key && !el.hasAttribute('data-mixed')) {
          for (const x of choices.values) if (!visibleValues.includes(x) && (!values || values.some(y=>compare(x,y)===0))) visibleValues.push(x);
        }
      }
      if (visibleValues.length && visibleValues.length<=256) slicerChoices.set(box,{ref,values:visibleValues,labels:visibleValues.map(x=>show(x)),active:!!values});
    });
    const apply = async () => {
      const t = input.value.trim().toLowerCase();
      if (!t) this.setSlicer(v, page, key);
      else {
        try {
          const all = (await this.away(() => b.query([ref], [], ctx, { max: 20000 }))).rows.map(r => r[0]);
          if (!this.alive || !input.isConnected || input.value.trim().toLowerCase() !== t) return;
          const predicate=isNumber?numberTest(t):undefined;
          if(isNumber&&!predicate){
            input.setCustomValidity(ru?'Введите число, диапазон или сравнение':'Enter a number, range or comparison');
            input.reportValidity();return;
          }
          this.setSlicer(v, page, key, all.filter(x => predicate?typeof x==='number'&&predicate(x):show(x).toLowerCase().includes(t)), input.value);
        } catch (e) {
          if (this.alive && input.isConnected) box.append(h('p', { class: 'pv-warn', role: 'alert' }, fill(this.s.formulaFailed, { why: (e as Error).message })));
          return;
        }
      }
      redraw();
    };
    input.addEventListener('keydown', e => { if (e.key === 'Enter') apply(); });
    input.addEventListener('search', apply);
    input.addEventListener('input',()=>input.setCustomValidity(''));
    box.append(h('div',{class:'pv-slicer pv-searchbox'},input,
      h('button',{type:'button','aria-label':this.s.search,onclick:()=>void apply()},'→')));
    return { missed: 0, cut: false };
  }

  /** What a slicer had chosen when the file was saved. Its condition may test another column of the table. */
  private savedChoice(v: Visual, ref: ColumnRef, all: Value[]): Value[] | undefined {
    const f = slicerFilter(v, this.mark?.slicers.get(v.id)), b = this.binding!;
    if (!f) return undefined;
    try {
      const { ctx, missed } = b.context([f], new Map());
      if (missed) return undefined;
      const on = new Set(b.query([ref], [], ctx, { max: 20000, keepEmpty: true }).rows.map(r => show(r[0])));
      const chosen = all.filter(x => on.has(show(x)));
      return chosen.length < all.length ? chosen : undefined;
    } catch (e) { passOn(e); return undefined; }
  }

  /** Rules on a table's columns (colours, data bars, icons), by the column's query name, and what they need worked out. */
  private cellRules(v: Visual): CellRules {
    const b = this.binding!, by = new Map<string, Json>();
    for (const k of ['values', 'columnFormatting']) for (const o of v.objects?.[k] ?? []) {
      const ref = o.selector?.metadata, p = o.properties ?? {};
      if (!ref) continue;
      const cur = by.get(ref) ?? {};
      for (const n of ['backColor', 'fontColor', 'icon', 'dataBars', 'webURL']) {
        if (k === 'columnFormatting' && lit(p.styleValues) === false && (n==='fontColor'||n==='backColor')) continue;
        if (p[n] !== undefined) cur[n] = gradientTheme(p[n],this.file.report);
      }
      if (Object.keys(cur).length) by.set(ref, cur);
    }
    const inputs = inputsOf([...by.values()]);
    return { by, extra: inputs.filter(i => !i.ref).flatMap(i => { const expression = b.ruleExpression(i.field); return expression ? [{ key: i.key, expression }] : []; }) };
  }

  /** Rule lookups on rows: the value an input has on a row, with its lowest and highest over all rows. */
  private looker(rows: Value[][], at: Record<string, number>, refAt: (ref: string) => number = () => -1, full?: Data['ranges']) {
    const ranges = new Map<number, { min: number; max: number }>();
    const range = (i: number) => {
      let r = full?.[i] ?? ranges.get(i);
      if (!r) { let min = Infinity, max = -Infinity; for (const x of rows) { const n = toNum(x[i]); if (n !== null) { min = Math.min(min, n); max = Math.max(max, n); } } r = min <= max ? { min, max } : { min: 0, max: 0 }; ranges.set(i, r); }
      return r;
    };
    return { range, at: (row: Value[]): Lookup => e => {
      const i = e?.SelectRef ? refAt(e.SelectRef.ExpressionName) : at[keyOf(e)] ?? -1;
      return i >= 0 && i < row.length ? { value: row[i], ...range(i) } : undefined;
    } };
  }

  /** The format of measure `mi` on a row: worked out per row when the model says so. */
  private fmtOf(d: Data, mi: number, row: Value[] | undefined): string | undefined {
    const at = (d as { extra?: Record<string, number> }).extra?.[`fmt:${mi}`], f = at !== undefined ? row?.[at] : undefined;
    return typeof f === 'string' && f ? f : d.measures[mi]?.format;
  }

  /** Constant lines, analytics lines (min, max, average...) and the trend line of a chart. */
  /** The forecast asked for in the analytics pane, if shown. */
  private forecastOf(v: Visual): { length: number; ignore: number; confidence: number; season?: number } | undefined {
    const o = (v.objects?.forecast ?? []).find((x: Json) => lit(x.properties?.show?.expr ?? x.properties?.show) === true);
    if (!o) return undefined;
    const ps: Json[] = o.properties?.transform?.parameters ?? [], get = (name: string) => { const x = ps.find(p => p.Name === name); const n = Number(String(x?.Literal?.Value ?? '').replace(/[DLM]$/, '')); return x && Number.isFinite(n) ? n : undefined; };
    const length = Math.min(500, get('ForecastLength') ?? 10);
    return length > 0 ? { length, ignore: Math.max(0, get('IgnoreLast') ?? 0), confidence: get('ConfidenceLevel') ?? 0.95, season: get('Seasonality') } : undefined;
  }

  private refLines(v: Visual, series: Series[], refs: string[], palette: string[]): RefLine[] {
    const out: RefLine[] = [];
    const showValue = (value: number, s?: Series) => chartNumber(Math.abs(value), s?.format, this.o.language, { units: 1, group: true })(value);
    const add = (n: number, p: Json, s?: Series) => {
      if (!Number.isFinite(n)) return;
      const text = String(lit(p.dataLabelText) ?? 'Value');
      const name = String(lit(p.displayName) ?? '');
      const number = showValue(n, s);
      const label = text === 'Name' ? name : text === 'ValueAndName' && name ? name + ': ' + number : number;
      const style = lit(p.style);
      const custom = String(lit(p.dashArray) ?? '');
      const dash = style === 'solid' ? undefined : style === 'dotted' ? '2 3' : style === 'custom' && /^[\d. ,]+$/.test(custom) ? custom : '5 4';
      out.push({
        value: n,
        color: paintOf(p.lineColor, palette) ?? palette[0] ?? '#666',
        width: Number(lit(p.width)) || 1.5,
        label: lit(p.dataLabelShow) === true ? label : undefined,
        labelColor: paintOf(p.dataLabelColor, palette),
        under: lit(p.dataLabelVerticalPosition) === 'under',
        right: lit(p.dataLabelHorizontalPosition) === 'right',
        pattern: dash,
        second: s?.second,
      });
    };
    for (const o of v.objects?.y1AxisReferenceLine ?? []) {
      const p = o.properties ?? {};
      const n = p.value == null ? 0 : toNum(lit(p.value) as Value);
      if (lit(p.show) === true && n != null) add(n, p, series[0]);
    }
    for (const o of v.objects?.referenceLine ?? []) {
      const p = o.properties ?? {},
        expression = p.value?.expr;
      const agg = expression?.Aggregation,
        pct = expression?.Percentile;
      if (lit(p.show) === false || !(agg || pct)) continue;
      const ref = (agg ?? pct).Expression?.SelectRef?.ExpressionName;
      const i = ref ? refs.indexOf(ref) : 0;
      if (i < 0) continue;
      const s = series[i],
        xs = (s?.values ?? []).filter((x): x is number => x !== null).sort((a, b) => a - b);
      if (!xs.length) continue;
      const sum = xs.reduce((a, b) => a + b, 0),
        mid = xs.length >> 1;
      if (pct) {
        const rank = Number(pct.K) * (xs.length - 1),
          j = Math.floor(rank);
        if (rank >= 0 && rank <= xs.length - 1) add(xs[j] + (rank - j) * ((xs[j + 1] ?? xs[j]) - xs[j]), p, s);
      } else {
        const value = [sum, sum / xs.length, xs.length, xs[0], xs.at(-1)!, xs.length, xs.length % 2 ? xs[mid] : (xs[mid - 1] + xs[mid]) / 2][agg.Function as number];
        if (value !== undefined) add(value, p, s);
      }
    }
    if ((v.objects?.trend ?? []).some((o: Json) => lit(o.properties?.show) === true))
      for (const s of series.slice(0, 3)) {
        // A straight line fitted to the points.
        const pts = s.values.map((y, x) => [x, y] as const).filter((q): q is readonly [number, number] => q[1] !== null);
        if (pts.length < 2) continue;
        const n = pts.length,
          mx = pts.reduce((a, q) => a + q[0], 0) / n,
          my = pts.reduce((a, q) => a + q[1], 0) / n;
        const k = pts.reduce((a, q) => a + (q[0] - mx) * (q[1] - my), 0) / (pts.reduce((a, q) => a + (q[0] - mx) ** 2, 0) || 1);
        out.push({ values: s.values.map((_, x) => my + k * (x - mx)), color: '#252423', label: s.name, second: s.second });
      }
    return out;
  }

  /** Rules on a chart's points: a colour per measure, and a colour per point worked out by a rule. */
  private pointRules(v: Visual, prop = 'dataPoint', name = 'fill') {
    const b = this.binding!, byRef = new Map<string, Json>(), byValue = new Map<string,Json>();
    let rule: Json | undefined;
    for (const o of v.objects?.[prop] ?? []) {
      const c = o.properties?.[name];
      if (!c) continue;
      if (o.selector?.metadata && !o.selector.data) byRef.set(o.selector.metadata, c);
      else if (o.selector?.data) {
        const scope = o.selector.data[0]?.scopeId?.Comparison;
        const named = lit(scope?.Right);
        if (scope?.ComparisonKind === 0 && named !== undefined) byValue.set(String(named), c);
        else rule = c;
      }
    }
    const extra = rule ? inputsOf(rule).filter(i => !i.ref).flatMap(i => { const expression = b.ruleExpression(i.field); return expression ? [{ key: i.key, expression }] : []; }) : [];
    return { byRef, byValue, rule, extra };
  }

  /** A function that dresses one cell by the rules of its column, given the whole row. */
  private painter(rules: CellRules, d: Data, at: Record<string, number>, refAt: (ref: string) => number) {
    if (!rules.by.size) return undefined;
    const { range, at: lookAt } = this.looker(d.rows, at, refAt, d.ranges);
    const palette = this.colors();
    const scales = new Map<number,Effects['scale']>();
    return (td: HTMLElement, ref: string, row: Value[], own: number) => {
      const p = rules.by.get(ref);
      if (!p) return;
      const look = lookAt(row);
      const excel: Effects = {};
      const fill = (p.backColor?.solid?.color?.expr ?? p.backColor?.expr ?? p.backColor)?.FillRule;
      if (fill) {
        // PBIX may evaluate the same measure again as an auxiliary input.
        // Excel can use the displayed column only if it reproduces that input.
        if (!scales.has(own)) {
          const i = fill.Input?.SelectRef ? refAt(fill.Input.SelectRef.ExpressionName) : at[keyOf(fill.Input)];
          const same = i === own || (i >= 0 && d.rows.every(r => r[i] === r[own]));
          const stops = same ? gradientOf(p.backColor,look,palette) : undefined;
          scales.set(own,stops?.map(stop=>({value:stop.value,color:color(stop.color) ?? ''})));
        }
        excel.scale = scales.get(own);
      }
      const shade = (property: Json) => {
        const rule = (property?.solid?.color?.expr ?? property?.expr ?? property)?.FillRule;
        const ramp = rule?.FillRule?.linearGradient2, domain = ramp && look(rule.Input);
        // A constant non-empty domain reaches the upper end of an automatic scale.
        if (domain?.value != null && domain.min===domain.max && !ramp.min?.value && !ramp.max?.value) return colorOf(ramp.max.color,look,palette);
        return colorOf(property,look,palette);
      };
      const back = p.backColor && shade(p.backColor), font = p.fontColor && shade(p.fontColor);
      if (back) td.style.backgroundColor = back;
      if (font) td.style.color = font;
      const bars = p.dataBars, x = toNum(row[own]);
      if (bars && x !== null) {
        const prop = x < 0 ? bars.negativeColor : bars.positiveColor;
        const token = lit(prop?.solid?.color);
        const theme = /^Fluent2/i.test(this.file.report?.baseTheme ?? '') ? token === 'minColor' ? '#fce4d6' : token === 'maxColor' ? '#d4edfc' : undefined : undefined;
        const c = theme ?? colorOf(prop, look, palette) ?? (x < 0 ? '#f8696b' : '#63be7b');
        const axis = colorOf(bars.axisColor, look, palette) ?? '#252423';
        td.style.backgroundImage = dataBar(x, range(own), lit(bars.reverseDirection) === true, c, axis);
        td.style.backgroundSize = 'calc(100% - 10px) calc(100% - 2 * var(--pv-table-padding))';
        td.style.backgroundPosition = 'center';
        td.style.backgroundRepeat = 'no-repeat';
        const hide = lit(bars.hideText?.expr ?? bars.hideText) === true;
        // Standard XLSX data bars have one colour for the whole range.
        const positive = x >= 0 ? c : colorOf(bars.positiveColor, look, palette) ?? '#63be7b';
        excel.bar = { color:color(positive) ?? 'FF63BE7B', hide };
        if (hide) td.textContent = '';
      }
      const link = p.webURL && valueOf(p.webURL.expr ?? p.webURL,look);
      if (typeof link === 'string' && /^https?:\/\//i.test(link) && td.textContent) {
        td.classList.add('pv-url-cell');
        td.tabIndex=0;
        td.setAttribute('role','link');
        td.addEventListener('click',()=>void this.openUrl(link));
        td.addEventListener('keydown',e=>{ if(e.key==='Enter') void this.openUrl(link); });
      }
      const icon = p.icon && valueOf(p.icon.value?.expr ?? p.icon.value, look);
      const ic = iconOf(icon);
      if (ic) excel.icon = ic;
      if (ic || excel.bar || excel.scale) effects.set(td,excel);
      if (ic) {
        const mark = h('span', { class: 'pv-icon', 'aria-hidden': 'true' }, ic.ch);
        mark.style.color = ic.color;
        if (typeof icon === 'string') tableIcon(mark,icon);
        const layout = lit(p.icon.layout?.expr ?? p.icon.layout);
        if (layout === 'IconOnly') td.replaceChildren(mark);
        else if (layout === 'Before') { mark.style.cssFloat='left'; td.prepend(mark); }
        else { mark.style.cssFloat='right'; td.append(mark); }
      }
    };
  }

  private cell(x: Value, f?: string, category?: string) {
    // A picture: a web address the model calls a picture, or one ending like a picture file; fetched once allowed.
    if (typeof x === 'string' && (/^https:\/\/\S+\.(png|jpe?g|gif|webp|svg|bmp)(\?\S*)?$/i.test(x) || (category === 'ImageUrl' && /^https:\/\/\S+$/i.test(x)))) return h('td', {}, this.webImage(x, 'pv-cellimg'));
    if (typeof x === 'string' && /^data:image\/(svg\+xml|png|jpeg|gif|webp)[;,]/i.test(x)) return h('td', {}, h('img', { src: /^data:image\/svg\+xml;utf8,/i.test(x) ? `data:image/svg+xml,${encodeURIComponent(x.slice(x.indexOf(',') + 1))}` : x, alt: '', class: 'pv-cellimg' }));
    return h('td', typeof x === 'number' ? { class: 'pv-num' } : {}, show(x, f));
  }

  /** Fluent tables place sort and filter actions in the visual heading. */
  private tableTools(button: HTMLButtonElement, v:Visual, applied:VisualFilters, change?: (choice?:{ref:string;desc:boolean})=>void) {
    const tools = h('div',{class:'pv-tabletools'},button);
    if (!this.file.report?.dataFilterActions) return tools;
    const ru = this.o.language==='ru', fields = Object.values(v.roles).flat();
    tools.classList.add('pv-fluent-tools');
    if (change && fields.length) {
      const name = (ru ? 'Сортировка' : 'Sort')+' ('+v.sort.length+')';
      const select = h('select',{'aria-label':name,class:'pv-table-order',title:name},
        h('option',{value:'',disabled:true,selected:true},'⇅  '+name),
        h('option',{value:'reset'},ru ? 'Из отчёта' : 'Report default'));
      fields.forEach((field,i)=>{
        select.append(h('option',{value:i+'a'},'↑  '+field.label),h('option',{value:i+'d'},'↓  '+field.label));
      });
      select.addEventListener('change',()=>{
        const field = fields[parseInt(select.value,10)];
        change(field ? { ref:field.ref,desc:select.value.endsWith('d') } : undefined);
      });
      tools.append(select);
    }
    const conditions = applied.filters.filter(x=>x.filter.where.length || x.filter.sub);
    // The badge reports visual-level filters. The details also explain
    // inherited page filters and the current cross-filter selection.
    const count = v.filters.filter(x=>x.where.length || x.sub).length;
    const title = (ru ? 'Фильтр' : 'Filter')+' ('+count+')';
    const filter = h('button',{type:'button',class:'pv-table-filter','aria-haspopup':'dialog'},title);
    filter.addEventListener('click',()=>{
      const dialog = h('dialog',{class:'pv-table-conditions','aria-label':title});
      const close = h('button',{type:'button',class:'pv-btn',onclick:()=>dialog.close()},ru ? 'Закрыть' : 'Close');
      dialog.append(h('strong',{},title));
      if (!conditions.length && !applied.picks.size) dialog.append(h('p',{},ru ? 'Нет активных фильтров' : 'No active filters'));
      for (const c of conditions) dialog.append(h('p',{},c.scope+' · '+filterText(c.filter)));
      for (const [key,values] of applied.picks) dialog.append(h('p',{},key.split('\u0001').at(-1)+' · '+values.map(x=>show(x)).join(', ')));
      dialog.append(close);
      dialog.addEventListener('close',()=>dialog.remove(),{once:true});
      dialog.addEventListener('keydown',e=>e.stopPropagation());
      tools.append(dialog);
      dialog.showModal();
    });
    tools.append(filter);
    return tools;
  }

  private grid(d: Data, order: string[], paint?: (td: HTMLElement, ref: string, row: Value[], own: number) => void, positions?: readonly number[], v?: Visual, total?: Data): HTMLElement {
    const heads = [...d.groups.map((g, i) => ({ label: g.label, i, f: g.format, error: undefined as string | undefined, cat: g.category })), ...d.measures.map((m, i) => ({ label: m.label, i: d.groups.length + i, f: m.format, error: m.error, cat: m.category }))];
    const position = (x:typeof heads[number])=>positions?.[x.i] ?? order.indexOf(x.label);
    heads.sort((x, y) => position(x) - position(y));
    if (!d.rows.length) return h('p', { class: 'pv-small' }, this.s.noRows);
    const style = v && tableStyle(v,this.file.report!,this.colors());
    const fields = v && Object.values(v.roles).flat();
    const columns = heads.map(x=>({label:x.label, field:fields?.[position(x)]}));
    const table = h('table',{class:'pv-table'});
    const head = h('tr', {}, ...heads.map((x,i) => {
      const th = h('th', { scope: 'col', 'data-dimension': d.groups[x.i] ? this.dimension(d.groups[x.i].ref) : undefined, title: x.error ? fill(this.s.formulaFailed, { why: x.error }) : undefined }, x.label + (x.error ? ' !' : ''));
      if (v) sortHeading(th,v,columns[i].field);
      style?.cell(th,columns[i].field?.ref ?? '','header');
      return th;
    }));
    const row = (r:Value[], grand = false) => h('tr', {class:grand?'pv-total':undefined}, ...heads.map((x,j)=>{
      const ref = columns[j].field?.ref ?? '';
      const m = x.i - d.groups.length;
      const a = grand ? total! : d;
      const format = m >= 0 ? this.fmtOf(a,m,r) ?? fallbackTableFormat(columns[j].field,this.binding!) : x.f;
      const val = grand ? m < 0 ? j === 0 ? this.s.total : '' : a.measures[m]?.error ? null : r[m] : r[x.i];
      const td = !grand && x.cat === 'ImageUrl' && (val == null || val === '' || (typeof val === 'string' && /^http:\/\//i.test(val)))
        ? h('td',{},h('span',{class:'pv-image-slot',role:'img','aria-label':this.s.image}))
        : this.cell(val ?? null,format,x.cat);
      if (x.cat === 'ImageUrl') td.classList.add('pv-image-column');
      if (style && typeof val === 'number') td.textContent = tableNumber(val,format,style.props(ref),this.o.language);
      style?.cell(td,ref,grand ? 'total':'value');
      if (!grand) paint?.(td, ref, r, x.i);
      return td;
    }));
    table.append(h('thead',{},head),h('tbody',{},...d.rows.slice(0,500).map(r=>row(r))));
    if (total?.rows.length) table.append(h('tfoot',{},row(total.rows[0],true)));
    style?.apply(table,columns);
    return h('div', { class:'pv-scroll', tabindex:0 }, table);
  }

  private matrix(v: Visual, box: HTMLElement, ctx: Ctx, after: Filter[], applied: VisualFilters, redraw:()=>void, page: Page) {
    if (v.roles.Values) v={...v,roles:{...v.roles,Values:v.roles.Values.map(p=>tableField(p,this.binding!,this.o.language))}};
    const style = tableStyle(v,this.file.report!,this.colors()), layout = tableLayout(v);
    const cells = new WeakMap<HTMLElement,{ value: Value; format?: string }>();
    const matrixCell = (r: Value[] | undefined, i: number, d: Data, role: 'value'|'subtotal'|'columnTotal'|'total' = 'value') => {
      const value = r?.[d.groups.length + i] ?? null;
      const saved = this.fmtOf(d,i,r);
      const format = /^Whole Number$/i.test(saved ?? '') && typeof value==='number' && !Number.isInteger(value)
        ? '#,0.00' : saved ?? fallbackTableFormat(fields[i],b);
      const ref = refs[i];
      const td = this.cell(value,format);
      if (typeof value === 'number') td.textContent = tableNumber(value,format,style.props(ref),this.o.language);
      style.cell(td,ref,role);
      if (role === 'columnTotal') td.classList.add('pv-column-total');
      cells.set(td, { value, format:tableFormat(format,style.props(ref)) });
      return td;
    };
    let pending = 0, invalid = applied.missed > 0;
    const validate = (d: Data & {missed: number}) => { if (d.missed || d.measures.some(m => m.error)) invalid = true; };
    const b = this.binding!, available = (v.roles.Rows ?? []).filter(p => b.columnOf(p.field));
    const active = available.filter(p => p.active);
    const rowFields = !v.expansion?.length && active.length ? active : available;
    const leaf = rowFields.at(-1), leafRef = leaf && b.columnOf(leaf.field);
    const leafColumn = leafRef && b.col(leafRef);
    // A single display caption can have multiple sort keys, e.g. a
    // month abbreviation repeated across distinct calendar years.
    const useSortKey = rowFields.length===1 && !v.roles.Values?.some(p=>p.field.kind==='calc');
    const identity = leafColumn?.rowIdentity ?? (useSortKey ? leafColumn?.sortBy : undefined);
    const grouping = identity && leafRef && !rowFields.some(p => b.columnOf(p.field)?.column === identity)
      ? [{ field:{kind:'column' as const,table:leafRef.table,name:identity}, label:'', ref:'' }] : [];
    const [columnField, nextColumn] = (v.roles.Columns ?? []).filter(p=>b.columnOf(p.field));
    const hasCols = !!columnField;
    const key = (v:Value) => v instanceof DateTime ? 'D'+v.v : JSON.stringify(v);
    const columnBranch = (c:Value) => 'column:'+JSON.stringify([this.pageSeen,v.id,key(c)]);
    const columnOpen = (c:Value) => {
      const id = columnBranch(c);
      return this.expanded.has(id) || (!this.collapsed.has(id) && nextColumn?.active === true);
    };
    const one = (n: number): Visual => ({ ...v, roles: { ...v.roles, Rows: [...rowFields.slice(0,n), ...(n && n===rowFields.length ? grouping : [])], NextRow: rowFields.slice(n,n+1), Columns: columnField ? [columnField] : [] } });
    const rules = this.cellRules(v), vals = v.roles.Values ?? [];
    // Formula results are appended after model measures. Match by their
    // projection, since two fields may have the same caption.
    const fields = [...vals.filter(p=>b.expressionOf(p.field)), ...vals.filter(p=>p.field.kind === 'calc')];
    const refs = fields.map(p=>p.ref);
    const order = vals.map(p=>fields.indexOf(p)).filter(i=>i>=0);
    const sort = v.sort[0];
    const sortMeasure = sort ? fields.findIndex(p=>JSON.stringify(p.field) === JSON.stringify(sort.field)) : -1;
    const colRef = columnField && b.columnOf(columnField.field);
    const calculationColumn = colRef && b.model.calcGroups?.some(group=>group.table === colRef.table && group.column === colRef.column);
    const showColumnTotal = hasCols && rowFields.length > 0 && layout.totalColumn && !calculationColumn;
    const windowCalcs = !hasCols && fields.some(f=>f.field.kind==='calc');
    const load = (n: number, c: Ctx) => {
      const spec = one(n), opts = { max:4000, extra:rules.extra };
      // Windows continue across parent boundaries. Evaluate one complete
      // ordered level, then select a branch for display in addRows.
      const level = n>1 && (windowCalcs || rules.by.size>0);
      let data = b.data(spec, hasCols ? ['Rows','Columns'] : ['Rows'], ['Values'], level ? ctx : c, after, opts);
      if (level && data.truncated) data = b.data(spec,hasCols ? ['Rows','Columns'] : ['Rows'],['Values'],c,after,opts);
      const details = nextColumn && rowFields.length && data.rows.some(r=>columnOpen(r[data.groups.length-1]))
        ? b.data({...spec, roles:{...spec.roles, Columns:[columnField,nextColumn]}},['Rows','Columns'],['Values'],level ? ctx : c,after,opts) : undefined;
      if (details) validate(details);
      // Evaluate the parent measure in its own context, including when the
      // total column is hidden but determines the saved row order.
      if ((!showColumnTotal && !(hasCols && sortMeasure >= 0)) || !data.rows.length) return { ...data, totals: undefined, details };
      const totals = b.data({ ...spec, roles:{ ...spec.roles, Columns:[] } }, ['Rows'], ['Values'], c, after, opts);
      if (showColumnTotal) validate(totals);
      return { ...data, totals, details };
    };
    const top = load(1, ctx), m = top.measures.length, colAt = hasCols ? top.groups.length - 1 : -1;
    validate(top);
    const cols: Value[] = hasCols ? [...new Map(top.rows.map(r => [key(r[colAt]), r[colAt]])).values()].sort(b.sorter(top.groups[colAt].ref)).slice(0, 60) : [null];
    const table = h('table', { class: 'pv-table pv-matrix' }), head = h('thead'), body = h('tbody');
    const stepped = layout.stepped;
    const transposed = layout.onRows && !rowFields.length && m>0;
    const rowLabels = stepped || !rowFields.length ? [rowFields[0]?.label ?? ''] : rowFields.map(f => f.label);
    const span = rowLabels.length;
    let autoOpen = 0;
    // A second column level is queried as a group, never as one request
    // per child. Keep the logical parent totals separate from these cells.
    const level = matrixColumnLayout(top,hasCols ? cols : [],columnOpen,this.s.total,showColumnTotal,
      top.details ? b.sorter(top.details.groups[colAt+1].ref) : undefined);
    const columnLabels = level.slots.map(c=>c.label);
    const rowLabel = typeof layout.rowLabel==='string' ? layout.rowLabel : this.s.total;
    const columnLabel = typeof layout.columnLabel==='string' ? layout.columnLabel : this.s.total;
    if (showColumnTotal) columnLabels.push(columnLabel);
    if (transposed) table.classList.add('pv-values-on-row');
    if (layout.tabular) table.classList.add('pv-tabular');
    const columns: TableColumn[] = rowLabels.map((label,i)=>({ label, field:transposed ? fields[0] : rowFields[i], rowHeader:true }));
    for (let j=0; j<columnLabels.length; j++) {
      if (transposed) columns.push({ label:columnLabels[j] });
      else for (const i of order) columns.push({ label:top.measures[i].label, field:fields[i], member:level.slots[j]?.parent, total:j>=level.slots.length });
    }
    const heading = (c:TableColumn, span=1, error?:string) => {
      const th = h('th', { scope:'col', colspan:span, title:error && fill(this.s.formulaFailed,{why:error}) }, c.label + (error ? ' !' : ''));
      style.cell(th,c.field?.ref ?? '','header');
      if (c.total) {
        style.cell(th,c.field?.ref ?? '', 'columnTotal');
        th.classList.add('pv-column-total');
      }
      if (!hasCols || c.rowHeader) sortHeading(th,v,c.field);
      return th;
    };
    if (hasCols) {
      const axis = m>1 && !transposed ? [{label:top.groups[colAt].label, field:columnField}] : columns.slice(0,span);
      const per = transposed ? 1 : Math.max(m,1);
      const groups = h('tr',{}, ...axis.map(c=>heading(c,axis.length === 1 ? span : 1)));
      for (const group of level.groups) {
        const th = heading({label:group.label},per*group.count);
        if (nextColumn && rowFields.length) {
          const open = columnOpen(group.parent), id = columnBranch(group.parent);
          const toggle = h('button',{type:'button',class:'pv-col-exp','aria-label':group.label,'aria-expanded':String(open),onclick:()=>{
            if (open) { this.expanded.delete(id); this.collapsed.add(id); }
            else { this.collapsed.delete(id); this.expanded.add(id); }
            redraw();
          }},open ? '−' : '+');
          th.prepend(toggle);
        }
        groups.append(th);
      }
      if (showColumnTotal) groups.append(heading({label:columnLabel,total:true},per));
      head.append(groups);
      if (top.details) {
        const detailHead=h('tr',{},heading({label:nextColumn.label},span));
        for (const slot of level.slots) detailHead.append(heading({label:slot.subLabel},per));
        if (showColumnTotal) detailHead.append(heading({label:''},per));
        head.append(detailHead);
      }
    }
    if (transposed && !hasCols) head.append(h('tr',{},...columns.map(c=>heading({...c,label:' '}))));
    if (!transposed && (m > 1 || !hasCols)) head.append(h('tr',{}, ...columns.map((c,i)=>heading(c,1,i<span ? undefined : top.measures[order[(i-span)%m]]?.error))));
    // Child rows of each opened row; closing a row hides its grandchildren too.
    const under = new WeakMap<Element, { kids: Element[]; btn: Element }>();
    const showKids = (tr: Element, on: boolean) => { const u = under.get(tr); if (u) for (const n of u.kids) { (n as HTMLElement).hidden = !on; showKids(n, on && under.get(n)?.btn.getAttribute('aria-expanded') === 'true'); } };
    // Tabular layout shares the parent's label and expander with its first
    // visible child. Keep each branch's own row available for collapsing.
    type Branch = { cell: HTMLTableCellElement; btn: HTMLButtonElement; label: string; first: boolean };
    const branches = new Map<HTMLTableRowElement,Branch>();
    const arrange = () => {
      if (!layout.tabular) return;
      const path: Branch[] = [];
      for (const tr of body.rows) {
        const owner = branches.get(tr);
        if (owner) owner.cell.replaceChildren(owner.btn, owner.label);
        if (tr.hidden || !tr.hasAttribute('data-depth')) continue;
        const depth = Number(tr.dataset.depth);
        path.length = depth;
        const open = !!owner && owner.btn.getAttribute('aria-expanded') === 'true' && !!under.get(tr)?.kids.length;
        tr.classList.toggle('pv-tabular-group',open);
        if (open && owner) {
          owner.first = true;
          path.push(owner);
          continue;
        }
        for (let i=0;i<depth;i++) {
          const p = path[i], cell = tr.cells[i];
          if (!p) continue;
          cell.classList.add('pv-ancestor');
          if (p.first) cell.replaceChildren(p.btn,p.label);
          else cell.textContent = layout.repeat ? p.label : '';
          p.first = false;
        }
      }
    };
    const addRows = (d: typeof top, depth: number, before: Node | null, path: Value[]) => {
      validate(d);
      const gi = depth, kk = d.groups.length, ci = hasCols ? kk - 1 : -1;
      const rows = new Map<string, { id: string; v: Value; cells: Map<string, Value[]> }>();
      const groupKey = (r: Value[]) => grouping.length && depth+1 === rowFields.length ? JSON.stringify([key(r[gi]),key(r[gi+1])]) : key(r[gi]);
      const paint = this.painter(rules, d, d.extra, ref => { const i = refs.indexOf(ref); return i < 0 ? -1 : kk + i; });
      for (const r of d.rows) {
        if (path.some((x,i)=>compare(x,r[i])!==0)) continue;
        const id = groupKey(r);
        let x = rows.get(id);
        if (!x) rows.set(id, (x = { id, v: r[gi], cells: new Map() }));
        x.cells.set(hasCols ? key(r[ci]) : '', r);
      }
      const detailPaint = d.details && this.painter(rules,d.details,d.details.extra,ref=>{
        const i=refs.indexOf(ref);
        return i<0 ? -1 : kk+1+i;
      });
      for (const r of d.details?.rows ?? []) {
        if (path.some((x,i)=>compare(x,r[i])!==0)) continue;
        rows.get(groupKey(r))?.cells.set(matrixChildKey(r[ci],r[ci+1]),r);
      }
      const totals = new Map(d.totals?.rows.map(row => [groupKey(row),row]));
      const list = [...rows.values()];
      const metric = (x: typeof list[number]) => hasCols && d.totals ? totals.get(x.id)?.[d.totals.groups.length+sortMeasure] ?? null : x.cells.get('')?.[kk+sortMeasure] ?? null;
      if (sortMeasure >= 0) {
        const byLabel = b.sorter(d.groups[gi].ref);
        list.sort((x,y)=>compare(metric(x) ?? 0,metric(y) ?? 0)*(sort.desc ? -1 : 1) || byLabel(x.v,y.v));
      }
      else if (d.groups[gi]) {
        const ref = d.groups[gi].ref;
        const sort = v.sort.find(order => { const r = b.columnOf(order.field); return r?.table === ref.table && r.column === ref.column; });
        const compareRows = b.sorter(ref);
        list.sort((x, y) => compareRows(x.v,y.v) * (sort?.desc ? -1 : 1));
      }
      for (const x of list.slice(0, 500)) {
        const th = h('th', { scope: 'row' }), tr = h('tr', { 'data-depth': depth });
        const parent = depth+1 < rowFields.length, field = rowFields[depth];
        const rowSubtotals = layout.rowSubtotal(field);
        if (parent) tr.classList.add('pv-parent');
        if (layout.blankRows && parent && depth === 0 && x !== list[0]) tr.classList.add('pv-blank-before');
        for (let j=0;j<span;j++) {
          const label = j === (stepped ? 0 : depth) ? th : h('th', {scope:'row'},layout.repeat && j < depth ? show(path[j],d.groups[j]?.format) : '');
          style.cell(label, field.ref, parent ? 'subtotal' : 'row');
          tr.append(label);
        }
        if (stepped) th.style.paddingLeft = (5 + depth * layout.indent + (!parent && rowFields.length>1 && layout.buttons ? layout.buttonSpace : 0)) + 'px';
        const caption = show(x.v, d.groups[gi]?.format) || '(blank)';
        if (parent) {
          const branch = JSON.stringify([this.pageSeen, v.id, ...path, x.v]);
          let kids: Element[] | undefined;
          const btn = h('button', { type: 'button', class: 'pv-exp', 'aria-expanded': 'false', onclick: () => {
            const open = btn.getAttribute('aria-expanded') !== 'true';
            btn.setAttribute('aria-expanded', String(open));
            if (open) { this.expanded.add(branch); this.collapsed.delete(branch); }
            else { this.expanded.delete(branch); this.collapsed.add(branch); }
            tr.classList.toggle('pv-parent-open',open && ((!rowSubtotals && layout.buttons) || !stepped));
            btn.textContent = open ? '−' : '+';
            if (!kids) {
              const at = tr.nextSibling, c = [...path, x.v].reduce<Ctx>((cc, val, i) => b.engine.context([{ ...b.columnOf(rowFields[i].field)!, values: [val] }], cc), ctx);
              kids = [];
              // The rows come from the worker: note them once in, shown or not as the button says by then.
              const took = () => { for (let n = tr.nextElementSibling; n && n !== at; n = n.nextElementSibling) kids!.push(n); under.set(tr, { kids: kids!, btn }); showKids(tr, btn.getAttribute('aria-expanded') === 'true'); };
              pending++;
              table.setAttribute('aria-busy','true');
              void this.away(() => load(depth + 2, c)).then(d => {
                if (tr.isConnected) { addRows(d, depth + 1, at, [...path, x.v]); took(); }
              }).catch(e => {
                invalid = true;
                if (tr.isConnected) body.insertBefore(h('tr', {}, h('td', { class: 'pv-warn' }, fill(this.s.formulaFailed, { why: (e as Error).message }))), at);
              }).finally(() => { if (--pending === 0) { arrange(); alignTableTools(table); table.removeAttribute('aria-busy'); } });
              return;
            }
            showKids(tr, open);
            arrange();
          } }, '+');
          if (layout.tabular) branches.set(tr,{cell:th,btn,label:caption,first:true});
          btn.hidden = !layout.buttons;
          th.append(btn);
          const auto = !this.collapsed.has(branch) && savedExpansion(v,[...path,x.v]) && autoOpen++ < 60;
          if (this.expanded.has(branch) || auto) queueMicrotask(() => { if (btn.isConnected) btn.click(); });
        }
        th.append(caption);
        for (const col of level.slots) {
          const r = x.cells.get(col.key);
          const source = col.detail && d.details ? d.details : d;
          for (const i of order) {
            const td = matrixCell(r,i,source,parent || col.subtotal ? 'subtotal' : 'value');
            if (r && !parent && !col.subtotal) (col.detail ? detailPaint : paint)?.(td, refs[i], r, source.groups.length+i);
            tr.append(td);
          }
        }
        if (showColumnTotal && d.totals) {
          const r = totals.get(x.id);
          for (const i of order) tr.append(matrixCell(r,i,d.totals,'columnTotal'));
        }
        body.insertBefore(tr, before);
      }
    };
    if (top.rows.length && rowFields.length) {
      addRows(top, 0, null, []);
      // The total is worked out, not added up: an average does not add up.
      if (layout.totalRow && m) try {
        const t = b.data(one(0), hasCols ? ['Columns'] : [], ['Values'], ctx, after);
        const by = new Map(t.rows.map(r => [hasCols ? key(r[0]) : '', r]));
        validate(t);
        const detail = top.details && b.data({...one(0),roles:{...one(0).roles,Columns:[columnField,nextColumn]}},['Columns'],['Values'],ctx,after);
        if (detail) {
          validate(detail);
          for (const r of detail.rows) by.set(matrixChildKey(r[0],r[1]),r);
        }
        const label = h('th', { scope:'row', colspan:span }, rowLabel);
        style.cell(label,'','total');
        if (rowFields.length>1 && stepped && layout.buttons) label.style.paddingLeft=(5+layout.buttonSpace)+'px';
        const totalRow = h('tr', { class:'pv-total' }, label);
        if (layout.blankRows) totalRow.classList.add('pv-blank-before');
        for (const col of level.slots) for (const i of order) totalRow.append(matrixCell(by.get(col.key),i,col.detail && detail ? detail : t,'total'));
        if (showColumnTotal) {
          const grand = b.data({ ...v, roles: { Values:vals } }, [], ['Values'], ctx, after);
          validate(grand);
          for (const i of order) totalRow.append(matrixCell(grand.rows[0],i,grand,'total'));
        }
        body.append(totalRow);
      } catch (e) { passOn(e); /* no total */ }
    } else if (top.rows.length) {
      const by = new Map(top.rows.map(r => [hasCols ? key(r[0]) : '',r]));
      if (transposed) {
        for (const i of order) body.append(h('tr',{},h('th',{scope:'row'},top.measures[i].label),
          ...cols.map(c=>matrixCell(by.get(hasCols ? key(c) : ''),i,top))));
      } else body.append(h('tr',{},h('th',{scope:'row'},''),
        ...cols.flatMap(c=>order.map(i=>matrixCell(by.get(hasCols ? key(c) : ''),i,top)))));
    }
    // Desktop shows an empty total band when the current calendar filters
    // every record. It is a visual placeholder, not an exported data row.
    if (!top.rows.length && layout.totalRow && rowFields.length && m) {
      const tr = h('tr',{class:'pv-total pv-empty-total'},h('th',{scope:'row',colspan:span},rowLabel));
      for (let i=span;i<columns.length;i++) tr.append(h('td'));
      for (const cell of tr.cells) style.cell(cell,'','total');
      body.append(tr);
    }
    table.append(head, body);
    style.apply(table,columns);
    const name = v.title || (this.o.language === 'ru' ? 'Матрица' : 'Matrix');
    const button = this.excelButton(v,page,name,true,async () => {
      if (invalid || pending) throw new Error(this.s.exportIncomplete);
      const labels = transposed ? [this.o.language === 'ru' ? 'Показатель' : 'Measure', ...(hasCols ? columnLabels : [this.o.language === 'ru' ? 'Значение' : 'Value'])] :
        [...(stepped ? [rowFields.map(f => f.label).join(' / ')] : rowLabels), ...columnLabels.flatMap(c => order.map(i =>
          (hasCols ? c + ' · ' : '') + top.measures[i].label))];
      // Snapshot only expanded rows. Never reread the DOM after navigation.
      const rows: MatrixRow[] = [];
      for (const tr of body.rows) {
        if (tr.hidden || tr.matches('.pv-tabular-group,.pv-empty-total')) continue;
        const total = tr.classList.contains('pv-total'), depth = Number(tr.dataset.depth ?? 0);
        const row: MatrixRow = {depth,band:total ? 'total' : tr.classList.contains('pv-parent') ? 'parent' : undefined,cells:[]};
        for (let j=0;j<span;j++) {
          const label = total && j > 0 ? '' : tr.cells[j]?.lastChild?.textContent ?? '';
          row.cells.push({value:'  '.repeat(stepped ? depth : 0)+label,style:tr.cells[j] && (!total || !j) ? appearance(tr.cells[j]) : undefined});
        }
        if (!tr.classList.contains('pv-parent-open')) for (const td of tr.querySelectorAll('td')) {
          const raw = cells.get(td), style = appearance(td);
          row.cells.push({value:td.textContent || style.bar ? raw?.value ?? null : null,format:raw?.format,style});
        }
        rows.push(row);
      }
      const levels = labels.map((_,i)=>i >= span && level.slots[Math.floor((i-span)/(transposed ? 1 : m))]?.detail ? 1 : 0);
      const metadata = this.excelMetadata(page,name,applied,!!(top.truncated || top.details?.truncated || level.truncated));
      return matrixPart(metadata,{...this.s},labels,rows,span,levels);
    });
    const tools = this.tableTools(button,v,applied);
    box.append(tools);
    const scroll = h('div', { class: 'pv-scroll', tabindex: 0 }, table);
    box.append(scroll);
    if (!top.rows.length && !body.rows.length) return this.empty(scroll, top);
    return { missed: top.missed, cut: top.truncated || !!top.details?.truncated || level.truncated };
  }

  // ---- data

  private showData() {
    const m = this.file.model, b = this.binding;
    if (!m || this.file.modelError) { this.body.append(h('p', { class: 'pv-msg' }, this.file.modelError ? this.s.modelUnavailable : this.s.noModel)); return; }
    const list = h('nav', { class: 'pv-side' }), main = h('div', { class: 'pv-main' });
    const pick = (t: PbixTable, btn: Element) => { for (const x of list.querySelectorAll('button')) x.setAttribute('aria-current', String(x === btn)); this.showTable(t, main); };
    const count = new Map<string, HTMLElement>();
    const button = (t: PbixTable) => { const n = h('span', { class: 'pv-dimtext' }, t.rows.toLocaleString()), x = h('button', { type: 'button', class: 'pv-item', onclick: () => pick(t, x) }, t.name, n); count.set(t.name, n); return x; };
    const shown = m.tables.filter(t => !t.hidden && !t.auto), hidden = m.tables.filter(t => t.hidden || t.auto);
    list.append(...shown.map(button));
    if (hidden.length) list.append(h('details', {}, h('summary', {}, this.s.hiddenTables), ...hidden.map(button)));
    this.body.append(...this.roleBar(() => { this.body.replaceChildren(); this.showData(); }), h('div', { class: 'pv-split' }, list, main));
    // Row counts of what the role chosen in "view as" may see.
    if (b) this.away(() => b.off('sizes', [], () => tableSizes(b.engine.model))).then(n => { for (const [k, x] of count) if (n[k] !== undefined) x.textContent = n[k].toLocaleString(); }, () => undefined);
    const first = count.get(this.tableState?.table.name ?? '')?.closest('button') ?? list.querySelector('button');
    const details = first?.closest('details');
    if (details) details.open = true;
    if (first) first.click();
  }

  /** Rows of a table, from the model seen ("view as"), wherever its rows are. */
  private rowsOf(t: PbixTable, sort: number, desc: boolean, first: number, last: number): Promise<Value[][]> {
    const b = this.binding;
    if (!b) return Promise.resolve(tableRows(this.file.model!, t.name, sort, desc, first, last));
    return this.away(() => b.off('rows', [t.name, sort, desc, first, last], () => tableRows(b.engine.model, t.name, sort, desc, first, last)));
  }

  private showTable(t: PbixTable, main: HTMLElement) {
    const cols = t.columns, ROW = 26, b = this.binding;
    const state = this.tableState = this.tableState?.table === t ? this.tableState : { table: t, sorted: -1, desc: false };
    let { sorted, desc } = state;
    let n = t.rows, token = 0;
    const body = h('tbody'), above = h('tr', { 'aria-hidden': 'true' }), below = h('tr', { 'aria-hidden': 'true' });
    const draw = async () => {
      const mine = ++token, first = Math.max(0, Math.floor(scroll.scrollTop / ROW) - 10), last = Math.min(n, first + Math.ceil((scroll.clientHeight || 500) / ROW) + 20);
      let got: Value[][];
      try { got = await this.rowsOf(t, sorted, desc, first, last); } catch (e) { if (mine === token) body.replaceChildren(h('tr', {}, h('td', { class: 'pv-warn' }, (e as Error).message))); return; }
      // A later scroll or sort has asked since.
      if (mine !== token) return;
      above.style.height = `${first * ROW}px`;
      below.style.height = `${(n - first - got.length) * ROW}px`;
      body.replaceChildren(above, ...got.map((row, i) => h('tr', { 'aria-rowindex': first + i + 2 }, h('td', { class: 'pv-rownum' }, (first + i + 1).toLocaleString()), ...cols.map((c, k) => this.cell(row[k] ?? null, c.format, c.category)))), below);
    };
    const ths = cols.map((c, k) => h('th', { scope: 'col' }, h('button', { type: 'button', class: 'pv-sort', title: `${c.type}${c.description ? `\n${c.description}` : ''}${c.expression ? `\n= ${c.expression}` : ''}`, onclick: () => {
      desc = sorted === k ? !desc : false;
      sorted = k;
      Object.assign(state, { sorted, desc });
      ths.forEach((x, i) => x.setAttribute('aria-sort', i === k ? (desc ? 'descending' : 'ascending') : 'none'));
      scroll.scrollTop = 0;
      void draw();
    } }, c.name)));
    if (sorted >= 0) ths[sorted]?.setAttribute('aria-sort', desc ? 'descending' : 'ascending');
    const table = h('table', { class: 'pv-table pv-fixed', 'aria-rowcount': n + 1 }, h('thead', {}, h('tr', {}, h('th'), ...ths)), body);
    const scroll = h('div', { class: 'pv-scroll pv-big-scroll', tabindex: 0, onscroll: () => void draw() }, table);
    const size = h('span', { class: 'pv-dimtext' }, `${fill(this.s.rows, { n: n.toLocaleString() })}, ${fill(this.s.columns, { n: cols.length })}`);
    main.replaceChildren(
      h('div', { class: 'pv-head' }, h('strong', {}, t.name), size, h('button', { type: 'button', class: 'pv-btn', onclick: () => void this.exportCsv(t) }, this.s.exportCsv)),
      ...(t.mode === 'directQuery' ? [h('p', { class: 'pv-note' }, this.s.live)] : []), scroll);
    // The role seen may hide rows: count them first.
    if (b) this.away(() => b.off('sizes', [], () => tableSizes(b.engine.model))).then(s => {
      if (s[t.name] !== undefined && s[t.name] !== n) { n = s[t.name]; table.setAttribute('aria-rowcount', String(n + 1)); size.textContent = `${fill(this.s.rows, { n: n.toLocaleString() })}, ${fill(this.s.columns, { n: cols.length })}`; }
      void draw();
    }, () => void draw());
    else void draw();
  }

  private excelMetadata(page: Page, visual: string, applied: VisualFilters, truncated: boolean) {
    const filters = applied.filters.flatMap(({ scope, filter }) =>
      filter.where.length ? filterParts(filter).map(part => ({ scope, filter: part })) : filter.sub ? [{scope,filter}] : []);
    const picks = [...applied.picks].map(([key, values]) => {
      const [table, column] = key.split('\u0001');
      return `${table}[${column}] IN [${values.map(x => show(x)).join(', ')}]`;
    });
    return {source:this.sourceName,page:page.title,visual,filters,picks,truncated};
  }

  private tableButton(v:Visual,page:Page,ctx:Ctx,after:Filter[],applied:VisualFilters) {
    return this.excelButton(v,page,v.title || this.s.exportDataSheet,false,signal=>this.captureTable(v,page,ctx,after,applied,signal));
  }

  private async captureTable(v: Visual, page: Page, ctx: Ctx, after: Filter[], applied: VisualFilters, signal: AbortSignal) {
    const b = this.binding;
    if (!b || applied.missed) throw new Error(this.s.exportIncomplete);
    const visual = v.title || this.s.exportDataSheet;
    const metadata = this.excelMetadata(page,visual,applied,false);
    const proj = Object.values(v.roles).flat(), rules = this.cellRules(v);
    const d = await this.away(() => b.data({ ...v, roles: { Values: proj } }, ['Values'], ['Values'], ctx, after, { max: 1_000_000, tableOrder:true, extra: rules.extra }));
    signal.throwIfAborted();
    if (d.missed || (after.length && d.truncated)) throw new Error(this.s.exportIncomplete);
    const error = d.measures.find(m => m.error)?.error;
    if (error) throw new Error(fill(this.s.formulaFailed, { why: error }));
    const projection = tableProjection(proj,b);
    const style = tableStyle(v,this.file.report!,this.colors());
    return tablePart({
      base:style.spreadsheetCell,
      data: d, order: proj.map(x => x.label), positions:projection.positions,
      refOf: (_,index)=>projection.refs[index] ?? '',
      formatOf: (measure, row) => {
        const field = proj[projection.positions[d.groups.length + measure]];
        return tableFormat(this.fmtOf(d,measure,row) ?? fallbackTableFormat(field,b),style.props(field?.ref ?? ''));
      },
      paint: this.painter(rules, d, d.extra, ref => projection.refs.indexOf(ref)),
      metadata: {...metadata,truncated:d.truncated},
      strings: {...this.s},
    });
  }

  private excelButton(v:Visual, page:Page, title:string, matrix:boolean, capture:ExcelSource['capture']) {
    const hint = matrix ? this.s.exportMatrix : this.s.exportExcelTitle;
    const button = h('button',{type:'button',class:'pv-btn '+(matrix?'pv-matrix-export':'pv-xlsx'),title:hint,'aria-label':hint},'Excel');
    const fields = Object.values(v.roles).flat().map(p=>p.label).join(' · ');
    const source: ExcelSource = {page:page.title,title,fields,x:v.x,y:v.y,capture: async signal=>{
      signal.throwIfAborted();
      if (!this.alive || !button.isConnected || this.roleWarn.textContent) throw new Error(this.s.exportIncomplete);
      return capture(signal);
    }};
    this.excel.set(button,source);
    button.onclick = ()=>void this.exportExcel(source,button,matrix);
    return button;
  }

  private async exportExcel(source:ExcelSource, button:HTMLButtonElement, matrix:boolean) {
    if (this.exporting || button.disabled) return;
    const task = this.exporting = beginExport(this.root, 'Excel', this.s.cancelExport);
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    button.textContent = this.s.exportPreparing;
    button.parentElement?.querySelector('.pv-export-error')?.remove();
    try {
      const part = await source.capture(task.signal);
      const blob = await combinedXlsx([part],task,!matrix);
      const name = matrix ? source.title : source.page+' - '+source.title;
      if (this.alive && !task.signal.aborted) this.download(name.replace(/[\\/:*?"<>|]/g, '_') + '.xlsx', blob);
    } catch (e) {
      if (task.signal.aborted) return;
      const message = fill(this.s.exportFailed, { why: (e as Error).message });
      if (button.parentElement) separateTools(button.parentElement);
      button.parentElement?.append(h('span', { class: 'pv-small pv-warn pv-export-error', role: 'alert' }, message));
    } finally {
      task.close();
      this.exporting = undefined;
      if (this.alive) {
        button.disabled = false;
        button.removeAttribute('aria-busy');
        button.textContent = 'Excel';
      }
    }
  }

  private async exportCsv(t: PbixTable) {
    if (this.exporting) return;
    const b = this.binding, task = this.exporting = beginExport(this.root, 'CSV', this.s.cancelExport);
    try {
      const parts: Blob[] = [];
      const count = Math.max(100, Math.floor(32000 / Math.max(1,t.columns.length)));
      for (let first = 0; ; first += count) {
        task.signal.throwIfAborted();
        const chunk = b ? await this.away(() => b.off('csvPart', [t.name,first,count], () => csvPart(b.engine.model,t.name,first,count)))
          : csvPart(this.file.model!,t.name,first,count);
        parts.push(new Blob([chunk.text]));
        task.progress(Math.min(first+count,chunk.total),chunk.total);
        await new Promise(resolve => setTimeout(resolve,0));
        if (first+count >= chunk.total) break;
      }
      if (!task.signal.aborted) this.download(t.name.replace(/[\\/:*?"<>|]/g,'_')+'.csv',new Blob(parts,{type:'text/csv'}));
    } catch (e) {
      if (!task.signal.aborted) this.body.prepend(h('p', { class: 'pv-msg pv-warn',role:'alert' }, (e as Error).message));
    } finally {
      task.close();
      this.exporting = undefined;
    }
  }

  private download(name: string, blob: Blob) {
    if (this.o.onExport) { this.o.onExport(name, blob); return; }
    const url = URL.createObjectURL(blob);
    h('a', { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  // ---- formulas and queries

  private showFormulas() {
    const m = this.file.model!, s = this.s, b = this.binding;
    const out = h('div', { class: 'pv-doc' });
    if (b) {
      const area = h('textarea', { class: 'pv-try', rows: 3, 'aria-label': s.tryIt, placeholder: s.tryHint, spellcheck: 'false' }), res = h('div', { class: 'pv-result', 'aria-live': 'polite' });
      const run = () => this.offload(res, () => {
        const x = area.value.trim().replace(/^EVALUATE\s+/i, '');
        if (!x) return;
        try {
          let v: Value;
          try { v = b.scalar(x, undefined, 10000); } catch (e) {
            passOn(e);
            if (!/table was given|is needed here/i.test((e as Error).message)) { if (!/^There is no|single value/.test((e as Error).message)) throw e; }
            const t = b.table(x, undefined, 10000);
            res.replaceChildren(h('div', { class: 'pv-scroll', tabindex: 0 }, h('table', { class: 'pv-table' }, h('thead', {}, h('tr', {}, ...t.columns.map(c => h('th', { scope: 'col' }, c)))), h('tbody', {}, ...t.rows.slice(0, 200).map(r => h('tr', {}, ...r.map(c => this.cell(c))))))), h('p', { class: 'pv-small' }, fill(s.rows, { n: t.rows.length.toLocaleString() })));
            return;
          }
          res.replaceChildren(h('p', { class: 'pv-answer' }, v === null ? '(blank)' : show(v)));
        } catch (e) { passOn(e); res.replaceChildren(h('p', { class: 'pv-small pv-warn' }, fill(s.formulaFailed, { why: (e as Error).message }))); }
      });
      area.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); } });
      out.append(h('h3', {}, s.tryIt), area, h('button', { type: 'button', class: 'pv-btn', onclick: run }, s.run), res);
    }
    const section = (title: string, list: { name: string; text: string }[]) => { if (list.length) out.append(h('h3', {}, `${title} (${list.length})`), ...list.map(x => h('details', { class: 'pv-f' }, h('summary', {}, x.name), h('pre', {}, x.text.trim())))); };
    section(s.measures, m.measures.map(x => ({ name: `${x.name}`, text: x.expression })).sort((x, y) => x.name.localeCompare(y.name)));
    section(s.calcColumns, m.tables.filter(t => !t.auto).flatMap(t => t.columns.filter(c => c.expression).map(c => ({ name: `${t.name}[${c.name}]`, text: c.expression! }))));
    section(s.calcTables, m.tables.filter(t => !t.auto && t.expression).map(t => ({ name: t.name, text: t.expression! })));
    const rels = m.relationships.filter(r => ![r.fromTable, r.toTable].some(n => m.tables.find(t => t.name === n)?.auto));
    if (rels.length) out.append(h('h3', {}, `${s.relationships} (${rels.length})`), h('ul', { class: 'pv-rels' }, ...rels.map(r => h('li', {}, `${r.fromTable}[${r.fromColumn}] ${r.fromMany ? '∗' : '1'} → ${r.toMany ? '∗' : '1'} ${r.toTable}[${r.toColumn}]`, [r.both && s.both, !r.active && s.inactive].filter(Boolean).map(x => ` (${x})`).join('')))));
    for (const r of m.roles) section(`${s.roles}: ${r.name}`, r.filters.map(f => ({ name: f.table, text: f.expression })));
    this.body.append(out);
  }

  private showQueries() {
    const out = h('div', { class: 'pv-doc' });
    if (!this.file.queries.length) out.append(h('p', { class: 'pv-msg' }, this.s.noQueries));
    out.append(...this.file.queries.map(q => h('details', { class: 'pv-f' }, h('summary', {}, q.name), h('pre', {}, q.text.trim()))));
    this.body.append(out);
  }
}

/** Visuals whose title Power BI shows unless it is switched off. */
/** Labels for the categories a forecast adds: dates on by the same step, numbers too. */
function futureLabels(cats: Value[], n: number, fmt?: string): string[] {
  const last = cats.at(-1), prev = cats.at(-2);
  if (last instanceof DateTime && prev instanceof DateTime) {
    const gaps = cats.slice(1).map((x, i) => (x instanceof DateTime && cats[i] instanceof DateTime ? x.v - (cats[i] as DateTime).v : 0)).filter(g => g > 0).sort((a, b) => a - b), gap = gaps[gaps.length >> 1] ?? 1;
    const months = gap >= 27 && gap <= 32 ? 1 : gap >= 88 && gap <= 93 ? 3 : gap >= 364 && gap <= 367 ? 12 : 0, d = last.date;
    // Month ends stay month ends.
    const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1, end = d.getUTCDate() === new Date(Date.UTC(y, m, 0)).getUTCDate();
    return Array.from({ length: n }, (_, k) => show(months ? (end ? DateTime.of(y, m + months * (k + 1) + 1, 0) : DateTime.of(y, m + months * (k + 1), Math.min(d.getUTCDate(), 28))) : new DateTime(last.v + gap * (k + 1)), fmt));
  }
  if (typeof last === 'number' && typeof prev === 'number') return Array.from({ length: n }, (_, k) => show(last + (last - prev) * (k + 1), fmt));
  return Array.from({ length: n }, (_, k) => `+${k + 1}`);
}

const MAPS = /^(map|filledMap|shapeMap|azureMap|esriVisual)$/;
const NAMES: Record<string, string> = { map: 'Map', filledMap: 'Map', shapeMap: 'Map', azureMap: 'Map', esriVisual: 'Map', keyDriversVisual: 'Key influencers', decompositionTreeVisual: 'Decomposition tree', qnaVisual: 'Q&A', aiNarratives: 'Smart narrative', scriptVisual: 'Script visual', pythonVisual: 'Python visual' };
interface AxisKind { horizontal?: boolean; stack: 'none' | 'stacked' | 'full'; line?: 'all' | 'second'; area?: boolean }
const AXIS: Record<string, AxisKind> = {
  barChart: { horizontal: true, stack: 'stacked' }, clusteredBarChart: { horizontal: true, stack: 'none' }, hundredPercentStackedBarChart: { horizontal: true, stack: 'full' },
  columnChart: { stack: 'stacked' }, clusteredColumnChart: { stack: 'none' }, hundredPercentStackedColumnChart: { stack: 'full' },
  lineChart: { stack: 'none', line: 'all' }, ribbonChart: { stack: 'stacked' }, areaChart: { stack: 'none', area: true }, stackedAreaChart: { stack: 'stacked', area: true }, hundredPercentStackedAreaChart: { stack: 'full', area: true },
  lineStackedColumnComboChart: { stack: 'stacked', line: 'second' }, lineClusteredColumnComboChart: { stack: 'none', line: 'second' },
};

function hex(list: Json, palette: string[]): string | undefined {
  for (const o of list ?? []) {
    const p = o.properties ?? {}, v = paintOf(p.fillColor ?? p.lineColor ?? p.color, palette);
    if (v && /^#[0-9a-f]{6}$/i.test(v)) return v;
  }
  return undefined;
}
/** The colour a visual's own background shows, if it shows one. */
function backOf(v: Visual, palette: string[]): string | undefined {
  const b = v.container?.background?.[0]?.properties;
  if (!b || lit(b.show) === false) return undefined;
  const c = paintOf(b.color, palette);
  return c && /^#[0-9a-f]{6}$/i.test(c) ? c : undefined;
}
function dark(c: string): boolean {
  const n = parseInt(c.slice(1, 7), 16);
  return (n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 < 140;
}
