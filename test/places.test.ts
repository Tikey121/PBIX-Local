import { gzipSync, strToU8 } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findPlaces, placeKey } from '../src/gazetteer.js';

// A small file in the layout scripts/places.mjs writes.
const DATA = `places 1
=AU\taustralia\t-3000\t14000\t20000
-08\twestern australia|wa\t-3190\t11590\t2000
perth\t-3195\t11586\t2000
=DE\tgermany\t5085\t967\t80000
-04\thamburg\t5355\t999\t1800
hamburg\t5355\t999\t1800
=ES\tspain\t4000\t-400\t47000
=GB\tunited kingdom\t5200\t-100\t60000
-ENG\tengland\t5200\t-100\t50000
london\t5151\t-13\t8900
=GE\tgeorgia\t4200\t4400\t3700
-51\ttbilisi\t4170\t4480\t1000
tbilisi\t4169\t4483\t1000
=JP\tjapan\t3500\t13500\t120000
-40\ttokyo\t3569\t13969\t9000
tokyo|東京\t3569\t13969\t9000
=US\tunited states\t3757\t-9288\t260000
-GA\tgeorgia|ga\t3329\t-8388\t5000
atlanta\t3375\t-8439\t500
-MO\tmissouri|mo\t3800\t-9200\t6000
saint louis\t3863\t-9020\t300
-NY\tnew york|ny\t4200\t-7500\t19000
hamburg\t4272\t-7883\t9
perth\t4302\t-7419\t4
-WA\twashington|wa\t4761\t-12233\t7000
seattle\t4761\t-12233\t700
#CA
K1A\t4542\t-7570
#ES
08001\t4138\t217
28001\t4043\t-368
#US
02134\t4235\t-7113
08001\t3956\t-7535
10001\t4075\t-7400
28001\t3536\t-8020
end`;
const at = (names: string[], context?: Record<string, string>, likely?: string[]) => [...findPlaces(DATA, names, context && new Map(Object.entries(context)), likely).values()];

describe('places found on the device', () => {
  it('finds names however they are written', () => {
    expect(placeKey('St. Louis')).toBe('saint louis');
    expect(placeKey('Saint-Étienne')).toBe('saint etienne');
    expect(at(['St. Louis', '東京', 'LONDON'])).toEqual([[38.63, -90.2], [35.69, 139.69], [51.51, -0.13]]);
  });
  it('takes the largest town of a name, or the one its state or country gives', () => {
    expect(at(['Hamburg', 'Hamburg, NY', 'Hamburg, Germany'])).toEqual([[53.55, 9.99], [42.72, -78.83], [53.55, 9.99]]);
    expect(at(['Hamburg'], { Hamburg: 'New York, United States' })).toEqual([[42.72, -78.83]]);
  });
  it('reads a short name as the US state first, then as what else it means', () => {
    expect(at(['Seattle, WA', 'Perth, WA', 'Atlanta, Georgia', 'Tbilisi, Georgia'])).toEqual([[47.61, -122.33], [-31.95, 115.86], [33.75, -84.39], [41.69, 44.83]]);
  });
  it('says not found rather than give a town elsewhere', () => {
    expect(at(['Seattle, Germany', 'London, GA', 'Nowhere'])).toEqual([null, null, null]);
  });
  it('finds postal codes in the country that knows most of them', () => {
    expect(at(['10001', '2134', '08001'])).toEqual([[40.75, -74], [42.35, -71.13], [39.56, -75.35]]);
    expect(at(['K1A 0B1', '02134-1234'])).toEqual([[45.42, -75.7], [42.35, -71.13]]);
  });
  it('lets the country or the language settle codes that fit several', () => {
    expect(at(['28001'], { 28001: 'Spain' })).toEqual([[40.43, -3.68]]);
    expect(at(['28001', '08001'], undefined, ['ES'])).toEqual([[40.43, -3.68], [41.38, 2.17]]);
  });
});

describe('the list of places', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
  it('is downloaded once, and the request says nothing about the file', async () => {
    const kept = new Map<string, Response>(), asked: string[] = [];
    vi.stubGlobal('caches', { open: async () => ({ match: async (u: string) => kept.get(u)?.clone(), put: async (u: string, r: Response) => void kept.set(u, r), delete: async (u: string) => kept.delete(u) }) });
    vi.stubGlobal('fetch', async (u: string) => { asked.push(u); return new Response(gzipSync(strToU8(DATA)) as Uint8Array<ArrayBuffer>); });
    const first = await import('../src/gazetteer.js');
    expect(await first.hasPlaces()).toBe(false);
    expect(await first.loadPlaces()).toBe(DATA);
    expect(asked).toEqual([first.PLACES_URL]);
    vi.resetModules(); // the next visit
    const next = await import('../src/gazetteer.js');
    expect(await next.hasPlaces()).toBe(true);
    expect(await next.loadPlaces()).toBe(DATA);
    expect(asked).toHaveLength(1);
  });
  it('is not kept when broken, and can be tried again', async () => {
    const kept = new Map<string, Response>();
    let body = strToU8('<html>');
    vi.stubGlobal('caches', { open: async () => ({ match: async (u: string) => kept.get(u)?.clone(), put: async (u: string, r: Response) => void kept.set(u, r), delete: async (u: string) => kept.delete(u) }) });
    vi.stubGlobal('fetch', async () => new Response(body as Uint8Array<ArrayBuffer>));
    const g = await import('../src/gazetteer.js');
    await expect(g.loadPlaces()).rejects.toThrow();
    expect(kept.size).toBe(0);
    body = gzipSync(strToU8(DATA));
    expect(await g.loadPlaces()).toBe(DATA);
  });
});
