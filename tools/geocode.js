import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { load, DATA } from '../lib/load.js';
import { placeKey } from '../lib/places.js';
import { withLock } from '../lib/edit.js';

const FILE = path.join(DATA, 'places.yaml');
const HEADER = '# Coördinaten per plaatsnaam voor de kaart. Aangevuld met `kwartiertje geocode` (OpenStreetMap Nominatim).\n# Zet checked: true na controle; corrigeer lat/lon met de hand waar nodig. `aka` zijn andere schrijfwijzen in de data.\n';

const SETTLEMENTS = new Set(['city', 'town', 'village', 'hamlet', 'suburb', 'quarter', 'neighbourhood', 'isolated_dwelling']);
const HEADERS = { headers: { 'User-Agent': 'kwartiertje/1.0 (personal, low volume)' } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const getJson = async (url) => {
  await sleep(1100);
  const res = await fetch(url, HEADERS);
  return res.ok ? res.json() : null;
};
const round = (n) => Number(Number(n).toFixed(4));

// Nominatim often answers a town name with its municipality boundary, whose centroid can lie in a lake or polder.
// Prefer the town's own place node: a direct place hit, or the node linked to a boundary.
async function locate(q, countries = 'nl') {
  const hits = await getJson(`https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q, countrycodes: countries, format: 'jsonv2', limit: '10', dedupe: '0' })}`);
  if (!hits?.length) return null;
  const base = q.split(',')[0].trim();
  for (const hit of hits) {
    if (hit.category === 'place' && SETTLEMENTS.has(hit.type)) {
      return { lat: round(hit.lat), lon: round(hit.lon), found: `${hit.display_name} (OSM place=${hit.type}, node${hit.osm_id})` };
    }
    if (hit.osm_type !== 'relation') continue;
    const details = await getJson(`https://nominatim.openstreetmap.org/details?${new URLSearchParams({ osmtype: 'R', osmid: hit.osm_id, format: 'json', linkedplaces: '1', hierarchy: '0' })}`);
    for (const linked of details?.linked_places || []) {
      if (linked.osm_type !== 'N') continue;
      const node = (await getJson(`https://api.openstreetmap.org/api/0.6/node/${linked.osm_id}.json`))?.elements?.[0];
      if (node && SETTLEMENTS.has(node.tags?.place) && [node.tags.name, node.tags['name:nl']].includes(base)) {
        return { lat: round(node.lat), lon: round(node.lon), found: `${hit.display_name} (OSM place=${node.tags.place}, node${node.id})` };
      }
    }
  }
  const [first] = hits;
  return { lat: round(first.lat), lon: round(first.lon), found: `${first.display_name} (midden van ${first.category}/${first.type}; geen plaatsknoop, controleer)` };
}

const query = (name) => name.replace(/,.*$/, '').replace(/\s*\bNH\b/, ', Noord-Holland');

const argv = process.argv.slice(2);
if (argv.includes('--addresses')) {
  await (await import('./geocode-addresses.js')).main();
  process.exit(0);
}
const ci = argv.indexOf('--country');
const countries = ci > -1 ? argv[ci + 1] : 'nl';
if (ci > -1 && !/^[a-z]{2}(,[a-z]{2})*$/.test(countries || '')) {
  console.error('--country: landcodes als nl of nl,de,dk.');
  process.exit(2);
}
const lookups = argv.filter((a, i) => ci < 0 || (i !== ci && i !== ci + 1));
const unknown = lookups.find((a) => a.startsWith('--') || !a.trim());
if (unknown !== undefined) {
  console.error(unknown.trim() ? `Onbekende optie ${unknown}. Zie kwartiertje geocode --help.` : 'Lege plaatsnaam.');
  process.exit(2);
}
if (lookups.length) {
  for (const name of lookups) {
    const hit = await locate(query(name), countries);
    console.log(hit ? `${name} → ${hit.lat}, ${hit.lon}  ${hit.found}` : `${name} → niet gevonden`);
  }
  process.exit(0);
}

const D = load();
const readPlaces = () => (fs.existsSync(FILE) ? yaml.load(fs.readFileSync(FILE, 'utf8')) || {} : {});
const places = readPlaces();
const added = {};
const known = new Set(Object.entries(places).flatMap(([k, v]) => [k, ...(v.aka || [])].map(placeKey)));

const used = new Set();
Object.values(D.people).forEach((p) => p.facts.forEach((f) => f.place && used.add(f.place)));
Object.values(D.families).forEach((f) => f.events.forEach((e) => e.place && used.add(e.place)));
const missing = [...used].filter((p) => !known.has(placeKey(p)));
if (!missing.length) { console.log('Alle plaatsen hebben coördinaten.'); process.exit(0); }

const doubtful = [];
for (const name of missing) {
  const hit = await locate(query(name), countries);
  if (hit && /geen plaatsknoop/.test(hit.found)) doubtful.push(name);
  if (hit) {
    added[name] = { ...hit, checked: false };
    console.log(`${name} → ${hit.lat}, ${hit.lon}  ${hit.found}`);
  } else {
    console.log(`${name} → niet gevonden`);
  }
}
// The lookups take minutes; read the file again so a change made meanwhile is kept.
await withLock(() => {
  const all = { ...added, ...readPlaces() };
  const sorted = Object.fromEntries(Object.keys(all).sort((a, b) => a.localeCompare(b, 'nl')).map((k) => [k, all[k]]));
  fs.writeFileSync(FILE, HEADER + yaml.dump(sorted, { lineWidth: 140 }));
});
console.log(`\n${missing.length} opgezocht; zie data/places.yaml.`);
if (doubtful.length) console.log(`Geen plaats gevonden, maar een straat, gebouw of gebied; controleer met de hand: ${doubtful.join(', ')}. Een buitenlandse plaats: kwartiertje geocode --country de "<plaats>".`);
