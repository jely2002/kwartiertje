import { politeFetch, Cooldown, BrowserOnly } from '../lib/hosts.js';
import { API, parseRef, parseRecord, fetchRaw } from '../lib/openarch.js';

const USAGE = `Gebruik: kwartiertje search <naam> [opties]      zoeken in de index van Open Archieven
       kwartiertje search --show <archief:id | url> […]   een of meer akten: personen, rollen, opmerkingen, bronverwijzing en scans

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

const args = process.argv.slice(2);
const opts = {};
const pos = [];
for (let i = 0; i < args.length; i++) {
  if (['--scans', '--json'].includes(args[i])) opts[args[i].slice(2)] = true;
  else if (args[i].startsWith('--')) opts[args[i].slice(2)] = args[++i];
  else pos.push(args[i]);
}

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
    console.log([date(d.eventdate).padEnd(10), String(d.sourcetype || d.eventtype || '').replace(/^other:/, '').padEnd(18), String(arr(d.eventplace)[0] || '').padEnd(14), `${d.personname} (${String(d.relationtype || '').replace(/^other:/, '')})`.padEnd(40), `${d.archive_code}:${d.identifier}`].join('  '));
  }
}

async function show(text) {
  const ref = parseRef(text);
  if (!ref) fail(`Herken ${text} niet; geef archief:identifier of een openarchieven.nl-link.`);
  const data = await fetchRaw(ref);
  if (opts.json) return console.log(JSON.stringify(data, null, 2));
  const rec = parseRecord(data, ref);
  for (const e of rec.events) {
    console.log([e.type || rec.type, e.date, e.place, e.religion].filter(Boolean).join('  '));
    for (const r of e.remarks) console.log(`  opmerking: ${r}`);
  }
  if (rec.date && !rec.events.some((e) => e.date === rec.date)) console.log(`Akte van ${rec.date}${rec.place ? `, ${rec.place}` : ''}`);
  for (const p of rec.persons) console.log(`  ${(p.roles.join(', ') || p.relations.join(', ') || 'genoemd').padEnd(24)} ${p.name}${p.details.length ? `  (${p.details.join(', ')})` : ''}`);
  const r = rec.reference;
  console.log(`\nBron: ${[r.institution && `instelling: ${r.institution}`, r.archive && `toegang: ${r.archive}`, r.collection && `collectie: ${r.collection}`, r.book && `boek: ${r.book}`, r.inventory && `inv.nr.: ${r.inventory}`, r.folio && `folio: ${r.folio}`, r.deed && `akte: ${r.deed}`].filter(Boolean).join('; ')}`);
  for (const x of rec.remarks) console.log(`Opmerking: ${x}`);
  console.log(`Record: ${rec.url}`);
  if (rec.original) console.log(`Bij het archief: ${rec.original}`);
  if (!rec.scans.length) console.log('Scan: geen in de index.');
  for (const s of rec.scans) console.log(`Scan ${s.order}: ${s.uri}${scanNote(s.uri)}${s.viewer ? `\n  viewer: ${s.viewer}` : ''}`);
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
  if (opts.show) {
    const refs = [opts.show, ...pos].flatMap((x) => x.split(',')).filter(Boolean);
    for (const [i, ref] of refs.entries()) {
      if (i) console.log(`\n${'─'.repeat(60)}`);
      await show(ref);
    }
  }
  else if (pos.length) await search(pos.join(' '));
  else console.log(USAGE);
} catch (e) {
  console.error(e.message);
  process.exit(e instanceof Cooldown ? 3 : e instanceof BrowserOnly ? 4 : 1);
}
