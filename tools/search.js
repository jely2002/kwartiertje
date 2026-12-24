import { politeFetch, Cooldown, BrowserOnly } from '../lib/hosts.js';

const USAGE = `Gebruik: kwartiertje search <naam> [opties]      zoeken in de index van Open Archieven
       kwartiertje search --show <archief:id | url>  één akte met alle personen, rollen, bronverwijzing en scans

  --year 1750 | 1745-1760   jaar of periode van de gebeurtenis
  --place <plaats>          plaats van de gebeurtenis
  --type <type>             soort gebeurtenis, bijvoorbeeld Doop, Huwelijk, Overlijden, Begraven
  --role <rol>              rol van de persoon, bijvoorbeeld Dopeling, Bruidegom, Vader
  --source-type <soort>     soort bron, zoals in de resultaten: "BS Overlijden", "DTB Dopen", "Bevolkingsregister"
  --archive <code>          alleen dit archief (code uit eerdere resultaten, zoals elo of saa)
  --scans                   alleen akten met scans
  --limit <n>               aantal resultaten (standaard 20, max 100)
  --page <n>                volgende pagina
  --json                    ruwe JSON

Namen: "Jan Jansen", "Jan *sen", "~Smid" (fonetisch), "Pieter* 1770-1794" (periode in de naam), "Jan Jansen & Grietje" (twee personen in één akte).
Verzoeken naar één host worden over alle processen en stamboommappen op deze computer gespreid; na een blokkade koelt de host af (kwartiertje hosts).`;

const API = 'https://api.openarch.nl/1.0/records';
const args = process.argv.slice(2);
const opts = {};
const pos = [];
for (let i = 0; i < args.length; i++) {
  if (['--scans', '--json'].includes(args[i])) opts[args[i].slice(2)] = true;
  else if (args[i].startsWith('--')) opts[args[i].slice(2)] = args[++i];
  else pos.push(args[i]);
}

const unwrap = (v) => {
  while (v && typeof v === 'object' && !Array.isArray(v)) {
    const keys = Object.keys(v);
    if (keys.length !== 1 || !keys[0].startsWith('a2a_')) break;
    v = v[keys[0]];
  }
  return v && typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length ? '' : v;
};
const get = (obj, ...keys) => keys.reduce((o, k) => (o && typeof o === "object" ? unwrap(o[`a2a_${k}`]) : o), obj);
const arr = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const date = (d) => (d ? [d.year, d.month, d.day].filter(Boolean).map((n, i) => (i ? String(n).padStart(2, '0') : n)).join('-') : '');

async function search(name) {
  let q = name;
  if (opts.year) q += ` ${/^\d{4}$/.test(opts.year) ? `${opts.year}-${opts.year}` : opts.year}`;
  const limit = Math.min(Number(opts.limit || 20), 100);
  const params = new URLSearchParams({ name: q, number_show: String(limit), start: String((Number(opts.page || 1) - 1) * limit), lang: 'nl', sort: '1' });
  if (opts.place) params.set('eventplace', opts.place);
  if (opts.type) params.set('eventtype', opts.type);
  if (opts.role) params.set('relationtype', opts.role);
  if (opts['source-type']) params.set('sourcetype', opts['source-type']);
  if (opts.archive) params.set('archive', opts.archive);
  if (opts.scans) params.set('only_results_with_scans', 'true');
  const data = await politeFetch(`${API}/search.json?${params}`);
  if (opts.json) return console.log(JSON.stringify(data, null, 2));
  const { number_found: found = 0, docs = [] } = data.response || {};
  console.log(`${found} gevonden voor "${q}"${opts.place ? ` in ${opts.place}` : ''}${found > docs.length ? ` (${docs.length} getoond; --page ${Number(opts.page || 1) + 1} voor meer)` : ''}`);
  for (const d of docs) {
    console.log(`${date(d.eventdate).padEnd(10)}  ${String(d.sourcetype || d.eventtype || '').padEnd(18)}  ${String(arr(d.eventplace)[0] || '').padEnd(14)}  ${d.personname} (${d.relationtype})`);
    console.log(`            ${d.archive_code}:${d.identifier}  ${d.archive}`);
  }
}

async function show(ref) {
  let archive;
  let id;
  const m = ref.match(/openarchieven\.nl\/([a-z0-9]+):([0-9a-f-]{36})/i) || ref.match(/^([a-z0-9]+):([0-9a-f-]{36})$/i);
  if (m) [, archive, id] = m;
  else fail(`Herken ${ref} niet; geef archief:identifier of een openarchieven.nl-link.`);
  const data = await politeFetch(`${API}/show.json?${new URLSearchParams({ archive, identifier: id, lang: 'nl' })}`);
  if (opts.json) return console.log(JSON.stringify(data, null, 2));
  const rec = Array.isArray(data) ? data[0] : data;
  const persons = Object.fromEntries(arr(rec.a2a_Person).map((p) => [p.pid, p]));
  const events = arr(rec.a2a_Event);
  const src = rec.a2a_Source || {};
  for (const ev of events) {
    const d = get(ev, 'EventDate');
    console.log(`${String(get(ev, 'EventType') || '').replace(/^other:/, '')}  ${date({ year: d?.a2a_Year && unwrap(d.a2a_Year), month: d?.a2a_Month && unwrap(d.a2a_Month), day: d?.a2a_Day && unwrap(d.a2a_Day) })}  ${get(ev, 'EventPlace', 'Place') || ''}`);
  }
  for (const rel of arr(rec.a2a_RelationEP)) {
    const p = persons[get(rel, 'PersonKeyRef')];
    if (!p) continue;
    const n = p.a2a_PersonName || {};
    const name = ['PersonNameFirstName', 'PersonNamePatronym', 'PersonNamePrefixLastName', 'PersonNameLastName'].map((k) => unwrap(n[`a2a_${k}`])).filter(Boolean).join(' ');
    const extra = [
      get(p, 'Age', 'PersonAgeLiteral') && `${get(p, 'Age', 'PersonAgeLiteral')}`,
      get(p, 'BirthPlace', 'Place') && `geb. ${get(p, 'BirthPlace', 'Place')}`,
      get(p, 'Residence', 'Place') && `wonend ${get(p, 'Residence', 'Place')}`,
      get(p, 'Profession'),
    ].filter(Boolean).join(', ');
    console.log(`  ${String(get(rel, 'RelationType')).padEnd(24)} ${name}${extra ? `  (${extra})` : ''}`);
  }
  const ref2 = src.a2a_SourceReference || {};
  const refText = ['InstitutionName', 'Archive', 'Collection', 'Book', 'RegistryNumber', 'DocumentNumber'].map((k) => {
    const v = unwrap(ref2[`a2a_${k}`]);
    return v ? `${k.replace('InstitutionName', 'instelling').replace('Archive', 'toegang').replace('Collection', 'collectie').replace('Book', 'boek').replace('RegistryNumber', 'inv.nr.').replace('DocumentNumber', 'akte')}: ${v}` : null;
  }).filter(Boolean);
  console.log(`\nBron: ${refText.join('; ')}`);
  const remark = get(src, 'SourceRemark', 'Value');
  if (remark) console.log(`Opmerking: ${remark}`);
  console.log(`Record: https://www.openarchieven.nl/${archive}:${id}`);
  for (const s of arr(unwrap(src.a2a_SourceAvailableScans)?.a2a_Scan ?? src.a2a_SourceAvailableScans?.a2a_Scan)) {
    const uri = get(s, 'Uri');
    const viewer = get(s, 'UriViewer');
    console.log(`Scan ${get(s, 'OrderSequenceNumber') || ''}: ${fullSize(uri) || ''}${scanNote(uri)}${viewer ? `\n  viewer: ${viewer}` : ''}`);
  }
}

function fullSize(uri) {
  if (!uri) return uri;
  if (uri.endsWith('/info.json')) return uri.replace(/info\.json$/, 'full/max/0/default.jpg');
  const memorix = uri.match(/^https?:\/\/images\.memorix\.nl\/([^/]+)\/(?:thumb\/[^/]+|download\/[^/]+)\/([0-9a-f-]{36})/i);
  if (memorix) return `https://download-images.memorix.nl/${memorix[1]}/download/fullsize/${memorix[2]}.jpg`;
  return uri;
}

function scanNote(uri) {
  if (/proxy\.archieven\.nl\/download\//.test(uri || '')) return '\n  let op: dit is de eerste opname van het inventarisnummer (vaak de titelpagina), niet de akte. Zoek de akte via de viewer in de browser.';
  return '';
}

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

try {
  if (opts.show) await show(opts.show);
  else if (pos.length) await search(pos.join(' '));
  else console.log(USAGE);
} catch (e) {
  console.error(e.message);
  process.exit(e instanceof Cooldown ? 3 : e instanceof BrowserOnly ? 4 : 1);
}
