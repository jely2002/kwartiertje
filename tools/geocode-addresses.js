import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { load, DATA } from '../lib/load.js';
import { placeIndex } from '../lib/places.js';

const FILE = path.join(DATA, 'addresses.yaml');
const HEADER = '# Coördinaten per adres voor de stadskaart, per plaats. Aangevuld met `kwartiertje geocode --addresses` (Amsterdams omnummeringsregister, PDOK Locatieserver).\n# precision zegt hoe precies lat/lon is: house, street of place. now is het adres van nu; via zegt hoe het gevonden is.\n# Zet checked: true na controle; corrigeer met de hand waar nodig, dan blijft het staan.\n';
const REGISTER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'lib', 'data', 'amsterdam-nummering.json');
const NEAR_KM = 6;

const argv = process.argv.slice(2);
const redo = argv.includes('--redo');
const dry = argv.includes('--dry-run');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ORDINALS = ['', 'Eerste', 'Tweede', 'Derde', 'Vierde', 'Vijfde', 'Zesde', 'Zevende', 'Achtste', 'Negende'];
const expandOrdinal = (s) => String(s ?? '').replace(/^(\d)e\s+/i, (_, n) => `${ORDINALS[n]} `);
const norm = (s) => expandOrdinal(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/y/g, 'ij').replace(/[^a-z0-9]/g, '').replace(/sche(?=straat|gracht|weg|laan|kade|dijk|plein|steeg|singel|dwars|$)/g, 'se');
const yearOf = (d) => Number(String(d ?? '').match(/\d{4}/)?.[0]) || null;
const round = (n) => Number(Number(n).toFixed(5));
const km = (a, b) => {
  const r = Math.PI / 180;
  const x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r);
  return Math.hypot(x, (b.lat - a.lat) * r) * 6371;
};
const inNL = (p) => p.lat > 50.7 && p.lat < 53.7 && p.lon > 3.2 && p.lon < 7.3;

export function cleanAddress(a) {
  return String(a)
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\?/g, '')
    .replace(/\b(kelder|boven|beneden|achterhuis|bovenhuis|benedenhuis)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s*,(\s*,)+/g, ',')
    .replace(/^[\s,]+|[\s,]+$/g, '')
    .trim();
}

export function parseAddress(a) {
  const text = cleanAddress(a);
  const out = { text };
  const wijk = text.match(/\bwijk\s+([A-Z0-9]{1,2})\b\s*(?:n[or]\.?\s*)?(\d+)\s*([a-z])?\b/i);
  const buurt = text.match(/\bbuurt\s+([A-Z]{1,2})\s*(?:n[or]\.?\s*)?(\d+)\b/i) || text.match(/(?:^|,\s*)([A-Z]{1,2})\s+(?:n[or]\.?\s*)?(\d+)\s*$/);
  const code = wijk || buurt;
  if (code) out.code = { letter: code[1].toUpperCase(), number: Number(code[2]), kind: wijk ? 'wijk' : 'buurt' };
  const parts = text.split(',').map((s) => s.trim()).filter((part) => !/^(wijk|buurt|bij|in|op|tussen|naast|achter)\b/i.test(part) && !(code && part.includes(code[0].replace(/^,\s*/, ''))));
  const floor = (part) => part.replace(/^aan\s+(?:den|de|het)\s+/i, '').replace(/\s+achter$/i, '').replace(/(\d)\s*(?:\/\s*\d+|½)/, '$1').replace(/(\d[a-zA-Z]?)\s+(?:\d\s*hoog\b.*|(?:I{1,3}|IV|V)\b.*|hs\b.*|huis\b.*|bel\b.*|sous\b.*|links\b.*|rechts\b.*)$/i, '$1');
  const tries = parts.map(floor).map((part) => part.match(/^((?:\d+e\s+)?[A-Za-zÀ-ÿ'’.\- ]*[A-Za-zÀ-ÿ])\s*(?:n[or]\.?\s*)?(\d+)?\s*([a-zA-Z])?$/)).filter((m) => m && norm(m[1]).length >= 4);
  const m = tries.find((t) => t[2]) || tries[0] || parts.map((part) => part.match(/^((?:\d+e\s+)?[A-Za-zÀ-ÿ'’.\-]+(?:\s+[A-Za-zÀ-ÿ'’.\-]+)*?[A-Za-zÀ-ÿ]{4,})\b/)).find(Boolean);
  if (m) {
    out.street = m[1].trim();
    if (m[2]) out.number = Number(m[2]);
    if (m[3] && m[2]) out.letter = m[3].toUpperCase();
  }
  return out;
}

let register = null;
function amsterdamRegister() {
  if (register) return register;
  const rows = JSON.parse(fs.readFileSync(REGISTER, 'utf8')).map(([street, old, n1796, buurt, n1853, n1875, verp]) => ({ street, old, n1796, buurt, n1853, n1875, verp }));
  const byStreet = new Map();
  const add = (k, r) => { if (!k) return; if (!byStreet.has(k)) byStreet.set(k, []); byStreet.get(k).push(r); };
  for (const r of rows) { add(norm(r.street), r); if (r.old) add(norm(r.old), r); }
  const byBuurt = new Map();
  for (const r of rows) if (r.buurt && r.n1853) {
    const k = `${r.buurt}${r.n1853}`;
    if (!byBuurt.has(k)) byBuurt.set(k, []);
    byBuurt.get(k).push(r);
  }
  register = { byStreet, byBuurt };
  return register;
}

let streets = null;
function adamlink() {
  if (streets) return streets;
  const raw = JSON.parse(fs.readFileSync(path.join(path.dirname(REGISTER), 'adamlink-straten.json'), 'utf8'));
  streets = new Map(Object.entries(raw).map(([name, [lat, lon, since, until]]) => [norm(name), [name, lat, lon, since, until]]));
  return streets;
}

const modern = (r) => (r.n1875 ? { street: r.street, number: r.n1875 } : { street: r.street });
const label = (m) => (m.number ? `${m.street} ${m.number}` : m.street);

// Amsterdam within the Singelgracht before 1876: translate 1796, 1808 (verponding) and 1853 (buurt) numbers to the 1875 numbering.
export function viaAmsterdamRegister(parsed, year) {
  const { byStreet, byBuurt } = amsterdamRegister();
  const sameStreet = (r) => !parsed.street || [r.street, r.old].some((s) => norm(s) === norm(parsed.street));
  const cands = [];
  if (parsed.code?.kind === 'buurt') {
    const rows = (byBuurt.get(`${parsed.code.letter}${parsed.code.number}`) || []);
    const fit = rows.filter(sameStreet);
    for (const r of fit.length ? fit : rows) cands.push({ r, how: `1853-nummer ${parsed.code.letter} ${parsed.code.number}` });
  } else if (parsed.street && parsed.number && year && year < 1876) {
    const rows = byStreet.get(norm(parsed.street)) || [];
    const n = parsed.number;
    const systems = year >= 1853
      ? [['n1853', '1853-nummer'], ['n1796', '1796-nummer'], ['verp', 'verpondingsnummer'], ...(year >= 1870 ? [['n1875', '1875-nummer']] : [])]
      : year >= 1808 ? [['n1796', '1796-nummer'], ['verp', 'verpondingsnummer']] : [['n1796', '1796-nummer']];
    for (const [key, how] of systems) for (const r of rows) if (r[key] === n) cands.push({ r, how: `${how} ${n}` });
  } else if (parsed.street && !parsed.number) {
    const rows = byStreet.get(norm(parsed.street)) || [];
    if (rows.length && !rows.some((r) => norm(r.street) === norm(parsed.street))) return { now: { street: rows[0].street }, via: `straatnaam ${parsed.street} heet nu ${rows[0].street} (omnummeringsregister)` };
    return null;
  }
  const seen = new Map();
  for (const c of cands) { const k = label(modern(c.r)); if (!seen.has(k)) seen.set(k, c); }
  const list = [...seen.values()];
  if (!list.length) return null;
  const [first, ...rest] = list;
  return {
    now: modern(first.r),
    via: `omnummeringsregister Amsterdam, ${first.how}`,
    ...(rest.length ? { alternatives: rest.map((c) => `${label(modern(c.r))} (${c.how})`) } : {}),
  };
}

async function pdok(params, endpoint = 'free') {
  await sleep(120);
  const res = await fetch(`https://api.pdok.nl/bzk/locatieserver/search/v3_1/${endpoint}?${new URLSearchParams(params)}`, { headers: { 'User-Agent': 'kwartiertje/1.0 (personal, low volume)' } });
  if (!res.ok) return [];
  return (await res.json()).response?.docs || [];
}
const point = (d) => { const m = String(d.centroide_ll).match(/POINT\(([-\d.]+) ([-\d.]+)\)/); return m ? { lon: Number(m[1]), lat: Number(m[2]) } : null; };

const towns = new Map();
async function townOf(near) {
  const k = `${near.lat},${near.lon}`;
  if (!towns.has(k)) towns.set(k, (await pdok({ lat: String(near.lat), lon: String(near.lon), type: 'woonplaats', rows: '1', fl: 'woonplaatsnaam' }, 'reverse'))[0]?.woonplaatsnaam || null);
  return towns.get(k);
}
const quote = (s) => `"${String(s).replace(/["\\]/g, '')}"`;

async function locate(now, near) {
  const base = { rows: '20', lat: String(near.lat), lon: String(near.lon), fl: 'weergavenaam,centroide_ll,straatnaam,huisnummer,huisletter,type' };
  const town = await townOf(near);
  if (now.number && town) {
    const docs = await pdok([...Object.entries({ ...base, q: '*' }), ['fq', 'type:adres'], ['fq', `woonplaatsnaam:${quote(town)}`], ['fq', `straatnaam:${quote(expandOrdinal(now.street))}`], ['fq', `huisnummer:${now.number}`]]);
    const hit = docs.find((d) => (d.huisletter || '') === (now.letter || '')) || docs[0];
    if (hit && point(hit)) return { ...point(hit), precision: 'house', found: `${hit.weergavenaam} (PDOK)` };
    for (const n of [now.number - 2, now.number + 2, now.number - 4, now.number + 4].filter((n) => n > 0)) {
      const [nb] = await pdok([...Object.entries({ ...base, q: '*', rows: '1' }), ['fq', 'type:adres'], ['fq', `woonplaatsnaam:${quote(town)}`], ['fq', `straatnaam:${quote(expandOrdinal(now.street))}`], ['fq', `huisnummer:${n}`]]);
      if (nb && point(nb)) return { ...point(nb), precision: 'house', found: `${nb.weergavenaam} (PDOK, buurnummer: ${now.number} bestaat niet meer)` };
    }
  }
  if (now.number) {
    const docs = await pdok({ ...base, q: `${expandOrdinal(now.street)} ${now.number}`, fq: 'type:adres' });
    const hits = docs.filter((d) => norm(d.straatnaam) === norm(now.street) && d.huisnummer === now.number && point(d) && km(point(d), near) < NEAR_KM);
    const hit = hits.find((d) => (d.huisletter || '') === (now.letter || '')) || hits[0];
    if (hit) return { ...point(hit), precision: 'house', found: `${hit.weergavenaam} (PDOK)` };
  }
  const docs = await pdok([...Object.entries({ ...base, q: expandOrdinal(now.street) }), ['fq', 'type:weg'], ...(town ? [['fq', `woonplaatsnaam:${quote(town)}`]] : [])]);
  const hit = docs.find((d) => norm(d.straatnaam ?? d.weergavenaam.replace(/,.*$/, '')) === norm(now.street) && point(d) && km(point(d), near) < NEAR_KM);
  if (hit) return { ...point(hit), precision: 'street', found: `${hit.weergavenaam} (PDOK, midden van de straat)` };
  const old = adamlink().get(norm(now.street));
  if (old && km({ lat: old[1], lon: old[2] }, near) < NEAR_KM) return { lat: old[1], lon: old[2], precision: 'street', found: `${old[0]}${old[4] ? ` (bestond tot ${old[4]})` : ''} (Adamlink, midden van de straat)` };
  return null;
}

async function resolve(place, address, year) {
  const parsed = parseAddress(address);
  let now = parsed.street ? { street: parsed.street, ...(parsed.number ? { number: parsed.number } : {}), ...(parsed.letter ? { letter: parsed.letter } : {}) } : null;
  let via = null;
  let alternatives;
  if (place.name === 'Amsterdam') {
    const reg = (parsed.code?.kind === 'buurt' || (year && year < 1876) || (parsed.street && !parsed.number)) ? viaAmsterdamRegister(parsed, year) : null;
    if (reg) ({ now, via, alternatives } = reg);
    else if (year && year < 1876 && now?.number) {
      via = `${parsed.street} ${parsed.number} niet in het omnummeringsregister voor ${year}; alleen de straat`;
      now = { street: now.street };
    }
  } else if (parsed.code && now?.number) {
    now = { street: now.street };
  }
  const entry = {};
  const hit = now && inNL(place) ? await locate(now, place) : null;
  if (hit) {
    Object.assign(entry, { lat: round(hit.lat), lon: round(hit.lon), precision: hit.precision, now: label(now) });
    entry.via = via || (hit.precision === 'house' ? 'adres zoals geschreven' : now.number ? 'huisnummer niet gevonden, alleen de straat' : 'straat');
    if (parsed.code && place.name !== 'Amsterdam') entry.via += `; wijk ${parsed.code.letter} ${parsed.code.number} nog niet omgezet`;
    entry.found = hit.found;
  } else {
    Object.assign(entry, { lat: place.lat, lon: place.lon, precision: 'place' });
    if (now) entry.now = label(now);
    entry.via = [via, parsed.code ? `wijk ${parsed.code.letter} ${parsed.code.number} nog niet omgezet` : null, now ? 'straat niet gevonden bij PDOK' : 'geen straat herkend'].filter(Boolean).join('; ');
  }
  if (alternatives) entry.alternatives = alternatives;
  entry.checked = false;
  return entry;
}

export async function main() {
  const D = load();
  const placeOf = placeIndex(D.places);
  const stored = fs.existsSync(FILE) ? yaml.load(fs.readFileSync(FILE, 'utf8')) || {} : {};

  const wanted = new Map();
  let living = 0;
  const take = (placeName, address, date) => {
    const pl = placeOf(placeName);
    if (!pl || !address) return;
    const k = `${pl.name}\u0000${address}`;
    const y = yearOf(date);
    const prev = wanted.get(k);
    if (!prev || (y && (!prev.year || y < prev.year))) wanted.set(k, { place: pl, address, year: y });
  };
  for (const p of Object.values(D.people)) for (const f of p.facts) {
    if (!f.address) continue;
    if (p._possiblyLiving || p.living === true) { living++; continue; }
    take(f.place, f.address, f.date);
  }
  for (const fam of Object.values(D.families)) for (const e of fam.events || []) {
    if (!e.address) continue;
    if ((fam.partners || []).some((id) => D.people[id]?._possiblyLiving || D.people[id]?.living === true)) { living++; continue; }
    take(e.place, e.address, e.date);
  }

  const todo = [...wanted.values()].filter(({ place, address }) => redo ? !stored[place.name]?.[address]?.checked : !stored[place.name]?.[address]);
  const tally = { house: 0, street: 0, place: 0 };
  for (const { place, address, year } of todo) {
    const entry = await resolve(place, address, year);
    tally[entry.precision]++;
    (stored[place.name] ||= {})[address] = entry;
    console.log(`${place.name} | ${address} → ${entry.precision}${entry.now ? `: ${entry.now}` : ''}  (${entry.via})${entry.alternatives ? `  of: ${entry.alternatives.join('; ')}` : ''}`);
  }
  if (!dry && todo.length) {
    const sorted = Object.fromEntries(Object.keys(stored).sort((a, b) => a.localeCompare(b, 'nl')).map((pl) => [pl, Object.fromEntries(Object.keys(stored[pl]).sort((a, b) => a.localeCompare(b, 'nl')).map((a) => [a, stored[pl][a]]))]));
    fs.writeFileSync(FILE, HEADER + yaml.dump(sorted, { lineWidth: 160 }));
  }
  console.log(`\n${todo.length} adressen opgezocht: ${tally.house} op huisnummer, ${tally.street} op straat, ${tally.place} alleen op plaats.${living ? ` ${living} adressen van (mogelijk) levende personen overgeslagen.` : ''}${dry ? ' Niets geschreven (--dry-run).' : todo.length ? ' Zie data/addresses.yaml.' : ''}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) await main();
