// Maps drawn from bundled outlines: countries (Natural Earth, through world-atlas) and US states (US Census, through us-atlas).
// Nothing is fetched from a map service.
import type { FeatureCollection, Feature, Geometry } from 'geojson';
import { addCountryNames, countryId, stateId } from './places.js';

export interface Spot { place?: string; lat?: number | null; lon?: number | null; size: number | null; color: number | null; series?: string; tip: string }
type Shapes = { features: Feature<Geometry, { name: string }>[]; byId: Map<string, Feature<Geometry, { name: string }>> };

let world: Promise<Shapes> | undefined, usa: Promise<Shapes> | undefined;
async function load(kind: 'world' | 'usa'): Promise<Shapes> {
  const { feature } = await import('topojson-client');
  const topo: any = kind === 'world' ? (await import('world-atlas/countries-50m.json', { with: { type: 'json' } })).default : (await import('us-atlas/states-10m.json', { with: { type: 'json' } })).default;
  const fc = feature(topo, topo.objects[kind === 'world' ? 'countries' : 'states']) as unknown as FeatureCollection<Geometry, { name: string }>;
  const features = fc.features.filter(f => f.id !== '010');
  if (kind === 'world') addCountryNames(features.filter(f => f.id).map(f => ({ id: String(f.id), name: f.properties.name })));
  return { features, byId: new Map(features.filter(f => f.id !== undefined).map(f => [String(f.id), f])) };
}
const shapes = (k: 'world' | 'usa') => (k === 'world' ? (world ??= load('world')) : (usa ??= load('usa')));

/** Which outlines a list of places names: US states, countries, or neither. */
export async function geographyOf(places: string[]): Promise<'usa' | 'world' | null> {
  if (!places.length) return null;
  await shapes('world');
  const s = places.filter(p => stateId(p)).length, c = places.filter(p => countryId(p)).length;
  if (s >= c && s >= places.length * 0.5) return 'usa';
  if (c >= places.length * 0.5) return 'world';
  return null;
}

const NS = 'http://www.w3.org/2000/svg';
const el = (tag: string, a: Record<string, string | number>, ...kids: Node[]) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v)); e.append(...kids); return e; };
const title = (t: string) => { const e = document.createElementNS(NS, 'title'); e.textContent = t; return e; };

export async function drawMap(spots: Spot[], opts: { w: number; h: number; filled: boolean; colors: string[]; geo: 'usa' | 'world' | null; onPick?: (place: string) => void }): Promise<SVGElement> {
  const d3 = await import('d3-geo');
  const { w, h } = opts;
  const located = spots.map(s => {
    const id = s.place === undefined ? undefined : opts.geo === 'usa' ? stateId(s.place) : countryId(s.place);
    return { s, id, at: s.lat != null && s.lon != null && Number.isFinite(s.lat) && Number.isFinite(s.lon) ? [s.lon, s.lat] as [number, number] : undefined };
  });
  const geo = opts.geo ?? (located.every(x => !x.at || (x.at[0] < -60 && x.at[0] > -170 && x.at[1] > 17 && x.at[1] < 72)) && located.some(x => x.at) ? 'usa' : 'world');
  const base = await shapes(geo);
  const hit = located.filter(x => x.id && base.byId.has(x.id));
  const projection = geo === 'usa' ? d3.geoAlbersUsa() : d3.geoNaturalEarth1();
  // Fit to what is shown: the places with data, or the points.
  const focus: FeatureCollection = { type: 'FeatureCollection', features: [] };
  if (geo === 'usa') focus.features = base.features as Feature[];
  else if (hit.length) focus.features = hit.map(x => base.byId.get(x.id!)!) as Feature[];
  else if (located.some(x => x.at)) focus.features = located.filter(x => x.at).map(x => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: x.at! } }));
  else focus.features = base.features as Feature[];
  if (geo === 'world' && focus.features.length === 1 && focus.features[0].geometry.type === 'Point') projection.scale(400).center(focus.features[0].geometry.coordinates as [number, number]).translate([w / 2, h / 2]);
  else projection.fitExtent([[6, 6], [w - 6, h - 6]], focus as any);
  const path = d3.geoPath(projection);
  const root = el('svg', { viewBox: `0 0 ${w} ${h}`, width: w, height: h, role: 'img', class: 'pv-svg pv-map' });
  const values = spots.map(s => (opts.filled ? s.color ?? s.size : s.size)).filter((v): v is number => v !== null && Number.isFinite(v));
  const lo = Math.min(...values), hi = Math.max(...values);
  const shade = (v: number | null) => {
    if (v === null || !Number.isFinite(v)) return '#c8cdd4';
    const t = hi > lo ? (v - lo) / (hi - lo) : 1, c = opts.colors[0] ?? '#118DFF';
    const n = parseInt(c.slice(1, 7), 16), mix = (k: number) => Math.round(235 - (235 - ((n >> k) & 255)) * (0.25 + 0.75 * t));
    return `rgb(${mix(16)},${mix(8)},${mix(0)})`;
  };
  const byId = new Map(hit.map(x => [x.id!, x.s]));
  const land = el('g', { class: 'pv-land' });
  for (const f of base.features) {
    const d = path(f as any);
    if (!d) continue;
    const s = f.id !== undefined ? byId.get(String(f.id)) : undefined;
    const p = el('path', { d, fill: opts.filled && s ? shade(s.color ?? s.size) : 'var(--pv-landfill, #e3e6ea)', stroke: '#fff', 'stroke-width': 0.5 });
    if (s) { p.append(title(s.tip)); if (opts.onPick && s.place) { p.classList.add('pv-click'); p.addEventListener('click', () => opts.onPick!(s.place!)); } }
    land.append(p);
  }
  root.append(land);
  if (!opts.filled) {
    const series = [...new Set(spots.map(s => s.series ?? ''))];
    if (series.length > 1) {
      let x = 6;
      for (const [i, name] of series.entries()) {
        const label = name || '(blank)', wd = label.length * 6 + 22;
        if (x + wd > w) break;
        const t = el('text', { x: x + 12, y: 14, class: 'pv-t' }); t.textContent = label;
        root.append(el('circle', { cx: x + 5, cy: 10, r: 4.5, fill: opts.colors[i % opts.colors.length] ?? '#118DFF' }), t);
        x += wd;
      }
    }
    // One bubble per place; split into slices when the map has a series.
    const groups = new Map<string, { xy: [number, number]; parts: Spot[] }>();
    for (const x of located) {
      const xy = x.at ? projection(x.at) : x.id && base.byId.has(x.id) ? path.centroid(base.byId.get(x.id) as any) : null;
      if (!xy || !Number.isFinite(xy[0])) continue;
      const k = x.s.place ?? `${xy[0]},${xy[1]}`, g = groups.get(k);
      if (g) g.parts.push(x.s); else groups.set(k, { xy: xy as [number, number], parts: [x.s] });
    }
    const sum = (g: { parts: Spot[] }) => g.parts.reduce((t, p) => t + Math.abs(p.size ?? 0), 0);
    const big2 = Math.max(...[...groups.values()].map(sum), 0);
    for (const g of [...groups.values()].sort((a, b) => sum(b) - sum(a))) {
      const total = sum(g), r = big2 && total ? 3 + Math.sqrt(total / big2) * Math.min(w, h) * 0.07 : 4, [cx, cy] = g.xy;
      const group = el('g', {}, title(g.parts.map(p => p.tip).join('\n\n')));
      if (g.parts.length === 1 || !total) group.append(el('circle', { cx, cy, r, fill: opts.colors[series.indexOf(g.parts[0].series ?? '') % opts.colors.length] ?? '#118DFF', 'fill-opacity': 0.75, stroke: '#fff', 'stroke-width': 0.8 }));
      else {
        let a = -Math.PI / 2;
        for (const p of g.parts) {
          const t = a + (Math.abs(p.size ?? 0) / total) * Math.PI * 2, big = t - a > Math.PI ? 1 : 0;
          const pt = (x: number) => `${(cx + r * Math.cos(x)).toFixed(2)} ${(cy + r * Math.sin(x)).toFixed(2)}`;
          group.append(el('path', { d: `M${cx} ${cy}L${pt(a)}A${r} ${r} 0 ${big} 1 ${pt(t)}Z`, fill: opts.colors[series.indexOf(p.series ?? '') % opts.colors.length] ?? '#118DFF', 'fill-opacity': 0.85, stroke: '#fff', 'stroke-width': 0.6 }));
          a = t;
        }
      }
      const place = g.parts[0].place;
      if (opts.onPick && place) { group.classList.add('pv-click'); group.addEventListener('click', () => opts.onPick!(place)); }
      root.append(group);
    }
  }
  return root;
}
