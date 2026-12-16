// Towns and postal codes to points, from one file downloaded once: the search itself stays on the device.
import { gunzipSync, strFromU8 } from 'fflate';
import { countryCode } from './places.js';

export type Spot = [lat: number, lon: number];
/** The GeoNames extract (CC BY 4.0) that scripts/places.mjs makes. */
export const PLACES_URL = 'https://cdn.jsdelivr.net/gh/hikashop-nicolas/places-data@v1/places.bin';
export const PLACES_MB = 7;
const CACHE = 'pbixview-places';
// Names from files that the online search used to keep.
try { globalThis.localStorage?.removeItem('pbixview-places'); } catch { /* not allowed */ }

/** One spelling for a name: no accents, case or punctuation, and the usual short forms written out. The file holds these. */
export function placeKey(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').toLowerCase()
    .replace(/ß/g, 'ss').replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/æ/g, 'ae').replace(/œ/g, 'oe').replace(/đ/g, 'd').replace(/ı/g, 'i')
    .replace(/['’‘ʼ`]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()
    .replace(/\bst\b/g, 'saint').replace(/\bste\b/g, 'sainte').replace(/\bmt\b/g, 'mount').replace(/\bft\b/g, 'fort');
}
/** One spelling for a postal code. */
export const codeKey = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

const open = async () => { try { return typeof caches === 'undefined' ? null : await caches.open(CACHE); } catch { return null; } };
let text: Promise<string> | undefined;

/** True when the places are on the device already. */
export async function hasPlaces(url = PLACES_URL): Promise<boolean> { return !!text || !!(await (await open())?.match(url).catch(() => undefined)); }

/** The places, downloaded the first time and kept. */
export function loadPlaces(url = PLACES_URL): Promise<string> {
  return text ??= (async () => {
    const cache = await open();
    const kept = await cache?.match(url).catch(() => undefined);
    const res = kept ?? await fetch(url, { referrerPolicy: 'no-referrer', credentials: 'omit' });
    if (!res.ok) throw new Error(`${new URL(url).host}: ${res.status}`);
    const raw = new Uint8Array(await res.arrayBuffer());
    try {
      const out = strFromU8(gunzipSync(raw));
      if (!out.startsWith('places 1\n') || !out.endsWith('\nend')) throw new Error('not the list of places');
      if (!kept) await cache?.put(url, new Response(raw)).catch(() => undefined);
      return out;
    } catch (e) { await cache?.delete(url).catch(() => undefined); throw e; }
  })().catch(e => { text = undefined; throw e; });
}

interface Town { cc: string; area: string; at: Spot; pop: number }
type Sense = 'us' | 'state' | 'country';
const isCode = (s: string) => /\d/.test(s) && /^[A-Za-z0-9][A-Za-z0-9 -]{1,9}$/.test(s);

/** The spellings of a code to try, best first: as written, its missing zeros put back, then the part one country shares. */
function codeForms(s: string): { k: string; only?: string }[] {
  const k = codeKey(s), out: { k: string; only?: string }[] = [{ k }];
  if (/^\d{3,4}$/.test(k)) out.push({ k: k.padStart(5, '0') });
  if (/^\d{9}$/.test(k)) out.push({ k: k.slice(0, 5), only: 'US' });
  if (/^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/.test(k)) out.push({ k: k.slice(0, -3), only: 'GB' });
  if (/^[A-Z]\d[A-Z]\d[A-Z]\d$/.test(k)) out.push({ k: k.slice(0, 3), only: 'CA' });
  if (/^\d{4}[A-Z]{2}$/.test(k)) out.push({ k: k.slice(0, 4), only: 'NL' });
  return out;
}
const far = (a: Spot, b: Spot) => (a[0] - b[0]) ** 2 + (Math.cos(a[0] * Math.PI / 180) * (a[1] - b[1])) ** 2;

/** Finds each name in the list; null when it is not there. `context` gives the wider places a name is in, as "State, Country";
 *  `likely` the countries to prefer when postal codes fit several. */
export function findPlaces(data: string, names: string[], context = new Map<string, string>(), likely: string[] = []): Map<string, Spot | null> {
  const asked = names.map(name => {
    const [first, ...rest] = `${name}${context.get(name) ? `, ${context.get(name)}` : ''}`.split(',').map(s => s.trim()).filter(Boolean);
    return { name, first: first ?? '', rest, codes: first && isCode(first) ? codeForms(first) : [] };
  });
  const towns = new Map<string, Town[]>(), areas = new Map<string, Town[]>(), codes = new Map<string, Map<string, Spot>>(), people = new Map<string, number>();
  for (const a of asked) { for (const s of [a.first, ...a.rest]) { towns.set(placeKey(s), []); areas.set(placeKey(s), []); } for (const c of a.codes) codes.set(c.k, new Map()); }
  towns.delete(''); areas.delete('');

  // One pass over the file: "=CC", "-area<tab>names<tab>lat<tab>lon<tab>pop", "names<tab>lat<tab>lon<tab>pop"; then "#CC" and "code<tab>lat<tab>lon".
  let cc = '', area = '', post = false;
  for (let i = data.indexOf('\n') + 1, e: number; (e = data.indexOf('\n', i)) > 0; i = e + 1) {
    const c = data[i];
    if (c === '#') { post = true; cc = data.slice(i + 1, e); continue; }
    if (post) {
      const t = data.indexOf('\t', i), hit = codes.get(data.slice(i, t));
      if (hit) { const [la, lo] = data.slice(t + 1, e).split('\t'); hit.set(cc, [Number(la) / 100, Number(lo) / 100]); }
      continue;
    }
    let from = i, into = towns;
    if (c === '=') { const t = data.indexOf('\t', i); cc = data.slice(i + 1, t); area = ''; from = t + 1; into = areas; people.set(cc, Number(data.slice(data.lastIndexOf('\t', e - 1) + 1, e))); }
    else if (c === '-') { const t = data.indexOf('\t', i); area = data.slice(i + 1, t); from = t + 1; into = areas; }
    const end = data.indexOf('\t', from);
    for (let a = from; a < end;) {
      let b = data.indexOf('|', a);
      if (b < 0 || b > end) b = end;
      const list = into.get(data.slice(a, b));
      if (list) { const [la, lo, pop] = data.slice(end + 1, e).split('\t'); list.push({ cc, area, at: [Number(la) / 100, Number(lo) / 100], pop: Number(pop) }); }
      a = b + 1;
    }
  }

  const biggest = (l: Town[] | undefined) => l?.reduce<Town | undefined>((m, x) => (!m || x.pop > m.pop ? x : m), undefined);
  const countryOf = (r: string) => countryCode(r) ?? biggest((areas.get(placeKey(r)) ?? []).filter(x => !x.area))?.cc;
  /** The country and areas the wider names speak of. "CA", "WA" or "Georgia" mean several: a US state first, then a state elsewhere, then a country. */
  const within = (rest: string[], sense: Sense = 'us') => {
    let country: string | undefined;
    const inside: Town[][] = [];
    for (const r of [...rest].reverse()) {
      const a = (areas.get(placeKey(r)) ?? []).filter(x => x.area && (!country || x.cc === country)), us = a.filter(x => x.cc === 'US'), other = a.filter(x => x.cc !== 'US');
      const code = country ? undefined : countryOf(r);
      if (a.length && (country || !code && sense === 'country')) inside.push(a);
      else if (us.length && sense === 'us') inside.push(us);
      else if (other.length && (sense === 'state' || !code)) inside.push(other);
      else if (code) country = code;
    }
    return { country, inside };
  };
  const senses = (rest: string[]): Sense[] => (rest.length ? ['us', 'state', 'country'] : ['us']);
  const town = (first: string, rest: string[]): Town | undefined => {
    const key = placeKey(first), own = countryOf(first);
    for (const sense of senses(rest)) {
      const { country, inside } = within(rest, sense);
      const fits = (l: Town[] = []) => l.filter(x => (!country || x.cc === country) && inside.every(a => a.some(y => y.cc === x.cc && y.area === x.area)));
      // A state or a country among the towns, unless a large town has the name.
      const t = biggest(fits(towns.get(key))), wide = t && t.pop >= 100 ? undefined : biggest(fits(areas.get(key))) ?? (own && !rest.length ? biggest(countryTowns.get(own)) : undefined);
      if (wide ?? t) return wide ?? t;
    }
    return undefined; // better not found than in the wrong place
  };
  const countryTowns = new Map<string, Town[]>();
  for (const l of areas.values()) for (const x of l) if (!x.area) countryTowns.set(x.cc, [x]);

  /** Where a code is in one country. */
  const codeIn = (a: (typeof asked)[number], c: string) => { for (const f of a.codes) { const at = !f.only || f.only === c ? codes.get(f.k)?.get(c) : undefined; if (at) return at; } return undefined; };
  const knows = (a: (typeof asked)[number]) => [...new Set(a.codes.flatMap(f => [...(codes.get(f.k)?.keys() ?? [])]))].filter(c => codeIn(a, c));
  // Codes alone do not say their country: the one that knows most of them; a likely one that knows nearly as many goes first.
  const votes = new Map<string, number>();
  for (const a of asked) if (a.codes.length && !within(a.rest).country) for (const c of knows(a)) votes.set(c, (votes.get(c) ?? 0) + 1);
  const most = Math.max(0, ...votes.values()), rank = (c: string) => (votes.get(c)! >= most * 0.8 && likely.includes(c) ? likely.length - likely.indexOf(c) : 0);
  const ranked = [...votes.keys()].sort((a, b) => rank(b) - rank(a) || votes.get(b)! - votes.get(a)! || (people.get(b) ?? 0) - (people.get(a) ?? 0));

  const out = new Map<string, Spot | null>();
  for (const a of asked) {
    let at: Spot | undefined;
    if (a.codes.length) {
      const { country, inside } = within(a.rest), near = a.rest.length ? town(a.rest[0], a.rest.slice(1)) ?? biggest(inside[0]) : undefined;
      if (country) at = codeIn(a, country);
      else if (near) at = codeIn(a, near.cc) ?? knows(a).map(c => codeIn(a, c)!).sort((x, y) => far(x, near.at) - far(y, near.at))[0];
      else for (const c of ranked) if ((at = codeIn(a, c))) break;
    }
    out.set(a.name, at ?? town(a.first, a.rest)?.at ?? null);
  }
  return out;
}
