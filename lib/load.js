import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { birthYear, normalizeName, possiblyLiving, POSSIBLY_LIVING_YEARS, byGradeThenPrecision } from './describe.js';
import { placeIndex, placeKey, nearDuplicatePlaces } from './places.js';
import { readManifest } from './manifest.js';
import { REVIEW_KINDS, REVIEW_STATUS, VERDICTS, CONFIRMING } from './reviews.js';

import { PROJECT, DATA, SCANS } from './paths.js';
import { FEATURES, featuresOf } from '../viewer/features.js';
import { DENOM, DENOMS, normalizeDenom } from '../viewer/denominations.js';

export { PROJECT, DATA, SCANS };

export const GRADES = {
  A: 'Origineel gelezen',
  I: 'Archiefindex',
  S: 'Secundaire bron',
  F: 'Familiekennis',
  H: 'Hypothese',
};

export const FACT_TYPES = [
  'birth', 'baptism', 'death', 'burial', 'occupation', 'residence',
  'religion', 'signature', 'property', 'membership', 'migration', 'name', 'other',
];

export const BIO_THRESHOLD = 6;
export const SEARCH_FOR = ['baptism', 'marriage', 'burial', 'children', 'membership', 'other'];
export const SEARCH_DEPTH = ['index', 'register'];
export const TASK_NEEDS = ['visit', 'request', 'paid'];
export const FAMILY_EVENTS = ['marriage', 'banns', 'marriage-contract', 'divorce', 'other'];

function readYaml(file, problems) {
  try {
    return yaml.load(fs.readFileSync(file, 'utf8'), { schema: yaml.CORE_SCHEMA });
  } catch (e) {
    problems.push({ level: 'error', where: rel(file), message: `YAML kan niet gelezen worden: ${e.reason || e.message}` });
    return null;
  }
}

function rel(file) {
  return path.relative(cx.PROJECT, file);
}

function readDir(dir, problems) {
  const full = path.join(cx.DATA, dir);
  if (!fs.existsSync(full)) return [];
  return fs.readdirSync(full)
    .filter((f) => f.endsWith('.yaml'))
    .sort()
    .map((f) => ({ file: path.join(full, f), doc: readYaml(path.join(full, f), problems) }))
    .filter((x) => x.doc);
}

function listFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(p));
    else out.push(p);
  }
  return out;
}

export function yearOf(date) {
  if (date == null) return null;
  const m = String(date).match(/\d{4}/);
  return m ? Number(m[0]) : null;
}

export function sortKey(date) {
  if (date == null) return '9999';
  const m = String(date).match(/(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/);
  if (!m) return '9999';
  return `${m[1]}-${m[2] || '00'}-${m[3] || '00'}`;
}

let cx = { PROJECT, DATA, SCANS };

// Loads the family folder this process runs in, or another one (compare reads two).
export function load(dir) {
  const prev = cx;
  if (dir) {
    const root = path.resolve(dir);
    cx = { PROJECT: root, DATA: path.join(root, 'data'), SCANS: path.join(root, 'scans') };
  }
  try {
    return loadHere();
  } finally {
    cx = prev;
  }
}

function loadHere() {
  const problems = [];
  const people = {};
  const families = {};
  const sources = {};

  const collect = (kind, target) => {
    for (const { file, doc } of readDir(kind, problems)) {
      const where = rel(file);
      const expected = path.basename(file, '.yaml');
      if (!doc.id) {
        problems.push({ level: 'error', where, message: 'Geen id.' });
        continue;
      }
      if (doc.id !== expected) {
        problems.push({ level: 'error', where, message: `id "${doc.id}" komt niet overeen met bestandsnaam "${expected}".` });
      }
      if (target[doc.id]) {
        problems.push({ level: 'error', where, message: `Dubbel id "${doc.id}".` });
        continue;
      }
      doc._file = where;
      target[doc.id] = doc;
    }
  };

  collect('people', people);
  collect('families', families);
  collect('sources', sources);

  const researchFile = path.join(cx.DATA, 'research', 'todo.yaml');
  const research = fs.existsSync(researchFile) ? readYaml(researchFile, problems) || [] : [];

  const unsortedFile = path.join(cx.DATA, 'unsorted.yaml');
  const unsorted = fs.existsSync(unsortedFile) ? readYaml(unsortedFile, problems) || [] : [];

  const placesFile = path.join(cx.DATA, 'places.yaml');
  const places = fs.existsSync(placesFile) ? readYaml(placesFile, problems) || {} : {};
  const addressesFile = path.join(cx.DATA, 'addresses.yaml');
  const addresses = fs.existsSync(addressesFile) ? readYaml(addressesFile, problems) || {} : {};

  const configFile = path.join(cx.DATA, 'config.yaml');
  const config = fs.existsSync(configFile) ? readYaml(configFile, problems) || {} : {};

  const features = featuresOf(config);
  if (config.features !== undefined && !Array.isArray(config.features)) problems.push({ level: 'error', where: 'data/config.yaml', message: `features moet een lijst zijn, bijvoorbeeld [${Object.keys(FEATURES).join(', ')}].` });
  for (const f of Array.isArray(config.features) ? config.features : []) if (!FEATURES[f]) problems.push({ level: 'error', where: 'data/config.yaml', message: `Onbekende feature "${f}". Kies uit: ${Object.keys(FEATURES).join(', ')}.` });

  const notesDir = path.join(cx.DATA, 'notes');
  const notes = {};
  if (fs.existsSync(notesDir)) {
    for (const f of fs.readdirSync(notesDir).filter((f) => f.endsWith('.md')).sort()) {
      const text = fs.readFileSync(path.join(notesDir, f), 'utf8');
      const title = (text.match(/^#\s+(.+)$/m) || [])[1] || f;
      notes[path.basename(f, '.md')] = { id: path.basename(f, '.md'), title, text };
    }
  }

  const citedSources = new Set();
  const checkGraded = (item, where, what) => {
    if (!item.grade) problems.push({ level: 'error', where, message: `${what}: geen grade.` });
    else if (!GRADES[item.grade]) problems.push({ level: 'error', where, message: `${what}: onbekende grade "${item.grade}".` });
    const refs = item.sources || [];
    if (!Array.isArray(refs)) {
      problems.push({ level: 'error', where, message: `${what}: sources moet een lijst zijn.` });
      return;
    }
    if (refs.length === 0 && item.grade !== 'H') {
      problems.push({ level: 'warning', where, message: `${what}: geen bron opgegeven.` });
    }
    for (const s of refs) {
      if (!sources[s]) problems.push({ level: 'error', where, message: `${what}: bron "${s}" bestaat niet.` });
      else citedSources.add(s);
    }
  };

  for (const p of Object.values(people)) {
    if (!p.name) problems.push({ level: 'error', where: p._file, message: 'Geen name.' });
    p.facts = p.facts || [];
    p.facts.forEach((f, i) => {
      const fy = yearOf(f.date);
      if (fy) Object.defineProperty(f, '_primary', { value: (f.sources || []).some((id) => Math.abs((yearOf(sources[id]?.date) ?? -99) - fy) <= 1), enumerable: true, writable: true });
      const what = `feit ${i + 1} (${f.type || '?'})`;
      if (!FACT_TYPES.includes(f.type)) problems.push({ level: 'warning', where: p._file, message: `${what}: onbekend type.` });
      if (features.has('religion') && f.type === 'religion') {
        if (!f.value) problems.push({ level: 'warning', where: p._file, message: `${what}: geen value. Zet het kerkgenootschap: kwartiertje set ${p.id} value <kerk> --type religion; kies uit ${DENOMS.map((d) => d.id).join(', ')}.` });
        else if (!normalizeDenom(f.value, Number(String(f.date || '').match(/\d{4}/)?.[0]) || null)) problems.push({ level: 'warning', where: p._file, message: `${what}: "${f.value}" is geen bekend kerkgenootschap. Kies uit ${DENOMS.map((d) => d.id).join(', ')}.` });
      }
      if (features.has('occupations') && f.type === 'occupation' && !f.value) problems.push({ level: 'warning', where: p._file, message: `${what}: geen value. Zet het beroep zoals het in de bron staat: kwartiertje set ${p.id} value "<beroep>" --type occupation${f.date ? ` --date ${f.date}` : ''}.` });
      checkGraded(f, p._file, what);
    });
    const exactDeath = p.facts.filter((f) => f.type === 'death' && f.grade !== 'H' && /^\d{4}-\d{1,2}-\d{1,2}$/.test(String(f.date ?? ''))).sort(byGradeThenPrecision)[0];
    if (exactDeath) {
      const dy = yearOf(exactDeath.date);
      p.facts.forEach((f, i) => {
        if (['death', 'burial', 'other', 'name'].includes(f.type) || f.grade === 'H' || !(yearOf(f.date) > dy)) return;
        const what = `feit ${i + 1} (${f.type}, ${f.date})`;
        if (/vóór|voor/.test(String(f.date))) problems.push({ level: 'info', where: p._file, message: `${what}: overleden ${exactDeath.date}, dus de datum zegt minder dan het overlijden. Zet hem op vóór ${exactDeath.date} (of het jaar uit de bron), dan staat hij goed op de kaart.` });
        else problems.push({ level: 'warning', where: p._file, message: `${what}: valt na het overlijden op ${exactDeath.date}. Controleer of dit dezelfde persoon is, of de datum.` });
      });
    }
  }

  const asChild = {};
  const asPartner = {};
  for (const fam of Object.values(families)) {
    fam.partners = fam.partners || [];
    fam.children = fam.children || [];
    fam.events = fam.events || [];
    if (fam.partners.length === 0) problems.push({ level: 'error', where: fam._file, message: 'Geen partners.' });
    for (const pid of fam.partners) {
      if (!people[pid]) problems.push({ level: 'error', where: fam._file, message: `Partner "${pid}" bestaat niet.` });
      (asPartner[pid] = asPartner[pid] || []).push(fam.id);
    }
    if (fam.partners.length > 1) {
      if (!fam.union) problems.push({ level: 'warning', where: fam._file, message: 'Geen union (bewijs voor het paar).' });
      else checkGraded(fam.union, fam._file, 'union');
    }
    fam.events.forEach((e, i) => {
      const what = `gebeurtenis ${i + 1} (${e.type || '?'})`;
      if (!FAMILY_EVENTS.includes(e.type)) problems.push({ level: 'warning', where: fam._file, message: `${what}: onbekend type.` });
      checkGraded(e, fam._file, what);
    });
    fam.children.forEach((c, i) => {
      const what = `kind ${i + 1} (${c.person || '?'})`;
      if (!people[c.person]) problems.push({ level: 'error', where: fam._file, message: `${what}: persoon bestaat niet.` });
      (asChild[c.person] = asChild[c.person] || []).push(fam.id);
      checkGraded(c, fam._file, what);
    });
  }

  for (const p of Object.values(people)) {
    if (!asChild[p.id] && !asPartner[p.id]) {
      problems.push({ level: 'warning', where: p._file, message: 'Persoon zit in geen enkel gezin.' });
    }
    if (p.living === undefined && possiblyLiving(p)) {
      problems.push({
        level: 'warning', where: p._file,
        message: `Mogelijk levend: geboren ${birthYear(p)}, geen overlijden vastgelegd. Zet living: true of living: false. Tot dan blijft deze persoon buiten de export.`,
      });
    }
    const branches = config.branches || {};
    if (!p.branch) problems.push({ level: 'warning', where: p._file, message: `Geen branch. Kies uit: ${Object.keys(branches).join(', ')}.` });
    else if (!branches[p.branch]) problems.push({ level: 'error', where: p._file, message: `Onbekende branch "${p.branch}". Voeg die toe aan data/config.yaml of kies uit: ${Object.keys(branches).join(', ')}.` });
    for (const a of p.aka || []) {
      const s = String(a);
      if ((s.match(/\(/g) || []).length !== (s.match(/\)/g) || []).length) problems.push({ level: 'warning', where: p._file, message: `aka "${s}": haakjes kloppen niet; waarschijnlijk is een naam op een komma gesplitst. Zet hem opnieuw met kwartiertje set ${p.id} aka "…".` });
    }
    if (p.portrait) {
      const src = sources[p.portrait.source];
      if (!src) problems.push({ level: 'error', where: p._file, message: `portrait: bron "${p.portrait.source}" bestaat niet.` });
      else if (!(src.files || []).includes(p.portrait.file)) problems.push({ level: 'error', where: p._file, message: `portrait: ${p.portrait.file} staat niet in files: van ${src.id}.` });
      citedSources.add(p.portrait.source);
    }
    for (const other of p.distinct_from || []) {
      if (!people[other]) problems.push({ level: 'error', where: p._file, message: `distinct_from: persoon "${other}" bestaat niet.` });
    }
    checkSearched(p);
  }
  for (const fam of Object.values(families)) checkSearched(fam);
  function checkSearched(doc) {
    (doc.searched || []).forEach((s, i) => {
      const at = `searched ${i + 1}`;
      if (!SEARCH_FOR.includes(s.for)) problems.push({ level: 'error', where: doc._file, message: `${at}: for moet een van ${SEARCH_FOR.join(', ')} zijn.` });
      if (!s.where) problems.push({ level: 'error', where: doc._file, message: `${at}: where ontbreekt.` });
      if (!s.date) problems.push({ level: 'error', where: doc._file, message: `${at}: date ontbreekt.` });
      if (s.years && !/^\d{4}(-\d{4})?$/.test(String(s.years))) problems.push({ level: 'error', where: doc._file, message: `${at}: years moet 1740 of 1740-1770 zijn.` });
      for (const b of String(s.where || '').match(/\bB\d+\b/g) || []) if (!sources[b]) problems.push({ level: 'error', where: doc._file, message: `${at}: bron ${b} bestaat niet.` });
      if (s.depth && !SEARCH_DEPTH.includes(s.depth)) problems.push({ level: 'error', where: doc._file, message: `${at}: depth moet index of register zijn.` });
      if (s.denomination && !DENOM[s.denomination]) problems.push({ level: 'error', where: doc._file, message: `${at}: onbekende kerk "${s.denomination}".` });
    });
  }

  const byName = new Map();
  for (const p of Object.values(people)) {
    for (const n of new Set([p.name, ...(p.aka || [])].map(normalizeName))) {
      if (!byName.has(n)) byName.set(n, new Set());
      byName.get(n).add(p);
    }
  }
  const pairsSeen = new Set();
  for (const group of byName.values()) {
    const list = [...group];
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const [a, b] = [list[i], list[j]].sort((x, y) => x.id.localeCompare(y.id));
        const key = `${a.id}|${b.id}`;
        if (pairsSeen.has(key)) continue;
        pairsSeen.add(key);
        if ((a.distinct_from || []).includes(b.id) || (b.distinct_from || []).includes(a.id)) continue;
        const ya = birthYear(a);
        const yb = birthYear(b);
        if (ya != null && yb != null && Math.abs(ya - yb) <= 5) {
          problems.push({
            level: 'warning', where: a._file,
            message: `Mogelijk dubbel met ${b.id} (zelfde naam, geboren ${ya} en ${yb}). Voeg samen, of zet distinct_from: [${b.id}] als het verschillende personen zijn.`,
          });
        }
      }
    }
  }

  const referencedFiles = new Set();
  for (const s of Object.values(sources)) {
    if (!s.title) problems.push({ level: 'error', where: s._file, message: 'Geen title.' });
    if (s.read && !GRADES[s.read]) problems.push({ level: 'error', where: s._file, message: `Onbekende read "${s.read}".` });
    if (s.denomination && !DENOM[s.denomination]) problems.push({ level: 'error', where: s._file, message: `Onbekende denomination "${s.denomination}". Kies uit: ${DENOMS.map((d) => d.id).join(', ')}.` });
    if (features.has('religion') && s.kind === 'kerkregister' && !s.denomination) problems.push({ level: 'info', where: s._file, message: `Kerkboek zonder denomination: van welke kerk is dit boek? kwartiertje set ${s.id} denomination <kerk>.` });
    s.files = s.files || [];
    for (const f of s.files) {
      referencedFiles.add(f);
      if (!fs.existsSync(path.join(cx.SCANS, f))) problems.push({ level: 'error', where: s._file, message: `Bestand ontbreekt: scans/${f}` });
    }
  }

  const reviews = {};
  const reviewers = (config.reviewers || []).map(String);
  for (const { file, doc: r } of readDir('reviews', problems)) {
    const where = rel(file);
    const expected = path.basename(file, '.yaml');
    if (r.id !== expected) problems.push({ level: 'error', where, message: `id "${r.id}" komt niet overeen met bestandsnaam "${expected}".` });
    if (!/^V\d+$/.test(r.id || '')) { problems.push({ level: 'error', where, message: 'id moet de vorm V12 hebben.' }); continue; }
    r._file = where;
    reviews[r.id] = r;
    r.status = r.status || 'open';
    r.people = r.people || [];
    if (!REVIEW_KINDS[r.kind]) problems.push({ level: 'error', where, message: `kind moet een van ${Object.keys(REVIEW_KINDS).join(', ')} zijn.` });
    if (!REVIEW_STATUS[r.status]) problems.push({ level: 'error', where, message: `status moet een van ${Object.keys(REVIEW_STATUS).join(', ')} zijn.` });
    if (!r.question) problems.push({ level: 'error', where, message: 'Geen question.' });
    const src = sources[r.source];
    if (!src) problems.push({ level: 'error', where, message: `Bron "${r.source}" bestaat niet.` });
    else {
      (src._reviews = src._reviews || []).push(r.id);
      if (r.file && !src.files.includes(r.file)) problems.push({ level: 'error', where, message: `file ${r.file} staat niet in files: van ${src.id}.` });
      if (!r.file && src.files.length === 1) r.file = src.files[0];
    }
    if (r.region != null && !(Array.isArray(r.region) && r.region.length === 4 && r.region.every((n) => typeof n === 'number' && n >= 0 && n <= 1) && r.region[0] + r.region[2] <= 1.001 && r.region[1] + r.region[3] <= 1.001)) {
      problems.push({ level: 'error', where, message: 'region moet [x, y, breedte, hoogte] zijn, als fracties van 0 tot 1 binnen het beeld.' });
    }
    for (const pid of r.people) if (!people[pid]) problems.push({ level: 'error', where, message: `Persoon "${pid}" bestaat niet.` });
    const a = r.answer;
    if (r.status === 'answered' && !a) problems.push({ level: 'error', where, message: 'status answered zonder answer.' });
    if (a) {
      if (!VERDICTS[a.verdict]) problems.push({ level: 'error', where, message: `answer.verdict moet een van ${Object.keys(VERDICTS).join(', ')} zijn.` });
      if (!a.by) problems.push({ level: 'error', where, message: 'answer zonder by: wie heeft geantwoord?' });
      else if (reviewers.length && !reviewers.includes(String(a.by))) problems.push({ level: 'error', where, message: `answer.by "${a.by}" staat niet in reviewers in data/config.yaml.` });
      if (r.status === 'open') problems.push({ level: 'warning', where, message: 'Heeft een answer maar status open.' });
      for (const f of a.files || []) {
        referencedFiles.add(f);
        if (!fs.existsSync(path.join(cx.SCANS, f))) problems.push({ level: 'error', where, message: `Bestand ontbreekt: scans/${f}` });
        else if (r.status === 'closed' && src && !src.files.includes(f)) problems.push({ level: 'warning', where, message: `Afgerond, maar scans/${f} staat nog niet in files: van ${src.id}.` });
      }
    }
    if (r.status === 'answered') problems.push({ level: 'info', where, message: `Beantwoord door ${a?.by}; nog verwerken en afsluiten (kwartiertje reviews close ${r.id} "…").` });
    if (r.status === 'closed' && !r.resolution) problems.push({ level: 'warning', where, message: 'Afgerond zonder resolution: wat is er met het antwoord gedaan?' });
    if (src && a && CONFIRMING.has(a.verdict) && (a.verdict === 'yes' || r.status === 'closed')) {
      (src._checked = src._checked || []).push({ review: r.id, by: a.by, date: a.date, verdict: a.verdict, text: a.text || '' });
    }
  }

  research.forEach((r, i) => {
    const where = 'data/research/todo.yaml';
    for (const s of r.sources || []) if (!sources[s]) problems.push({ level: 'error', where, message: `Taak ${r.id || i + 1}: bron "${s}" bestaat niet.` });
    if (r.needs !== undefined && !TASK_NEEDS.includes(r.needs)) problems.push({ level: 'error', where, message: `Taak ${r.id || i + 1}: needs moet een van ${TASK_NEEDS.join(', ')} zijn.` });
    for (const pid of r.people || []) if (!people[pid]) problems.push({ level: 'error', where, message: `Taak ${r.id || i + 1}: persoon "${pid}" bestaat niet.` });
  });

  const textRefs = [
    ...Object.values(notes).map((n) => ({ where: `data/notes/${n.id}.md`, text: n.text })),
    ...Object.values(sources).map((s) => ({ where: s._file, text: s.notes || '' })),
    ...Object.values(people).map((p) => ({ where: p._file, text: p.notes || '' })),
    ...Object.values(people).map((p) => ({ where: p._file, text: p.bio || '' })),
    ...Object.values(people).map((p) => ({ where: p._file, text: p.highlight || '' })),
    ...Object.values(reviews).map((r) => ({ where: r._file, text: [r.question, r.reading, r.answer?.text, r.resolution].filter(Boolean).join('\n') })),
  ];
  for (const { where, text } of textRefs) {
    for (const m of text.matchAll(/\[\[([a-z0-9-]+)\]\]/g)) {
      if (!people[m[1]] && !families[m[1]]) problems.push({ level: 'warning', where, message: `Link [[${m[1]}]] verwijst naar niets.` });
    }
    for (const m of text.matchAll(/(?<![\w/#.-])B(\d{2,})\b/g)) {
      if (!sources[`B${m[1]}`]) problems.push({ level: 'warning', where, message: `Tekst noemt B${m[1]}, die bron bestaat niet.` });
    }
  }

  const manifest = readManifest(cx.DATA);
  if (manifest.size) {
    for (const f of referencedFiles) if (!manifest.has(f)) problems.push({ level: 'warning', where: 'data/scans.tsv', message: `Geen herkomstregel voor scans/${f}; draai kwartiertje provenance.` });
  }

  const unsortedHints = new Map(unsorted.map((u) => [u.file, u.hint]));
  const files = listFiles(cx.SCANS).map((f) => path.relative(cx.SCANS, f));
  const loose = [];
  const isBook = (id) => id && fs.existsSync(path.join(cx.DATA, 'books', `${id}.yaml`));
  for (const f of files) {
    if (referencedFiles.has(f)) continue;
    if (isBook(f.match(/^books\/([^/]+)\//)?.[1])) continue;
    if (f.startsWith('_unsorted/')) {
      loose.push({ file: f, hint: unsortedHints.get(f) || null });
    } else {
      const pendingUpload = f.match(/^B\d+\/(V\d+)-/);
      if (pendingUpload && reviews[pendingUpload[1]] && reviews[pendingUpload[1]].status !== 'closed') continue;
      problems.push({ level: 'warning', where: `scans/${f}`, message: 'Bestand hoort bij geen enkele bron.' });
      loose.push({ file: f, hint: null });
    }
  }

  const areasDir = path.join(cx.DATA, 'areas');
  const areas = {};
  if (fs.existsSync(areasDir)) {
    for (const f of fs.readdirSync(areasDir).filter((f) => f.endsWith('.geojson')).sort()) {
      const where = rel(path.join(areasDir, f));
      let fc;
      try {
        fc = JSON.parse(fs.readFileSync(path.join(areasDir, f), 'utf8'));
      } catch (e) {
        problems.push({ level: 'error', where, message: `GeoJSON kan niet gelezen worden: ${e.message}` });
        continue;
      }
      if (fc.type !== 'FeatureCollection' || !Array.isArray(fc.features)) {
        problems.push({ level: 'error', where, message: 'Geen GeoJSON FeatureCollection.' });
        continue;
      }
      fc.features.forEach((ft, i) => {
        const pr = ft.properties || {};
        const what = `Perceel ${pr.name || i + 1}`;
        if (!pr.name) problems.push({ level: 'error', where, message: `${what}: geen name.` });
        if (!['Polygon', 'MultiPolygon'].includes(ft.geometry?.type)) problems.push({ level: 'error', where, message: `${what}: geometrie moet Polygon of MultiPolygon zijn.` });
        if (pr.place && !places[pr.place]) problems.push({ level: 'warning', where, message: `${what}: plaats "${pr.place}" staat niet in places.yaml.` });
        checkGraded(pr, where, what);
      });
      (fc.properties?.history || []).forEach((h, i) => checkGraded(h, where, `Geschiedenis ${h.date || i + 1}`));
      areas[path.basename(f, '.geojson')] = { id: path.basename(f, '.geojson'), name: fc.name || f, title: fc.properties?.title || '', note: fc.properties?.note || '', history: fc.properties?.history || [], features: fc.features };
    }
  }

  const voyages = {};
  const VOYAGE_KINDS = ['marine', 'voc', 'koopvaardij', 'migratie', 'overig'];
  const placeOfVoyage = placeIndex(places);
  for (const { file, doc: v } of readDir('voyages', problems)) {
    const where = rel(file);
    const expected = path.basename(file, '.yaml');
    if (v.id !== expected) problems.push({ level: 'error', where, message: `id "${v.id}" komt niet overeen met bestandsnaam "${expected}".` });
    if (!v.title) problems.push({ level: 'error', where, message: 'Geen title.' });
    if (!VOYAGE_KINDS.includes(v.kind)) problems.push({ level: 'error', where, message: `kind moet een van ${VOYAGE_KINDS.join(', ')} zijn.` });
    v.people = v.people || [];
    if (!v.people.length) problems.push({ level: 'error', where, message: 'Geen people.' });
    for (const pid of v.people) if (!people[pid]) problems.push({ level: 'error', where, message: `Persoon "${pid}" bestaat niet.` });
    checkGraded(v, where, 'Reis');
    v.stops = v.stops || [];
    if (v.stops.filter((s) => !s.via).length < 2) problems.push({ level: 'error', where, message: 'Een reis heeft minstens twee stops (zonder via).' });
    v.stops.forEach((s, i) => {
      const what = `Stop ${s.place || s.name || i + 1}`;
      if (s.place) {
        const pl = placeOfVoyage(s.place);
        if (!pl) problems.push({ level: 'error', where, message: `${what}: plaats "${s.place}" staat niet in places.yaml.` });
        else Object.assign(s, { lat: pl.lat, lon: pl.lon, place: pl.name });
      } else if (typeof s.lat !== 'number' || typeof s.lon !== 'number' || !s.name) {
        problems.push({ level: 'error', where, message: `${what}: geef place, of name met lat en lon.` });
      }
      if (!s.via && s.grade) checkGraded(s, where, what);
      if (s.via && (s.grade || s.date)) problems.push({ level: 'warning', where, message: `${what}: via-punt met grade of date; maak er een gewone stop van.` });
    });
    v._file = where;
    voyages[v.id] = v;
  }

  for (const p of Object.values(people)) {
    const ev = new Set();
    const add = (x) => (x?.sources || []).forEach((s) => ev.add(s));
    p.facts.forEach(add);
    for (const fid of asPartner[p.id] || []) {
      add(families[fid].union);
      families[fid].events.forEach(add);
    }
    for (const fid of asChild[p.id] || []) families[fid].children.filter((c) => c.person === p.id).forEach(add);
    for (const v of Object.values(voyages)) if ((v.people || []).includes(p.id)) add(v);
    p._evidence = [...ev].sort();
    if (p.bio) {
      const named = new Set([...p.bio.matchAll(/(?<![\w/#.-])(B\d{2,})\b/g)].map((m) => m[1]));
      p._bioMissing = p._evidence.filter((s) => !named.has(s));
      if (p._bioMissing.length) {
        problems.push({ level: 'warning', where: p._file, message: `bio noemt ${p._bioMissing.join(', ')} niet; werk de bio bij met wat die bron toevoegt.` });
      }
    } else if (p._evidence.length >= BIO_THRESHOLD) {
      problems.push({ level: 'info', where: p._file, message: `${p._evidence.length} bronnen maar nog geen bio.` });
    }
  }

  for (const s of Object.values(sources)) {
    if (!citedSources.has(s.id)) problems.push({ level: 'info', where: s._file, message: 'Bron onderbouwt nog geen feit of relatie.' });
  }

  if (config.root && people[config.root]) {
    const parents = {};
    for (const fam of Object.values(families)) for (const c of fam.children || []) (parents[c.person] = parents[c.person] || []).push(...fam.partners);
    const ancestors = new Set();
    const stack = [config.root];
    while (stack.length) {
      const id = stack.pop();
      if (ancestors.has(id) || !people[id]) continue;
      ancestors.add(id);
      stack.push(...(parents[id] || []));
    }
    for (const p of Object.values(people)) {
      if (ancestors.has(p.id) && !p.line) problems.push({ level: 'warning', where: p._file, message: `Voorouder van ${config.root}, maar zonder line. Zet line: direct (of hypothesis als de schakel onbewezen is).` });
      if (p.line === 'direct' && !ancestors.has(p.id)) problems.push({ level: 'warning', where: p._file, message: `line: direct, maar geen voorouder van ${config.root} via de gezinnen.` });
    }
  }
  if (config.root && !people[config.root]) {
    problems.push({ level: 'error', where: 'data/config.yaml', message: `root "${config.root}" bestaat niet.` });
  }

  for (const p of Object.values(people)) p._possiblyLiving = possiblyLiving(p);

  const placeOf = placeIndex(places);
  const unplaced = new Set();
  Object.values(people).forEach((p) => p.facts.forEach((f) => f.place && !placeOf(f.place) && unplaced.add(f.place)));
  Object.values(families).forEach((f) => (f.events || []).forEach((e) => e.place && !placeOf(e.place) && unplaced.add(e.place)));
  for (const name of unplaced) problems.push({ level: 'info', where: 'data/places.yaml', message: `Plaats "${name}" heeft nog geen coördinaten; draai kwartiertje geocode.` });
  const usedPlaces = [];
  Object.values(people).forEach((p) => p.facts.forEach((f) => f.place && usedPlaces.push(f.place)));
  Object.values(families).forEach((f) => [f.union, ...(f.events || [])].forEach((e) => e?.place && usedPlaces.push(e.place)));
  Object.values(sources).forEach((s) => s.place && usedPlaces.push(s.place));
  const km = (p, q) => Math.hypot((p.lat - q.lat) * 111, (p.lon - q.lon) * 111 * Math.cos((p.lat * Math.PI) / 180));
  const samePlace = (a, b) => {
    if (placeKey(a) === placeKey(b)) return true;
    const [pa, pb] = [placeOf(a), placeOf(b)];
    if (!pa || !pb) return false;
    return pa.name === pb.name || (pa.lat != null && pb.lat != null && km(pa, pb) > 3);
  };
  for (const [a, b] of nearDuplicatePlaces(usedPlaces, samePlace)) {
    problems.push({ level: 'warning', where: 'data/places.yaml', message: `"${a}" en "${b}" lijken dezelfde plaats. Kies één schrijfwijze (kwartiertje set <id> place …) of zet de ene als aka bij de andere in places.yaml; liggen ze echt apart, controleer dan de coördinaten in places.yaml (meer dan 3 km uit elkaar telt als verschillend).` });
  }

  const books = {};
  for (const { file, doc: b } of readDir('books', problems)) {
    const where = rel(file);
    if (b.id !== path.basename(file, '.yaml')) problems.push({ level: 'error', where, message: `id "${b.id}" komt niet overeen met de bestandsnaam.` });
    if (!b.title) problems.push({ level: 'error', where, message: 'Geen title.' });
    for (const a of b.anchors || []) {
      if (!Number.isInteger(a.image) || !a.date) problems.push({ level: 'error', where, message: `ijkpunt ${JSON.stringify(a)}: image (getal) en date zijn verplicht.` });
    }
    for (const r of b.read || []) {
      if (!Number.isInteger(r.from) || !Number.isInteger(r.to) || r.from > r.to) problems.push({ level: 'error', where, message: `gelezen bereik ${r.from}–${r.to} klopt niet.` });
      for (const s of r.found || []) {
        if (!sources[s]) problems.push({ level: 'error', where, message: `gelezen ${r.from}–${r.to}: bron "${s}" bestaat niet.` });
        else citedSources.add(s);
      }
    }
    b._file = where;
    books[b.id] = b;
  }

  return { config, people, families, sources, reviews, research, notes, places, addresses, areas, voyages, books, unsorted: loose, problems, grades: GRADES, possiblyLivingYears: POSSIBLY_LIVING_YEARS };
}
