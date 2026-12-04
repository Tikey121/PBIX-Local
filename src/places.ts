// Place names to outline ids: ISO 3166-1 numeric codes for countries, FIPS codes for US states.

// numeric alpha-2 alpha-3, for every country with an ISO code.
const ISO = `004 AF AFG|008 AL ALB|010 AQ ATA|012 DZ DZA|016 AS ASM|020 AD AND|024 AO AGO|028 AG ATG|031 AZ AZE|032 AR ARG|036 AU AUS|040 AT AUT|044 BS BHS|048 BH BHR|050 BD BGD|051 AM ARM|052 BB BRB|056 BE BEL|060 BM BMU|064 BT BTN|068 BO BOL|070 BA BIH|072 BW BWA|076 BR BRA|084 BZ BLZ|086 IO IOT|090 SB SLB|092 VG VGB|096 BN BRN|100 BG BGR|104 MM MMR|108 BI BDI|112 BY BLR|116 KH KHM|120 CM CMR|124 CA CAN|132 CV CPV|136 KY CYM|140 CF CAF|144 LK LKA|148 TD TCD|152 CL CHL|156 CN CHN|158 TW TWN|170 CO COL|174 KM COM|178 CG COG|180 CD COD|184 CK COK|188 CR CRI|191 HR HRV|192 CU CUB|196 CY CYP|203 CZ CZE|204 BJ BEN|208 DK DNK|212 DM DMA|214 DO DOM|218 EC ECU|222 SV SLV|226 GQ GNQ|231 ET ETH|232 ER ERI|233 EE EST|234 FO FRO|238 FK FLK|239 GS SGS|242 FJ FJI|246 FI FIN|248 AX ALA|250 FR FRA|258 PF PYF|260 TF ATF|262 DJ DJI|266 GA GAB|268 GE GEO|270 GM GMB|275 PS PSE|276 DE DEU|288 GH GHA|296 KI KIR|300 GR GRC|304 GL GRL|308 GD GRD|316 GU GUM|320 GT GTM|324 GN GIN|328 GY GUY|332 HT HTI|334 HM HMD|336 VA VAT|340 HN HND|344 HK HKG|348 HU HUN|352 IS ISL|356 IN IND|360 ID IDN|364 IR IRN|368 IQ IRQ|372 IE IRL|376 IL ISR|380 IT ITA|384 CI CIV|388 JM JAM|392 JP JPN|398 KZ KAZ|400 JO JOR|404 KE KEN|408 KP PRK|410 KR KOR|414 KW KWT|417 KG KGZ|418 LA LAO|422 LB LBN|426 LS LSO|428 LV LVA|430 LR LBR|434 LY LBY|438 LI LIE|440 LT LTU|442 LU LUX|446 MO MAC|450 MG MDG|454 MW MWI|458 MY MYS|462 MV MDV|466 ML MLI|470 MT MLT|478 MR MRT|480 MU MUS|484 MX MEX|492 MC MCO|496 MN MNG|498 MD MDA|499 ME MNE|500 MS MSR|504 MA MAR|508 MZ MOZ|512 OM OMN|516 NA NAM|520 NR NRU|524 NP NPL|528 NL NLD|531 CW CUW|533 AW ABW|534 SX SXM|540 NC NCL|548 VU VUT|554 NZ NZL|558 NI NIC|562 NE NER|566 NG NGA|570 NU NIU|574 NF NFK|578 NO NOR|580 MP MNP|583 FM FSM|584 MH MHL|585 PW PLW|586 PK PAK|591 PA PAN|598 PG PNG|600 PY PRY|604 PE PER|608 PH PHL|612 PN PCN|616 PL POL|620 PT PRT|624 GW GNB|626 TL TLS|630 PR PRI|634 QA QAT|642 RO ROU|643 RU RUS|646 RW RWA|652 BL BLM|654 SH SHN|659 KN KNA|660 AI AIA|662 LC LCA|663 MF MAF|666 PM SPM|670 VC VCT|674 SM SMR|678 ST STP|682 SA SAU|686 SN SEN|688 RS SRB|690 SC SYC|694 SL SLE|702 SG SGP|703 SK SVK|704 VN VNM|705 SI SVN|706 SO SOM|710 ZA ZAF|716 ZW ZWE|724 ES ESP|728 SS SSD|729 SD SDN|732 EH ESH|740 SR SUR|748 SZ SWZ|752 SE SWE|756 CH CHE|760 SY SYR|762 TJ TJK|764 TH THA|768 TG TGO|776 TO TON|780 TT TTO|784 AE ARE|788 TN TUN|792 TR TUR|795 TM TKM|796 TC TCA|798 TV TUV|800 UG UGA|804 UA UKR|807 MK MKD|818 EG EGY|826 GB GBR|831 GG GGY|832 JE JEY|833 IM IMN|834 TZ TZA|840 US USA|850 VI VIR|854 BF BFA|858 UY URY|860 UZ UZB|862 VE VEN|876 WF WLF|882 WS WSM|887 YE YEM|894 ZM ZMB`;

// Other names people use, beside those of the outlines.
const ALIASES: Record<string, string> = {
  usa: '840', us: '840', 'united states': '840', america: '840', uk: '826', 'great britain': '826', britain: '826', england: '826', scotland: '826', wales: '826', 'northern ireland': '826',
  russia: '643', 'russian federation': '643', 'south korea': '410', 'korea, republic of': '410', 'republic of korea': '410', korea: '410', 'north korea': '408', iran: '364', 'iran, islamic republic of': '364',
  vietnam: '704', 'viet nam': '704', laos: '418', syria: '760', 'syrian arab republic': '760', 'czech republic': '203', czechia: '203', 'ivory coast': '384', "cote d'ivoire": '384', 'congo, dem. rep.': '180',
  'democratic republic of the congo': '180', 'dr congo': '180', 'congo (kinshasa)': '180', 'republic of the congo': '178', 'congo (brazzaville)': '178', 'congo, rep.': '178', macedonia: '807', 'north macedonia': '807',
  swaziland: '748', eswatini: '748', burma: '104', 'cape verde': '132', 'cabo verde': '132', 'east timor': '626', 'timor leste': '626', 'bosnia and herzegovina': '070', 'bosnia & herzegovina': '070',
  'central african republic': '140', 'dominican republic': '214', 'equatorial guinea': '226', 'south sudan': '728', 'solomon islands': '090', 'falkland islands': '238', 'western sahara': '732',
  'french southern and antarctic lands': '260', tanzania: '834', 'united republic of tanzania': '834', bolivia: '068', venezuela: '862', moldova: '498', 'republic of moldova': '498', palestine: '275', 'state of palestine': '275',
  'hong kong': '344', macau: '446', macao: '446', taiwan: '158', 'taiwan, province of china': '158', turkiye: '792', 'türkiye': '792', holland: '528', 'the netherlands': '528', 'the bahamas': '044', 'the gambia': '270',
  'brunei darussalam': '096', 'lao pdr': '418', "lao people's democratic republic": '418', 'kyrgyz republic': '417', 'slovak republic': '703', 'egypt, arab rep.': '818', 'yemen, rep.': '887',
  'greater china': '156', 'mainland china': '156', 'uae': '784', 'st. lucia': '662', 'saint lucia': '662', 'micronesia': '583', 'vatican': '336', 'holy see': '336',
};

const STATES = `01 AL Alabama|02 AK Alaska|04 AZ Arizona|05 AR Arkansas|06 CA California|08 CO Colorado|09 CT Connecticut|10 DE Delaware|11 DC District of Columbia|12 FL Florida|13 GA Georgia|15 HI Hawaii|16 ID Idaho|17 IL Illinois|18 IN Indiana|19 IA Iowa|20 KS Kansas|21 KY Kentucky|22 LA Louisiana|23 ME Maine|24 MD Maryland|25 MA Massachusetts|26 MI Michigan|27 MN Minnesota|28 MS Mississippi|29 MO Missouri|30 MT Montana|31 NE Nebraska|32 NV Nevada|33 NH New Hampshire|34 NJ New Jersey|35 NM New Mexico|36 NY New York|37 NC North Carolina|38 ND North Dakota|39 OH Ohio|40 OK Oklahoma|41 OR Oregon|42 PA Pennsylvania|44 RI Rhode Island|45 SC South Carolina|46 SD South Dakota|47 TN Tennessee|48 TX Texas|49 UT Utah|50 VT Vermont|51 VA Virginia|53 WA Washington|54 WV West Virginia|55 WI Wisconsin|56 WY Wyoming|72 PR Puerto Rico`;

export const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9' ,.&()-]/g, '').replace(/\s+/g, ' ').trim();

const countries = new Map<string, string>(Object.entries(ALIASES));
for (const row of ISO.split('|')) { const [n, a2, a3] = row.split(' '); countries.set(a2.toLowerCase(), n); countries.set(a3.toLowerCase(), n); }
const states = new Map<string, string>();
for (const row of STATES.split('|')) { const [fips, ab, ...name] = row.split(' '); states.set(ab.toLowerCase(), fips); states.set(norm(name.join(' ')), fips); }

/** Learn the names written in the outlines themselves. */
export function addCountryNames(list: { id: string; name: string }[]) { for (const c of list) if (!countries.has(norm(c.name))) countries.set(norm(c.name), c.id); }

export function countryId(v: unknown): string | undefined { return typeof v === 'string' ? countries.get(norm(v)) : undefined; }
export function stateId(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const k = norm(v.replace(/,\s*(usa|us|united states)$/i, ''));
  return states.get(k);
}

/** The service used to look places up online, once allowed. */
export const GEOCODER_HOST = 'nominatim.openstreetmap.org';
type Spot = [number, number] | null;
const found = new Map<string, Spot>();
/** Kept between visits, so a place is looked up once: found places for good, unknown ones for a month. */
const STORE = 'pbixview-places', MONTH = 30 * 86400e3, KEEP = 5000;
let saved: Record<string, { v: Spot; t: number }> | undefined;
function store(): Record<string, { v: Spot; t: number }> {
  if (saved) return saved;
  try { saved = JSON.parse(globalThis.localStorage?.getItem(STORE) ?? '{}') ?? {}; } catch { saved = {}; }
  return saved!;
}
function remember(k: string, v: Spot) {
  found.set(k, v);
  const all = store();
  all[k] = { v, t: Date.now() };
  const keys = Object.keys(all);
  if (keys.length > KEEP) for (const x of keys.sort((a, b) => all[a]!.t - all[b]!.t).slice(0, keys.length - KEEP)) delete all[x];
  try { globalThis.localStorage?.setItem(STORE, JSON.stringify(all)); } catch { /* full or not allowed: this visit only */ }
}
function known(k: string): Spot | undefined {
  if (found.has(k)) return found.get(k);
  const x = store()[k];
  if (!x || (x.v === null && Date.now() - x.t > MONTH)) return undefined;
  found.set(k, x.v);
  return x.v;
}

// One lookup at a time for the whole page, a second apart, as the service asks; a place asked twice is looked up once.
let chain: Promise<unknown> = Promise.resolve(), last = 0;
const asking = new Map<string, Promise<Spot>>();
function lookup(q: string, k: string): Promise<Spot> {
  let p = asking.get(k);
  if (p) return p;
  p = chain.then(async () => {
    const hit = known(k);
    if (hit !== undefined) return hit;
    const wait = last + 1100 - Date.now();
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    last = Date.now();
    const res = await fetch(`https://${GEOCODER_HOST}/search?format=jsonv2&limit=1&q=${encodeURIComponent(q)}`, { referrerPolicy: 'no-referrer', credentials: 'omit' });
    if (!res.ok) throw new Error(`${GEOCODER_HOST}: ${res.status}`);
    const one = (await res.json() as { lat: string; lon: string }[])[0], v: Spot = one ? [Number(one.lat), Number(one.lon)] : null;
    remember(k, v);
    return v;
  });
  chain = p.catch(() => undefined);
  asking.set(k, p);
  void p.finally(() => asking.delete(k)).catch(() => undefined);
  return p;
}

/** Most places looked up for one map. */
export const MOST_PLACES = 300;
/** Places looked up online, at most `most` of them; null when not found. Known ones come from the cache at once. */
export async function geocode(names: string[], onStep?: (done: number, sofar: Map<string, Spot>) => void, most = MOST_PLACES, context = new Map<string, string>()): Promise<Map<string, Spot>> {
  const out = new Map<string, Spot>();
  for (const name of names.slice(0, most)) {
    // A postal code alone is ambiguous: its state and country go with it when the model has them.
    const q = context.get(name) ? `${name}, ${context.get(name)}` : name, k = norm(q);
    const v = known(k);
    out.set(name, v !== undefined ? v : await lookup(q, k));
    onStep?.(out.size, out);
  }
  return out;
}
/** Places already looked up while the page is open. */
export const geocoded = (name: string) => known(norm(name));
