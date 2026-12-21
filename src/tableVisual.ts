import { lit, paintOf, themeProperties, type Json, type Projection, type Report, type Visual } from './report.js';
import { fontFor, visualStyle } from './formatVisual.js';
import { show } from './charts.js';
import { localNumber } from './display.js';
import type { Binding, Data } from './bind.js';
import { DateTime, type Value } from 'daxlang';

type Props = Record<string, Json>;

export interface TableColumn {
  field?: Projection;
  member?: Value;
  total?: boolean;
  rowHeader?: boolean;
  label: string;
}

/** Visual properties are expressions. Theme properties are ordinary JSON. */
function value(x: Json) {
  return x && typeof x === 'object' ? lit(x) : x;
}
function number(x: Json, fallback: number, min = 0, max = 100) {
  const n = Number(value(x));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function matches(a: Json, b: Value | undefined) {
  const expected = value(a);
  if (expected instanceof Date && b instanceof DateTime) return expected.getTime() === b.date.getTime();
  return expected === b;
}

/** A matrix can size each member/measure separately, including the blank member.
 * Ignore stale widths belonging to fields no longer used in this visual. */
export function savedColumnWidth(v: Visual, column: TableColumn): number | undefined {
  let width: number | undefined;
  for (const item of v.objects?.columnWidth ?? []) {
    const selector = item.selector;
    if (!selector || !column.field) continue;
    if (selector.metadata !== column.field.ref && (selector.metadata || !selector.data || column.rowHeader || v.roles.Values?.length !== 1)) continue;
    const n = number(item.properties?.value, 0, 0, 4096);
    if (n <= 0) continue;
    const scope = selector.data?.[0];
    if (!scope) { width = n; continue; }
    if (scope.total && column.total) return n;
    const test = scope.scopeId?.Comparison;
    if (!test || test.ComparisonKind !== 0 || column.total || column.member === undefined) continue;
    const source = test.Left?.Column;
    const field = v.roles.Columns?.[0]?.field;
    if (source && field?.kind === 'column' && (source.Property !== field.name || source.Expression?.SourceRef?.Entity !== field.table)) continue;
    if (matches(test.Right, column.member)) return n;
  }
  return width;
}

export function tableLayout(v: Visual) {
  const rows = visualStyle(v, 'rowHeaders'), totals = visualStyle(v,'subTotals');
  const mode = value(visualStyle(v,'general').layout);
  const stepped = mode ? mode === 'Compact' : value(rows.stepped) !== false;
  const perRowLevel = value(totals.perRowLevel) === true;
  const rowSubtotal = (field?: Projection): boolean => {
    if (value(totals.rowSubtotals) === false) return false;
    if (perRowLevel && field) {
      const item = v.objects?.subTotals?.find((o: Json) => o.selector?.metadata === field.ref);
      return value(item?.properties?.levelSubtotalEnabled) !== false;
    }
    return true;
  };
  return {
    stepped, tabular:mode === 'Tabular', rowSubtotal,
    rowLabel:value(totals.rowSubtotalsLabel),
    columnLabel:value(totals.columnSubtotalsLabel),
    indent:number(rows.steppedLayoutIndentation, 10),
    repeat:value(rows.repeatRowHeaders) === true,
    buttons:value(rows.showExpandCollapseButtons) !== false,
    buttonSpace:Math.round(number(rows.expandCollapseButtonsSize,8,6,24)*4/3)+7,
    onRows:value(visualStyle(v,'values').valuesOnRow) === true,
    totalRow:value(visualStyle(v,'rowTotal').show) ?? rowSubtotal(v.roles.Rows?.[0]),
    totalColumn:value(visualStyle(v,'columnTotal').show) ?? value(totals.columnSubtotals) !== false,
    blankRows:value(visualStyle(v,'blankRows').showBlankRows) === true
  };
}

export function columnStyle(v: Visual, ref: string): Props {
  const out: Props = {};
  for (const entry of v.objects?.columnFormatting ?? []) if (entry.selector?.metadata === ref) Object.assign(out, entry.properties);
  return out;
}

export function sortHeading(cell: HTMLTableCellElement, v: Visual, field?: Projection) {
  const order = v.sort[0];
  if (field && order && JSON.stringify(order.field) === JSON.stringify(field.field)) {
    cell.setAttribute('aria-sort', order.desc ? 'descending' : 'ascending');
  }
}

/** Both signs share the same zero position. Reverse direction mirrors the
 * axis as well as the strip, including the all-negative case. */
export function dataBar(x: number, limits: { min:number; max:number }, reverse: boolean, color: string, axis: string) {
  const lo = Math.min(0,limits.min), hi = Math.max(0,limits.max), span = hi-lo || 1;
  const pos = (x:number) => Math.max(0,Math.min(100,100*(x-lo)/span));
  const base = pos(0), end = pos(x);
  const from = Math.min(base,end), to = Math.max(base,end);
  const direction = reverse ? 'left' : 'right';
  const bar = `linear-gradient(to ${direction}, transparent ${from}%, ${color} ${from}% ${to}%, transparent ${to}%)`;
  return lo < 0 && hi > 0 ?
    `linear-gradient(to ${direction}, transparent ${base}%, ${axis} ${base}% calc(${base}% + 1px), transparent calc(${base}% + 1px)), ${bar}` : bar;
}

/** Use the same field precision for the grid and its numeric XLSX cells. */
export function tableFormat(format:string | undefined, properties:Props) {
  let f = /^Whole Number$/i.test(format ?? '') ? '0' : format;
  const decimals = number(properties.labelPrecision, -1, -1, 15);
  if (decimals >= 0) {
    const digits = decimals === 0 ? '' : '.' + '0'.repeat(decimals);
    f = !f || /^(general|general number|fixed)$/i.test(f) ? '#,0' + digits :
      f.replace(/([#,0]*0)(\.[#0]+)?/g, (_,base:string)=>base + digits);
  }
  return f;
}

export function tableNumber(n: number, format: string | undefined, properties: Props, language?: string) {
  const f=tableFormat(format,properties);
  const units = number(properties.labelDisplayUnits, 1, 1, 1e12);
  const suffix = (language === 'ru' ? [' тыс.',' млн',' млрд',' трлн'] : ['K','M','bn','T'])[[1e3,1e6,1e9,1e12].indexOf(units)] ?? '';
  // Ignore floating-point noise beyond the display precision, without
  // changing the original value stored in the workbook.
  const displayed = f && /[0#]/.test(f) ? Number((n/units).toPrecision(15)) : n/units;
  return localNumber(show(displayed, f),language) + suffix;
}

/** Lengths below are in report pixels. The parent canvas scales the entire table. */
export function tableStyle(v: Visual, report: Report, palette: string[]) {
  const preset = String(value(v.container?.stylePreset?.[0]?.properties?.name) ?? '*');
  const object = (key: string) => ({ ...themeProperties(report.styleThemes, v.type, key, preset), ...visualStyle(v, key) });
  const head = object('columnHeaders'), rows = object('rowHeaders'), values = object('values'), grid = object('grid');
  const total = object('total'), sub = object('subTotals');
  const band = (id:string) => ({ ...sub, ...v.objects?.subTotals?.find((x: Json) => x.selector?.id === id)?.properties });
  const rowSub = band('Row'), columnSub = band('Column');
  // Explicit total formatting takes precedence over its axis and body.
  const totalStyle = (name:string, axis: Props) => ({
    fontSize:axis.fontSize ?? values.fontSize, backColor:axis.backColor,
    ...total, ...object(name)
  });
  const rowTotal=totalStyle('rowTotal',rowSub), columnTotal=totalStyle('columnTotal',columnSub);
  const minimal = preset === 'Minimal', matrix = v.type === 'pivotTable';
  const fluent = /^Fluent2/i.test(report.baseTheme ?? '');
  const themeColor = (key:string, fallback:string) => {
    for (const theme of [...(report.styleThemes ?? [])].reverse()) {
      const color = paintOf(theme?.[key],palette);
      if (color) return color;
    }
    return fallback;
  };
  const ink = themeColor('foreground',fluent?'#242424':'#252423');
  const none = preset === 'None' && !fluent;
  const base = none ? 'transparent' : themeColor('background','#fff');
  const visualBackground = v.container?.background?.[0]?.properties;
  const label = paintOf(report.styleThemes?.at(-1)?.textClasses?.label?.color,palette) ?? ink;
  const totalBackground = !matrix && value(visualBackground?.show)===true && !minimal
    ? paintOf(visualBackground?.color,palette) : undefined;
  const edge = themeColor('tableAccent',fluent?'#242424':'#118dff');
  const styles = new Map<string,Props>();
  const size = number(grid.textSize,fluent?10.5:10,4,72);
  const pt = (p: Props) => number(p.fontSize,size,4,72) * 4/3;
  const rule = (enabled: boolean, weight: Json, color: Json, fallback: string) =>
    enabled ? number(weight,1,0,20) + 'px solid ' + (paintOf(color,palette) ?? fallback) : 'none';
  const outline = rule(true, grid.outlineWeight, grid.outlineColor, edge);
  function applyText(cell: HTMLElement, props: Props) {
    fontFor(cell, value(props.fontFamily));
    cell.style.fontSize = pt(props) + 'px';
    const foreground = paintOf(props.fontColor, palette), background = paintOf(props.backColor, palette);
    if (foreground) cell.style.color = foreground;
    if (background) cell.style.backgroundColor = background;
    if (value(props.bold) === true) cell.style.fontWeight = '700';
    if (value(props.italic) === true) cell.style.fontStyle = 'italic';
    const align = String(value(props.alignment) ?? '').toLowerCase();
    if (['left','right','center'].includes(align)) cell.style.textAlign = align;
  }
  function props(ref: string) {
    if (!styles.has(ref)) styles.set(ref,columnStyle(v,ref));
    return styles.get(ref)!;
  }
  function cell(td: HTMLTableCellElement, ref: string, role: 'value'|'header'|'row'|'total'|'columnTotal'|'subtotal') {
    const p = props(ref);
    if (role === 'header') applyText(td,head);
    if (role === 'row') {
      applyText(td,rows);
      if (value(values.bandedRowHeaders) === true || value(grid.gridVertical) === false) td.style.removeProperty('background-color');
    }
    if (role === 'total') {
      applyText(td,td.tagName==='TH' && matrix && !rowTotal.applyToHeaders ? {...rowTotal,fontSize:rowTotal.fontSize ?? rows.fontSize} : rowTotal);
      if (!rowTotal.fontColor) td.style.color='var(--pv-table-total-ink)';
    }
    if (role === 'columnTotal') applyText(td,columnTotal);
    if (role === 'subtotal') {
      if (td.tagName === 'TH') applyText(td,rows);
      if (td.tagName !== 'TH' || value(rowSub.applyToHeaders) === true || !v.roles.Values?.length) applyText(td,{...rowSub,fontSize:rowSub.fontSize ?? values.fontSize});
    }
    if (role === 'header' ? value(p.styleHeader) === true : role === 'value' ? value(p.styleValues) !== false : value(p.styleTotal) === true) {
      const align = String(value(p.alignment) ?? '').toLowerCase();
      if (['left','right','center'].includes(align)) td.style.textAlign = align;
      const foreground = paintOf(p.fontColor,palette), background = paintOf(p.backColor,palette);
      if (foreground) td.style.color = foreground;
      if (background) td.style.backgroundColor = background;
    }
  }
  function apply(table: HTMLTableElement, columns: TableColumn[]) {
    table.classList.add('pv-report-table');
    if (value(values.wordWrap) !== false) table.classList.add('pv-wrap-values');
    if (value(head.wordWrap) !== false) table.classList.add('pv-wrap-head');
    if (value(rows.wordWrap) !== false) table.classList.add('pv-wrap-rows');
    if (value(values.bandedRowHeaders) === true || (matrix && !rows.backColor && (values.backColorPrimary || preset === '*'))) table.classList.add('pv-banded-head');
    const css = (name: string, val: string) => table.style.setProperty('--pv-table-'+name, val);
    const padding = number(grid.rowPadding, fluent ? 4 : minimal ? 3 : none ? 0 : 1, 0, 30);
    const stripe = /^#[0-9a-f]{6}$/i.test(ink)
      ? 'rgb('+[1,3,5].map(i=>Math.round(255*.92+parseInt(ink.slice(i,i+2),16)*.08)).join(',')+')' : '#eee';
    const secondaryFirst = matrix && v.roles.Rows?.length===1 && value(values.bandedRowHeaders)===true;
    const [odd,even] = secondaryFirst ? ['Secondary','Primary'] : ['Primary','Secondary'];
    css('odd',paintOf(values['backColor'+odd],palette) ?? base);
    css('even',paintOf(values['backColor'+even],palette) ?? (preset === '*' && !fluent ? stripe : base));
    css('odd-ink',paintOf(values['fontColor'+odd],palette) ?? label);
    css('even-ink',paintOf(values['fontColor'+even],palette) ?? label);
    css('padding',padding+'px');
    css('sort-gap',Math.round(pt(head) * (fluent ? .64 : .62))+'px');
    const vertical = value(grid.gridVertical) ?? false, horizontal = value(grid.gridHorizontal) ?? (minimal || (!matrix && (preset !== 'None' || !!grid.imageHeight)));
    css('v',rule(vertical,grid.gridVerticalWeight,grid.gridVerticalColor,'#e6e6e6'));
    css('h',rule(horizontal,grid.gridHorizontalWeight,grid.gridHorizontalColor,'#e6e6e6'));
    css('head-line',value(head.outlineStyle) === 0 || value(head.outline) === 'None' || (none && !head.outline && !head.outlineStyle && !grid.outlineWeight) ? 'none' : outline);
    css('row-line',matrix && value(rows.outlineStyle) !== 0 && value(rows.outline) !== 'None' && (!none || rows.outline || rows.outlineStyle) ? outline : 'none');
    css('total-line',matrix || value(rowTotal.outlineStyle) === 0 || value(rowTotal.outline) === 'None' ? 'none' : outline);
    css('icon-color',paintOf(rows.expandCollapseButtonsColor,palette) ?? '#666');
    css('icon-size',number(rows.expandCollapseButtonsSize,10,6,24)+'px');
    css('img',number(grid.imageHeight,75,10,600)+'px');
    css('row-bg',paintOf(rows.backColor,palette) ?? base);
    css('head-bg',paintOf(head.backColor,palette) ?? base);
    css('total-bg',paintOf(rowTotal.backColor,palette) ?? totalBackground ?? base);
    css('ink',ink);
    css('total-ink',fluent ? ink : report.baseTheme ? '#252423' : '#333333');
    if (!rows.fontColor && !values.fontColorPrimary && none) css('row-ink','#605e5c');
    css('max-width',Math.max(80, Math.round(v.w) - (fluent ? 45 : 21))+'px');
    if (none && !head.backColor) {
      table.classList.add('pv-clear-head');
      const headerColor = paintOf(head.fontColor,palette) ?? ink;
      const light = /^#[a-f0-9]{6}$/i.test(headerColor) && parseInt(headerColor.slice(1,3),16) > 190;
      css('sticky-bg',light ? '#454972' : '#fff');
      requestAnimationFrame(()=>{
        const scroll = table.parentElement;
        if (scroll && table.isConnected) scroll.addEventListener('scroll',()=>table.classList.toggle('pv-scrolled',scroll.scrollTop>0),{passive:true});
      });
    }
    if (fluent) table.classList.add('pv-fluent-table');
    applyText(table,values);
    if (none && !values.backColorPrimary) table.classList.add('pv-grid-clear');
    if (none && value(rows.showExpandCollapseButtons) === false) table.classList.add('pv-no-expand');
    const group = document.createElement('colgroup');
    const widths = columns.map(c => savedColumnWidth(v,c));
    const grow = value(head.columnAdjustment) === 'growToFit';
    table.style.width = grow ? '100%' : 'max-content';
    if (widths.every(x=>x===undefined)) {
      if (matrix && grow) table.classList.add('pv-grow-matrix');
      else if (!grow) table.classList.add('pv-auto-width');
    }
    if (table.classList.contains('pv-values-on-row') && columns.length === 2) {
      const generic = v.objects?.columnWidth?.find((x:Json)=>!x.selector);
      widths[1] = number(generic?.properties?.value,0,0,4096) || undefined;
    }
    for (const [i,w] of widths.entries()) {
      const col = document.createElement('col');
      if (w !== undefined) col.style.width = Math.round(w)+'px';
      group.append(col);
      if (w !== undefined && w <= 6) {
        col.style.visibility='hidden';
        for (const tr of table.rows) {
          if (tr.cells.length === columns.length) tr.cells[i].classList.add('pv-collapsed-column');
        }
      }
    }
    table.prepend(group);
    alignTableTools(table);
    if (widths.length && widths.every(n=>n!==undefined)) {
      const width = widths.reduce((sum,w)=>sum+Math.round(w),0);
      table.style.tableLayout = 'fixed';
      table.style.width = grow ? 'max(100%, '+width+'px)' : width+'px';
    }
  }
  // The report uses CSS variables for alternating rows. The detached cell
  // used to write a spreadsheet needs those properties applied explicitly.
  function spreadsheetCell(td: HTMLTableCellElement, ref:string, role:'header'|'value', index:number) {
    if (role === 'value') {
      const suffix = index % 2 ? 'Primary' : 'Secondary';
      applyText(td,{...values,backColor:values['backColor'+suffix],fontColor:values['fontColor'+suffix]});
    }
    cell(td,ref,role);
  }
  return { apply, cell, props, spreadsheetCell };
}

/** Preserve graded icons without depending on a symbol font being installed. */
export function tableIcon(mark: HTMLElement, name:string) {
  const icon = name.replace(/^Shape/,'');
  if (/^Circle(Filled|Empty|25|Half|75)$/.test(icon)) {
    const coverage = icon.endsWith('Filled') ? 100 : icon.endsWith('25') ? 75 : icon.endsWith('75') ? 25 : icon.endsWith('Half') ? 50 : 0;
    mark.textContent='';
    mark.style.cssText='border:1px solid #505050;border-radius:50%;background:conic-gradient(#666 '+coverage+'%,white '+coverage+'%)';
  } else if (/^SignalBar/.test(icon)) {
    const bars = icon.endsWith('Full') ? 4 : icon.endsWith('Medium2') ? 3 : icon.endsWith('Medium') ? 2 : icon.endsWith('Low') ? 1 : 0;
    mark.textContent='';
    for (let i=0;i<4;i++) {
      const stripe = document.createElement('i');
      stripe.style.cssText = 'display:block;position:absolute;bottom:0;box-sizing:border-box;left:'+(25*i)+'%;height:'+(25*(i+1))+'%;width:23%;border:1px solid #555;background:'+(i<bars?'#666':'white');
      mark.append(stripe);
    }
  } else if (/^CircleSymbol/.test(icon)) {
    const high=icon.includes('High'), low=icon.includes('Low');
    mark.textContent=high?'✓':low?'×':'!';
    mark.style.cssText='border:1px solid #3338;border-radius:50%;color:white;font-weight:700;background:'+(high?'#47a565':low?'#d64524':'#ddab31');
  } else if (/^Star/.test(icon)) {
    mark.textContent='★';
    mark.style.cssText='font-size:1.2em;line-height:1;width:1.1em;height:1.1em;-webkit-text-stroke:.6px #555;color:'+(icon.includes('Low')?'white':'#e8a324');
    if (icon.includes('Medium')) mark.style.cssText+=';color:transparent;background:linear-gradient(to right,#e8a324 50%,white 50%) text';
  } else if (/^Triangle/.test(icon)) {
    mark.textContent = '';
    mark.style.cssText='background:'+mark.style.color+';clip-path:polygon(50% 10%,96% 83%,4% 83%)';
    if (icon.includes('Low')) mark.style.transform='rotate(180deg)';
    if (icon.includes('Medium')) mark.style.transform='rotate(90deg)';
  } else return;
  mark.className='pv-table-icon';
}

export function separateTools(tools: HTMLElement) {
  if (!tools.classList.contains('pv-header-tools')) return;
  const scroll = tools.closest('.pv-scroll');
  tools.classList.remove('pv-header-tools');
  tools.style.removeProperty('position');
  tools.style.removeProperty('top');
  scroll?.before(tools);
}

/** Keep the action outside all painted text. Try the unused right margin,
 * then a separate inline slot in a sufficiently wide sticky header. A narrow
 * view or a horizontally scrollable table always retains a toolbar row. */
export function alignTableTools(table: HTMLTableElement) {
  requestAnimationFrame(()=>{
    if (!table.isConnected) return;
    if (table.classList.contains('pv-grow-matrix')) {
      const first = table.querySelector('col'), cell = table.tHead?.rows[0]?.cells[0];
      if (first && cell) {
        first.style.removeProperty('width');
        table.style.width='max-content';
        first.style.width=(cell.offsetWidth+1)+'px';
        table.style.width='100%';
      }
    }
    const scroll = table.parentElement, inner = scroll?.parentElement;
    if (!scroll || !inner || !inner.classList.contains('pv-inner') ||
        !inner.parentElement?.classList.contains('pv-v') || inner.closest('.pv-narrow') ||
        inner.parentElement.querySelector(':scope > .pv-title') || inner.querySelector('.pv-fluent-tools')) return;
    const tools = inner.querySelector<HTMLElement>('.pv-tabletools');
    if (!tools || tools.querySelector('[disabled],.pv-export-error') || tools.contains(document.activeElement)) return;
    separateTools(tools);
    inner.classList.remove('pv-table-rail');
    if (inner.clientHeight >= 66 && inner.clientWidth - table.offsetWidth >= 19) {
      inner.classList.add('pv-table-rail');
      if (scroll.scrollWidth <= scroll.clientWidth) return;
      inner.classList.remove('pv-table-rail');
    }
    const first = table.tHead?.rows[0];
    if (!first || table.offsetWidth > inner.clientWidth || first.offsetHeight < 20) return;
    const range = document.createRange();
    for (const cell of [...first.cells].reverse()) {
      if (!cell.firstChild || cell.querySelector('button') || cell.offsetWidth < 50) continue;
      const css = getComputedStyle(cell);
      if (css.visibility !== 'visible' || css.textAlign === 'right') continue;
      range.selectNodeContents(cell.lastChild!);
      const bounds = cell.getBoundingClientRect(), label = range.getBoundingClientRect();
      const scale = bounds.width / cell.offsetWidth || 1;
      const edge = (inner.getBoundingClientRect().right - bounds.right) / scale;
      // The focus control has its own permanent space at the trailing edge.
      if (edge < (inner.querySelector('.pv-flag') ? 54 : 30) || (bounds.right - label.right) / scale < 36) continue;
      const height = first.offsetHeight;
      tools.classList.add('pv-header-tools');
      cell.prepend(tools);
      // A decorative shape can overlap the top few pixels of a tall header.
      // Keep the slot inside the same cell, below such a hit target.
      if (height>48) {
        tools.style.position='relative';
        tools.style.top=Math.floor((height-24)/2)+'px';
      }
      const action = tools.getBoundingClientRect(), text = range.getBoundingClientRect();
      const hit = document.elementFromPoint(action.x+action.width/2,action.y+action.height/2);
      if ((!hit || tools.contains(hit)) && scroll.scrollWidth <= scroll.clientWidth && first.offsetHeight <= height+1 &&
          text.right + 2*scale <= action.left && action.right <= bounds.right+1 &&
          action.bottom <= cell.getBoundingClientRect().bottom+1) return;
      separateTools(tools);
    }
  });
}

const columnKey = (v:Value) => v instanceof DateTime ? 'D'+v.v : JSON.stringify(v);
export const matrixChildKey = (parent:Value,child:Value) => JSON.stringify([columnKey(parent),columnKey(child)]);

interface MatrixSlot {
  label:string; subLabel:string; key:string; parent:Value; detail?:boolean; subtotal?:boolean;
}

export function matrixColumnLayout(data: Data & {details?: Data}, parents:Value[], opened:(c:Value)=>boolean,
    total:string, subtotal:boolean, compareChildren?: (a:Value,b:Value)=>number) {
  const col = data.groups.length-1, slots: MatrixSlot[] = [], groups: {label:string;parent:Value;count:number}[] = [];
  const buckets = new Map<string,Map<string,Value>>();
  let truncated = false;
  if (!parents.length) return {slots:[{label:'',subLabel:'',key:'',parent:null} as MatrixSlot],groups,truncated};
  for (const row of data.details?.rows ?? []) {
    const id = columnKey(row[col]);
    let children=buckets.get(id);
    if (!children) buckets.set(id,children=new Map());
    children.set(columnKey(row[col+1]),row[col+1]);
  }
  for (const parent of parents) {
    const key=columnKey(parent), label=show(parent,data.groups[col]?.format);
    const children=opened(parent) ? [...(buckets.get(key)?.values() ?? [])].sort(compareChildren) : [];
    const start=slots.length;
    for (const child of children) {
      if (slots.length>=120) { truncated=true; break; }
      const subLabel=show(child,data.details?.groups[col+1]?.format);
      slots.push({label:label+' / '+subLabel,subLabel,key:matrixChildKey(parent,child),parent,detail:true});
    }
    if (!children.length || subtotal || slots.length===start) {
      slots.push({label,subLabel:children.length ? total : '',key,parent,subtotal:!!children.length});
    }
    groups.push({label,parent,count:slots.length-start});
  }
  return {slots,groups,truncated};
}

/** Binding returns group fields, then measures, then visual calculations.
 * Captions are not identifiers: two date hierarchies can both say 'Year'. */
export function tableProjection(fields: Projection[], binding: Pick<Binding,'columnOf'|'expressionOf'>) {
  const order = [
    ...fields.filter(p=>binding.columnOf(p.field)),
    ...fields.filter(p=>binding.expressionOf(p.field)),
    ...fields.filter(p=>p.field.kind==='calc'),
  ];
  return { positions:order.map(p=>fields.indexOf(p)), refs:order.map(p=>p.ref) };
}

export function fallbackTableFormat(p:Projection | undefined,b:Pick<Binding,'col'>) {
  if (p?.defaultFormat) return p.defaultFormat;
  const field=p?.field;
  if (field?.kind==='agg') {
    const type=b.col({table:field.table,column:field.name})?.type;
    if (type==='decimal' || type==='double' || field.fn===1) return '#,0.00';
  }
  return field?.kind==='measure' || field?.kind==='calc' ? '#,0.00' : undefined;
}


/** Preserve author captions. Localize only an implicit aggregation label. */
export function tableField(p:Projection, b:Pick<Binding,'col'>, language?:string):Projection {
  const f=p.field;
  if (f.kind!=='agg' && f.kind!=='column') return p;
  const col=b.col({table:f.table,column:f.name});
  if (f.kind==='column' && !p.format && !col?.format && (col?.type==='double' || col?.type==='decimal')) {
    return {...p, format:'#,0.00'};
  }
  if (f.kind==='agg' && !p.explicitLabel && language==='ru') {
    if (f.fn===0 && p.label==='Sum of '+f.name) return {...p,label:'Сумма '+f.name};
    if (p.label===f.name && col?.type==='string' && (f.fn===3 || f.fn===4)) {
      return {...p,label:(f.fn===3?'Первые ':'Последние ')+f.name};
    }
  }
  return p;
}
