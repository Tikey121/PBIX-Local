import { lit, paintOf, themeProperties, type Json, type Page, type Report, type Visual } from './report.js';
import { fontFor } from './formatVisual.js';
import { colorOf, type Lookup } from './rules.js';

/** Resolve the normal appearance before applying any hover, press or selection overrides. */
export function stateProperties(entries: Json, state = 'default'): Json {
  const out = Object.create(null);
  if (!Array.isArray(entries)) return out;
  for (const entry of entries) if (!entry?.selector) Object.assign(out, entry?.properties);
  for (const entry of entries) if (entry?.selector?.id === 'default') Object.assign(out, entry.properties);
  if (state !== 'default') for (const entry of entries) if (entry?.selector?.id === state) Object.assign(out, entry.properties);
  return out;
}

export function presetOf(v: Visual): string {
  return String(lit(v.container?.stylePreset?.[0]?.properties?.name) || '*');
}

const scalar = (x: Json) => x && typeof x === 'object' ? lit(x) : x;
function num(x: Json, fallback: number): number {
  const value = Number(scalar(x));
  return Number.isFinite(value) ? value : fallback;
}
const clamp = (n: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, n));
const lower = (x: Json) => String(scalar(x) ?? '').toLowerCase();
const px = (n: number) => n + 'px';
const pt = (x: Json, d = 10) => clamp(num(x,d),1,1000) * 4 / 3;
export function withOpacity(color: string, transparency: Json) {
  const t = clamp(num(transparency, 0));
  return t === 0 ? color : t === 100 ? 'transparent' : 'color-mix(in srgb, ' + color + ' ' + (100 - t) + '%, transparent)';
}

export function pageBackground(page: Page, report: Report): string | undefined {
  const defaults = themeProperties(report.styleThemes, 'page', 'background');
  const color = page.background ?? paintOf(defaults.color, report.theme) ?? (/^fluent/i.test(report.baseTheme ?? '') ? '#f7f7f7' : undefined);
  const alpha = page.backgroundOpacity ?? 1;
  if (!color || alpha === 1) return color;
  return 'color-mix(in srgb, ' + color + ' ' + (alpha * 100) + '%, white)';
}

export function frameShadow(shadow: Json, palette: string[], scale: number) {
  if (scalar(shadow.show) !== true) return '';
  const inner = lower(shadow.position) === 'inner';
  const preset = lower(shadow.preset);
  const directions: Record<string, number> = { right:0, bottomright:45, bottom:90, bottomleft:135,
    left:180, topleft:225, top:270, topright:315 };
  const angle = num(shadow.angle, directions[preset] ?? 45) * Math.PI / 180;
  const distance = num(shadow.shadowDistance, preset === 'center' ? 0 : 10) * scale;
  const x = Math.round(Math.cos(angle) * distance * 100) / 100;
  const y = Math.round(Math.sin(angle) * distance * 100) / 100;
  const color = withOpacity(paintOf(shadow.color, palette) ?? '#000000', shadow.transparency ?? 70);
  return (inner ? 'inset ' : '') + [x,y,Math.max(0,num(shadow.shadowBlur,10))*scale,num(shadow.shadowSpread,3)*scale].map(px).join(' ') + ' ' + color;
}

/** The visual container is separate from a button or shape's own fill and outline. */
export function frameStyle(v: Visual, report: Report, palette: string[], scale: number, plain: boolean) {
  const props = (key: string) => ({ ...themeProperties(report.styleThemes,v.type,key,presetOf(v)), ...stateProperties(v.container?.[key]) });
  const bg = props('background'), border = props('border');
  // The Fluent base theme is referenced by name, but not bundled with PBIR.
  const fluent = /^fluent/i.test(report.baseTheme ?? '');
  const surface = !plain && !/^(cardVisual|advancedSlicerVisual|slicer|azureMap)$/.test(v.type);
  const visible = scalar(bg.show) ?? ((fluent ? surface : !plain) || !!bg.color);
  const color = visible ? paintOf(bg.color,palette) ?? themePaint(report,'background','#ffffff') : undefined;
  const showBorder = scalar(border.show) ?? (fluent && surface && visible);
  const shadow=props('dropShadow');
  shadow.color ??= themePaint(report,'foreground','#252423');
  return {
    color, background:color && withOpacity(color,bg.transparency), overlayBorder:!plain && !fluent && !/^(cardVisual|advancedSlicerVisual)$/.test(v.type),
    radius:showBorder ? px(Math.max(0,num(border.radius,fluent ? 8 : 0))*scale) : '0px',
    border:showBorder ? px(Math.max(0,num(border.width,1))*scale) + ' solid ' + (paintOf(border.color,palette) ?? (fluent ? '#e6e6e6' : '#000000')) : '',
    shadow:frameShadow(shadow,palette,scale),
  };
}

/** Modern base themes declare image padding explicitly. Author themes and
 * per-visual overrides may replace individual sides even on older images. */
export function imagePadding(v:Visual,report:Report,scale:number) {
  const pad={...themeProperties(report.styleThemes,v.type,'padding',presetOf(v)),...stateProperties(v.container?.padding)};
  const pic=stateProperties(v.objects?.image);
  const fallback=pic.sourceFile || pic.sourceField || /^fluent/i.test(report.baseTheme??'') ? 0 : 5;
  return ['top','right','bottom','left'].map(side=>px(Math.max(0,num(pad[side],fallback))*scale)).join(' ');
}

export function imageFit(mode: unknown) {
  switch (String(mode ?? '').toLowerCase()) {
    case 'fill': return 'cover';
    case 'stretch': return 'fill';
    case 'normal': return 'none';
    default: return 'contain';
  }
}

export function reportImage(e: Json): string | undefined {
  const item = e?.image?.url?.expr?.ResourcePackageItem ?? e?.expr?.ResourcePackageItem;
  return typeof item?.ItemName === 'string' ? item.ItemName : undefined;
}

export function renderTextbox(box: HTMLElement, v: Visual, report: Report, scale: number, live: (ref: Json)=>string, open: (url: string)=>void) {
  box.classList.add('pv-textbox');
  const fluent = /^fluent/i.test(report.baseTheme ?? '');
  box.style.fontSize = px((fluent ? 14 : pt(10))*scale);
  box.style.color = fluent ? '#242424' : '#252423';
  for (const theme of report.styleThemes ?? []) {
    const label = theme?.textClasses?.label;
    if (label?.fontFace) fontFor(box,label.fontFace);
    if (label?.fontSize) box.style.fontSize=px(pt(label.fontSize)*scale);
    if (paintOf(label?.color,report.theme)) box.style.color=label.color;
  }
  box.style.padding = px((fluent ? 0 : 5)*scale);
  if (box.classList.contains('pv-decor-body')) box.style.paddingTop='0';
  const editor = document.createElement('div');
  editor.className = 'pv-text-editor';
  let list: HTMLElement | undefined;
  for (const p of v.objects?.general?.[0]?.properties?.paragraphs ?? []) {
    const kind = p.listType === 'bullet' ? 'ul' : p.listType === 'ordered' ? 'ol' : '';
    if (kind && list?.localName !== kind) { list = document.createElement(kind); editor.append(list); }
    else if (!kind) list = undefined;
    const line = document.createElement(kind ? 'li' : 'p');
    line.className = 'pv-para';
    const align = String(p.horizontalTextAlignment ?? '').toLowerCase();
    if (['center','right','justify'].includes(align)) line.style.textAlign = align;
    const runs = (p.textRuns ?? []).flatMap((run:Json)=>{
      if (!Array.isArray(run.cases)) return [run];
      const choice=live(run.expression);
      const matching=run.cases.find((c:Json)=>String(lit(c.pattern))===choice);
      const selected=matching?.textRuns ?? run.defaultCase?.textRuns ?? [];
      return selected.filter((x:Json)=>x.value!=='__Newline__');
    });
    for (const run of runs) {
      const st = run.textStyle ?? {}, value = run.value;
      const link = typeof run.url === 'string' && /^https?:\/\//i.test(run.url);
      const span = document.createElement('span');
      if (link) {
        span.setAttribute('role','link');
        span.tabIndex = 0;
        span.className = 'pv-text-link';
        span.addEventListener('click', e=>{ e.stopPropagation(); open(run.url); });
        span.addEventListener('keydown', e=>{ if (e.key==='Enter') { e.preventDefault(); e.stopPropagation(); open(run.url); } });
      }
      if (value && typeof value==='object') {
        span.textContent = live(value);
        span.classList.add('pv-live-text');
        if (report.theme[0]) span.style.borderBottomColor=report.theme[0];
      } else span.textContent = String(value ?? '');
      const size = /^([\d.]+)(pt|px)$/i.exec(st.fontSize ?? '');
      if (size) span.style.fontSize = px((size[2].toLowerCase()==='pt' ? pt(size[1]) : num(size[1],13)) * scale);
      fontFor(span,st.fontFamily);
      if (/^bold$/i.test(st.fontWeight ?? '')) span.style.fontWeight = '700';
      if (st.textDecoration === 'underline' || st.textDecoration === 'line-through') span.style.textDecoration = st.textDecoration;
      if (st.fontStyle === 'italic') span.style.fontStyle = 'italic';
      if (/^#[0-9a-f]{6}$/i.test(st.color ?? '')) span.style.color = st.color;
      line.append(span);
    }
    if (list) {
      // Each list item uses its first run's type size. With mixed-size
      // bullets, a fixed indent on the parent shifts wrapped lines.
      list.style.paddingInlineStart='0';
      const size=(line.firstElementChild as HTMLElement | null)?.style.fontSize;
      if(size)line.style.fontSize=size;
      line.style.marginInlineStart='1.5em';
    }
    if (!line.textContent) line.append(document.createElement('br'));
    (list ?? editor).append(line);
  }
  box.append(editor);
}

export interface DecorOptions {
  report: Report;
  palette: string[];
  image: (name: string) => string | undefined;
  lookup: Lookup;
  scale: number;
}

function paint(value: Json, options: DecorOptions): string | undefined {
  return paintOf(value,options.palette) ?? colorOf(value,options.lookup,options.palette);
}

export function shapeStyle(v: Visual, options: DecorOptions) {
  const legacy = v.type === 'basicShape';
  const get = (object: string) => stateProperties(v.objects?.[object]);
  const shape = get('shape'), line = get(legacy ? 'line':'outline'), fill = get('fill'), rotation = get('rotation');
  const kind = lower(legacy ? get('general').shapeType : shape.tileShape) || 'rectangle';
  const weight = scalar(line.show) === false ? 0 : clamp(num(line.weight,legacy ? 3 : 1)) * options.scale;
  const angle = num(legacy ? rotation.angle : rotation.shapeAngle,0);
  return {
    kind, angle, weight, legacy, radius:Math.max(0,num(legacy ? line.roundEdge : shape.roundEdge,0))*options.scale,
    color: withOpacity(paint(line.lineColor,options) ?? (legacy ? options.palette[0] : '#0d6abf') ?? '#252423',line.transparency),
    background:scalar(fill.show)===false ? 'transparent' : withOpacity(paint(fill.fillColor,options) ?? options.palette[0] ?? '#118DFF',fill.transparency),
  };
}

export function drawShape(box: HTMLElement, v: Visual, options: DecorOptions) {
  const s = shapeStyle(v,options);
  box.classList.add('pv-shape');
  if (s.kind === 'line') {
    // The legacy shape starts vertical. Rotation changes the line inside the
    // frame, whose width and height already include the author's rotation.
    const a = (s.angle + (s.legacy ? 90 : 0)) * Math.PI / 180;
    const w = v.w*options.scale, h = v.h*options.scale;
    const length = Math.min(w/Math.abs(Math.cos(a)),h/Math.abs(Math.sin(a)));
    const line = document.createElement('div');
    line.style.cssText = 'position:absolute;top:50%;left:50%';
    line.style.backgroundColor = s.color;
    line.style.height = px(s.legacy ? s.weight : s.weight*2);
    line.style.width = px(Math.max(0,length-(s.legacy ? 20*options.scale : 0)));
    line.style.transform = 'translate(-50%,-50%) rotate('+a+'rad)';
    box.append(line);
    return;
  }
  if (s.kind === 'arrowbutton') {
    // The original basicShape back button is a circled arrow. Its rotation
    // applies only to the glyph, leaving the rectangular background fixed.
    const icon = document.createElementNS('http://www.w3.org/2000/svg','svg');
    icon.setAttribute('viewBox','0 0 24 24');
    icon.setAttribute('stroke',s.background);
    icon.setAttribute('stroke-width','1.3');
    icon.setAttribute('fill','none');
    icon.innerHTML=drawings.back;
    icon.style.height='74%';
    icon.style.width='100%';
    icon.style.position='absolute';
    icon.style.top='13%';
    icon.style.transform='rotate('+s.angle+'deg)';
    box.append(icon);
    return;
  }
  if (s.legacy) {
    const inner=document.createElement('div');
    inner.style.cssText='position:absolute;inset:1%';
    box.append(inner);
    box=inner;
  }
  box.style.backgroundColor=s.background;
  if (s.weight) box.style.border=px(s.weight)+' solid '+s.color;
  if (s.angle) box.style.transform='rotate('+s.angle+'deg)';
  if (s.kind==='ellipse' || s.kind==='circle') box.style.borderRadius='50%';
  else if (s.kind==='triangle') box.style.clipPath='polygon(50% 0,100% 100%,0 100%)';
  else if (s.kind==='arrow') {
    const base=100-Math.min(50,50*v.h/Math.max(1,v.w));
    box.style.clipPath='polygon(0 25%,'+base+'% 25%,'+base+'% 0,100% 50%,'+base+'% 100%,'+base+'% 75%,0 75%)';
  }
  else if (s.kind==='pill') box.style.borderRadius=px(Math.min(v.w,v.h)*options.scale/2);
  else if (s.kind==='rectanglerounded' || s.kind==='tabroundtopcorners') {
    const curve=num(stateProperties(v.objects?.shape).rectangleRoundedCurve,25);
    const radius=px(Math.min(v.w,v.h)*Math.min(50,curve)/100*options.scale);
    box.style.borderRadius=s.kind==='tabroundtopcorners'?radius+' '+radius+' 0 0':radius;
  } else if (s.radius) box.style.borderRadius=px(s.radius);
}

/** A style preset supplies the initial state even when the PBIX does not
 * contain fill/text objects (new reports can contain just an icon). */
export function actionStyle(v: Visual, options: DecorOptions, state = 'default') {
  const { palette, report, scale, lookup } = options;
  const preset = presetOf(v);
  const get = (key: string) => ({ ...themeProperties(report.styleThemes,v.type,key,preset,state), ...stateProperties(v.objects?.[key],state) });
  const icon = get('icon'), text = get('text'), shape = get('shape'), fill = get('fill'), outline = get('outline');
  const fluent = /^fluent/i.test(report.baseTheme ?? '');
  const transparent = /^transparent$/i.test(preset);
  const accent = fluent ? '#0e71cc' : palette[0] ?? '#118DFF';
  const color = paint(text.fontColor,options) ?? '#666666';
  const raw = scalar(text.text) ?? (text.text?.expr && lookup(text.text.expr)?.value);
  const label = scalar(text.show)===false || raw == null ? '' : String(raw);
  const isOutline = /^outline$/i.test(preset);
  const fillOn = scalar(fill.show) ?? (fluent && !transparent);
  const fillColor = paint(fill.fillColor, options) ?? (fluent && !isOutline ? accent : '#ffffff');
  const kind = lower(shape.tileShape);
  const edge = kind==='rectanglerounded' ? Math.min(v.w,v.h)*clamp(num(shape.rectangleRoundedCurve,25))/100
    : num(shape.roundEdge ?? outline.roundEdge,fluent ? 4 : 0);
  const round = kind === 'pill' ? 1000 : Math.min(v.w/2,v.h/2,Math.max(0,edge));
  // Legacy blank buttons have a frame. An active glyph (back, custom
  // picture, reset, etc.) is frameless unless the author enables it.
  const hasIcon = scalar(icon.show)!==false && !!icon.shapeType && lower(icon.shapeType)!=='blank';
  const lineOn = scalar(outline.show) ?? (isOutline || (!fluent && !hasIcon));
  const stroke = lineOn ? clamp(num(outline.weight,fluent ? 1 : 3)) * scale : 0;
  const fillImage = reportImage(fill.image);
  const fg = fluent && !text.fontColor ? fillOn && !isOutline ? '#ffffff' : '#242424' : color;
  return { fluent, icon, text, label, kind, round, stroke, fg, fillImage:fillOn && fillImage ? options.image(fillImage) : undefined,
    fit:imageFit(scalar(fill.image?.image?.scaling)), opacity:1-clamp(num(fill.transparency,0))/100,
    background:fillOn && !fillImage ? withOpacity(fillColor,fill.transparency ?? (fluent?0:50)) : 'transparent',
    outline:withOpacity(paint(outline.lineColor,options) ?? (fluent ? '#d1d1d1' : '#605e5c'),outline.transparency),
    shape:scalar(icon.show)===false ? '' : lower(icon.shapeType),
    iconColor:withOpacity(paint(icon.lineColor,options) ?? fg,icon.lineTransparency),
    line:clamp(num(icon.lineWeight,fluent ? 2 : 3),0,20),
    size:pt(text.fontSize,fluent ? 10.5 : 10)*scale };
}

type ActionStyle = ReturnType<typeof actionStyle>;
const drawings: Record<string,string> = {
  qna: '<path d="M2 3h20v14H10l-5 5v-5H2Z"/>',
  back: '<circle cx="12" cy="12" r="10"/><path d="M17 12H7m5-5-5 5 5 5"/>',
  leftarrow: '<path d="M22.5 11.25h-21M11.25 1.5l-9.75 9.75L11.25 22.5"/>',
  rightarrow: '<path d="M1.5 11.25h21M12.75 1.5l9.75 9.75-9.75 11.25"/>',
  reset: '<path d="M8 3 3 8l5 5M3 8h10a7 7 0 0 1 0 14h-1"/>',
  information: '<circle cx="12" cy="12" r="10"/><path d="M12 10v7M12 6.8v1"/>',
  clearallslicers: '<path d="M2 4h20l-8 9v7l-4-2v-5ZM16 16l6 6m0-6-6 6"/>',
};

function padding(props: Json, scale: number, fallback: number) {
  // The legacy padding property means an inset on the text's aligned side.
  const aligned=lower(props.horizontalAlignment);
  return ['top','right','bottom','left'].map(side=>px(Math.max(0,num(props[side+'Margin'],aligned===side ? num(props.padding,fallback) : fallback))*scale)).join(' ');
}

function actionIcon(v: Visual, style: ActionStyle, options: DecorOptions) {
  const { icon,shape,line } = style;
  const { scale } = options;
  if ((!Object.hasOwn(drawings,shape) && shape!=='custom') || !line) return;
  const glyph = document.createElement('span');
  glyph.className='pv-action-icon';
  glyph.setAttribute('aria-hidden','true');
  glyph.style.color=style.iconColor;
  const margin = num(icon.padding,4);
  const vertical = num(icon.topMargin,margin)+num(icon.bottomMargin,margin);
  const available = Math.min(v.h-vertical,v.w-num(icon.leftMargin,margin)-num(icon.rightMargin,margin));
  const size = Math.max(1,Math.min(available,style.fluent ? 20 : Infinity));
  glyph.style.width=glyph.style.height=px(size*scale);
  if (v.titleShown && (v.title || v.titleExpr)) {
    // Only the body below the container title is available to the icon.
    glyph.style.height='min('+px(size*scale)+', max(1px, 100% - '+px(vertical*scale)+'))';
    glyph.style.width='auto';
    glyph.style.aspectRatio='1';
    glyph.style.minWidth='0';
  }
  if (shape==='custom') {
    const item=reportImage(icon.image), src=item && options.image(item);
    if (!src) return;
    const image = document.createElement('img');
    image.className='pv-img';
    image.src=src;
    image.alt='';
    glyph.append(image);
  } else {
    // Only the fixed SVG paths above are interpolated, never a report string.
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('fill','none');
    svg.setAttribute('stroke','currentColor');
    svg.setAttribute('stroke-width',String(line*24/size));
    svg.innerHTML=drawings[shape];
    glyph.append(svg);
  }
  return glyph;
}

function actionContent(v: Visual, style: ActionStyle, options: DecorOptions) {
  const el=document.createElement('div');
  el.className='pv-action-content';
  const { scale } = options;
  const { text, icon, label }=style;
  el.style.backgroundColor=style.background;
  el.style.color=style.fg;
  el.style.fontSize=px(style.size);
  if (style.fluent) el.classList.add('pv-action-fluent');
  el.style.borderRadius=px(style.round*scale);
  if (style.stroke) el.style.boxShadow='inset 0 0 0 '+px(style.stroke)+' '+style.outline;
  const horizontal=lower(text.horizontalAlignment) || (!style.fluent && style.shape && style.shape!=='blank' ? 'right' : 'center'), vertical=lower(text.verticalAlignment);
  if (style.kind==='speechbubblerectangle') el.classList.add('pv-action-speech');
  if (style.fillImage) {
    const picture=document.createElement('img');
    picture.src=style.fillImage;
    picture.alt='';
    picture.className='pv-img pv-action-bg';
    picture.style.objectFit=style.fit;
    picture.style.opacity=String(style.opacity);
    el.append(picture);
  }
  const glyph=actionIcon(v,style,options);
  if (glyph) {
    const side=lower(icon.horizontalAlignment);
    if (!style.fluent && label) {
      // Legacy buttons use two independent aligned layers. They can place
      // the text against one edge and a full-height arrow against the other.
      glyph.style.position='absolute';
      if (side!=='center') {
        const atRight = side==='right' || (!side && horizontal==='left');
        const margin = num(atRight ? icon.rightMargin : icon.leftMargin,num(icon.padding,4));
        glyph.style[atRight ? 'right' : 'left']=px(margin*scale);
      }
    } else if (side==='right') glyph.style.order='1';
    if (!label) el.style.justifyContent=side==='right'?'flex-end':side==='left'?'flex-start':'center';
    el.append(glyph);
  }
  if (label) {
    const span = document.createElement('span');
    span.className='pv-button';
    span.textContent=label;
    span.style.minHeight=px(style.size*1.3+8*scale);
    span.style.padding=style.fluent ? glyph ? '6px 12px 8px 0' : '6px 12px 8px' : padding(text,scale,4);
    if (!style.fluent && style.size*1.3+8*scale>v.h*scale) span.style.alignSelf='flex-start';
    if (style.fluent && glyph) {
      el.style.justifyContent='flex-start';
      el.style.paddingLeft=px((12+(style.kind==='pill'?Math.min(v.w,v.h)*0.1464:0))*scale);
      glyph.style.marginBottom=px(2*scale);
      el.style.gap=px(6*scale);
    }
    if (horizontal==='left' || horizontal==='right') {
      span.style.textAlign=horizontal;
      span.style.justifyContent=horizontal==='left'?'flex-start':'flex-end';
      span.style.flex='1 1 auto';
    }
    if (vertical==='top' || vertical==='bottom') span.style.alignItems=vertical==='top'?'flex-start':'flex-end';
    const family=scalar(text.fontFamily);
    if (/wf_standard-font|^DIN$/i.test(String(family))) {
      span.style.fontFamily='Bahnschrift,"Segoe UI",sans-serif';
      span.style.lineHeight=px(Math.round(style.size*1.04));
    } else fontFor(span,family);
    if (scalar(text.bold)) span.style.fontWeight='700';
    if (scalar(text.italic)) span.style.fontStyle='italic';
    if (scalar(text.underline)) span.style.textDecoration='underline';
    el.append(span);
  }
  return el;
}

export function drawAction(box: HTMLElement, v: Visual, options: DecorOptions, ask: HTMLButtonElement | undefined, disabled=false) {
  const normal=actionStyle(v,options,disabled?'disabled':'default');
  if (disabled) {
    const disabledText = (v.objects?.text ?? []).find((x:Json)=>x.selector?.id==='disabled')?.properties;
    if (!disabledText?.fontColor) normal.fg='#b3b0ad';
    const disabledFill = (v.objects?.fill ?? []).find((x:Json)=>x.selector?.id==='disabled')?.properties;
    if (!disabledFill?.fillColor && normal.background !== 'transparent') normal.background=withOpacity('#f3f2f1',disabledFill?.transparency);
    const disabledIcon = (v.objects?.icon ?? []).find((x:Json)=>x.selector?.id==='disabled')?.properties;
    if (!disabledIcon?.lineColor) normal.iconColor='#b3b0ad';
  }
  const parent=ask ?? box;
  if (parent!==box) box.append(parent);
  parent.classList.add('pv-action');
  parent.append(actionContent(v,normal,options));
  if (!disabled && ['text','icon','fill','outline'].some(k=>Array.isArray(v.objects?.[k]) && v.objects[k].some((x: Json)=>x.selector?.id==='hover'))) {
    const over=actionContent(v,actionStyle(v,options,'hover'),options);
    over.classList.add('pv-action-hover');
    parent.classList.add('pv-with-hover');
    parent.append(over);
  }
  const button=box.closest<HTMLElement>('.pv-v');
  if (disabled && button) {
    button.setAttribute('aria-disabled','true');
    button.tabIndex=-1;
  }
  if (button?.getAttribute('role')==='button' && !button.getAttribute('aria-label')) {
    const label=normal.label || scalar(v.container?.general?.[0]?.properties?.altText) || v.link?.label || normal.shape;
    if (label) button.setAttribute('aria-label',String(label));
  }
}

/** Plain visuals can still have an explicit container title, independent
 * of their own button text or rich-text paragraphs. */
export function plainTitle(box: HTMLElement, v: Visual, options: DecorOptions): HTMLElement {
  if (v.titleShown!==true || (!v.title && !v.titleExpr)) return box;
  const title=stateProperties(v.container?.title);
  const raw=v.titleExpr ? options.lookup(title.text?.expr)?.value : v.title;
  const label=document.createElement('div');
  label.className='pv-decor-title';
  label.textContent=String(raw ?? '');
  // A blank result of a dynamic title still occupies one line in Desktop.
  if (!label.textContent.trim()) label.replaceChildren(document.createElement('br'));
  label.style.fontSize=px(pt(title.fontSize,14)*options.scale);
  label.style.color=paint(title.fontColor,options) ?? '#252423';
  label.style.backgroundColor=paint(title.background,options) ?? '';
  label.style.whiteSpace=scalar(title.titleWrap)===false ? 'nowrap' : 'normal';
  const align=lower(title.alignment);
  if (['center','right','left'].includes(align)) label.style.textAlign=align;
  const family=scalar(title.fontFamily);
  if (!family || /wf_standard-font|^DIN$/i.test(String(family))) {
    label.style.fontFamily='Bahnschrift,"Segoe UI",sans-serif';
    label.style.lineHeight=px(Math.round(pt(title.fontSize,14)*options.scale*1.04));
  } else fontFor(label,family);
  const pad=v.type==='textbox' || v.type==='image' ? 5 : 0;
  label.style.padding='0 '+px(pad*options.scale)+' '+px(5*options.scale);
  if (scalar(title.bold)) label.style.fontWeight='700';
  if (scalar(title.italic)) label.style.fontStyle='italic';
  if (scalar(title.underline)) label.style.textDecoration='underline';
  const body=document.createElement('div');
  body.className='pv-decor-body';
  box.classList.add('pv-decor-stack');
  box.append(label,body);
  return body;
}

function themePaint(report:Report,role:string,fallback:string) {
  return report.styleThemes?.map(t=>paintOf(t[role],report.theme)).filter(Boolean).at(-1)??fallback;
}

/** Navigator tiles are sized before the corner, glow and shadow insets. */
export function navigatorShape(kind:string,w:number,h:number,curve?:number) {
  if(kind==='pentagon') {
    const shoulder=h*(1-Math.cos(Math.PI*2/5))/2;
    const inset=w*(1-Math.cos(Math.PI*3/10))/2;
    return {path:'M '+w/2+' 0 L '+w+' '+shoulder+' L '+(w-inset)+' '+h+' L '+inset+' '+h+' L 0 '+shoulder+' Z',padX:inset,padTop:shoulder,radius:0};
  }
  const radius=Math.min(w/2,h/2,(curve??25)*Math.min(w,h)/100);
  if(kind==='tabcuttopcorners') {
    return {path:'M '+radius+' 0 H '+(w-radius)+' L '+w+' '+radius+' V '+h+' H 0 V '+radius+' Z',padX:radius/2,padTop:radius/2,radius:0};
  }
  const round=kind==='rectanglerounded'?radius:kind==='pill'?Math.min(w,h)/2:0;
  return {path:'',padX:round*(1-Math.SQRT1_2),padTop:0,radius:round};
}

export function styleNavigator(v:Visual,row:HTMLElement,report:Report,scale:number,columns:number) {
  if (/^fluent/i.test(report.baseTheme??'') || !row.children.length) return;
  const read=(key:string,state='default')=>stateProperties(v.objects?.[key],state);
  const gap=num(read('layout').cellPadding,10),shape=read('shape'),kind=lower(shape.tileShape);
  const shadow=read('shadow'),glow=read('glow');
  const margin=scalar(shadow.show)?9:scalar(glow.show)?8:0;
  const border=stateProperties(v.container?.border);
  const inset=scalar(border.show) ? Math.ceil(num(border.radius,0)*(1-Math.SQRT1_2))+num(border.width,1) : 0;
  const rows=Math.ceil(row.children.length/columns);
  const w=Math.max(1,Math.floor((v.w-2*inset-gap*(columns-1))/columns)-2*margin);
  const h=Math.max(1,Math.floor((v.h-2*inset-gap*(rows-1))/rows)-2*margin);
  const metrics=navigatorShape(kind,w,h,num(shape.rectangleRoundedCurve,25));
  const foreground=themePaint(report,'firstLevelElements',themePaint(report,'foreground','#252423'));
  const background=themePaint(report,'background','#fff');
  const stroke=paintOf(shadow.color??glow.color,report.theme)??(scalar(glow.show)?report.theme[0]:'#000');
  row.classList.remove('pv-navtabs');
  row.style.gap=px((gap+margin*2)*scale);
  row.style.padding=px(margin*scale);
  row.style.gridTemplateColumns='repeat('+columns+',minmax(0,'+px(w*scale)+'))';
  row.style.gridAutoRows=px(h*scale);
  const state=(key:string,selected:boolean)=>selected
    ? stateProperties(v.objects?.[key]?.filter((x:Json)=>!x.selector||x.selector.id==='selected'),'selected')
    : read(key);
  for (const button of row.querySelectorAll<HTMLElement>('.pv-tile')) {
    const selected=button.getAttribute('aria-pressed')==='true';
    const fill=state('fill',selected),text=state('text',selected),outline=state('outline',selected),accent=read('accentBar');
    const color=scalar(fill.show)===false?'transparent':withOpacity(paintOf(fill.fillColor,report.theme)??(selected?foreground:background),fill.transparency);
    const line=scalar(outline.show)===false?'none':paintOf(outline.lineColor,report.theme)??foreground;
    const width=num(outline.weight,1);
    button.style.cssText='display:flex;position:relative;align-items:center;justify-content:center;text-align:center;white-space:normal;border:none;background:transparent;overflow:visible;line-height:normal';
    if (margin) button.style.filter='drop-shadow(0 '+px(scalar(shadow.show)?scale:0)+' '+px(4*scale)+' '+withOpacity(stroke||'#000',scalar(glow.show)?30:65)+')';
    button.style.padding=px(metrics.padTop*scale)+' '+px(metrics.padX*scale)+' 0';
    if (metrics.path) {
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.setAttribute('viewBox','0 0 '+w+' '+h);
      svg.setAttribute('preserveAspectRatio','none');
      svg.setAttribute('aria-hidden','true');
      svg.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
      const path=document.createElementNS(svg.namespaceURI,'path');
      path.setAttribute('d',metrics.path);
      path.setAttribute('stroke',line);
      path.setAttribute('stroke-width',String(width));
      path.setAttribute('fill',color);
      svg.append(path);
      button.prepend(svg);
    } else {
      button.style.borderRadius=px(metrics.radius*scale);
      button.style.backgroundColor=color;
      if (line!=='none' && width) button.style.boxShadow='inset 0 0 0 '+px(width*scale)+' '+line;
    }
    if (scalar(accent.show)===true) {
      const bar=document.createElement('span');
      bar.style.cssText='position:absolute;pointer-events:none';
      const side=lower(accent.position)||'left';
      const size=px(num(accent.width,2)*scale);
      if(side==='top'||side==='bottom'){ bar.style.inset=side==='top'?'0 0 auto':'auto 0 0';bar.style.height=size; }
      else {bar.style.inset=side==='right'?'0 0 0 auto':'0 auto 0 0';bar.style.width=size;}
      bar.style.backgroundColor=paintOf(accent.color,report.theme)??foreground;
      button.prepend(bar);
    }
    const caption=document.createElement('span');
    caption.textContent=button.textContent;
    for(const child of [...button.childNodes]) if(child.nodeType===Node.TEXT_NODE)child.remove();
    caption.style.cssText='position:relative;overflow:hidden;max-height:100%;max-width:100%;text-overflow:ellipsis;font-weight:400';
    caption.style.color=paintOf(text.fontColor,report.theme)??(selected&&scalar(fill.show)!==false?background:foreground);
    caption.style.fontSize=px(pt(text.fontSize,10)*scale);
    fontFor(caption,scalar(text.fontFamily));
    if(scalar(text.bold))caption.style.fontWeight='700';
    button.append(caption);
  }
}
