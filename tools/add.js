import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { load, FACT_TYPES, FAMILY_EVENTS, SEARCH_FOR, SEARCH_DEPTH, TASK_NEEDS, GRADES, DATA, PROJECT } from '../lib/load.js';
import { execFileSync } from 'node:child_process';
import { ENGINE } from '../lib/paths.js';
import { parseRef, guidIn, fetchRecord, describeRecord } from '../lib/openarch.js';
import { activeBudget, budgetState, clockTime } from '../lib/budget.js';
import { browserOnly, hostOf, Cooldown } from '../lib/hosts.js';
import { normalizeName } from '../lib/describe.js';
import { emit, emitItem, schemaHeader, appendToList, appendScalars, setFlowList, setValue, setBlockMap, setText, addMapEntry, removeScalar, removeListItem, nextFreeId, withLock } from '../lib/edit.js';
import { readManifest, MANIFEST_COLUMNS } from '../lib/manifest.js';
import { settleForSource } from '../lib/queue.js';
import { importFiles, recentDownloads, METHODS, stamp } from '../lib/scans.js';
import { featuresOf } from '../viewer/features.js';
import { DENOMS, normalizeDenom } from '../viewer/denominations.js';

const USAGE = `Gebruik: kwartiertje add <wat> [...] [opties]

  source  --title --kind --read A|I|S|F [--denomination <kerk> --date --place --archive --reference --url --status --summary --notes]
          --denomination: van welke kerk een kerkboek is (hervormd, rooms-katholiek, luthers, …)
          [--file <pad>]... [--download [n]] [--origin <url>]... [--method ${METHODS.join('|')}] [--file-note] [--keep]
          Maakt de volgende Bxx aan, verplaatst de bestanden naar scans/Bxx/ en legt hun herkomst vast.
  source  --from <archief:id | openarchieven-url> [--no-scan] [--title … of een ander veld om het zelf in te vullen]
          bron uit een akte in de index: vult titel, soort, datum, plaats, verwijzing en samenvatting in (read I), haalt de scan op
          of zet hem op de wachtrij voor de browser, en weigert een akte die al een bron is
  reading <Bxx> --stdin [--grade A] [--summary "…"]   wat er op de scan staat, als "Lezing voorlopig" in notes van de bron;
          met --grade A wordt read A (alleen als je de scan zelf gelezen hebt); feiten krijgen hun cijfer apart
  file    <Bxx> [--file <pad>]... [--download [n]] --origin <url> [--method]   bestanden bij een bestaande bron
  person  <id> --name --sex M|F --branch <tak> [--line direct|hypothesis] [--aka "a, b"] [--living true|false]
  fact    <persoon|fam-id> --type <type> --grade A|I|S|F|H --sources B1,B2 [--value --date --place --address --note]
          --address: huis, straat, boerderij of buurtschap binnen de plaats
          --value: wat het feit zegt (bij occupation het beroep zoals in de bron, verplicht)
  family  --partners a[,b] --grade --sources B1 [--id fam-…] [--note]
  child   <fam-id> <persoon> --grade --sources B1 [--note]
  partner <fam-id> <persoon> --grade A|I|S|F|H --sources B1   tweede partner in een gezin met één ouder
  cite    <persoon|fam-id> (--type <type> [--date d] | --union | --child <persoon>) --sources B1   bron toevoegen aan een bestaand feit
  searched <persoon|fam-id> --for ${SEARCH_FOR.join('|')} --where "<boek Bxx, register of plaatsen>" [--years 1740-1770]
          [--denomination <kerk van dat boek>] --depth index|register [--via openarch|wiewaswie|archion-…] [--note "spellingen, buurplaatsen"]
          zoektocht zonder resultaat; bij een gezin geldt hij voor beide partners
  task    --text "…" [--priority 1|2|3] [--people a,b] [--sources B1] [--needs visit|request|paid]
          --needs: kan niet thuis online: visit (studiezaal), request (opvragen bij het archief), paid (betaalde bron)
  lead    <persoon|fam-id> --record <url of index-id> --says "<wat de index zegt>" [--priority 1|2|3]
          indexvondst die (nog) geen bron wordt, bijvoorbeeld omdat het budget op is; telt niet mee voor het budget.
          Een volgende ronde maakt er een bron van (task leads toont ze); daarna: task done <Rxx> "B123"
  portrait <persoon> --source Bxx --file <bestand> [--position "50% 40%"]   portretfoto uit een bron; position = wat in beeld blijft
  branch  <sleutel> "<Naam>"   tak toevoegen aan data/config.yaml

Ook:
  kwartiertje set <id> <veld> <waarde> [--type t [--date d] [--source Bxx | --n k] | --union | --child p]
  kwartiertje set <id> bio|notes|summary --stdin [--append]   lange tekst vervangen of aanvullen (bio bij een persoon, summary bij een bron);
          de oude tekst gaat naar archive/removed/texts.yaml
  kwartiertje remove fact <persoon|fam-id> --type t [--date d] [--source Bxx | --n k] [--into k] --reason "…"
          persoon: name, aka (a, b), branch, line, living, sex; bron (Bxx): read, status, title, kind, denomination, date, place,
          archive, reference, url; feit of gezin (met --type/--union/--child): value, grade, date, place, note
  kwartiertje task done <Rxx> "<wat eruit kwam>"   taak afronden
  kwartiertje task leads                          open indexvondsten die nog een bron moeten worden
  kwartiertje task drop <Rxx> (--into <Ryy> | --reason "…")   dubbele taak laten opgaan in een andere, of schrappen
  kwartiertje task needs <Rxx> visit|request|paid|online   wat een taak nodig heeft buiten een online sessie
  kwartiertje remove <persoon|fam-id> --reason "…"   dubbele persoon of gezin weghalen (naar archive/removed/);
          weigert zolang een ander bestand het id nog noemt
  kwartiertje rename <persoon|fam-id> <nieuw-id> [--reason "…"]   id veranderen (bijvoorbeeld een verkeerd geboortejaar);
          past elke verwijzing in data/ aan, behalve controlevragen en scans.tsv
  kwartiertje remove-file <Bxx> <bestand> --reason "…"   scan bij een bron weghalen (naar archive/removed/)

  --stdin       lees de velden als YAML of JSON van stdin (handig voor lange summary/notes); opties gaan voor
  --max-age n   bij --download: bestanden van de laatste n minuten (standaard 30)
  --since t     bij --download: alleen bestanden van na t (HH:MM[:SS] vandaag, of ISO); noteer de tijd vóór je op downloaden klikt
  --wait [s]    bij --download: wacht tot s seconden (standaard 60) tot de download klaar is, in plaats van zelf te pollen

Na het schrijven draait de controle op wat er veranderd is. Bij een fout wordt de wijziging teruggedraaid.
Wat een nieuw nummer krijgt (bron, persoon, gezin, taak) eindigt met een regel "id: …"; gebruik dat nummer, voorspel het niet.`;

const MULTI = new Set(['file', 'origin']);
const FLAGS = new Set(['keep', 'stdin', 'union', 'no-scan', 'append']);
const TEXT_FIELDS = { person: ['bio', 'notes'], family: ['notes'], source: ['summary', 'notes'] };
const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  console.log(USAGE);
  process.exit(0);
}
const opts = {};
const pos = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (!a.startsWith('--')) { pos.push(a); continue; }
  const key = a.slice(2);
  if (FLAGS.has(key)) { opts[key] = true; continue; }
  if (key === 'wait') {
    opts.wait = /^\d+$/.test(args[i + 1] || '') ? Number(args[++i]) : 60;
    continue;
  }
  if (key === 'download') {
    opts.download = /^\d+$/.test(args[i + 1] || '') ? Number(args[++i]) : 1;
    continue;
  }
  const value = args[++i];
  if (value === undefined) fail(`--${key} mist een waarde.`);
  if (MULTI.has(key)) (opts[key] ||= []).push(value);
  else opts[key] = value;
}

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

const [what, ...rest] = pos;
if (!what) {
  console.log(USAGE);
  process.exit(0);
}

const plainText = what === 'set' || what === 'reading';
if (opts.stdin && plainText) {
  opts.text = fs.readFileSync(0, 'utf8').trim();
  if (!opts.text) fail('stdin is leeg.');
} else if (opts.stdin) {
  const input = fs.readFileSync(0, 'utf8');
  const parsed = yaml.load(input, { schema: yaml.CORE_SCHEMA });
  if (!parsed || typeof parsed !== 'object') fail('stdin bevat geen YAML- of JSON-object.');
  for (const [k, v] of Object.entries(parsed)) if (opts[k] === undefined) opts[k] = v;
}

let D;
let FEAT;
let SPECS = [];
let RECORD;
let created;
const DENOM_LIST = DENOMS.map((d) => d.id).join(', ');
const yearIn = (d) => Number(String(d ?? '').match(/\d{4}/)?.[0]) || null;
function denomination(value, year) {
  const id = normalizeDenom(value, year);
  if (!id) fail(`"${value}" is geen bekend kerkgenootschap. Kies uit: ${DENOM_LIST}.`);
  return id;
}
const list = (v) => (Array.isArray(v) ? v : String(v ?? '').split(',')).map((s) => String(s).trim()).filter(Boolean);
const need = (...keys) => { for (const k of keys) if (opts[k] === undefined || opts[k] === '') fail(`--${k} is verplicht.\n\n${USAGE}`); };
const schemaEnum = (schema, field) => JSON.parse(fs.readFileSync(path.join(ENGINE, 'schema', `${schema}.schema.json`), 'utf8')).properties[field].enum;

function sinceOpt() {
  if (!opts.since) return undefined;
  const m = String(opts.since).match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  const d = m ? new Date(new Date().setHours(Number(m[1]), Number(m[2]), Number(m[3] || 0), 0)) : new Date(opts.since);
  if (Number.isNaN(d.getTime())) fail(`--since ${opts.since} niet herkend; gebruik HH:MM[:SS] of een ISO-tijd.`);
  return d;
}

function grade(g) {
  if (!GRADES[g]) fail(`--grade moet een van ${Object.keys(GRADES).join(', ')} zijn.`);
  return g;
}

function sourcesOf(v, { required = true } = {}) {
  const ids = list(v).map((s) => s.toUpperCase());
  if (required && !ids.length) fail('--sources is verplicht (bijvoorbeeld --sources B12,B13).');
  for (const id of ids) if (!D.sources[id]) fail(`Bron ${id} bestaat niet.`);
  return ids;
}

function person(id) {
  if (!D.people[id]) fail(`Persoon ${id} bestaat niet. Zoek met: kwartiertje find <naam>`);
  return D.people[id];
}

function family(id) {
  if (!D.families[id]) fail(`Gezin ${id} bestaat niet.`);
  return D.families[id];
}

function graded() {
  need('grade');
  const g = grade(opts.grade);
  const sources = sourcesOf(opts.sources, { required: g !== 'H' });
  return { grade: g, sources };
}

function fileSpecs() {
  const paths = [...(opts.file || [])];
  const fromDownloads = opts.download ? recentDownloads(opts.download, Number(opts['max-age'] || 30), { since: sinceOpt(), waitSec: opts.wait || 0 }) : [];
  paths.push(...fromDownloads);
  if (!paths.length) return [];
  const origins = opts.origin || [];
  if (origins.length > 1 && origins.length !== paths.length) fail(`${paths.length} bestanden maar ${origins.length} --origin; geef er een voor allemaal of een per bestand.`);
  const method = opts.method || (fromDownloads.length === paths.length ? 'download' : undefined);
  if (!method) fail(`--method is verplicht bij --file (${METHODS.join(', ')}).`);
  if (method !== 'gebruiker' && !origins.length) fail('--origin is verplicht: de URL waar het bestand vandaan kwam (recordpagina of beeldserver).');
  return paths.map((p, i) => ({ path: path.resolve(p), origin: origins[i] ?? origins[0], method, note: opts['file-note'], keep: opts.keep }));
}

// Every write goes through here: remember the old text, write, check, and undo on a new error.
const touched = [];
function write(file, text, { created = false } = {}) {
  touched.push({ file, before: created ? null : fs.readFileSync(file, 'utf8') });
  fs.writeFileSync(file, text);
}

function verify() {
  const rels = new Set(touched.map((t) => path.relative(PROJECT, t.file)));
  const { problems } = load();
  const mine = problems.filter((p) => rels.has(p.where) && p.level !== 'info');
  for (const p of mine) console.log(`${p.level.padEnd(7)} ${p.where}: ${p.message}`);
  if (mine.some((p) => p.level === 'error')) {
    for (const t of touched.reverse()) {
      if (t.before === null) fs.rmSync(t.file, { force: true });
      else fs.writeFileSync(t.file, t.before);
    }
    fail('Teruggedraaid vanwege de fout(en) hierboven.');
  }
}

const rel = (f) => path.relative(PROJECT, f);
const dataFile = (doc) => path.join(PROJECT, doc._file);

function selectItem(doc, id) {
  const isFam = id.startsWith('fam-');
  if (opts.union) {
    if (!isFam) fail('--union kan alleen bij een gezin (fam-…).');
    return { at: ['union'], item: doc.union };
  }
  if (opts.child) {
    const i = (doc.children || []).findIndex((c) => c.person === opts.child);
    if (i < 0) fail(`${opts.child} is geen kind in ${id}.`);
    return { at: ['children', i], item: doc.children[i] };
  }
  const key = isFam ? 'events' : 'facts';
  const items = (doc[key] || []).map((f, i) => ({ f, i }));
  const describe = ({ f }) => `--type ${f.type}${f.date ? ` --date "${f.date}"` : ''}  [${f.grade ?? '?'}] ${(f.sources || []).join(', ')}${f.place ? ` · ${f.place}` : ''}`;
  const options = items.map((m) => `  ${describe(m)}`);
  if (isFam) options.push('  --union             het huwelijk zelf', ...(doc.children || []).map((c) => `  --child ${c.person}`));
  if (opts.type === undefined) fail(`Kies wat je bedoelt:\n${options.join('\n')}`);
  let matches = items.filter(({ f }) => f.type === opts.type && (opts.date === undefined || String(f.date) === opts.date));
  if (opts.source) matches = matches.filter(({ f }) => (f.sources || []).includes(opts.source.toUpperCase()));
  if (opts.n !== undefined) {
    const n = Number(opts.n);
    if (!Number.isInteger(n) || n < 1 || n > matches.length) fail(`--n moet tussen 1 en ${matches.length} liggen.`);
    matches = [matches[n - 1]];
  }
  if (matches.length !== 1) {
    const what = `${matches.length} ${key} van type ${opts.type}${opts.date ? ` op ${opts.date}` : ''}${opts.source ? ` met ${opts.source}` : ''} in ${id}.`;
    if (matches.length > 1) fail(`${what} Kies er één met --source Bxx of --n:\n${matches.map((m, k) => `  --n ${k + 1}  ${describe(m)}${m.f.note ? `  (${m.f.note})` : ''}`).join('\n')}`);
    fail(`${what} Kies uit:\n${options.join('\n')}\nOf voeg het feit toe met add fact.`);
  }
  return { at: [key, matches[0].i], item: matches[0].f, matches: items.filter(({ f }) => f.type === opts.type && (opts.date === undefined || String(f.date) === opts.date)) };
}

// Takes one fact or family event out; with --into <n> its sources, place and note go into the other one first.
function removeFact(id) {
  const isFam = id?.startsWith('fam-');
  const doc = id && (isFam ? D.families[id] : D.people[id]);
  if (!doc) fail('Gebruik: kwartiertje remove fact <persoon|fam-id> --type t [--date d] [--source Bxx | --n k] [--into k] --reason "…"');
  need('reason');
  const sel = selectItem(doc, id);
  const target = dataFile(doc);
  let text = fs.readFileSync(target, 'utf8');
  let merged = '';
  if (opts.into !== undefined) {
    const k = Number(opts.into);
    const keep = sel.matches[k - 1];
    if (!keep || keep.i === sel.at[1]) fail(`--into moet een ander feit van hetzelfde type zijn: 1 tot ${sel.matches.length}, niet het feit dat weg gaat.`);
    const gone = sel.item;
    const base = [sel.at[0], keep.i];
    const sources = [...new Set([...(keep.f.sources || []), ...(gone.sources || [])])];
    text = setFlowList(text, [...base, 'sources'], sources);
    if (gone.place && !keep.f.place) text = setValue(text, [...base, 'place'], gone.place);
    if (gone.place && keep.f.place && gone.place !== keep.f.place) fail(`De plaatsen verschillen (${keep.f.place} / ${gone.place}): dat is tegenstrijdig bewijs, laat beide feiten staan.`);
    if (gone.note && gone.note !== keep.f.note) text = setValue(text, [...base, 'note'], keep.f.note ? `${keep.f.note}; ${gone.note}` : gone.note);
    if (gone.grade !== keep.f.grade) console.log(`Let op: de cijfers verschillen (${keep.f.grade} blijft, ${gone.grade} gaat weg). Pas zo nodig aan met set … grade.`);
    merged = ` en samengevoegd met feit ${k} (${sources.join(', ')})`;
  }
  text = removeListItem(text, sel.at);
  write(target, text);
  verify();
  const log = path.join(PROJECT, 'archive', 'removed', 'facts.yaml');
  fs.mkdirSync(path.dirname(log), { recursive: true });
  fs.appendFileSync(log, `${emitItem({ from: id, removed: stamp(), reason: opts.reason, ...sel.item }, 0)}\n`);
  console.log(`${sel.item.type}${sel.item.date ? ` ${sel.item.date}` : ''} weggehaald uit ${id}${merged}; de oude tekst staat in archive/removed/facts.yaml.`);
}

const TEXT_BEFORE = { summary: ['notes'], bio: ['facts', 'searched', 'notes'] };

function writeText(doc, key, value) {
  const old = doc[key] ? String(doc[key]).trim() : '';
  const next = opts.append && old ? `${old}\n\n${value}` : value;
  if (next === old) fail(`${key} van ${doc.id} is al precies deze tekst.`);
  const target = dataFile(doc);
  write(target, setText(fs.readFileSync(target, 'utf8'), key, next, TEXT_BEFORE[key]));
  return old && !next.startsWith(old) ? () => {
    const log = path.join(PROJECT, 'archive', 'removed', 'texts.yaml');
    fs.mkdirSync(path.dirname(log), { recursive: true });
    fs.appendFileSync(log, `${emitItem({ from: doc.id, field: key, removed: stamp(), text: old }, 0)}\n`);
    return '; de oude tekst staat in archive/removed/texts.yaml';
  } : () => '';
}

function refuseOverBudget() {
  const budget = activeBudget();
  if (!budget) return;
  if (budgetState(budget, Object.keys(D.sources).length).left > 0) return;
  fail(`Het budget van ${budget.sources} nieuwe bronnen is op (voor alle agents samen). Leg deze vondst vast als lead: kwartiertje add lead <persoon|fam-id> --record <url of index-id> --says "…". Rond daarna af. Toch meer? Dat beslist de persoon: ${budget.by === 'run' ? '/onderzoek stop, of een nieuwe run' : 'kwartiertje budget start --sources <n>'}.`);
}

function reportBudget() {
  const budget = activeBudget();
  if (!budget) return;
  const s = budgetState(budget, Object.keys(D.sources).length + 1);
  console.log(`Budget: nog ${s.left} van ${budget.sources} bronnen, voor alle agents samen${s.late ? `; de eindtijd (${clockTime(budget.until)}) is voorbij, rond af` : ''}.`);
}

function refuseKnownRecord() {
  const ref = parseRef(opts.url);
  if (!ref) return;
  const guid = guidIn(ref.id);
  const known = Object.values(D.sources).find((x) => guidIn(x.url) === guid);
  if (known) fail(`Deze akte is al bron ${known.id}: ${known.title}. Gebruik die (add fact … --sources ${known.id}, of add cite).`);
}

// add source --from: the index record fills every field that was not given.
async function readRecord() {
  const ref = parseRef(opts.from);
  if (!ref) fail(`Herken ${opts.from} niet; geef archief:identifier of een openarchieven.nl-link.`);
  opts.url = `https://www.openarchieven.nl/${ref.archive}:${ref.id}`;
  D = load();
  refuseKnownRecord();
  refuseOverBudget();
  const rec = await fetchRecord(ref);
  RECORD = { ...describeRecord(rec), scans: rec.scans };
  for (const k of ['title', 'kind', 'date', 'place', 'archive', 'reference', 'summary']) opts[k] ??= RECORD[k];
  opts.read ??= 'I';
}

function engine(tool, ...rest) {
  try {
    return { code: 0, out: execFileSync(process.execPath, [path.join(ENGINE, 'tools', tool), ...rest], { cwd: PROJECT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() };
  } catch (e) {
    return { code: e.status, out: `${e.stdout || ''}${e.stderr || ''}`.trim() };
  }
}

function recordScans(id) {
  const scans = RECORD.scans.slice(0, 6);
  if (!scans.length) return console.log('Scan: geen in de index, dus niet op de wachtrij gezet. Weet je dat het archief er wel een heeft: kwartiertje scans want.');
  if (RECORD.scans.length > scans.length) console.log(`De index noemt ${RECORD.scans.length} scans; de eerste ${scans.length} opgehaald.`);
  for (const s of scans) {
    const reachable = s.uri && !browserOnly(hostOf(s.uri));
    const got = reachable ? engine('fetch.js', s.uri, id) : null;
    if (got?.code === 0) {
      console.log(`Scan: ${got.out.split('\n')[0]}`);
      continue;
    }
    const why = got ? ` (ophalen lukte niet: ${got.out.split('\n')[0]})` : '';
    const queued = engine('scans.js', 'want', id, s.viewer || opts.url, opts.title);
    console.log(`Scan${why}: ${queued.out.split('\n')[0]}`);
  }
}

const COMMANDS = {
  source() {
    need('title', 'kind', 'read');
    const kinds = schemaEnum('source', 'kind');
    if (!kinds.includes(opts.kind)) fail(`--kind moet een van ${kinds.join(', ')} zijn.`);
    if (!['A', 'I', 'S', 'F'].includes(opts.read)) fail('--read moet A, I, S of F zijn.');
    refuseKnownRecord();
    refuseOverBudget();
    if (RECORD?.church && opts.kind === 'kerkregister' && FEAT.has('religion')) opts.denomination ??= normalizeDenom(RECORD.church, yearIn(opts.date)) || undefined;
    const specs = SPECS;
    const { id, file } = nextFreeId('sources', 'B');
    touched.push({ file, before: null });
    let files = [];
    try {
      files = importFiles(id, specs).map((f) => f.file);
    } catch (e) {
      fs.rmSync(file, { force: true });
      fail(e.message);
    }
    const doc = {
      id, title: opts.title, kind: opts.kind, denomination: opts.denomination ? denomination(opts.denomination, yearIn(opts.date)) : undefined, date: opts.date, place: opts.place, read: opts.read, archive: opts.archive,
      reference: opts.reference, url: opts.url, status: opts.status, files, summary: opts.summary, notes: opts.notes,
    };
    fs.writeFileSync(file, `${schemaHeader(file, 'source')}${emit(doc)}\n`);
    verify();
    created = id;
    const lead = D.research.find((r) => r.lead && r.status !== 'done' && opts.url && guidIn(r.record) && guidIn(r.record) === guidIn(opts.url));
    if (lead) console.log(`Dit was indexvondst ${lead.id}. Rond hem af: kwartiertje task done ${lead.id} "${id}"`);
    if (RECORD) console.log(`${opts.title}\n  ${[opts.kind, opts.denomination, opts.date, opts.place, opts.archive, opts.reference].filter(Boolean).join(' · ')}\n  ${opts.summary}`);
    console.log(`${id} aangemaakt: ${rel(file)}${files.length ? `\n${files.map((f) => `  scans/${f}`).join('\n')}` : ''}`);
    reportBudget();
    console.log(`id: ${id}`);
  },

  async file() {
    const src = D.sources[(rest[0] || '').toUpperCase()];
    if (!src) fail('Gebruik: kwartiertje add file <Bxx> --file <pad> | --download [n] --origin <url>');
    const specs = SPECS;
    if (!specs.length) fail('Geef --file <pad> of --download [n].');
    const added = importFiles(src.id, specs);
    const fresh = added.map((a) => a.file).filter((f) => !(src.files || []).includes(f));
    const target = dataFile(src);
    const text = fs.readFileSync(target, 'utf8');
    if (fresh.length) write(target, appendScalars(text, 'files', fresh, { before: ['status', 'summary', 'notes'] }));
    verify();
    for (const a of added) console.log(`${a.existing ? 'al bekend' : 'toegevoegd'}  scans/${a.file}`);
    const settled = await settleForSource(src.id, added.map((a) => a.file), specs.map((x) => x.origin).filter(Boolean));
    if (settled.done.length) console.log(`Wachtrij: ${settled.done.join(', ')} klaar.`);
    if (settled.left.length) console.log(`Wachtrij: ${settled.left.join(', ')} voor ${src.id} staat nog open. Was dit die scan, dan: kwartiertje scans done <Qn>`);
  },

  reading() {
    const src = D.sources[(rest[0] || '').toUpperCase()];
    const said = opts.text || rest.slice(1).join(' ');
    if (!src || !said) fail('Gebruik: kwartiertje add reading <Bxx> --stdin [--grade A] [--summary "…"]   (tekst via stdin)');
    if (!(src.files || []).length) fail(`${src.id} heeft geen scan. Zet die er eerst bij (fetch of capture).`);
    if (opts.grade !== undefined && opts.grade !== 'A') fail('--grade kan hier alleen A zijn: de scan is zelf gelezen.');
    const note = /^lezing\b/i.test(said) ? said : `Lezing voorlopig: ${said}`;
    opts.append = true;
    writeText(src, 'notes', note);
    const target = dataFile(src);
    if (opts.summary) write(target, setText(fs.readFileSync(target, 'utf8'), 'summary', String(opts.summary).trim(), TEXT_BEFORE.summary));
    if (opts.grade && src.read !== 'A') write(target, setValue(fs.readFileSync(target, 'utf8'), ['read'], 'A'));
    verify();
    console.log(`Lezing vastgelegd bij ${src.id}${opts.grade ? ' (read A)' : ''}.`);
    const facts = [...Object.values(D.people), ...Object.values(D.families)].flatMap((d) => (d.facts || d.events || []).filter((f) => f.grade === 'I' && (f.sources || []).includes(src.id)).map((f) => `${d.id} ${f.type}${f.date ? ` ${f.date}` : ''}`));
    if (facts.length) console.log(`Nog graad I op deze bron: ${facts.join('; ')}. Verhoog alleen wat de lezing bevestigt: set <id> grade A --type …`);
  },

  person() {
    const id = rest[0];
    if (!id || !/^[a-z0-9]+(-[a-z0-9]+)+$/.test(id)) fail('Geef een id als jan-de-vries-1881 (kleine letters, streepjes).');
    if (D.people[id]) fail(`Persoon ${id} bestaat al.`);
    need('name', 'sex', 'branch');
    if (!['M', 'F'].includes(opts.sex)) fail('--sex moet M of F zijn.');
    if (!D.config.branches?.[opts.branch]) fail(`Tak ${opts.branch} staat niet in branches in data/config.yaml.`);
    const norm = normalizeName(opts.name);
    const alike = Object.values(D.people).filter((p) => normalizeName(p.name) === norm);
    const file = path.join(DATA, 'people', `${id}.yaml`);
    const doc = {
      id, name: opts.name, sex: opts.sex, branch: opts.branch, line: opts.line, living: opts.living === undefined ? undefined : opts.living === 'true',
      aka: opts.aka ? list(opts.aka) : undefined, bio: opts.bio, notes: opts.notes,
    };
    write(file, `${schemaHeader(file, 'person')}${emit(doc)}\n`, { created: true });
    verify();
    console.log(`${id} aangemaakt: ${rel(file)}`);
    if (alike.length) console.log(`Let op, zelfde naam: ${alike.map((p) => p.id).join(', ')}. Zet distinct_from als het verschillende personen zijn.`);
    console.log(`id: ${id}`);
  },

  fact() {
    const id = rest[0];
    need('type');
    const isFam = id?.startsWith('fam-');
    const doc = isFam ? family(id) : person(id);
    const types = isFam ? FAMILY_EVENTS : FACT_TYPES;
    if (!types.includes(opts.type)) fail(`--type moet een van ${types.join(', ')} zijn.`);
    if (FEAT.has('occupations') && opts.type === 'occupation' && !opts.value) fail('Een beroep hoort in --value, zoals het in de bron staat (--value "arbeider"); --note is voor de omstandigheden.');
    let value = opts.value;
    if (FEAT.has('religion') && opts.type === 'religion') {
      if (!value) fail(`Een kerkgenootschap hoort in --value; kies uit: ${DENOM_LIST}.`);
      value = denomination(value, yearIn(opts.date));
      if (value !== String(opts.value).toLowerCase().trim()) opts.note = [opts.note, `In de bron: “${opts.value}”.`].filter(Boolean).join(' ');
    }
    const item = { type: opts.type, value, date: opts.date, place: opts.place, address: opts.address, ...graded(), note: opts.note };
    const target = dataFile(doc);
    write(target, appendToList(fs.readFileSync(target, 'utf8'), isFam ? 'events' : 'facts', item, { before: isFam ? ['children', 'notes'] : ['notes'] }));
    verify();
    console.log(`${opts.type} toegevoegd aan ${id}.`);
  },

  family() {
    const partners = list(opts.partners);
    if (partners.length < 1 || partners.length > 2) fail('--partners: een of twee personen.');
    partners.forEach(person);
    const key = [...partners].sort().join('|');
    const existing = Object.values(D.families).find((f) => [...(f.partners || [])].sort().join('|') === key);
    if (existing) fail(`Dit gezin bestaat al: ${existing.id}.`);
    const short = (pid) => pid.replace(/-(x?\d{4}|z-.*|v-.*|x-.*)$/, '');
    const id = opts.id || `fam-${partners.map(short).join('-')}`;
    if (!/^fam-[a-z0-9-]+$/.test(id)) fail('--id moet beginnen met fam- en alleen kleine letters, cijfers en streepjes bevatten.');
    if (D.families[id]) fail(`Gezin ${id} bestaat al; geef een ander --id.`);
    const file = path.join(DATA, 'families', `${id}.yaml`);
    const doc = { id, partners, union: partners.length === 2 ? { ...graded(), note: opts.note } : undefined, notes: partners.length === 1 ? opts.note : undefined };
    write(file, `${schemaHeader(file, 'family')}${emit(doc)}\n`, { created: true });
    verify();
    console.log(`${id} aangemaakt: ${rel(file)}`);
    console.log(`id: ${id}`);
  },

  child() {
    const [famId, pid] = rest;
    const fam = family(famId);
    person(pid);
    if ((fam.partners || []).includes(pid)) fail(`${pid} is partner in ${famId}, niet een kind.`);
    if ((fam.children || []).some((c) => c.person === pid)) fail(`${pid} staat al als kind in ${famId}.`);
    const other = Object.values(D.families).find((f) => (f.children || []).some((c) => c.person === pid));
    const target = dataFile(fam);
    write(target, appendToList(fs.readFileSync(target, 'utf8'), 'children', { person: pid, ...graded(), note: opts.note }, { before: ['notes'] }));
    verify();
    console.log(`${pid} toegevoegd als kind van ${famId}.`);
    if (other) console.log(`Let op: ${pid} is ook kind in ${other.id}.`);
  },

  partner() {
    const [famId, pid] = rest;
    if (!famId || !pid) fail('Gebruik: kwartiertje add partner <fam-id> <persoon> --grade A|I|S|F|H --sources B1 [--note "…"]');
    const fam = family(famId);
    person(pid);
    const partners = fam.partners || [];
    if (partners.includes(pid)) fail(`${pid} is al partner in ${famId}.`);
    if (partners.length !== 1) fail(`${famId} heeft al twee partners.`);
    if ((fam.children || []).some((c) => c.person === pid)) fail(`${pid} is kind in ${famId}.`);
    const key = [...partners, pid].sort().join('|');
    const twin = Object.values(D.families).find((f) => [...(f.partners || [])].sort().join('|') === key);
    if (twin) fail(`Dit paar heeft al een gezin: ${twin.id}. Zet de kinderen daar, of haal een van beide gezinnen weg.`);
    const union = { ...graded(), note: opts.note };
    const target = dataFile(fam);
    let text = setFlowList(fs.readFileSync(target, 'utf8'), ['partners'], [...partners, pid]);
    if (!fam.union) {
      text = setBlockMap(text, 'union', { grade: union.grade, note: union.note }, ['events', 'children', 'searched', 'notes']);
      text = setValue(text, ['union', 'sources'], union.sources);
    }
    write(target, text);
    verify();
    console.log(`${pid} toegevoegd als partner in ${famId}${fam.union ? '' : ` (union ${union.grade}, ${union.sources.join(', ')})`}.`);
  },

  cite() {
    const id = rest[0];
    const isFam = id?.startsWith('fam-');
    const doc = isFam ? family(id) : person(id);
    const add = sourcesOf(opts.sources);
    const { at: base, item } = selectItem(doc, id);
    const at = [...base, 'sources'];
    if (!item) fail(`Niets gevonden om de bron aan toe te voegen in ${id}.`);
    const merged = [...new Set([...(item.sources || []), ...add])];
    if (merged.length === (item.sources || []).length) fail(`${add.join(', ')} staat er al bij.`);
    const target = dataFile(doc);
    const text = fs.readFileSync(target, 'utf8');
    write(target, item.sources ? setFlowList(text, at, merged) : fail('Dit feit heeft nog geen sources-lijst; voeg die met de hand toe.'));
    verify();
    console.log(`${at.join('.')} in ${id}: ${merged.join(', ')}`);
  },

  searched() {
    const id = rest[0];
    const isFam = id?.startsWith('fam-');
    const doc = isFam ? family(id) : person(id ?? fail('Geef een persoon of gezin (fam-…).'));
    need('for', 'where', 'depth');
    if (!SEARCH_DEPTH.includes(opts.depth)) fail('--depth: index (alleen een index of zoekmachine) of register (het register zelf doorgelezen).');
    if (!SEARCH_FOR.includes(opts.for)) fail(`--for moet een van ${SEARCH_FOR.join(', ')} zijn.`);
    if (opts.years !== undefined && !/^\d{4}(-\d{4})?$/.test(String(opts.years))) fail('--years: 1740 of 1740-1770.');
    for (const b of String(opts.where).match(/\bB\d+\b/g) || []) if (!D.sources[b]) fail(`Bron ${b} bestaat niet.`);
    const book = (String(opts.where).match(/\bB\d+\b/g) || []).map((b) => D.sources[b]).find((s) => s.denomination);
    const denom = opts.denomination ? denomination(opts.denomination, yearIn(opts.years)) : book?.denomination;
    const item = { for: opts.for, where: opts.where, denomination: denom, years: opts.years === undefined ? undefined : String(opts.years), via: opts.via, depth: opts.depth, date: new Date().toISOString().slice(0, 10), note: opts.note };
    const target = dataFile(doc);
    write(target, appendToList(fs.readFileSync(target, 'utf8'), 'searched', item, { before: ['notes'] }));
    verify();
    console.log(`Zoektocht vastgelegd bij ${id}: ${opts.for} in ${opts.where}${opts.years ? `, ${opts.years}` : ''}, niets gevonden (${opts.depth === 'register' ? 'register doorgelezen' : 'alleen index'}).`);
  },

  task() {
    need('text');
    const people = list(opts.people);
    people.forEach(person);
    const sources = sourcesOf(opts.sources, { required: false });
    const file = path.join(DATA, 'research', 'todo.yaml');
    const max = Math.max(0, ...D.research.map((r) => Number((String(r.id || '').match(/^R(\d+)$/) || [])[1] || 0)));
    const id = `R${String(max + 1).padStart(2, '0')}`;
    const priority = Number(opts.priority || 2);
    if (![1, 2, 3].includes(priority)) fail('--priority moet 1, 2 of 3 zijn.');
    const raw = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    const text = raw.replace(/^\s*\[\]\s*$/m, '');
    if (opts.needs !== undefined && !TASK_NEEDS.includes(opts.needs)) fail(`--needs moet een van ${TASK_NEEDS.join(', ')} zijn.`);
    const item = { id, priority, status: 'open', needs: opts.needs, text: opts.text, people: people.length ? people : undefined, sources: sources.length ? sources : undefined };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    write(file, `${text.replace(/\n*$/, text ? '\n' : '')}${emitItem(item, 0)}\n`, { created: !raw });
    verify();
    console.log(`${id} toegevoegd aan ${rel(file)}.`);
    console.log(`id: ${id}`);
  },
  lead() {
    const id = rest[0] ?? fail('Gebruik: kwartiertje add lead <persoon|fam-id> --record <url of index-id> --says "<wat de index zegt>"');
    need('record');
    need('says');
    const people = id.startsWith('fam-') ? family(id).partners : [person(id).id];
    const file = path.join(DATA, 'research', 'todo.yaml');
    const max = Math.max(0, ...D.research.map((r) => Number((String(r.id || '').match(/^R(\d+)$/) || [])[1] || 0)));
    const rid = `R${String(max + 1).padStart(2, '0')}`;
    const priority = Number(opts.priority || 1);
    if (![1, 2, 3].includes(priority)) fail('--priority moet 1, 2 of 3 zijn.');
    const dup = D.research.find((r) => r.lead && r.status !== 'done' && r.record === String(opts.record));
    if (dup) {
      console.log(`Stond er al: ${dup.id}.`);
      console.log(`id: ${dup.id}`);
      return;
    }
    const raw = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    const text = raw.replace(/^\s*\[\]\s*$/m, '');
    const item = { id: rid, priority, status: 'open', lead: true, text: `Indexvondst voor ${id}, nog geen bron: ${opts.says}`, record: String(opts.record), people };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    write(file, `${text.replace(/\n*$/, text ? '\n' : '')}${emitItem(item, 0)}\n`, { created: !raw });
    verify();
    console.log(`${rid}: indexvondst vastgelegd bij ${id} (telt niet mee voor het budget).`);
    console.log(`id: ${rid}`);
  },
  portrait() {
    const id = rest[0];
    const p = person(id ?? fail('Gebruik: kwartiertje add portrait <persoon> --source Bxx --file <bestand> [--position "50% 40%"]'));
    need('source', 'file');
    const [sid] = sourcesOf(opts.source);
    const src = D.sources[sid];
    const bare = String(opts.file).replace(/^scans\//, '');
    const file = (src.files || []).find((f) => f === bare || f.endsWith(`/${bare}`));
    if (!file) fail(`${opts.file} hoort niet bij ${sid}. Zet de foto eerst bij de bron (kwartiertje capture ${sid} --file …). Bestanden: ${(src.files || []).join(', ') || 'geen'}`);
    if (opts.position !== undefined && !/^\d{1,3}% \d{1,3}%$/.test(String(opts.position))) fail('--position: "x% y%", het punt in de foto dat in beeld moet blijven, bijvoorbeeld "50% 40%".');
    const target = dataFile(p);
    write(target, setBlockMap(fs.readFileSync(target, 'utf8'), 'portrait', { source: sid, file, position: opts.position }, ['bio', 'facts', 'searched', 'notes']));
    verify();
    console.log(`Portret van ${id}: ${file}${opts.position ? ` (${opts.position})` : ''}.`);
  },

  branch() {
    const [key, label] = rest;
    if (!key || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(key)) fail('Gebruik: kwartiertje add branch <sleutel> "<Naam>" (sleutel in kleine letters met streepjes, bijvoorbeeld van-ess).');
    if (!label) fail('Geef ook de naam zoals die in de viewer staat, bijvoorbeeld "Van Ess".');
    if (D.config.branches?.[key]) fail(`Tak ${key} bestaat al: ${D.config.branches[key]}.`);
    const target = path.join(DATA, 'config.yaml');
    write(target, addMapEntry(fs.readFileSync(target, 'utf8'), 'branches', key, label));
    verify();
    console.log(`Tak ${key} (${label}) toegevoegd aan data/config.yaml.`);
  },

  set() {
    const [id, field, ...valueParts] = rest;
    const value = opts.text ?? valueParts.join(' ');
    if (!id || !field || !value) fail(`Gebruik: kwartiertje set <id> <veld> <waarde> [--type t [--date d] | --union | --child p]\n\n${USAGE}`);
    const PERSON = ['name', 'aka', 'branch', 'line', 'living', 'sex', 'highlight'];
    const SOURCE = ['read', 'status', 'title', 'kind', 'denomination', 'date', 'place', 'archive', 'reference', 'url'];
    const ITEM = ['value', 'grade', 'date', 'place', 'note'];
    const group = /^B\d+$/i.test(id) ? 'source' : id.startsWith('fam-') ? 'family' : 'person';
    if (TEXT_FIELDS[group].includes(field)) {
      const owner = group === 'source' ? D.sources[id.toUpperCase()] ?? fail(`Bron ${id} bestaat niet.`) : group === 'family' ? family(id) : person(id);
      const keepOld = writeText(owner, field, value);
      verify();
      console.log(`${field} van ${owner.id} ${opts.append ? 'aangevuld' : 'geschreven'}${keepOld()}.`);
      return;
    }
    let doc;
    let at;
    let v = value;
    if (/^B\d+$/i.test(id)) {
      doc = D.sources[id.toUpperCase()];
      if (!doc) fail(`Bron ${id} bestaat niet.`);
      if (!SOURCE.includes(field)) fail(`Bij een bron kan: ${SOURCE.join(', ')}. Lange tekst: ${TEXT_FIELDS.source.join(', ')} met --stdin.`);
      if (field === 'read' && !['A', 'I', 'S', 'F'].includes(v)) fail('read moet A, I, S of F zijn.');
      if (field === 'kind' && !schemaEnum('source', 'kind').includes(v)) fail(`kind moet een van ${schemaEnum('source', 'kind').join(', ')} zijn.`);
      if (field === 'denomination') v = denomination(v, yearIn(doc.date));
      at = [field];
    } else {
      const isFam = id.startsWith('fam-');
      doc = isFam ? family(id) : person(id);
      const selecting = opts.type !== undefined || opts.union || opts.child;
      if (ITEM.includes(field) && (selecting || isFam)) {
        const sel = selectItem(doc, id);
        if (!sel.item) fail(`Niets gevonden in ${id}.`);
        if (field === 'grade') grade(v);
        if (field === 'value' && FEAT.has('religion') && sel.item.type === 'religion') v = denomination(v, yearIn(sel.item.date));
        at = [...sel.at, field];
      } else if (!isFam && PERSON.includes(field)) {
        if (field === 'branch' && !D.config.branches?.[v]) fail(`Tak ${v} staat niet in data/config.yaml. Voeg hem toe met: kwartiertje add branch ${v} "<Naam>"`);
        if (field === 'sex' && !['M', 'F'].includes(v)) fail('sex moet M of F zijn.');
        if (field === 'line' && !['direct', 'hypothesis'].includes(v)) fail('line moet direct of hypothesis zijn.');
        if (field === 'living') {
          if (!['true', 'false'].includes(v)) fail('living moet true of false zijn.');
          v = v === 'true';
        }
        if (field === 'aka') v = value.split(/,(?![^()]*\))/).map((s) => s.trim()).filter(Boolean);
        at = [field];
      } else {
        fail(`Bij een persoon kan: ${PERSON.join(', ')}; bij een feit (met --type, --union of --child): ${ITEM.join(', ')}. Lange tekst: ${TEXT_FIELDS[group].join(', ')} met --stdin.`);
      }
    }
    const target = dataFile(doc);
    let next;
    try {
      next = setValue(fs.readFileSync(target, 'utf8'), at, v);
    } catch (e) {
      fail(e.message);
    }
    write(target, next);
    verify();
    console.log(`${at.join('.')} in ${doc.id}: ${Array.isArray(v) ? v.join(', ') : v}`);
  },

  'task-edit'() {
    const [action, rid, result] = rest;
    if (action === 'leads') {
      const leads = D.research.filter((r) => r.lead && r.status !== 'done');
      if (!leads.length) return console.log('Geen open indexvondsten.');
      for (const r of leads) console.log(`${r.id}  ${(r.people || []).join(', ')}\n     ${r.text}\n     ${r.record}`);
      return;
    }
    const usage = 'Gebruik: kwartiertje task leads   open indexvondsten die nog een bron moeten worden\n       kwartiertje task done <Rxx> "<wat eruit kwam>"\n       kwartiertje task needs <Rxx> visit|request|paid|online   studiezaal, opvragen, betaald, of weer online\n       kwartiertje task drop <Rxx> --into <Ryy>   dubbele taak opgaan in een andere (personen en bronnen gaan mee)\n       kwartiertje task drop <Rxx> --reason "…"   taak schrappen';
    if (!['done', 'drop', 'needs'].includes(action) || !rid) fail(usage);
    const file = path.join(DATA, 'research', 'todo.yaml');
    const raw = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    const lines = raw.split('\n');
    const block = (id) => {
      const start = lines.findIndex((l) => l === `- id: ${id}`);
      if (start < 0) return null;
      let end = lines.findIndex((l, i) => i > start && /^- /.test(l));
      if (end < 0) end = lines.length;
      while (end > start + 1 && lines[end - 1].trim() === '') end--;
      return { start, end, item: yaml.load(lines.slice(start, end).join('\n'), { schema: yaml.CORE_SCHEMA })[0] };
    };
    const task = block(rid.toUpperCase());
    if (!task) fail(`Taak ${rid} staat niet in ${rel(file)}.`);
    const id = task.item.id;
    if (action === 'needs') {
      const value = result;
      if (![...TASK_NEEDS, 'online'].includes(value)) fail(`Gebruik: kwartiertje task needs ${id} ${[...TASK_NEEDS, 'online'].join('|')}`);
      const { needs, ...rest } = task.item;
      const next = value === 'online' ? rest : { id: rest.id, priority: rest.priority, status: rest.status, needs: value, ...rest };
      lines.splice(task.start, task.end - task.start, emitItem(next, 0));
      write(file, lines.join('\n'));
      verify();
      console.log(value === 'online' ? `${id} kan weer online.` : `${id} vraagt: ${value}.`);
      return;
    }
    if (action === 'done') {
      if (!result) fail(`Zeg wat eruit kwam: kwartiertje task done ${id} "<resultaat>"`);
      if (task.item.status === 'done') fail(`${id} is al afgerond.`);
      lines.splice(task.start, task.end - task.start, emitItem({ ...task.item, status: 'done', result }, 0));
      write(file, lines.join('\n'));
      verify();
      console.log(`${id} afgerond.`);
      return;
    }
    if (!opts.into && !opts.reason) fail(usage);
    let reason = opts.reason;
    if (opts.into) {
      const keep = block(opts.into.toUpperCase());
      if (!keep) fail(`Taak ${opts.into} staat niet in ${rel(file)}.`);
      if (keep.item.id === id) fail('Een taak kan niet in zichzelf opgaan.');
      const merge = (k) => [...new Set([...(keep.item[k] || []), ...(task.item[k] || [])])];
      const kept = { ...keep.item, priority: Math.min(keep.item.priority ?? 9, task.item.priority ?? 9), people: merge('people'), sources: merge('sources') };
      lines.splice(keep.start, keep.end - keep.start, emitItem(kept, 0));
      reason ||= `dubbel van ${keep.item.id}`;
    }
    const again = block(id);
    lines.splice(again.start, again.end - again.start);
    write(file, lines.join('\n').replace(/\n{3,}/g, '\n\n'));
    verify();
    const log = path.join(PROJECT, 'archive', 'removed', 'tasks.yaml');
    fs.mkdirSync(path.dirname(log), { recursive: true });
    fs.appendFileSync(log, `${emitItem({ ...task.item, removed: stamp(), reason }, 0)}\n`);
    console.log(`${id} geschrapt (${reason}); de oude tekst staat in archive/removed/tasks.yaml.`);
  },

  remove() {
    if (rest[0] === 'fact') return removeFact(rest[1]);
    const [id] = rest;
    const doc = D.people[id] || D.families[id];
    if (!doc) fail(`Gebruik: kwartiertje remove <persoon|fam-id> --reason "…"${id ? `\n${id} is geen persoon of gezin.` : ''}`);
    need('reason');
    const own = dataFile(doc);
    const word = new RegExp(`(^|[^\\w-])${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\w-])`, 'm');
    const files = fs.readdirSync(DATA, { recursive: true }).map((f) => path.join(DATA, f)).filter((f) => /\.(ya?ml|md|tsv)$/.test(f) && fs.statSync(f).isFile());
    const hits = files.filter((f) => f !== own && word.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(PROJECT, f));
    const history = hits.filter((f) => /^data\/(reviews\/|scans\.tsv$)/.test(f));
    const blocking = hits.filter((f) => !history.includes(f));
    if (blocking.length) fail(`${id} wordt nog genoemd in:\n${blocking.map((f) => `  ${f}`).join('\n')}\nZet die eerst om naar de juiste persoon of het juiste gezin, en haal dan ${id} weg.`);
    const errors = () => load().problems.filter((p) => p.level === 'error');
    const before = errors().length;
    const rel = path.relative(PROJECT, own);
    const dest = path.join(PROJECT, 'archive', 'removed', rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.renameSync(own, dest);
    const after = errors();
    if (after.length > before) {
      fs.renameSync(dest, own);
      fail(`Weghalen geeft nieuwe fouten; niets veranderd.\n${after.map((p) => `error   ${p.where}: ${p.message}`).join('\n')}`);
    }
    const log = path.join(PROJECT, 'archive', 'removed', 'records.tsv');
    if (!fs.existsSync(log)) fs.writeFileSync(log, 'file\tid\tremoved\treason\n');
    fs.appendFileSync(log, `${[rel, id, stamp(), opts.reason].map((c) => String(c).replace(/[\t\n]/g, ' ')).join('\t')}\n`);
    if (history.length) console.log(`Nog genoemd in controlevragen of scans.tsv (geschiedenis, blijft staan): ${history.join(', ')}`);
    console.log(`${id} weggehaald; het bestand staat nu in archive/removed/${rel}.`);
  },

  rename() {
    const [id, next] = rest;
    const doc = D.people[id] || D.families[id];
    if (!doc || !next) fail(`Gebruik: kwartiertje rename <persoon|fam-id> <nieuw-id> [--reason "…"]${id && !doc ? `\n${id} is geen persoon of gezin.` : ''}`);
    if (!/^[a-z0-9]+(-[a-z0-9]+)+$/.test(next)) fail('Geef een id als jan-de-vries-1881 (kleine letters, streepjes).');
    if (D.families[id] && !next.startsWith('fam-')) fail('Een gezin-id begint met fam-.');
    if (D.people[id] && next.startsWith('fam-')) fail('Een persoon-id begint niet met fam-.');
    if (D.people[next] || D.families[next]) fail(`${next} bestaat al.`);
    const own = dataFile(doc);
    const dest = path.join(path.dirname(own), `${next}${path.extname(own)}`);
    if (fs.existsSync(dest)) fail(`${rel(dest)} bestaat al.`);
    const word = new RegExp(`(^|[^\\w-])${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[^\\w-])`, 'gm');
    const files = fs.readdirSync(DATA, { recursive: true }).map((f) => path.join(DATA, f)).filter((f) => /\.(ya?ml|md|tsv)$/.test(f) && fs.statSync(f).isFile());
    const history = (f) => /^data\/(reviews\/|scans\.tsv$)/.test(rel(f));
    const errors = () => load().problems.filter((p) => p.level === 'error').length;
    const before = errors();
    const changed = [];
    const kept = [];
    for (const f of files) {
      const text = fs.readFileSync(f, 'utf8');
      if (!new RegExp(word.source, 'm').test(text)) continue;
      if (history(f)) { kept.push(rel(f)); continue; }
      const out = text.replace(word, (_, pre) => `${pre}${next}`);
      if (f === own) {
        write(dest, out, { created: true });
        touched.push({ file: own, before: text });
        fs.rmSync(own);
      } else {
        write(f, out);
        changed.push(rel(f));
      }
    }
    if (errors() > before) {
      for (const t of touched.reverse()) {
        if (t.before === null) fs.rmSync(t.file, { force: true });
        else fs.writeFileSync(t.file, t.before);
      }
      fail('Hernoemen geeft nieuwe fouten; niets veranderd. Draai kwartiertje check voor de details.');
    }
    const log = path.join(PROJECT, 'archive', 'renamed.tsv');
    fs.mkdirSync(path.dirname(log), { recursive: true });
    if (!fs.existsSync(log)) fs.writeFileSync(log, 'old\tnew\trenamed\treason\n');
    fs.appendFileSync(log, `${[id, next, stamp(), opts.reason ?? ''].map((c) => String(c).replace(/[\t\n]/g, ' ')).join('\t')}\n`);
    console.log(`${id} heet nu ${next} (${rel(dest)}).`);
    if (changed.length) console.log(`Verwijzingen aangepast in: ${changed.join(', ')}`);
    if (kept.length) console.log(`Oude id blijft staan in (geschiedenis): ${kept.join(', ')}`);
  },

  'remove-file'() {
    const [sid, name] = rest;
    const src = D.sources[(sid || '').toUpperCase()];
    if (!src || !name) fail('Gebruik: kwartiertje remove-file <Bxx> <bestand> --reason "…"');
    need('reason');
    const bare = name.replace(/^scans\//, '');
    const file = (src.files || []).find((f) => f === bare || f.endsWith(`/${bare}`));
    if (!file) fail(`${name} hoort niet bij ${src.id}. Bestanden: ${(src.files || []).join(', ') || 'geen'}`);
    const target = dataFile(src);
    write(target, removeScalar(fs.readFileSync(target, 'utf8'), 'files', file));
    const manifestFile = path.join(DATA, 'scans.tsv');
    const row = readManifest().get(file);
    if (row) write(manifestFile, fs.readFileSync(manifestFile, 'utf8').split('\n').filter((l) => l.split('\t')[0] !== file).join('\n'));
    verify();
    const from = path.join(PROJECT, 'scans', file);
    const dest = path.join(PROJECT, 'archive', 'removed', file);
    const log = path.join(PROJECT, 'archive', 'removed', 'scans.tsv');
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    if (fs.existsSync(from)) fs.renameSync(from, dest);
    if (!fs.existsSync(log)) fs.writeFileSync(log, `${[...MANIFEST_COLUMNS, 'removed', 'reason'].join('\t')}\n`);
    const cells = [...MANIFEST_COLUMNS.map((c) => row?.[c] ?? (c === 'file' ? file : '')), stamp(), opts.reason];
    fs.appendFileSync(log, `${cells.map((c) => String(c).replace(/[\t\n]/g, ' ')).join('\t')}\n`);
    console.log(`${file} weggehaald bij ${src.id}; het bestand staat nu in archive/removed/${file}.`);
  },
};

if (!COMMANDS[what]) fail(`Onbekend: add ${what}\n\n${USAGE}`);
// Waiting for a download happens before the lock; the data is read inside it, so ids and positions are current.
if (what === 'source' && opts.from) {
  try {
    await readRecord();
  } catch (e) {
    console.error(e.message);
    process.exit(e instanceof Cooldown ? 3 : 1);
  }
}
if (['source', 'file'].includes(what)) SPECS = fileSpecs();
await withLock(async () => {
  D = load();
  FEAT = featuresOf(D.config);
  await COMMANDS[what]();
});
if (RECORD && created && !opts['no-scan'] && !SPECS.length) recordScans(created);
