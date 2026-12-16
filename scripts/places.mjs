// Makes places.bin (towns and postal codes) from GeoNames, CC BY 4.0. Build first, then:
//   node scripts/places.mjs <folder> <out>
// The folder holds cities500.txt, admin1CodesASCII.txt, admin2Codes.txt, countryInfo.txt (export/dump) and allCountries.txt (export/zip).
import { createReadStream, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { gzipSync } from 'node:zlib';
import { codeKey, placeKey } from '../dist/gazetteer.js';

const [dir, out] = process.argv.slice(2);
const rows = f => readFileSync(`${dir}/${f}`, 'utf8').split('\n').filter(l => l && l[0] !== '#').map(l => l.split('\t'));
const names = list => [...new Set(list.map(placeKey).filter(k => k && k.length < 40))].join('|');
const pt = (la, lo) => `${Math.round(la * 100)}\t${Math.round(lo * 100)}`;
/** Other names only for larger towns: they are most of the size. */
const WITH_OTHER_NAMES = 100000;

const areas = new Map(rows('admin1CodesASCII.txt').map(([code, name, ascii]) => [code, [name, ascii]]));
const districts = new Map(rows('admin2Codes.txt').map(([code, name, ascii]) => [code, [name, ascii]]));
const countries = new Map(rows('countryInfo.txt').map(r => [r[0], [r[4]]]));
/** Short names people write for the provinces and states GeoNames numbers. */
const SHORT = { CA: { '01': 'AB', '02': 'BC', '03': 'MB', '04': 'NB', '05': 'NL', '07': 'NS', '08': 'ON', '09': 'PE', 10: 'QC', 11: 'SK', 12: 'YT', 13: 'NT', 14: 'NU' }, AU: { '01': 'ACT', '02': 'NSW', '03': 'NT', '04': 'QLD', '05': 'SA', '06': 'TAS', '07': 'VIC', '08': 'WA' } };
const tree = new Map();
for (const r of rows('cities500.txt')) {
  const [cc, area, pop] = [r[8], r[10], Number(r[14]) || 0];
  if (/^PPL(X|Q|H|W|CH)$/.test(r[7])) continue; // parts of a town, and abandoned ones
  const c = tree.get(cc) ?? tree.set(cc, new Map()).get(cc), a = c.get(area) ?? c.set(area, []).get(area);
  a.push({ names: names([r[1], r[2], ...(pop >= WITH_OTHER_NAMES ? r[3].split(',') : [])]), lat: Number(r[4]), lon: Number(r[5]), pop, district: `${cc}.${area}.${r[11]}` });
}
/** Where its people are: what a state or a country is drawn at. */
const middle = l => { let w = 0, la = 0, lo = 0; for (const t of l) { const p = t.pop + 1; w += p; la += t.lat * p; lo += t.lon * p; } return [la / w, lo / w, Math.round(l.reduce((s, t) => s + t.pop, 0) / 1000)]; };
const lines = ['places 1'];
for (const [cc, list] of [...tree].sort()) {
  const [la, lo, pop] = middle([...list.values()].flat());
  lines.push(`=${cc}\t${names(countries.get(cc) ?? [cc])}\t${pt(la, lo)}\t${pop}`);
  for (const [area, towns] of [...list].sort()) {
    const [a, b, p] = middle(towns);
    lines.push(`-${area}\t${names([...(areas.get(`${cc}.${area}`) ?? []), ...(cc === 'US' ? [area] : []), ...(SHORT[cc]?.[area] ? [SHORT[cc][area]] : [])])}\t${pt(a, b)}\t${p}`);
    // Counties and districts among the towns, when no town there has the name already.
    const known = new Set(towns.flatMap(t => t.names.split('|')));
    for (const [code, l] of Map.groupBy(towns.slice(), t => t.district)) {
      const own = districts.get(code), n = own && names(own).split('|').filter(k => !known.has(k)).join('|');
      if (n) { const [lat, lon] = middle(l); towns.push({ names: n, lat, lon, pop: l.reduce((s, t) => s + t.pop, 0) }); }
    }
    for (const t of towns.sort((x, y) => (x.names < y.names ? -1 : 1))) lines.push(`${t.names}\t${pt(t.lat, t.lon)}\t${Math.round(t.pop / 1000)}`);
  }
}
const codes = new Map();
for await (const l of createInterface({ input: createReadStream(`${dir}/allCountries.txt`) })) {
  const r = l.split('\t'), k = codeKey(r[1]);
  if (!k || !r[9] || !r[10]) continue;
  const c = codes.get(r[0]) ?? codes.set(r[0], new Map()).get(r[0]), x = c.get(k) ?? c.set(k, [0, 0, 0]).get(k);
  x[0] += Number(r[9]); x[1] += Number(r[10]); x[2]++;
}
for (const [cc, list] of [...codes].sort()) { lines.push(`#${cc}`); for (const [k, [a, b, n]] of [...list].sort()) lines.push(`${k}\t${pt(a / n, b / n)}`); }
lines.push('end');
const text = lines.join('\n'), bin = gzipSync(text, { level: 9 });
writeFileSync(out, bin);
console.log(`${lines.length} lines, ${(text.length / 1e6).toFixed(1)} MB, ${(bin.length / 1e6).toFixed(2)} MB compressed`);
