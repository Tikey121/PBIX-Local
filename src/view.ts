import { gantt, schedule } from './gantt.js';
import { connectTree, treeLevels, type TreeStep } from './decomposition.js';
import { Ctx, DateTime, DaxError, compare, type Value } from 'daxlang';
import { Binding, filterParts, pickKey, type ColumnRef, type Data, type Picks } from './bind.js';
import { PALETTE, waterfall, axisChart, gauge, pieChart, scatter, short, show, toNum, treemap, type BarOptions, type RefLine, type ChartData, type Dot, type Series } from './charts.js';
import { Protected, type PbixFile } from './file.js';
import { openFile } from './open.js';
import { Need, Remote } from './remote.js';
import { drawMap, geographyOf } from './map.js';
import { findPlaces, hasPlaces, loadPlaces, PLACES_MB, PLACES_URL } from './gazetteer.js';
import { dataView, frameDocument, needsJQuery, needsLodash, plainObjects, readPackage, type Field } from './custom.js';
import { keyInfluencers, type Influence, type Influencers } from './influencers.js';
import { fieldOf, lit, paintOf, slicerFilter, type Bookmark, type Filter, type Link, type Json, type Page, type Visual } from './report.js';
import type { PbixTable } from './model.js';
import { forecast } from './forecast.js';
import { askModel } from './qna.js';
import { csvPart, tableRows, tableSizes } from './rows.js';
import { fontFor, savedExpansion, styleMatrix, visualStyle } from './formatVisual.js';
import { beginExport } from './progress.js';
import { colorOf, gradientOf, iconOf, inputsOf, keyOf, valueOf, type Lookup } from './rules.js';
import { EN, FR, type Strings } from './strings.js';
import { ensureStyles } from './styles.js';
import { Workbook } from './workbook.js';
import { tableXlsx, sheetName, color, excelFormat, excelValue, type XlsxFilter } from './xlsx.js';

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
}
export interface PbixViewHandle {
  reportState(): string;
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
      if (!file.modelError && !file.reportError) options.onReady?.(!!file.report?.pages.length);
    }).catch(e => { if (!gone) showError(e); });
  }, 30);
  return {
    reportState: () => view.reportState(),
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
  private redrawPage?: () => void;
  private readonly urls = new Map<string, string>();
  private picks: Picks = new Map();
  // Missing = use the PBIX preset. Null = the reader explicitly chose All.
  // Keep that distinction outside Picks: [] means zero rows to the engine.
  private slicers = new Map<string, { values: Value[] | null; text?: string }>();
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

  private exporting?: ReturnType<typeof beginExport>;
  destroy() { this.exporting?.cancel(); this.alive = false; clearTimeout(this.relayout); this.stop(); this.remote?.destroy(); for (const f of this.frames.splice(0)) f(); for (const u of this.urls.values()) URL.revokeObjectURL(u); }

  translate = () => {};
  private focused?: { v: Visual; page: Page; title?: string };
  private tableState?: { table: PbixTable; sorted: number; desc: boolean };
  private trees = new Map<string, TreeStep[]>();
  private expanded = new Set<string>();
  private collapsed = new Set<string>();

  /** Report navigation only. Never serialise role impersonation, expressions or permissions. */
  reportState() {
    return JSON.stringify({
      page: this.file.report?.pages[this.page]?.name, zoom: this.zoom, bookmark: this.mark?.name,
      storedCalendar: this.file.calendar === 'stored',
      slicers: [...this.slicers], picks: [...this.picks], sources: [...this.pickFrom], drill: [...this.drill], trees: [...this.trees],
      text: [...this.typed], expanded: [...this.expanded], collapsed: [...this.collapsed],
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
    this.observer = new ResizeObserver(() => { fit(); if (Math.abs(stage.clientWidth - width) > 4 || Math.abs(stage.clientHeight - height) > 4) { width = stage.clientWidth; height = stage.clientHeight; this.drawPage(pages[this.page], stage); } });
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
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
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
    if (!/slicer/i.test(v.type)) return;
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
    }
  }

  private setSlicer(v: Visual, page: Page, key: string, values?: Value[], text?: string) {
    this.slicers.set(this.slicerId(v, page, key), { values: values ?? null, text });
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
  private saved(p: Page): Filter[] {
    if (this.fixedFilters) return this.fixedFilters;
    return p.visuals.filter(v => /slicer/i.test(v.type) && !this.hasPick(v, p)).map(v => slicerFilter(v, this.mark?.slicers.get(v.id))).filter((f): f is Filter => !!f);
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
    const bar = h('div', { class: 'pv-bottombar' }, h('span', { class: 'pv-grow' }), this.zoomBox);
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
    let list = p.visuals.filter(v => v.type !== 'group').map(v => ({ v, ...at(v) })).filter(k => !k.hidden);
    const controls = list.map(k => k.v).filter(v => this.slicerKey(v));
    const canClear = this.previewOffset ?? (this.picks.size > 0 || controls.some(v =>
      this.resettable(v) && !this.hasPick(v, p) && slicerFilter(v, this.mark?.slicers.get(v.id))?.where.length));
    const room = stage.clientHeight - 18 - (canClear || p.kind === 'drillthrough' ? 36 : 0);
    const scale = narrow ? 1 : Math.min(1.4, width / p.w, room > 320 ? room / p.h : Infinity);
    const canvas = h('div', { class: narrow ? 'pv-canvas pv-narrow' : 'pv-canvas' });
    // A set width, so zooming scales the page like a picture instead of reflowing it.
    canvas.style.width = `${narrow ? width : p.w * scale}px`;
    if (!narrow) canvas.style.height = `${p.h * scale}px`;
    if (p.background) canvas.style.background = p.background;
    if (this.o.enableGo) goViews.set(canvas,this);
    if (!this.previewOnly && !narrow && p.backdrop) {
      const url = this.image(p.backdrop.name);
      if (url) {
        const layer = h('div', { class: 'pv-page-image', 'aria-hidden': true });
        layer.style.cssText = 'position:absolute;inset:0;pointer-events:none;background-position:center;background-repeat:no-repeat';
        layer.style.backgroundImage = 'url("' + url + '")';
        layer.style.backgroundSize = p.backdrop.sizing === 'fill' ? 'cover' :
          p.backdrop.sizing === 'normal' ? 'auto' : 'contain';
        layer.style.opacity = String(p.backdrop.opacity);
        canvas.append(layer);
      }
    }
    if (this.zoom !== 1) canvas.style.zoom = String(this.zoom);
    list.sort((a, b) => (narrow ? Math.round(a.y / 60) - Math.round(b.y / 60) || a.x - b.x : a.z - b.z));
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
      const plain = /^(shape|basicShape|image|textbox|actionButton|pageNavigator|bookmarkNavigator)$/.test(v.type);
      // Preserve occlusion even for omitted controls and unchecked visuals.
      const placeholder = this.previewOnly && (!this.previewOnly.has(v.id) || /slicer|navigator|image|actionButton/i.test(v.type));
      // On a phone a table is as tall as its rows, up to a limit.
      const box = h('div', { class: plain ? 'pv-v pv-plain' : narrow && /^(table|tableEx|pivotTable|multiRowCard)$/.test(v.type) ? 'pv-v pv-fit' : 'pv-v' });
      let w = v.w * scale, ht = v.h * scale;
      if (narrow) { w = width - 18; ht = Math.max(/card|kpi/i.test(v.type) ? 80 : /slicer/i.test(v.type) ? 160 : 240, Math.min(360, (v.h / Math.max(1, v.w)) * w)); if (plain) ht = 0; } else box.style.cssText = `left:${x * scale}px;top:${y * scale}px;`;
      box.style.width = `${w}px`;
      if (ht) box.style.height = `${ht}px`;
      const on = lit(v.container?.background?.[0]?.properties?.show);
      const bg = on !== true && v.type === 'actionButton' && !v.link && !textOf(v) ? undefined :
        paintOf(v.container?.background?.[0]?.properties?.color, this.colors());
      if (lit(v.container?.dropShadow?.[0]?.properties?.show) === true && !plain) box.style.boxShadow = '0 2px 5px #0003';
      if (!plain && on !== true && (p.background || p.backdrop || on === false)) box.classList.add('pv-flat');
      if (on === true && !bg) box.style.backgroundColor = '#ffffff';
      if (typeof bg === 'string' && on !== false && /^#[0-9a-f]{6}$/i.test(bg)) { box.style.background = bg; box.style.color = dark(bg) ? '#fff' : '#222'; }
      else if (narrow && plain && v.type !== 'image') { const c = under(k); if (c) { box.style.background = c; box.style.padding = '4px 8px'; box.style.borderRadius = '3px'; } }
      const opacity = 100 - Number(lit(v.container?.background?.[0]?.properties?.transparency) ?? 0);
      if (bg && on !== false && opacity >= 0 && opacity < 100) box.style.backgroundColor = `color-mix(in srgb, ${bg} ${opacity}%, transparent)`;
      const border = v.container?.border?.[0]?.properties;
      if (lit(border?.show) === true) {
        box.style.border = '1px solid ' + (paintOf(border.color,this.colors()) || '#777');
        box.style.borderRadius = Number(lit(border.radius) ?? 0) * scale + 'px';
      } else if (lit(border?.show) === false) box.style.border = 'none';
      box.dataset.vid = v.id;
      canvas.append(box);
      if (placeholder) { box.classList.add('pv-placeholder'); continue; }
      let bh = ht;
      const implicitTitle = v.titleShown == null && !v.titleExpr && /^(card|slicer|image|shape|textbox|actionButton)$/.test(v.type);
      const title = v.titleShown === false || implicitTitle ? undefined : v.titleExpr ? ' ' : v.title ?? (TITLED.test(v.type) ? autoTitle(v, this.o.language) : undefined);
      if (title && !plain) {
        const heading = h('div', { class: 'pv-title' }, title);
        const style = v.container?.title?.[0]?.properties;
        const size = Number(lit(style?.fontSize));
        const px = size > 0 ? Math.max(8, size * scale * 4 / 3) : 13;
        heading.style.fontSize = px + 'px';
        heading.style.lineHeight = Math.ceil(px * 1.32) + 'px';
        heading.style.color = paintOf(style?.fontColor, this.colors()) ?? '';
        heading.style.backgroundColor = paintOf(style?.background, this.colors()) ?? '';
        const alignment = String(lit(style?.alignment) ?? '').toLowerCase();
        if (['center','right','left'].includes(alignment)) heading.style.textAlign = alignment;
        const family = lit(style?.fontFamily);
        fontFor(heading, family);
        box.append(heading);
        bh -= Math.ceil(px * 1.32) + 6;
      }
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
      if (plain) this.offload(inner, () => { try { this.drawPlain(v, inner, scale, p); } catch (e) { passOn(e); } }); else this.later(() => this.offload(inner, () => this.drawVisual(v, p, inner, Math.max(20, w - 12), Math.max(20, bh - 10), () => this.drawPage(p, stage))));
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
      case 'drillthrough': { const i = find(l.target), carry = i >= 0 ? this.carry(pages[i]) : undefined; if (i >= 0) this.goTo(i, carry ?? new Map()); return; }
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
      if (tabs) row.classList.add('pv-navtabs');
      // The navigator's own colours, for its buttons and the selected one.
      const pal = this.colors(), pick = (obj: string, prop: string, sel: string) => paintOf(v.objects?.[obj]?.find((o: Json) => (o.selector?.id ?? 'default') === sel && o.properties?.[prop])?.properties?.[prop], pal);
      const nb = pick('fill', 'fillColor', 'default'), ns = pick('fill', 'fillColor', 'selected');
      const nf = pick('text', 'fontColor', 'default') ?? (nb ? (dark(nb) ? '#fff' : '#222') : undefined), nsf = pick('text', 'fontColor', 'selected') ?? (ns ? (dark(ns) ? '#fff' : '#222') : undefined);
      const lines = v.objects?.outline?.find((o: Json) => !o.selector && o.properties?.show), nl = lines && lit(lines.properties.show) === false ? 'transparent' : pick('outline', 'lineColor', 'default');
      for (const [k, c] of [['--nv-bg', nb], ['--nv-sel', ns], ['--nv-fg', nf], ['--nv-selfg', nsf], ['--nv-line', nl]] as const) if (c) row.style.setProperty(k, c);
      const group = String(lit(v.objects?.bookmarks?.[0]?.properties?.bookmarkGroup) ?? '');
      const objs: any[] = v.objects?.pages ?? [], base = objs.find(o => !o.selector?.id)?.properties ?? {};
      const own = new Map<string, unknown>(objs.filter(o => o.selector?.id && o.properties?.showPage !== undefined).map(o => [o.selector.id, lit(o.properties.showPage)]));
      const listed = (p: (typeof pages)[number]) => (own.has(p.name) ? own.get(p.name) === true : p.kind === 'page' && lit(base.showByDefault) !== false && (!p.hidden || lit(base.showHiddenPages) === true));
      if (v.type === 'pageNavigator') pages.forEach((p, i) => { if (p.kind !== 'tooltip' && listed(p)) row.append(h('button', { type: 'button', class: 'pv-tile', 'aria-pressed': String(p === page), onclick: () => { this.mark = undefined; this.goTo(i); } }, p.title)); });
      else {
        const chosen = String(lit(v.objects?.bookmarks?.[0]?.properties?.selectedBookmark) ?? '');
        for (const b of this.file.report!.bookmarks.filter(x => !group || x.group === group || x.name === group)) row.append(h('button', { type: 'button', class: 'pv-tile', title: b.title, 'aria-pressed': String(this.mark ? this.mark === b : b.name === chosen), onclick: () => this.applyMark(b) }, b.title));
      }
      // Power BI fills the box with equal tiles: one row unless set otherwise.
      const n = row.children.length, cols = Number(lit(lay.columnCount)) || 0, rows = Number(lit(lay.rowCount)) || 0;
      const vertical = /vert|^1$/i.test(orient), grid = /grid|^2$/i.test(orient);
      const c = grid ? cols || Math.ceil(n / (rows || 1)) : vertical ? 1 : n;
      row.style.gridTemplateColumns = `repeat(${Math.max(1, c)}, minmax(0, 1fr))`;
      box.append(row);
      return;
    }
    if (v.type === 'textbox') {
      for (const p of v.objects?.general?.[0]?.properties?.paragraphs ?? []) {
        const line = h('p', { class: 'pv-para' });
        if (/^(center|right)$/.test(p.horizontalTextAlignment ?? '')) line.style.textAlign = p.horizontalTextAlignment;
        for (const r of p.textRuns ?? []) {
          const span = h('span', {}, typeof r.value === 'object' && r.value ? this.liveText(v, r.value, page) : String(r.value ?? '')), st = r.textStyle ?? {};
          const size = /^([\d.]+)(pt|px)$/.exec(st.fontSize ?? '');
          if (size) span.style.fontSize = `${Number(size[1]) * (size[2] === 'pt' ? 1.333 : 1) * Math.min(1, scale)}px`;
          fontFor(span, st.fontFamily);
          if (/bold/i.test(st.fontWeight ?? '')) span.style.fontWeight = '700';
          if (st.textDecoration === 'underline') span.style.textDecoration = 'underline';
          if (st.fontStyle === 'italic') span.style.fontStyle = 'italic';
          if (/^#[0-9a-f]{6}$/i.test(st.color ?? '')) span.style.color = st.color;
          line.append(span);
        }
        box.append(line);
      }
      return;
    }
    if (v.type === 'image') {
      const u = v.objects?.general?.[0]?.properties?.imageUrl?.expr, name = u?.ResourcePackageItem?.ItemName;
      const url = name && this.image(name), web = lit(u);
      if (url) {
        const img = h('img', { src: url, class: 'pv-img', alt: String(u.ResourcePackageItem.PackageName === 'RegisteredResources' ? '' : name) });
        const fit = String(lit(v.objects?.general?.[0]?.properties?.imageFit) ?? '').toLowerCase();
        img.style.objectFit = fit === 'fill' ? 'cover' : fit === 'normal' ? 'none' : fit === 'stretch' ? 'fill' : 'contain';
        box.append(img);
      }
      else if (typeof web === 'string' && /^https:\/\//i.test(web)) box.append(this.webImage(web, 'pv-img'));
      return;
    }
    if (v.type === 'shape' || v.type === 'basicShape') {
      const c = hex(v.objects?.fill, this.colors()) ?? hex(v.objects?.line, this.colors());
      const f = v.objects?.fill?.find((x: Json) => x.properties?.show), off = f && lit(f.properties.show) === false;
      if (c && !off) { box.style.background = c; box.classList.add('pv-shape'); }
      const type = String(lit(v.objects?.general?.[0]?.properties?.shapeType) ?? '').toLowerCase();
      if (type === 'ellipse' || type === 'circle') box.style.borderRadius = '50%';
      if (type === 'triangle') box.style.clipPath = 'polygon(50% 0,100% 100%,0 100%)';
      const line = v.objects?.line?.[0]?.properties;
      if (line && lit(line.show) !== false && Number(lit(line.transparency)) !== 100 && paintOf(line.lineColor,this.colors())) {
        box.style.border = Math.max(1, Number(lit(line.weight) ?? 1) * scale) + 'px solid ' + paintOf(line.lineColor,this.colors());
      }
      const t = textOf(v);
      if (t) { box.append(t); if (c) box.style.color = dark(c) ? '#fff' : '#222'; }
      return;
    }
    const icon = visualStyle(v,'icon'), shape = String(lit(icon.shapeType) ?? '').toLowerCase();
    const activeIcon = lit(icon.show) !== false && ['qna','back','rightarrow','leftarrow'].includes(shape);
    const t = textOf(v);
    if (activeIcon) {
      const glyph = h('span', { class:'pv-action-icon', 'aria-hidden':true });
      const stroke = paintOf(icon.lineColor,this.colors());
      glyph.style.color = stroke ?? 'currentColor';
      const drawing = shape === 'qna' ? '<path d="M3 4h18v12H10l-5 5v-5H3Z"/>'
        : shape === 'back' ? '<circle cx="12" cy="12" r="10"/><path d="M17 12H7m5-5-5 5 5 5"/>'
        : '<path d="M2 12h20m-8-8 8 8-8 8"/>';
      glyph.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">' + drawing + '</svg>';
      if (shape === 'leftarrow') glyph.style.transform='rotate(180deg)';
      if (shape === 'qna') {
        const ask = h('button', { type:'button', class:'pv-ask', title:this.s.qnaHint, 'aria-label':this.s.qnaHint, disabled:!this.binding, onclick:() => {
          this.focusOn({ ...v, type:'qnaVisual', link:undefined },page,this.s.qnaHint);
        } },glyph);
        box.append(ask);
        return;
      }
      if (t) { glyph.style.right='5px'; glyph.style.left='auto'; }
      box.append(glyph);
      if (v.link && !box.parentElement?.getAttribute('aria-label')) box.parentElement?.setAttribute('aria-label', t || this.s.back);
    }
    if (t && lit(visualStyle(v,'text').show) !== false) {
      const button = h('span', { class: 'pv-button' }, t);
      if (activeIcon) button.style.paddingRight = '32px';
      const text = v.objects?.text?.find((x: Json) => x.properties?.text && (!x.selector?.id || x.selector.id === 'default'))?.properties;
      const font = paintOf(text?.fontColor, this.colors());
      if (font) button.style.color = font;
      const size = Number(lit(text?.fontSize));
      if (size > 0) button.style.fontSize = Math.max(8,size * scale * 4/3) + 'px';
      fontFor(button, lit(text?.fontFamily));
      if (lit(text?.bold)) button.style.fontWeight = '700';
      box.append(button);
    }
  }
  /** A value shown inside a text box, such as a measure. Empty when it cannot be worked out. */
  private liveText(v: Visual, ref: Json, page: Page): string {
    const b = this.binding;
    if (!b) return '';
    const id = ref?.selector?.id, item = (v.objects?.values ?? []).find((x: Json) => x?.selector?.id === id) ?? v.objects?.values?.[0];
    const e = item?.properties?.expr?.expr ?? item?.properties?.expr;
    const sub = e?.Aggregation?.Expression?.Column?.Expression?.Subquery?.Query;
    const field = sub?.Select?.length === 1 ? fieldOf(sub.Select[0], Object.fromEntries((sub.From ?? []).map((f: Json) => [f.Name,f.Entity]))) : e && fieldOf(e);
    const x = field && b.expressionOf(field);
    if (!x) return '';
    try {
      const { ctx,missed } = b.context([...this.reportFilters(), ...this.pageFilters(page), ...this.saved(page)], this.picks);
      if (this.previewOnly && missed) this.missedNote.hidden=false;
      const val = b.scalar(x, ctx, 3000);
      return show(val, field ? b.formatOf(field) : undefined);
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
      const own = /slicer/i.test(v.type) ? (v.roles.Values ?? Object.values(v.roles)[0])?.[0]?.field : undefined, ref = own && this.binding.columnOf(own);
      const picks: Picks = new Map(this.picks);
      if (ref) picks.delete(pickKey(ref));
      // The chart a pick was made in keeps all its values and marks the picked one.
      box.removeAttribute('data-mixed');
      for (const [k, from] of this.pickFrom) if (from === v.id && picks.delete(k)) box.dataset.mixed = 'true';
      // A slicer lists its values whatever it has chosen itself.
      const saved = this.saved(p).filter(f => { const r = this.binding!.columnOf(f.field); return !(ref && r && pickKey(r) === pickKey(ref)); });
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
      const others = [...picks.keys()].filter(k => this.pickFrom.has(k) && this.pickFrom.get(k) !== v.id);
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
      fill: filled && rules.rule ? colorOf(rules.rule,look(r),this.colors()) : undefined,
      lat: lai >= 0 ? num(r, lai, false) : num(r, mi(latRole), true), lon: loi >= 0 ? num(r, loi, false) : num(r, mi(lonRole), true),
      size: num(r, mi(sizeRole), true), color: num(r, mi(colorRole), true), series: si >= 0 ? show(r[si]) : undefined,
      tip: [...d.groups.map((g, i) => (i === lai || i === loi ? '' : `${show(r[i], g.format)}`)).filter(x => x), ...d.measures.map((m, i) => `${m.label}: ${show(r[k + i], m.format)}`)].join('\n'),
    }));
    const shapeName = lit(v.objects?.shape?.[0]?.properties?.map?.geoJson?.name);
    const usa = v.type === 'shapeMap' && typeof shapeName === 'string' && /^usa\.states/i.test(shapeName);
    if (!spots.length && !usa) { this.empty(box, d); return { missed: d.missed, cut: d.truncated }; }
    const hasPoints = spots.some(s => s.lat != null && s.lon != null);
    const holder = h('div', { class: 'pv-mapbox' });
    box.append(holder);
    const places = [...new Set(spots.map(s => s.place).filter((x): x is string => !!x))];
    const key = pi >= 0 ? pickKey(d.groups[pi].ref) : '';
    void (async () => {
      try {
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
        const svg = await drawMap(spots, { w, h: ht, filled: filled && !!geo, colors: this.colors(), geo, onPick: key ? place => { const val = d.rows.find(r => show(r[pi]) === place)?.[pi] ?? null; const now = this.picks.get(key); if (now?.length === 1 && compare(now[0], val) === 0) this.picks.delete(key); else this.picks.set(key, [val]); redraw(); } : undefined });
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
  private customVisual(v: Visual, raw: Uint8Array, box: HTMLElement, w: number, ht: number, ctx: Ctx, after: Filter[], redraw: () => void) {
    const b = this.binding!, p = readPackage(raw), proj = Object.entries(v.roles).filter(([, l]) => l.length);
    const fallback = (why: string) => {
      box.replaceChildren(h('p', { class: 'pv-small' }, `${p?.name || this.s.custom}: ${why}`));
      if (proj.length) { const open = h('button', { type: 'button', class: 'pv-link', onclick: () => { open.remove(); const holder = h('div'); box.append(holder); this.offload(holder, () => { try { const d = b.data({ ...v, roles: { Values: proj.flatMap(([, l]) => l) } }, ['Values'], ['Values'], ctx, after, { max: 500 }); holder.append(this.grid(d, [])); } catch (e) { passOn(e); holder.append(h('p', { class: 'pv-small pv-warn' }, (e as Error).message)); } }); } }, this.s.showData); box.append(open); }
    };
    if (!p || !p.js) { fallback(this.s.notShown); return { missed: 0, cut: false }; }
    if (p.r) { fallback(this.s.needsR); return { missed: 0, cut: false }; }
    // Columns group, measures are worked out; both in the order of their roles.
    const by = proj.map(([r]) => r), d = b.data(v, by, by, ctx, after, { max: 30000 });
    const fields: Field[] = [];
    let gi = 0;
    for (const [role, list] of proj) for (const x of list) {
      const ref = b.columnOf(x.field);
      if (ref) { const i = gi++; fields.push({ role, label: x.label, measure: false, type: b.col(ref)?.type ?? 'string', format: d.groups[i]?.format, values: d.rows.map(r => r[i]) }); }
    }
    d.measures.forEach((m, j) => fields.push({ role: m.role, label: m.label, measure: true, type: 'double', format: m.format, values: d.rows.map(r => r[d.groups.length + j]) }));
    const series = p.capabilities?.dataViewMappings?.[0]?.categorical?.values?.group?.by;
    const view = dataView(fields, d.rows.length, plainObjects(v.objects, this.colors()), series, p.capabilities?.dataViewMappings?.[0]);
    const frame = h('iframe', { class: 'pv-frame', sandbox: 'allow-scripts', title: p.name, referrerpolicy: 'no-referrer' }) as HTMLIFrameElement;
    frame.style.width = `${w}px`;
    frame.style.height = `${ht}px`;
    let settled = false, note: HTMLElement | undefined, extra = '';
    const blocked = new Set<string>();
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
        note?.remove();
        note = this.onlineNote(fill(this.s.webPictures, { hosts: [...blocked].join(', ') }), this.s.loadPictures, async () => {
          if (!(await this.askOnline('images', [...blocked]))) return;
          // Every visual on the page may use the same sites.
          this.redrawPage?.();
        });
        note.classList.add('pv-online-over');
        box.append(note);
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
    void (async () => {
      extra = (needsJQuery(p) ? (await import('./vendor/jquery.js')).default : '') + '\n' + (needsLodash(p) ? (await import('./vendor/lodash.js')).default : '');
      if (this.alive) frame.srcdoc = frameDocument(p, v.type, this.colors(), extra, [...this.allowed.images]);
    })();
    return { missed: d.missed, cut: d.truncated };
  }

  /** Q&A: the saved question, or one typed here, answered from the names of fields. */
  private qna(v: Visual, box: HTMLElement, w: number, ht: number, ctx: Ctx, after: Filter[], redraw: () => void, page: Page, applied: VisualFilters) {
    const saved = lit(v.objects?.hiddenProperties?.[0]?.properties?.savedUtterance) ?? lit(v.objects?.general?.[0]?.properties?.question);
    const out = h('div', { class: 'pv-qnaout' });
    const input = h('input', { type: 'search', class: 'pv-select pv-qna', value: typeof saved === 'string' ? saved : '', placeholder: this.s.qnaHint, 'aria-label': this.s.qnaHint }) as HTMLInputElement;
    const answer = () => this.offload(out, () => {
      out.replaceChildren();
      const q = input.value.trim();
      if (!q) return;
      const asked = askModel(this.file.model!, q);
      if (!asked) { out.append(h('p', { class: 'pv-small' }, this.s.qnaNone)); return; }
      try {
        // Values named in the question ("in Midwest") filter the answer.
        const c = asked.filters.length ? this.binding!.context(asked.filters, new Map(), ctx) : { ctx, after: [], missed: 0 };
        this.render(asked, out, w, Math.max(60, ht - 44), c.ctx, [...after, ...c.after], redraw, page, {
          filters: [...applied.filters, ...asked.filters.map(filter => ({ scope: this.s.exportVisualFilters, filter }))],
          picks: applied.picks, missed: applied.missed + c.missed,
        });
      } catch (e) { passOn(e); out.append(h('p', { class: 'pv-small pv-warn' }, (e as Error).message)); }
    });
    input.addEventListener('keydown', e => { if (e.key === 'Enter') answer(); });
    input.addEventListener('search', answer);
    box.append(input, out);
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
    const fmtTarget = b.formatOf(target.field), pct = res.kind === 'share';
    const val = (n: number) => (pct ? `${(n * 100).toFixed(1)}%` : show(n, fmtTarget) || String(Number(n.toPrecision(4))));
    const question = pct ? fill(this.s.kiShare, { target: res.target, value: res.targetValue ?? '' }) : fill(this.s.kiAverage, { target: res.target });
    const left = h('div', { class: 'pv-kilist', role: 'list' }), right = h('div', { class: 'pv-kidetail' });
    const pick = (x: Influence | undefined, btn?: HTMLElement) => {
      for (const n of left.querySelectorAll('button')) n.setAttribute('aria-pressed', String(n === btn));
      right.replaceChildren();
      if (!x) return;
      const parts = res.detail.get(x.field) ?? [];
      right.append(h('p', { class: 'pv-small' }, fill(pct ? this.s.kiShareBy : this.s.kiAverageBy, { target: res.target, value: res.targetValue ?? '', field: x.field })));
      const top = Math.max(...parts.map(p => Math.abs(p.value)), Math.abs(res.overall), 0);
      for (const p of parts.slice(0, 15)) {
        const bar = h('span', { class: 'pv-treebar' }), on = p.label === x.value;
        bar.style.width = `${top ? Math.max(1, (Math.abs(p.value) / top) * 100) : 0}%`;
        if (!on) bar.style.opacity = '0.45';
        right.append(h('div', { class: 'pv-kirow' }, h('span', { class: 'pv-treelabel' }, p.label), h('span', { class: 'pv-treeval' }, val(p.value)), h('span', { class: 'pv-treetrack' }, bar)));
      }
      right.append(h('p', { class: 'pv-small' }, fill(this.s.kiOverall, { value: val(res.overall) })));
    };
    if (!res.list.length) left.append(h('p', { class: 'pv-small' }, this.s.kiNone));
    for (const x of res.list) {
      const btn: HTMLElement = h('button', { type: 'button', class: 'pv-kiitem', role: 'listitem', 'aria-pressed': 'false', onclick: () => pick(x, btn) },
        h('span', {}, fill(x.step !== undefined ? this.s.kiUp : this.s.kiWhen, { field: x.field, value: x.value })),
        h('strong', {}, pct ? `${x.score.toFixed(2)}x` : `+${val(x.score)}`));
      left.append(btn);
    }
    box.append(h('p', { class: 'pv-kiq' }, question), h('div', { class: 'pv-ki' }, left, right));
    pick(res.list[0], left.querySelector('button') ?? undefined);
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
    const draw = (manual?: TreeStep[]) => {
      const total = b.query([], [{ name: 'v', expression: expr }], ctx);
      if (total.errors[0]) throw new DaxError(total.errors[0]);
      const { levels, cut } = treeLevels(v, b, expr, ctx, manual);
      const steps = levels.map(l => l.step);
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
        bar.style.backgroundColor = n < 0 ? palette[1] ?? '#e66c37' : palette[0];
        bar.style.width = (top ? Math.abs(n) / top * (mixed ? 50 : 100) : 0) + '%';
        if (mixed) bar.style[n < 0 ? 'right' : 'left'] = '50%';
        const raw = !fmt && typeof val === 'number' && !Number.isInteger(val) ? val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : show(val, fmt);
        const text = ru && typeof val === 'number' ? raw.replace(/,(?=\d{3}(?:\D|$))/g, '\u00a0').replace(/(\d)\.(?=\d)/g, '$1,') : raw;
        const row = h('div', { class: 'pv-treerow' }, h('button', { type: 'button', class: 'pv-treenode', title: label + ': ' + text, 'aria-pressed': String(on), onclick: click },
          h('span', { class: mixed ? 'pv-treetrack pv-mixed' : 'pv-treetrack' }, bar),
          h('span', { class: 'pv-treelabel' }, label), h('span', { class: 'pv-treeval' }, text)));
        if (options.length && !(on && steps[k+1])) {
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
      connectTree(tree, lit(props.connectorType) !== 'straight');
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
        return this.render({ ...v, type:'tableEx', roles:{ Values:[...(v.roles.Category ?? []), ...(v.roles.Group ?? []), ...v.roles.Values] } }, box, w, ht, ctx, after, redraw, page, applied);
      }
    }
    switch (v.type) {
      case 'card': case 'cardVisual': case 'multiRowCard': {
        const roles = Object.keys(v.roles), by = v.type === 'multiRowCard' ? ['Values'] : v.type === 'cardVisual' ? ['Rows'] : [];
        const cr = this.pointRules(v, 'labels', 'color'), rule = cr.rule ?? [...cr.byRef.values()][0] ?? v.objects?.labels?.find((o: Json) => o.properties?.color)?.properties?.color;
        const extra = rule ? inputsOf(rule).filter(i => !i.ref).flatMap(i => { const expression = b.ruleExpression(i.field); return expression ? [{ key: i.key, expression }] : []; }) : [];
        const d = b.data(v, by, roles, ctx, after, { max: 60, extra });
        const look = this.looker(d.rows, d.extra).at;
        // A card may show a column: its one value.
        const single = v.type === 'card' ? Object.values(v.roles).flat().map(x => b.columnOf(x.field)).find(x => x) : undefined;
        if (single && !d.measures.length) { const t = b.query([single], [], ctx, { max: 2 }); box.append(h('div', { class: 'pv-card' }, h('div', { class: 'pv-value' }, t.rows.length === 1 ? show(t.rows[0][0], b.col(single)?.format) : t.rows.length ? show(t.rows[0][0]) : ''))); return done(d); }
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
                return !format?.includes('%') && Math.abs(x) >= 1e4 ? short(x,format) : show(x,format);
              });
            });
          });
          box.dataset.cardMeasures = String(d.measures.length);
        }
        const wrap = h('div', { class: 'pv-cards' });
        const labels = visualStyle(v, 'labels'), category = visualStyle(v, 'categoryLabels');
        const showCategory = lit(category.show) !== false;
        const ratio = Math.max(.6,Math.min(1.4,(w+12) / Math.max(1,v.w)));
        const px = Number(lit(labels.fontSize)) * 4/3 * ratio;
        const card = visualStyle(v,'card'), accent = paintOf(card.barColor, col);
        if (accent && v.type === 'multiRowCard') wrap.style.borderLeft = Math.max(1,Number(lit(card.barWeight) ?? 3)) + 'px solid ' + accent;
        const size = Math.max(13, Math.min(40, ht * (v.type === 'card' ? 0.4 : 0.3) / Math.max(1, v.type === 'multiRowCard' ? Math.min(3, d.rows.length) : 1), (w / Math.max(1, v.type === 'card' ? 1 : d.measures.length)) / 5));
        if (!d.rows.length) d.rows.push([...d.groups.map(() => null), ...d.measures.map(() => null)]);
        for (const r of d.rows) {
          const row = h('div', { class: 'pv-cardrow' });
          if (d.groups.length) row.append(h('div', { class: 'pv-cardname' }, d.groups.map((g, i) => show(r[i], g.format)).join(' · ')));
          d.measures.forEach((m, i) => {
            const x = r[d.groups.length + i], f = this.fmtOf(d, i, r), n = h('div', { class: 'pv-value' }, m.error ? '—' : typeof x === 'number' && !(f && /%/.test(f)) && Math.abs(x) >= 1e4 ? short(x, f) : show(x, f));
            const desired = px || (v.type === 'card' ? Math.max(16,ht*.42) : size);
            const limit = Math.max(11,Math.min(ht * (showCategory ? .59 : .86), w / Math.max(1, (n.textContent?.length || 1)*.57)));
            n.style.fontSize = Math.min(desired,limit)+'px';
            fontFor(n,lit(labels.fontFamily));
            const c = rule && colorOf(rule, look(r), this.colors());
            if (c) n.style.color = c;
            if (m.error) n.title = fill(this.s.formulaFailed, { why: m.error }); else n.title = show(x, f);
            const caption = h('div',{class:'pv-label'},m.label);
            caption.style.fontSize = Math.max(10,Number(lit(category.fontSize) ?? 10)*ratio*4/3) + 'px';
            fontFor(caption,lit(category.fontFamily));
            row.append(h('div', { class: 'pv-card' }, n, showCategory ? caption : null));
          });
          wrap.append(row);
        }
        box.append(wrap);
        return done(d);
      }
      case 'kpi': {
        const d = b.data(v, [], ['Indicator', 'Goal'], ctx, after);
        // The indicator is the last point of the trend.
        const trend = b.data(v, ['TrendLine'], ['Indicator', 'Goal'], ctx, after);
        if (failed(d)) return done(d);
        trend.rows.sort((x, y) => b.sorter(trend.groups[0]?.ref ?? { table: '', column: '' })(x[0], y[0]));
        const iv = d.measures.findIndex(m => m.role === 'Indicator'), g = d.measures.findIndex(m => m.role === 'Goal'), k = trend.groups.length;
        const last = trend.rows.filter(r => r[k + iv] !== null).at(-1), val = last ? last[k + iv] : null, goal = g >= 0 && last ? last[k + g] : null;
        if (val == null && goal == null) return done(trend);
        const a = toNum(val), z = toNum(goal), big = h('div', { class: 'pv-value' }, typeof val === 'number' ? short(val, d.measures[iv]?.format) : show(val));
        big.style.fontSize = `${Math.max(16, Math.min(38, ht * 0.3))}px`;
        if (a !== null && z !== null) big.classList.add(a >= z ? 'pv-good' : 'pv-bad');
        if (trend.rows.length > 1 && ht > 70) {
          const line: Series = { name: '', values: trend.rows.map(r => toNum(r[k + iv])), color: col[0], format: d.measures[iv]?.format };
          const back = axisChart({ labels: trend.rows.map(r => show(r[0], trend.groups[0]?.format)), series: [line], w, h: ht, legend: false }, { area: true });
          back.classList.add('pv-back');
          box.append(back);
        }
        box.append(h('div', { class: 'pv-card pv-kpi' }, big, h('div', { class: 'pv-label' }, z !== null ? `${d.measures[g].label}: ${short(z, d.measures[g].format)}${a !== null && z ? ` (${a >= z ? '+' : ''}${(((a - z) / Math.abs(z)) * 100).toFixed(1)}%)` : ''}` : d.measures[iv]?.label ?? '')));
        return done(d);
      }
      case 'gauge': {
        const d = b.data(v, [], ['Y', 'MinValue', 'MaxValue', 'TargetValue'], ctx, after);
        if (failed(d)) return done(d);
        const get = (r: string) => { const i = d.measures.findIndex(m => m.role === r); return i < 0 ? null : toNum(d.rows[0]?.[i] ?? null); };
        const y = get('Y'), f = d.measures[0]?.format;
        box.append(gauge(y, get('MaxValue') ?? (f && /%/.test(f) ? 1 : (y ?? 0) * 2), get('TargetValue'), w, ht, col[0], f));
        return done(d);
      }
      case 'slicer': case 'advancedSlicerVisual': case 'listSlicer': return this.slicer(v, box, ctx, redraw, page);
      case 'textSlicer': return this.textSlicer(v, box, ctx, redraw, page);
      case 'table': case 'tableEx': {
        const proj = Object.values(v.roles).flat(), rules = this.cellRules(v), d = b.data({ ...v, roles: { Values: proj } }, ['Values'], ['Values'], ctx, after, { max: 2000, extra: rules.extra });
        this.sortRows(v, d);
        const refOf = (label: string) => proj.find(x => x.label === label)?.ref ?? '';
        const heads = [...d.groups, ...d.measures].map(x => refOf(x.label));
        const button = h('button', { type: 'button', class: 'pv-btn pv-xlsx', title: this.s.exportExcelTitle, 'aria-label': this.s.exportExcelTitle, onclick: () => void this.exportTableXlsx(v, page, ctx, after, applied, button) }, 'Excel');
        box.append(h('div', { class: 'pv-tabletools' }, button));
        const grid = this.grid(d, proj.map(x => x.label), this.painter(rules, d, d.extra, ref => heads.indexOf(ref)), refOf);
        if (lit(visualStyle(v, 'values').wordWrap) !== false) grid.classList.add('pv-wrap-values');
        if (lit(visualStyle(v, 'columnHeaders').wordWrap) !== false) grid.classList.add('pv-wrap-head');
        box.append(grid);
        return done(d);
      }
      case 'pivotTable': return this.matrix(v, box, ctx, after, applied);
      case 'pieChart': case 'donutChart': case 'treemap': case 'funnel': {
        const pr = this.pointRules(v), by = v.type === 'treemap' ? ['Group'] : ['Category'], d = b.data(v, by.concat('Series').slice(0, v.roles[by[0]]?.length ? 1 : 2), ['Y', 'Values'], ctx, after, { levels: 1, max: 1000, extra: pr.extra });
        if (failed(d)) return done(d);
        const k = d.groups.length;
        if (!k) { // Several measures, one slice each.
          const refs = d.measures.map(m => Object.values(v.roles).flat().find(p => p.label === m.label)?.ref ?? ''), fixed = refs.map((r, i) => { const c = pr.byRef.get(r); return (c && colorOf(c, () => undefined, this.colors())) || col[i % col.length]; });
          const c: ChartData = { labels: d.measures.map(m => m.label), series: [{ name: '', values: d.measures.map((_, i) => toNum(d.rows[0]?.[i] ?? null)), color: col[0], colors: v.type === 'funnel' ? fixed : undefined, format: d.measures[0]?.format }], w, h: ht, colors: fixed };
          box.append(v.type === 'treemap' ? treemap(c, {}) : v.type === 'funnel' ? axisChart(c, { horizontal: true }) : pieChart(c, { donut: v.type === 'donutChart' }));
          return done(d);
        }
        if (v.type === 'funnel' && !v.sort.length) d.rows.sort((x, y) => b.sorter(d.groups[0].ref)(x[0], y[0])); else this.sortRows(v, d, true);
        if (!d.rows.length) return this.empty(box, d);
        const look = this.looker(d.rows, d.extra).at, ruled = pr.rule || pr.byValue.size ? d.rows.map((r, i) => colorOf(pr.byValue.get(String(r[0])) ?? pr.rule, look(r), this.colors()) ?? col[i % col.length]) : undefined;
        const c: ChartData = { labels: d.rows.map(r => show(r[0], d.groups[0].format) || '(blank)'), series: [{ name: d.measures[0]?.label ?? '', values: d.rows.map(r => toNum(r[k])), color: col[0], format: d.measures[0]?.format }], w, h: ht, colors: ruled ?? col };
        const o = this.picker(d, redraw, v);
        box.dataset.dimension = this.dimension(d.groups[0].ref);
        if (k === 1) chartChoices.set(box,{ref:d.groups[0].ref, values:d.rows.map(r=>r[0])});
        box.append(v.type === 'treemap' ? treemap(c, o) : v.type === 'funnel' ? axisChart(c, { ...o, horizontal: true }) : pieChart(c, { ...o, donut: v.type === 'donutChart' }));
        return done(d);
      }
      case 'scatterChart': {
        const axes = ['X','Y','Size'];
        const by = ['Category','Series',...axes].filter(role => v.roles[role]?.some(p => b.columnOf(p.field)));
        const d = b.data(v, by, axes, ctx, after, { levels: 1, max: 3000 });
        if (failed(d)) return done(d);
        const k = d.groups.length, at = (role: string) => {
          const i = d.measures.findIndex(m => m.role === role);
          return i < 0 ? by.indexOf(role) : k+i;
        };
        const ix = at('X'), iy = at('Y'), iz = at('Size'), series = by.indexOf('Series');
        const fields = [...d.groups,...d.measures], categories = [...new Set(d.rows.map(r=>r[ix]))];
        const labels = categories.every(x=>typeof x === 'string') ? categories.map(String).sort() : undefined;
        const ser = [...new Set(d.rows.map(r => show(r[series])))], dots: Dot[] = [];
        for (const r of d.rows) {
          const x = labels ? labels.indexOf(String(r[ix])) : toNum(r[ix] ?? null), y = toNum(r[iy] ?? null);
          if (x === null || y === null) continue;
          const label = d.groups.map((g, i) => show(r[i], g.format)).join(' · ');
          dots.push({ x, y, size: iz < 0 ? null : toNum(r[iz]), label, color: col[ser.indexOf(show(r[series])) % col.length], tip: fields.map((m, i) => m.label+': '+show(r[i], m.format)).join('\n') });
        }
        if (!dots.length) return this.empty(box, d);
        box.append(scatter(dots, w, ht, fields[ix]?.format, fields[iy]?.format, labels));
        return done(d);
      }
    }
    const kind = AXIS[v.type];
    if (kind && v.roles.Category?.length && v.roles.Rows?.some(p => b.columnOf(p.field))) return this.multiples(v, box, w, ht, ctx, after, redraw, kind);
    if (kind) return this.axis(v, box, w, ht, ctx, after, redraw, kind);
    if (MAPS.test(v.type) || (v.roles.latitude && v.roles.longitude)) { const r = this.mapVisual(v, box, w, ht, ctx, after, redraw); if (r) return r; }
    const pkg = this.file.report!.custom.get(v.type);
    if (pkg && this.previewOnly) return {missed:0,cut:false};
    if (pkg) return this.customVisual(v, pkg, box, w, ht, ctx, after, redraw);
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
      if (!d.rows.length) return this.empty(box, d);
      // Waterfall steps accumulate in category order (for example, Jan–Dec), not by delta size.
      if (d.groups.length) this.sortRows(v, d);
      const k = d.groups.length;
      box.append(waterfall(d.rows.map(r => (k ? show(r[0], d.groups[0].format) || '(blank)' : d.measures[0].label)), d.rows.map(r => toNum(r[k]) ?? 0), w, ht, this.s.total, d.measures[0]?.format));
      return done(d);
    }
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

  private drillOn?: (value: Value) => void;
  /** Small multiples: the same chart once per value of a field, in a grid. */
  private multiples(v: Visual, box: HTMLElement, w: number, ht: number, ctx: Ctx, after: Filter[], redraw: () => void, kind: AxisKind) {
    const b = this.binding!, p = v.roles.Rows!.find(x => b.columnOf(x.field))!, ref = b.columnOf(p.field)!;
    const layout = v.objects?.smallMultiplesLayout?.[0]?.properties ?? {}, most = Number(lit(layout.maxSmallMultiples?.expr ?? layout.maxSmallMultiples) ?? 0) || 9;
    const vals = b.query([ref], [], ctx, { max: 500 }).rows.map(r => r[0]).sort(b.sorter(ref)).slice(0, Math.min(most, 24));
    const cols = Math.max(1, Math.min(vals.length, Number(lit(layout.columnCount?.expr ?? layout.columnCount) ?? 0) || Math.ceil(Math.sqrt(vals.length * (w / Math.max(1, ht)))))), rows = Math.ceil(vals.length / cols);
    const cw = Math.max(80, w / cols - 6), ch = Math.max(70, ht / rows - 22);
    const grid = h('div', { class: 'pv-multi' });
    grid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    let missed = 0, cut = false;
    vals.forEach((x, i) => {
      const cell = h('div', { class: 'pv-multicell' }), inner = h('div');
      cell.append(h('div', { class: 'pv-multihead' }, show(x, b.col(ref)?.format) || '(blank)'), inner);
      grid.append(cell);
      try {
        const r = this.axis({ ...v, id: `${v.id}#${i}`, roles: { ...v.roles, Rows: [] } }, inner, cw, ch, b.engine.context([{ ...ref, values: [x] }], ctx), after, redraw, kind);
        missed = Math.max(missed, r.missed); cut ||= r.cut;
      } catch (e) { passOn(e); inner.append(h('p', { class: 'pv-small pv-warn' }, fill(this.s.formulaFailed, { why: (e as Error).message }))); }
    });
    box.append(grid);
    return { missed, cut };
  }

  private axis(v: Visual, box: HTMLElement, w: number, ht: number, ctx: Ctx, after: Filter[], redraw: () => void, kind: AxisKind) {
    const b = this.binding!, col = this.colors();
    const cat = v.roles.Category?.length ? 'Category' : v.roles.Rows?.length ? 'Rows' : 'Category';
    const levels = (v.roles[cat] ?? []).filter(p => b.columnOf(p.field)), active = levels.filter(p => p.active);
    // A hierarchy on the axis can be drilled: up and down a level, or into one value by double click.
    const dr = this.drill.get(v.id) ?? { level: Math.max(0, active.length ? levels.indexOf(active.at(-1)!) : 0), into: [] };
    const hlCtx = this.hl;
    for (const x of dr.into) { ctx = b.engine.context([{ ...x.ref, values: [x.value] }], ctx); }
    const vv: Visual = { ...v, roles: { ...v.roles, [cat]: levels.length ? [levels[Math.min(dr.level, levels.length - 1)]] : [] } };
    if (levels.length > 1) {
      const set = (n: typeof dr) => { this.drill.set(v.id, n); redraw(); };
      box.append(h('div', { class: 'pv-drillbar' },
        h('button', { type: 'button', class: 'pv-link', disabled: dr.level === 0, title: this.s.drillUp, 'aria-label': this.s.drillUp, onclick: () => set({ level: dr.level - 1, into: dr.into.slice(0, Math.max(0, dr.into.length - 1)) }) }, '↑'),
        h('button', { type: 'button', class: 'pv-link', disabled: dr.level >= levels.length - 1, title: this.s.drillDown, 'aria-label': this.s.drillDown, onclick: () => set({ level: dr.level + 1, into: dr.into }) }, '↓'),
        h('span', { class: 'pv-small' }, [...dr.into.map(x => show(x.value)), levels[Math.min(dr.level, levels.length - 1)].label].join(' › '))));
      this.drillOn = (value: Value) => { const ref = b.columnOf(levels[dr.level].field)!; if (dr.level < levels.length - 1) set({ level: dr.level + 1, into: [...dr.into, { key: pickKey(ref), ref, value }] }); };
    } else this.drillOn = undefined;
    const pr = this.pointRules(v), d = b.data(vv, [cat, 'Series'], ['Y', 'Y2'], ctx, after, { levels: 1, max: 5000, extra: pr.extra });
    let hld: typeof d | undefined;
    if (hlCtx) { let hc = hlCtx; for (const x of dr.into) hc = b.engine.context([{ ...x.ref, values: [x.value] }], hc); hld = b.data(vv, [cat, 'Series'], ['Y', 'Y2'], hc, after, { levels: 1, max: 5000 }); }
    const errs = d.measures.filter(m => m.error);
    if (errs.length) box.append(h('p', { class: 'pv-small pv-warn' }, fill(this.s.formulaFailed, { why: errs[0].error! })));
    if (errs.length && errs.length === d.measures.length) return { missed: d.missed, cut: false };
    if (!d.rows.length) return this.empty(box, d);
    const hasCat = (vv.roles[cat] ?? []).some(p => b.columnOf(p.field)), hasSer = (v.roles.Series ?? []).some(p => b.columnOf(p.field)), k = d.groups.length;
    const series: Series[] = [];
    const legendValues: Value[] = [];
    let labels: string[], cats: Value[];
    if (hasCat) {
      const c = b.sorter(d.groups[0].ref), type = b.col(d.groups[0].ref)?.type, f = v.sort[0], fr = f && b.columnOf(f.field), onCat = fr && fr.table === d.groups[0].ref.table && fr.column === d.groups[0].ref.column;
      const sums = new Map<string, { v: Value; sum: number }>();
      const m = f && !onCat ? Math.max(0, d.measures.findIndex(x => Object.values(v.roles).flat().some(p => p.label === x.label && JSON.stringify(p.field) === JSON.stringify(f.field)))) : 0;
      for (const r of d.rows) { const l = show(r[0], d.groups[0].format), s = sums.get(l), n = toNum(r[k + m]) ?? 0; if (s) s.sum += n; else sums.set(l, { v: r[0], sum: n }); }
      const list = [...sums.values()], line = kind.line === 'all' || kind.area, steady = line && (type === 'dateTime' || type === 'int' || type === 'double'), along = steady || onCat || (!f && (line || type === 'dateTime' || type === 'int' || !!b.col(d.groups[0].ref)?.sortBy));
      // Sorted by a column that is not on the axis: by its smallest value in each category.
      const other = f && !onCat && (f.field.kind === 'column' || f.field.kind === 'level') && fr ? this.orderBy(d.groups[0].ref, fr, ctx) : undefined;
      if (other) list.sort((x, y) => compare(other.get(show(x.v)) ?? null, other.get(show(y.v)) ?? null) * (f.desc ? -1 : 1));
      else list.sort((x, y) => (along ? c(x.v, y.v) * (onCat && f.desc && !steady ? -1 : 1) : (y.sum - x.sum) * (f && !f.desc ? -1 : 1)));
      cats = list.map(x => x.v);
      labels = cats.map(x => show(x, d.groups[0].format) || '(blank)');
    } else { cats = [null]; labels = ['']; }
    const index = new Map(labels.map((l, i) => [l, i])), lab = (r: Value[]) => (hasCat ? show(r[0], d.groups[0].format) || '(blank)' : '');
    const palette = this.colors(), refOfSeries: string[] = [];
    const refsByColumn = [...d.groups,...d.measures].map(x =>
      Object.values(vv.roles).flat().find(p => p.label === x.label)?.ref);
    const look = this.looker(d.rows,d.extra,ref => refsByColumn.indexOf(ref)).at;
    const add = (name: string, mi: number, pick: (r: Value[]) => boolean, color: string) => {
      const m = d.measures[mi], values = new Array<number | null>(labels.length).fill(null);
      for (const r of d.rows) if (pick(r)) { const i = index.get(lab(r)); if (i !== undefined) values[i] = toNum(r[k + mi]); }
      const second = m.role === 'Y2';
      let hl: (number | null)[] | undefined;
      if (hld) { hl = new Array<number | null>(labels.length).fill(0); for (const r of hld.rows) if (pick(r)) { const i = index.get(lab(r)); if (i !== undefined) hl[i] = toNum(r[k + mi]); } }
      // A colour per point from a rule, when the chart has no legend to colour by.
      let colors: (string | undefined)[] | undefined;
      if ((pr.rule || pr.byValue.size) && !hasSer) { colors = new Array(labels.length); for (const r of d.rows) if (pick(r)) { const i = index.get(lab(r)); if (i !== undefined) colors[i] = colorOf(pr.byValue.get(String(r[0])) ?? pr.rule, look(r), palette); } }
      const own = vv.roles.Y?.concat(vv.roles.Y2 ?? []).find(p => p.label === m.label)?.ref, fixed = !hasSer && own && pr.byRef.get(own);
      if (fixed) color = colorOf(fixed, () => undefined, palette) ?? color;
      else if (!hasSer && !second) color = paintOf(visualStyle(v,'dataPoint').fill,palette) ?? color;
      const line = visualStyle(v, 'lineStyles',name);
      const stroke = String(lit(line.lineStyle) ?? '').toLowerCase();
      const dash = stroke === 'dashed' ? '6 4' : stroke === 'dotted' ? '2 3' : undefined;
      const strokeWidth = Number(lit(line.strokeWidth)) || undefined;
      const marker = lit(line.showMarker) === true;
      const stepped = lit(line.stepped) === true;
      refOfSeries.push(own ?? '');
      series.push({ hl, colors, name, values, color, marker, stepped, dash, strokeWidth, format: this.fmtOf(d, mi, d.rows.find(pick)), line: kind.line === 'all' || (kind.line === 'second' && second), second: second && kind.line === 'second' && d.measures.some(x => x.role === 'Y') });
    };
    const si = hasCat ? 1 : 0;
    d.measures.forEach((m, mi) => {
      if (m.error) return;
      if (hasSer && !(kind.line === 'second' && m.role === 'Y2')) {
        const c = b.sorter(d.groups[si].ref), names = [...new Map(d.rows.map(r => [show(r[si]), r[si]])).values()].sort(c).slice(0, 40);
        // A rule on the legend gives each series one colour, from its first row.
        for (const n of names) {
          legendValues.push(n);
          const rule = pr.byValue.get(String(n)), first = rule && d.rows.find(r => compare(r[si], n) === 0); add(show(n, d.groups[si].format) || '(blank)', mi, r => compare(r[si], n) === 0, (first && colorOf(rule, look(first), palette)) || col[series.length % col.length]); }
      } else add(m.label, mi, () => true, col[series.length % col.length]);
    });
    const refs = this.refLines(v, series, refOfSeries, palette);
    // A forecast carries the line on past the last category.
    const fc = hasCat && !hasSer ? this.forecastOf(v) : undefined, first = series.find(s => s.line);
    if (fc && first && kind.line === 'all') {
      const n = labels.length, upto = n - Math.min(fc.ignore, n - 3), known = first.values.slice(0, upto).filter((x): x is number => x !== null);
      const f = known.length === upto ? forecast(known, fc.length + n - upto, fc.confidence, fc.season) : undefined;
      if (f) {
        labels = [...labels, ...futureLabels(cats, fc.length, d.groups[0].format)];
        for (const s of series) s.values = [...s.values, ...new Array<number | null>(fc.length).fill(null)];
        const at = (list: number[]) => labels.map((_, i) => (i === upto - 1 ? known.at(-1)! : i >= upto ? list[i - upto] ?? null : null));
        refs.push({ values: at(f.values), band: { lo: at(f.lo), hi: at(f.hi) }, color: first.color, label: this.s.forecast });
      }
    }
    const legend = visualStyle(v,'legend');
    const valueAxis = visualStyle(v,'valueAxis'), categoryAxis = visualStyle(v,'categoryAxis');
    const dataLabels = visualStyle(v,'labels');
    const axisTitle = (style: Json, fallback: string) => {
      const custom = lit(style.titleText);
      if ((lit(style.showAxisTitle) ?? !!custom) !== true) return;
      const text = typeof custom === 'string' && custom.trim() ? custom : fallback;
      const size = Math.max(9,Math.min(22,(Number(lit(style.titleFontSize))||9)*4/3));
      return text ? {text,size,color:paintOf(style.titleColor,palette)} : undefined;
    };
    const gradient = !hasSer && lit(legend.show) !== false && lit(legend.showGradientLegend) === true
      ? gradientOf(pr.rule,look(d.rows[0]),palette) : undefined;
    const gradientInput = gradient && inputsOf(pr.rule)[0];
    const gradientFormat = gradientInput && !gradientInput.ref ? b.formatOf(gradientInput.field) : undefined;
    const precision = lit(dataLabels.labelPrecision);
    const units = lit(dataLabels.labelDisplayUnits);
    const c: ChartData = { labels, series, w, h: ht, legend: lit(legend.show) !== false && (hasSer || d.measures.length > 1) };
    const o: BarOptions = {
      horizontal: kind.horizontal, stack: kind.stack, area: kind.area, labels: this.labelsOn(v), refs,
      logarithmic: lit(valueAxis.logAxisScale) === true,
      hideValues: lit(valueAxis.show) === false,
      hideCategory: lit(categoryAxis.show) === false,
      language:this.o.language,
      categoryTitle:axisTitle(categoryAxis,vv.roles[cat]?.[0]?.label ?? ''),
      valueTitle:axisTitle(valueAxis, d.measures.filter(m => m.role === 'Y').map(m=>m.label).join(', ')),
      gradient:gradient && { stops:gradient, format:gradientFormat ?? series[0]?.format, below:lit(legend.position)==='Bottom' },
      precision:typeof precision === 'number' && precision >= 0 ? precision : undefined,
      displayUnits:typeof units === 'number' && units>0 ? units : undefined,
      totalLabels: lit(visualStyle(v,'totals').show) === true,
    };
    // An expanded hierarchy can use the same parent as the legend. Keep a
    // separate band for each (parent, child), rather than stacking all parents.
    const grouped = hasCat && hasSer && dr.level > 0 && !dr.into.length && !this.drill.has(v.id)
      && active.length > 1 && active[0].ref === v.roles.Series[0]?.ref && d.measures.length === 1
      && series.length === legendValues.length && !kind.horizontal && !kind.area && !series.some(s => s.line);
    if (grouped) {
      const bands = series.flatMap((s,group) => cats.flatMap((_,child) => s.values[child] == null ? [] : [{group,child}]));
      c.labels = bands.map(band => labels[band.child]);
      o.categoryGroups = bands.map(band => series[band.group].name);
      c.series = series.map((s,group) => ({
        ...s, values: bands.map(band => group === band.group ? s.values[band.child] : null),
        hl: s.hl && bands.map(band => group === band.group ? s.hl![band.child] : null),
      }));
      const keys = [pickKey(d.groups[0].ref), pickKey(d.groups[1].ref)];
      o.onPick = i => {
        const band = bands[i];
        const values = [cats[band.child],legendValues[band.group]];
        const clear = keys.every((key,j) => this.picks.get(key)?.length === 1 && compare(this.picks.get(key)![0], values[j]) === 0);
        keys.forEach((key,j) => {
          if (clear) { this.picks.delete(key); this.pickFrom.delete(key); }
          else { this.picks.set(key,[values[j]]); this.pickFrom.set(key,v.id); }
        });
        redraw();
      };
    } else if (hasCat) {
      const key = pickKey(d.groups[0].ref), now = this.picks.get(key);
      if (now) o.picked = new Set(cats.map((x, i) => (now.some(n => compare(n, x) === 0) ? i : -1)).filter(i => i >= 0));
      o.onPick = i => { if (i >= cats.length) return; if (now?.length === 1 && compare(now[0], cats[i]) === 0) { this.picks.delete(key); this.pickFrom.delete(key); } else { this.picks.set(key, [cats[i]]); this.pickFrom.set(key, v.id); } redraw(); };
    }
    const chart = axisChart(c, o);
    if (hasCat && !grouped && d.groups[0]) {
      box.dataset.dimension = this.dimension(d.groups[0].ref);
      chartChoices.set(box,{ref:d.groups[0].ref, values:cats});
    }
    if (this.drillOn && hasCat) { const go = this.drillOn; chart.addEventListener('dblclick', e => { const g = (e.target as Element).closest('g.pv-click') as SVGGElement | null; const i = g ? Number(g.dataset.i) : NaN; if (Number.isFinite(i)) go(cats[i]); }); }
    box.append(chart);
    return { missed: d.missed, cut: d.truncated };
  }

  private slicer(v: Visual, box: HTMLElement, ctx: Ctx, redraw: () => void, page: Page) {
    const b = this.binding!, p = (v.roles.Values ?? Object.values(v.roles)[0])?.[0], ref = p && b.columnOf(p.field), col = ref && b.col(ref);
    if (!ref || !col) { box.append(h('p', { class: 'pv-small' }, this.s.notShown)); return { missed: 0, cut: false }; }
    const key = pickKey(ref), res = b.query([ref], [], ctx, { max: 5000 }), fmt = col.format, c = b.sorter(ref), all = res.rows.map(r => r[0]);
    all.sort(c);
    let now = this.picks.get(key);
    if (!now && !this.hasPick(v, page)) now = this.savedChoice(v, ref, all);
    const set = (list: Value[] | undefined) => {
      this.setSlicer(v, page, key, list && (res.truncated || list.length < all.length) ? list : undefined);
      redraw();
    };
    const has = (x: Value) => !!now?.some(n => compare(n, x) === 0), name = v.titleShown === true && v.title ? v.title : p.label, label = (x: Value) => show(x, fmt) || '(blank)';
    const wrap = h('div', { class: 'pv-slicer', role: 'group', 'aria-label': name });
    // A preset or user selection is a hard boundary. A numeric what-if
    // slider is handled separately by its displayed parameter values.
    if (this.o.enableGo) {
      const permitted = now ? all.filter(has) : all;
      slicerChoices.set(box,{ref,values:permitted,labels:permitted.map(label),active:!!now});
    }
    const header = lit(v.objects?.header?.[0]?.properties?.show) !== false;
    const head = h('div', { class: 'pv-title pv-slicehead' }, header && v.titleShown !== true ? name : '');
    const dropdown = String(lit(v.objects?.data?.[0]?.properties?.mode) ?? '') === 'Dropdown';
    if (now && !dropdown) head.append(h('button', { type: 'button', class: 'pv-link', onclick: () => set(undefined) }, this.s.clear));
    if (head.textContent) wrap.append(head);
    const mode = String(lit(v.objects?.data?.[0]?.properties?.mode) ?? ''), numeric = col.type === 'int' || col.type === 'double' || col.type === 'decimal';
    const horizontal = String(lit(v.objects?.general?.[0]?.properties?.orientation) ?? '0') === '1' || v.type === 'advancedSlicerVisual';
    if (/^Relative/.test(mode)) {
      // "Last 12 months": said with the dates it keeps; not offered, as they move with the data.
      head.querySelector('button')?.remove();
      const f = slicerFilter(v), span = f && b.bounds(f), day = (x: Value) => show(x, col.format ?? 'yyyy-mm-dd');
      wrap.append(h('p', { class: 'pv-small' }, relative(f) ?? (f ? this.s.notShown : this.s.all)), ...(span ? [h('p', { class: 'pv-small pv-dimtext' }, `${day(span[0])} – ${day(span[1])}`)] : []));
      box.append(wrap);
      return { missed: 0, cut: false };
    }
    if (mode === 'Between' || (!mode && (col.type === 'dateTime' || (numeric && v.objects?.data?.[0]?.properties?.numericStart)))) {
      // A range: two boxes, from and to.
      const values = all.filter(x => x !== null), date = col.type === 'dateTime';
      if (!values.length) { box.append(wrap); return { missed: 0, cut: false }; }
      const chosen = now?.filter(x => x !== null) ?? values, lo = chosen[0], hi = chosen.at(-1);
      const iso = (x: Value) => (x instanceof DateTime ? String(x).slice(0, 10) : String(x));
      if (this.o.enableGo) slicerChoices.set(box,{ref,values:chosen,labels:chosen.map(iso),active:!!now});
      const input = (val: Value, aria: string) => h('input', { type: date ? 'date' : 'number', class: 'pv-range', value: iso(val), min: iso(values[0]), max: iso(values.at(-1)!), 'aria-label': `${name}: ${aria}`, onchange: () => apply() });
      const from = input(lo, this.s.from), to = input(hi ?? null, this.s.to);
      const read = (el: HTMLInputElement, d: Value) => (el.value === '' ? d : date ? DateTime.of(...(el.value.split('-').map(Number) as [number, number, number])) : Number(el.value));
      const apply = () => { const a = read(from, values[0]), z = read(to, values.at(-1)!); set(values.filter(x => compare(x, a) >= 0 && compare(x, z) <= 0)); };
      // One value chosen, as in a what-if slider: one box.
      if (chosen.length === 1 && !date) {
        const one = h('input', { type: 'number', class: 'pv-range', value: iso(lo), min: iso(values[0]), max: iso(values.at(-1)!), 'aria-label': name, onchange: () => {
          const n = Number(one.value), best = values.reduce((a, x) => (Math.abs(Number(x) - n) < Math.abs(Number(a) - n) ? x : a), values[0]);
          set([best]);
        } });
        const slider = visualStyle(v,'slider');
        if (lit(slider.show) && values.length > 1) {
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
          track.style.accentColor = paintOf(slider.color, this.colors()) ?? 'var(--pv-accent)';
          track.oninput = () => {
            const item = values[Number(track.value)];
            one.value = iso(item);
            track.setAttribute('aria-valuetext',label(item));
          };
          track.onchange = () => set([values[Number(track.value)]]);
          const ticks = h('div',{class:'pv-slider-ticks','aria-hidden':true});
          if (values.length <= 16) for (const x of values) ticks.append(h('span',{},label(x)));
          wrap.append(track,ticks);
        }
        wrap.append(h('div', { class: 'pv-rangebox' }, one));
      } else wrap.append(h('div', { class: 'pv-rangebox' }, from, h('span', {}, '–'), to));
      box.append(wrap);
      return { missed: 0, cut: res.truncated };
    }
    if (mode === 'Dropdown') {
      const sel = h('select', { class: 'pv-select', 'aria-label': name, onchange: (e: Event) => { const k = Number((e.target as HTMLSelectElement).value); set(k < 0 ? undefined : [all[k]]); } });
      const items = visualStyle(v,'items');
      sel.style.backgroundColor = paintOf(items.background,this.colors()) ?? '';
      sel.style.color = paintOf(items.fontColor,this.colors()) ?? '';
      sel.append(h('option', { value: -1 }, this.s.all));
      all.slice(0, 2000).forEach((x, k) => sel.append(h('option', { value: k, selected: now?.length === 1 && compare(now[0], x) === 0 }, label(x))));
      if (now && now.length > 1) sel.append(h('option', { value: -2, selected: true, disabled: true }, `${now.length}`));
      wrap.append(sel);
      box.append(wrap);
      return { missed: 0, cut: res.truncated };
    }
    const toggle = (x: Value, on: boolean) => {
      const cur = now ?? [];
      const next = on ? [...cur, x] : cur.filter(n => compare(n, x) !== 0);
      set(next.length ? next : undefined);
    };
    if (horizontal) {
      const row = h('div', { class: 'pv-tiles' });
      for (const x of all.slice(0, 200)) row.append(h('button', { type: 'button', class: 'pv-tile', 'aria-pressed': String(has(x)), onclick: () => toggle(x, !has(x)) }, label(x)));
      wrap.append(row);
    } else for (const x of all.slice(0, 500)) {
      wrap.append(h('label', { class: 'pv-opt' }, h('input', { type: 'checkbox', checked: has(x), onchange: (e: Event) => toggle(x, (e.target as HTMLInputElement).checked) }), label(x)));
    }
    box.append(wrap);
    return { missed: 0, cut: false };
  }

  /** A search box: the page keeps the values that contain the text typed. */
  private textSlicer(v: Visual, box: HTMLElement, ctx: Ctx, redraw: () => void, page: Page) {
    const b = this.binding!, p = (v.roles.Values ?? Object.values(v.roles)[0])?.[0], ref = p && b.columnOf(p.field);
    if (!p) {
      // An unbound input has no filter target. Keep its text local.
      const input = h('input', { type:'text', class:'pv-select', placeholder:this.s.search, 'aria-label':v.title || this.s.search });
      box.append(input);
      return { missed:0, cut:false };
    }
    if (!ref || !b.col(ref)) { box.append(h('p', { class: 'pv-small' }, this.s.notShown)); return { missed: 0, cut: false }; }
    const key = pickKey(ref), typed = this.typed.get(key) ?? '';
    const input = h('input', { type: 'search', class: 'pv-select', value: typed, placeholder: this.s.search, 'aria-label': v.title ?? p.label }) as HTMLInputElement;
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
          this.setSlicer(v, page, key, all.filter(x => show(x).toLowerCase().includes(t)), input.value);
        } catch (e) {
          if (this.alive && input.isConnected) box.append(h('p', { class: 'pv-warn', role: 'alert' }, fill(this.s.formulaFailed, { why: (e as Error).message })));
          return;
        }
      }
      redraw();
    };
    input.addEventListener('keydown', e => { if (e.key === 'Enter') apply(); });
    input.addEventListener('search', apply);
    box.append(h("div", { class: "pv-slicer" }, ...(v.title && v.titleShown !== false ? [] : [h("div", { class: "pv-title" }, p.label)]), input));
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
      for (const n of ['backColor', 'fontColor', 'icon', 'dataBars']) if (p[n] !== undefined) cur[n] = p[n];
      if (Object.keys(cur).length) by.set(ref, cur);
    }
    const inputs = inputsOf([...by.values()]);
    return { by, extra: inputs.filter(i => !i.ref).flatMap(i => { const expression = b.ruleExpression(i.field); return expression ? [{ key: i.key, expression }] : []; }) };
  }

  /** Rule lookups on rows: the value an input has on a row, with its lowest and highest over all rows. */
  private looker(rows: Value[][], at: Record<string, number>, refAt: (ref: string) => number = () => -1) {
    const ranges = new Map<number, { min: number; max: number }>();
    const range = (i: number) => {
      let r = ranges.get(i);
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

  /** Whether a chart shows its data labels. */
  private labelsOn(v: Visual): boolean {
    return (v.objects?.labels ?? []).some((o: Json) => !o.selector && lit(o.properties?.show?.expr ?? o.properties?.show) === true);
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
    const out: RefLine[] = [], val = (x: Json) => lit(x?.expr ?? x), none = () => undefined;
    const on = (o: Json) => val(o.properties?.show) !== false;
    for (const o of v.objects?.y1AxisReferenceLine ?? []) {
      const p = o.properties ?? {}, n = toNum(val(p.value) as Value);
      if (!on(o) || p.show === undefined || n === null) continue;
      out.push({ value: n, color: colorOf(p.lineColor, none, palette) ?? '#666', label: val(p.dataLabelShow) === true ? short(n, series[0]?.format) : undefined, dash: val(p.style) !== "'solid'" });
    }
    for (const o of v.objects?.referenceLine ?? []) {
      const p = o.properties ?? {}, agg = p.value?.expr?.Aggregation;
      if (!on(o) || !agg) continue;
      const ref = agg.Expression?.SelectRef?.ExpressionName, s = series[Math.max(0, refs.indexOf(ref))];
      const xs = (s?.values ?? []).filter((x): x is number => x !== null).sort((a, b) => a - b);
      if (!xs.length) continue;
      const sum = xs.reduce((a, b) => a + b, 0), mid = xs.length >> 1;
      const n = [sum, sum / xs.length, xs.length, xs[0], xs.at(-1)!, xs.length, xs.length % 2 ? xs[mid] : (xs[mid - 1] + xs[mid]) / 2][agg.Function as number];
      if (n === undefined) continue;
      out.push({ value: n, color: colorOf(p.lineColor, none, palette) ?? '#666', label: val(p.dataLabelShow) === true ? short(n, s.format) : undefined, dash: true, second: s.second });
    }
    if ((v.objects?.trend ?? []).some((o: Json) => val(o.properties?.show) === true)) for (const s of series.slice(0, 3)) {
      // A straight line fitted to the points.
      const pts = s.values.map((y, x) => [x, y] as const).filter((q): q is readonly [number, number] => q[1] !== null);
      if (pts.length < 2) continue;
      const n = pts.length, mx = pts.reduce((a, q) => a + q[0], 0) / n, my = pts.reduce((a, q) => a + q[1], 0) / n;
      const k = pts.reduce((a, q) => a + (q[0] - mx) * (q[1] - my), 0) / (pts.reduce((a, q) => a + (q[0] - mx) ** 2, 0) || 1);
      out.push({ values: s.values.map((_, x) => my + k * (x - mx)), color: s.color, label: s.name, second: s.second });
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
    const { range, at: lookAt } = this.looker(d.rows, at, refAt);
    const palette = this.colors();
    return (td: HTMLElement, ref: string, row: Value[], own: number) => {
      const p = rules.by.get(ref);
      if (!p) return;
      const look = lookAt(row);
      const back = p.backColor && colorOf(p.backColor, look, palette), font = p.fontColor && colorOf(p.fontColor, look, palette);
      if (back) td.style.backgroundColor = back;
      if (font) td.style.color = font;
      const bars = p.dataBars, x = toNum(row[own]);
      if (bars && x !== null) {
        const r = range(own), span = Math.max(Math.abs(r.min), Math.abs(r.max)) || 1, pct = Math.round(Math.abs(x) / span * 100);
        const c = colorOf(x < 0 ? bars.negativeColor : bars.positiveColor, look, palette) ?? (x < 0 ? '#f8696b' : '#63be7b');
        td.style.backgroundImage = `linear-gradient(to ${x < 0 ? 'left' : 'right'}, ${c} ${pct}%, transparent ${pct}%)`;
        if (lit(bars.hideText?.expr ?? bars.hideText) === true) td.textContent = '';
      }
      const ic = p.icon && iconOf(valueOf(p.icon.value?.expr ?? p.icon.value, look));
      if (ic) {
        const mark = h('span', { class: 'pv-icon', 'aria-hidden': 'true' }, ic.ch);
        mark.style.color = ic.color;
        const layout = lit(p.icon.layout?.expr ?? p.icon.layout);
        if (layout === 'IconOnly') td.replaceChildren(mark); else if (layout === 'Before') td.prepend(mark); else td.append(mark);
      }
    };
  }

  private cell(x: Value, f?: string, category?: string) {
    // A picture: a web address the model calls a picture, or one ending like a picture file; fetched once allowed.
    if (typeof x === 'string' && (/^https:\/\/\S+\.(png|jpe?g|gif|webp|svg|bmp)(\?\S*)?$/i.test(x) || (category === 'ImageUrl' && /^https:\/\/\S+$/i.test(x)))) return h('td', {}, this.webImage(x, 'pv-cellimg'));
    if (typeof x === 'string' && /^data:image\/(svg\+xml|png|jpeg|gif|webp)[;,]/i.test(x)) return h('td', {}, h('img', { src: /^data:image\/svg\+xml;utf8,/i.test(x) ? `data:image/svg+xml,${encodeURIComponent(x.slice(x.indexOf(',') + 1))}` : x, alt: '', class: 'pv-cellimg' }));
    return h('td', typeof x === 'number' ? { class: 'pv-num' } : {}, show(x, f));
  }

  private grid(d: Data, order: string[], paint?: (td: HTMLElement, ref: string, row: Value[], own: number) => void, refOf?: (label: string) => string): HTMLElement {
    const heads = [...d.groups.map((g, i) => ({ label: g.label, i, f: g.format, error: undefined as string | undefined, cat: g.category })), ...d.measures.map((m, i) => ({ label: m.label, i: d.groups.length + i, f: m.format, error: m.error, cat: m.category }))];
    heads.sort((x, y) => order.indexOf(x.label) - order.indexOf(y.label));
    if (!d.rows.length) return h('p', { class: 'pv-small' }, this.s.noRows);
    return h('div', { class: 'pv-scroll', tabindex: 0 }, h('table', { class: 'pv-table' },
      h('thead', {}, h('tr', {}, ...heads.map(x => h('th', { scope: 'col', 'data-dimension': d.groups[x.i] ? this.dimension(d.groups[x.i].ref) : undefined, title: x.error ? fill(this.s.formulaFailed, { why: x.error }) : undefined }, x.label + (x.error ? ' !' : ''))))),
      h('tbody', {}, ...d.rows.slice(0, 500).map(r => h('tr', {}, ...heads.map(x => { const td = this.cell(r[x.i], x.i >= d.groups.length ? this.fmtOf(d, x.i - d.groups.length, r) : x.f, x.cat); paint?.(td, refOf?.(x.label) ?? '', r, x.i); return td; }))))));
  }

  private matrix(v: Visual, box: HTMLElement, ctx: Ctx, after: Filter[], applied: VisualFilters) {
    const cells = new WeakMap<HTMLElement,{ value: Value; format?: string }>();
    const matrixCell = (value: Value, format?: string) => {
      const td = this.cell(value, format);
      cells.set(td, { value, format });
      return td;
    };
    let pending = 0, invalid = applied.missed > 0;
    const validate = (d: Data & {missed: number}) => { if (d.missed || d.measures.some(m => m.error)) invalid = true; };
    const b = this.binding!, rowFields = (v.roles.Rows ?? []).filter(p => b.columnOf(p.field)), one = (n: number): Visual => ({ ...v, roles: { ...v.roles, Rows: rowFields.slice(0, n), NextRow: rowFields.slice(n,n+1), Columns: (v.roles.Columns ?? []).slice(0, 1) } });
    const hasCols = (v.roles.Columns ?? []).some(p => b.columnOf(p.field));
    const rules = this.cellRules(v), vals = v.roles.Values ?? [];
    const showColumnTotal = hasCols && rowFields.length > 0 && lit(visualStyle(v, 'subTotals').columnSubtotals) !== false
      && lit(visualStyle(v, 'columnTotal').show) !== false;
    const load = (n: number, c: Ctx) => {
      const spec = one(n), opts = { max:4000, extra:rules.extra };
      const data = b.data(spec, hasCols ? ['Rows','Columns'] : ['Rows'], ['Values'], c, after, opts);
      if (!showColumnTotal || !data.rows.length) return { ...data, totals: undefined };
      // Calculate marginal totals in their own DAX context (ratios are not additive).
      const totals = b.data({ ...spec, roles:{ ...spec.roles, Columns:[] } }, ['Rows'], ['Values'], c, after, opts);
      validate(totals);
      return { ...data, totals };
    };
    const top = load(1, ctx), k = top.groups.length, m = top.measures.length, colAt = hasCols ? k - 1 : -1;
    validate(top);
    const cols: Value[] = hasCols ? [...new Map(top.rows.map(r => [show(r[colAt]), r[colAt]])).values()].sort(b.sorter(top.groups[colAt].ref)).slice(0, 60) : [null];
    const table = h('table', { class: 'pv-table pv-matrix' }), head = h('thead'), body = h('tbody');
    const stepped = lit(visualStyle(v, 'rowHeaders').stepped) !== false;
    const rowSubtotals = lit(visualStyle(v,'subTotals').rowSubtotals) !== false;
    const rowLabels = stepped ? [rowFields[0]?.label ?? ''] : rowFields.map(f => f.label);
    const span = Math.max(1,rowLabels.length);
    let autoOpen = 0;
    const columnLabels = cols.map(c => hasCols ? show(c,top.groups[colAt].format) || '(blank)' : '');
    if (showColumnTotal) columnLabels.push(this.s.total);
    if (hasCols) head.append(h('tr', {}, h('th', {colspan:span}, m > 1 ? top.groups[colAt].label : rowLabels[0] ?? ''), ...columnLabels.map(label => h('th', { scope: 'col', colspan: m }, label))));
    if (m > 1 || !hasCols) head.append(h('tr', {}, ...rowLabels.map(l => h('th', { scope: 'col' }, l)), ...columnLabels.flatMap(() => top.measures.map(x => h('th', { scope: 'col', title: x.error && fill(this.s.formulaFailed, { why: x.error }) }, x.label + (x.error ? ' !' : ''))))));
    // Child rows of each opened row; closing a row hides its grandchildren too.
    const under = new WeakMap<Element, { kids: Element[]; btn: Element }>();
    const showKids = (tr: Element, on: boolean) => { const u = under.get(tr); if (u) for (const n of u.kids) { (n as HTMLElement).hidden = !on; showKids(n, on && under.get(n)?.btn.getAttribute('aria-expanded') === 'true'); } };
    const addRows = (d: typeof top, depth: number, before: Node | null, path: Value[]) => {
      validate(d);
      const gi = depth, kk = d.groups.length, ci = hasCols ? kk - 1 : -1, rows = new Map<string, { v: Value; cells: Map<string, Value[]> }>();
      const refs = d.measures.map(x => vals.find(p => p.label === x.label)?.ref ?? ''), paint = this.painter(rules, d, d.extra, ref => { const i = refs.indexOf(ref); return i < 0 ? -1 : kk + i; });
      for (const r of d.rows) { const l = show(r[gi], d.groups[gi]?.format); let x = rows.get(l); if (!x) rows.set(l, (x = { v: r[gi], cells: new Map() })); x.cells.set(hasCols ? show(r[ci]) : '', r); }
      const totals = new Map(d.totals?.rows.map(row => [show(row[gi], d.groups[gi]?.format),row]));
      const list = [...rows.values()];
      const f = v.sort[0], mi = f ? d.measures.findIndex(x => (v.roles.Values ?? []).some(p => p.label === x.label && JSON.stringify(p.field) === JSON.stringify(f.field))) : -1;
      if (mi >= 0 && !hasCols) list.sort((x, y) => compare([...x.cells.values()][0][kk + mi], [...y.cells.values()][0][kk + mi]) * (f.desc ? -1 : 1)); else if (d.groups[gi]) {
        const ref = d.groups[gi].ref;
        const sort = v.sort.find(order => { const r = b.columnOf(order.field); return r?.table === ref.table && r.column === ref.column; });
        const compareRows = b.sorter(ref);
        list.sort((x, y) => compareRows(x.v,y.v) * (sort?.desc ? -1 : 1));
      }
      for (const x of list.slice(0, 500)) {
        const th = h('th', { scope: 'row' }), tr = h('tr', { 'data-depth': depth });
        for (let j=0;j<span;j++) tr.append(j === (stepped ? 0 : depth) ? th : h('th', {scope:'row'}));
        if (stepped) th.style.paddingLeft = (6 + depth * 16) + 'px';
        if (depth + 1 < rowFields.length) {
          const branch = JSON.stringify([this.pageSeen, v.id, ...path, x.v]);
          let kids: Element[] | undefined;
          const btn = h('button', { type: 'button', class: 'pv-exp', 'aria-expanded': 'false', onclick: () => {
            const open = btn.getAttribute('aria-expanded') !== 'true';
            btn.setAttribute('aria-expanded', String(open));
            if (open) { this.expanded.add(branch); this.collapsed.delete(branch); }
            else { this.expanded.delete(branch); this.collapsed.add(branch); }
            tr.classList.toggle('pv-parent-open',open && (!rowSubtotals || !stepped));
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
              }).finally(() => { if (--pending === 0) table.removeAttribute('aria-busy'); });
              return;
            }
            showKids(tr, open);
          } }, '+');
          th.append(btn);
          const auto = !this.collapsed.has(branch) && savedExpansion(v,[...path,x.v]) && autoOpen++ < 60;
          if (this.expanded.has(branch) || auto) queueMicrotask(() => { if (btn.isConnected) btn.click(); });
        }
        th.append(show(x.v, d.groups[gi]?.format) || '(blank)');
        for (const c of cols) { const r = x.cells.get(hasCols ? show(c) : ''); for (let i = 0; i < m; i++) { const td = matrixCell(r?.[kk + i] ?? null, this.fmtOf(d, i, r)); if (r) paint?.(td, refs[i], r, kk + i); tr.append(td); } }
        if (d.totals) {
          const r = totals.get(show(x.v,d.groups[gi]?.format));
          for (let i=0;i<m;i++) {
            const td = matrixCell(r?.[d.totals.groups.length+i] ?? null,this.fmtOf(d.totals,i,r));
            td.style.fontWeight='700';
            tr.append(td);
          }
        }
        body.insertBefore(tr, before);
      }
    };
    if (top.rows.length && rowFields.length) {
      addRows(top, 0, null, []);
      // The total is worked out, not added up: an average does not add up.
      try {
        const t = b.data({ ...v, roles: { ...v.roles, Rows: [], NextRow: rowFields.slice(0,1), Columns: (v.roles.Columns ?? []).slice(0, 1) } }, hasCols ? ['Columns'] : [], ['Values'], ctx, after), by = new Map(t.rows.map(r => [hasCols ? show(r[0]) : '', r.slice(t.groups.length)]));
        validate(t);
        const totalRow = h('tr', { class: 'pv-total' }, h('th', { scope: 'row', colspan:span }, this.s.total), ...cols.flatMap(c => t.measures.map((x, i) => matrixCell(by.get(hasCols ? show(c) : '')?.[i] ?? null, x.format))));
        if (showColumnTotal) {
          const grand = b.data({ ...v, roles: { Values:vals } }, [], ['Values'], ctx, after);
          validate(grand);
          totalRow.append(...grand.measures.map((x,i)=>matrixCell(grand.rows[0]?.[i] ?? null,x.format)));
        }
        if (lit(visualStyle(v,'rowTotal').show) !== false) body.append(totalRow);
      } catch (e) { passOn(e); /* no total */ }
    } else for (const r of top.rows.slice(0, 1)) body.append(h('tr', {}, h('th', { scope: 'row' }, ''), ...cols.flatMap((c, j) => (hasCols ? top.rows.find(q => show(q[0]) === show(c)) ?? r : j ? r : r).slice(k,k+m).map((x, i) => matrixCell(x, top.measures[i].format)))));
    table.append(head, body);
    styleMatrix(v,table,this.colors());
    const exportMatrix = async () => {
      if (this.exporting) return;
      const task = this.exporting = beginExport(this.root,'Excel',this.s.cancelExport);
      tools.querySelector('.pv-export-error')?.remove();
      try {
        if (invalid || pending) throw new Error(this.s.exportIncomplete);
        const book = new Workbook();
        const labels = [...(stepped ? [rowFields.map(f => f.label).join(' / ')] : rowLabels), ...columnLabels.flatMap(c => top.measures.map(x =>
          (hasCols ? c + ' · ' : '') + x.label))];
        const rows = [...body.rows].filter(row => !row.hidden);
        const name = v.title || this.s.exportMatrix;
        const total = book.styles.id('General','FFE4EFF6','FF176B3A',true);
        await book.sheet(sheetName(name), labels.map((l,i) => i ? Math.min(48, Math.max(14,l.length+3)) : 34), rows.length+1, 1, (i,write) => {
          if (!i) return labels.map((title,j) => write(j, title, book.header)).join('');
          const row = rows[i-1], header = row.cells[0], isTotal = row.classList.contains('pv-total');
          const indent = Math.max(0, (parseFloat(header.style.paddingLeft || '6')-6)/16);
          let out = '';
          for (let j=0;j<span;j++) {
            const label = isTotal && j > 0 ? '' : row.cells[j]?.lastChild?.textContent ?? '';
            out += write(j, '  '.repeat(indent)+label, isTotal ? total : 0);
          }
          if (row.classList.contains('pv-parent-open')) return out;
          const dataCells = row.querySelectorAll('td');
          for (let j=span; j<span + dataCells.length; j++) {
            const td = dataCells[j-span], raw = cells.get(td);
            const value = raw?.value ?? null;
            const style = book.styles.id(excelFormat(raw?.format,value),isTotal ? 'FFE4EFF6' : color(td.style.backgroundColor),color(td.style.color),isTotal);
            out += write(j,td.textContent ? excelValue(value) : null,style);
          }
          return out;
        },task);
        task.signal.throwIfAborted();
        this.download(name.replace(/[\\/:*?"<>|]/g,'_')+'.xlsx',book.finish());
      } catch (e) {
        if (!task.signal.aborted) tools.append(h('span',{class:'pv-export-error pv-warn',role:'alert'},fill(this.s.exportFailed,{why:(e as Error).message})));
      } finally { task.close(); this.exporting = undefined; }
    };
    const button = h('button',{type:'button',class:'pv-btn pv-matrix-export',title:this.s.exportMatrix,'aria-label':this.s.exportMatrix,onclick:()=>void exportMatrix()},'Excel');
    const tools = h('div',{class:'pv-tabletools'},button);
    box.append(tools);
    const scroll = h('div', { class: 'pv-scroll', tabindex: 0 }, table);
    box.append(scroll);
    // An empty filter result can still export the headers. Keep the current
    // filter context intact and never synthesize a total for missing rows.
    if (!top.rows.length) return this.empty(scroll, top);
    return { missed: top.missed, cut: top.truncated };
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

  /** Export every row under this visual's current context, not just the 500 rows drawn on screen. */
  private async exportTableXlsx(v: Visual, page: Page, ctx: Ctx, after: Filter[], applied: VisualFilters, button: HTMLButtonElement) {
    const b = this.binding;
    if (!b || button.disabled || this.exporting) return;
    const task = this.exporting = beginExport(this.root, 'Excel', this.s.cancelExport);
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    button.textContent = this.s.exportPreparing;
    button.parentElement?.querySelector('.pv-export-error')?.remove();
    try {
      if (applied.missed) throw new Error(this.s.exportIncomplete);
      // Use the same snapshot as the visible table, even if the user changes a slicer mid-export.
      const filters = applied.filters.flatMap(({ scope, filter }) =>
        filter.where.length ? filterParts(filter).map(part => ({ scope, filter: part })) : []);
      const picks = [...applied.picks].map(([key, values]) => {
        const [table, column] = key.split('\u0001');
        return `${table}[${column}] IN [${values.map(x => show(x)).join(', ')}]`;
      });
      const proj = Object.values(v.roles).flat(), rules = this.cellRules(v);
      const d = await this.away(() => b.data({ ...v, roles: { Values: proj } }, ['Values'], ['Values'], ctx, after, { max: 1_000_000, extra: rules.extra }));
      task.signal.throwIfAborted();
      if (d.missed || (after.length && d.truncated)) throw new Error(this.s.exportIncomplete);
      const error = d.measures.find(m => m.error)?.error;
      if (error) throw new Error(fill(this.s.formulaFailed, { why: error }));
      this.sortRows(v, d);
      const refOf = (label: string) => proj.find(x => x.label === label)?.ref ?? '';
      const heads = [...d.groups, ...d.measures].map(x => refOf(x.label));
      const visual = v.title || this.s.exportDataSheet;
      const blob = await tableXlsx({
        signal: task.signal, progress: task.progress,
        data: d, order: proj.map(x => x.label), refOf,
        formatOf: (measure, row) => this.fmtOf(d, measure, row),
        paint: this.painter(rules, d, d.extra, ref => heads.indexOf(ref)),
        metadata: { source: this.sourceName, page: page.title, visual, filters, picks, truncated: d.truncated },
        strings: this.s,
      });
      if (this.alive && !task.signal.aborted) this.download(`${page.title} - ${visual}`.replace(/[\\/:*?"<>|]/g, '_') + '.xlsx', blob);
    } catch (e) {
      if (task.signal.aborted) return;
      const message = fill(this.s.exportFailed, { why: (e as Error).message });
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
const UNITS = ['day', 'week', 'month', 'year'];
/** "Last 12 months", from a relative date condition. */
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

function relative(f: Filter | undefined): string | undefined {
  const text = JSON.stringify(f?.where ?? []), adds = [...text.matchAll(/"Amount":(-?\d+),"TimeUnit":(\d)/g)].map(m => [Number(m[1]), Number(m[2])] as const).filter(([n, u]) => !(u === 0 && Math.abs(n) === 1));
  const [n, u] = adds[0] ?? [];
  if (n === undefined || !UNITS[u === 0 ? 0 : u === 1 ? 1 : u === 2 ? 2 : 3]) return undefined;
  const word = UNITS[u === 0 ? 0 : u === 1 ? 1 : u === 2 ? 2 : 3];
  return `${n < 0 ? 'Last' : 'Next'} ${Math.abs(n)} ${word}${Math.abs(n) > 1 ? 's' : ''}`;
}
const MAPS = /^(map|filledMap|shapeMap|azureMap|esriVisual)$/;
const NAMES: Record<string, string> = { map: 'Map', filledMap: 'Map', shapeMap: 'Map', azureMap: 'Map', esriVisual: 'Map', keyDriversVisual: 'Key influencers', decompositionTreeVisual: 'Decomposition tree', qnaVisual: 'Q&A', aiNarratives: 'Smart narrative', scriptVisual: 'Script visual', pythonVisual: 'Python visual' };
const TITLED = /^(barChart|clusteredBarChart|hundredPercentStackedBarChart|columnChart|clusteredColumnChart|hundredPercentStackedColumnChart|lineChart|areaChart|stackedAreaChart|hundredPercentStackedAreaChart|lineStackedColumnComboChart|lineClusteredColumnComboChart|pieChart|donutChart|treemap|funnel|scatterChart|gauge|waterfallChart|ribbonChart|map|filledMap|shapeMap|azureMap)$/;
/** "Sales and Cost by Year and Region", as Power BI names a chart that has no title of its own. */
function autoTitle(v: Visual, language?: string): string | undefined {
  const ru = language?.startsWith('ru');
  const list = (roles: string[]) => roles.flatMap(r => (v.roles[r] ?? []).filter(p => p.active !== false || r !== 'Category').map(p => p.label));
  const join = (l: string[]) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} ${ru ? 'и' : 'and'} ${l.at(-1)}` : l[0] ?? '');
  const values = list(['Y', 'Y2', 'Values', 'Size', 'X']), by = list(['Category', 'Group', 'Details', 'Series', 'Rows', 'Axis']);
  const active = (v.roles.Category ?? []).filter(p => p.active);
  const cats = active.length ? [active.at(-1)!.label, ...list(['Series', 'Group', 'Details', 'Rows'])] : by;
  if (!values.length) return cats.length ? join(cats) : undefined;
  return cats.length ? `${join(values)} ${ru ? 'по' : 'by'} ${join([...new Set(cats)])}` : join(values);
}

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
function textOf(v: Visual): string | undefined {
  for (const o of v.objects?.text ?? []) { const t = lit(o.properties?.text); if (typeof t === 'string' && t.trim()) return t; }
  return undefined;
}
function dark(c: string): boolean {
  const n = parseInt(c.slice(1, 7), 16);
  return (n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 < 140;
}
