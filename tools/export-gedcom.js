import fs from 'node:fs';
import path from 'node:path';
import { load } from '../lib/load.js';
import { EXPORT } from '../lib/paths.js';

const args = process.argv.slice(2);
const includeLiving = args.includes('--include-living');
const outIdx = args.indexOf('--out');
const out = path.resolve(outIdx >= 0 ? args[outIdx + 1] : path.join(EXPORT, 'stamboom.ged'));

const { people, families, sources, problems } = load();
const errors = problems.filter((p) => p.level === 'error');
if (errors.length) {
  console.error(`${errors.length} fout(en) in de data; los die eerst op (kwartiertje check).`);
  process.exit(1);
}

const QUAY = { A: 3, I: 2, S: 1, F: 1, H: 0 };
const GRADE_NL = { A: 'origineel gelezen', I: 'archiefindex', S: 'secundair', F: 'familiekennis', H: 'hypothese' };
const FACT_TAG = { birth: 'BIRT', baptism: 'BAPM', death: 'DEAT', burial: 'BURI', occupation: 'OCCU', residence: 'RESI', religion: 'RELI' };
const EVENT_TAG = { marriage: 'MARR', banns: 'MARB', 'marriage-contract': 'MARC', divorce: 'DIV' };
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const PARTICLES = new Set(['van', 'de', 'der', 'den', 'ten', 'ter', 'in', "'t", 't', 'te']);

const kept = Object.values(people).filter((p) => includeLiving || !p._possiblyLiving);
const keptIds = new Set(kept.map((p) => p.id));
const indiRef = new Map(kept.map((p, i) => [p.id, `@I${i + 1}@`]));
const sourRef = new Map(Object.keys(sources).map((id) => [id, `@${id}@`]));

const lines = [];
const add = (level, tag, value) => {
  if (value == null || value === '') return lines.push(`${level} ${tag}`);
  const parts = String(value).split('\n');
  parts.forEach((part, i) => {
    const chunks = part.match(/.{1,200}/gsu) || [''];
    chunks.forEach((chunk, j) => {
      if (i === 0 && j === 0) lines.push(`${level} ${tag} ${chunk}`);
      else lines.push(`${level + 1} ${j === 0 ? 'CONT' : 'CONC'} ${chunk}`);
    });
  });
};

function gedDate(d) {
  if (d == null) return null;
  const s = String(d).trim();
  const one = (x) => {
    const m = x.match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/);
    if (!m) return null;
    return [m[3] ? Number(m[3]) : null, m[2] ? MONTHS[Number(m[2]) - 1] : null, m[1]].filter(Boolean).join(' ');
  };
  let m;
  if ((m = s.match(/^(?:ca\.|vermoedelijk)\s+(\d{4})[–-](\d{4})$/))) return `BET ${m[1]} AND ${m[2]}`;
  if ((m = s.match(/^(\d{4})[–/](\d{4})$/))) return `BET ${m[1]} AND ${m[2]}`;
  if ((m = s.match(/^(?:ca\.|vermoedelijk)\s+(.+)$/)) && one(m[1])) return `ABT ${one(m[1])}`;
  if ((m = s.match(/^vóór\s+(.+)$/)) && one(m[1])) return `BEF ${one(m[1])}`;
  if ((m = s.match(/^na\s+(.+)$/)) && one(m[1])) return `AFT ${one(m[1])}`;
  return one(s) || `(${s})`;
}

function splitName(name) {
  const clean = name.replace(/\s*\(([^)]+)\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  const nick = (name.match(/\(([^)]+)\)/) || [])[1];
  const words = clean.split(' ');
  if (words.length === 1) return { given: clean, surname: '', nick };
  let i = words.findIndex((w, k) => k > 0 && PARTICLES.has(w.toLowerCase()));
  if (i < 0) i = words.length - 1;
  return { given: words.slice(0, i).join(' '), surname: words.slice(i).join(' '), nick };
}

function citations(level, item) {
  for (const s of item.sources || []) {
    add(level, 'SOUR', sourRef.get(s));
    add(level + 1, 'QUAY', QUAY[item.grade]);
  }
  const note = [`Bewijs: ${item.grade} (${GRADE_NL[item.grade]})`, item.note].filter(Boolean).join('. ');
  add(level, 'NOTE', note);
}

function event(level, tag, item, typeLabel) {
  add(level, tag, tag === 'OCCU' ? item.value : tag === 'EVEN' ? item.value : null);
  if (typeLabel) add(level + 1, 'TYPE', typeLabel);
  const date = gedDate(item.date);
  if (date) add(level + 1, 'DATE', date);
  if (item.place) add(level + 1, 'PLAC', item.place);
  citations(level + 1, item);
}

add(0, 'HEAD');
add(1, 'SOUR', 'KWARTIERTJE');
add(2, 'NAME', 'Kwartiertje');
add(1, 'DATE', gedDate(new Date().toISOString().slice(0, 10)));
add(1, 'GEDC');
add(2, 'VERS', '5.5.1');
add(2, 'FORM', 'LINEAGE-LINKED');
add(1, 'CHAR', 'UTF-8');
add(1, 'LANG', 'Dutch');

const famRef = new Map();
let famN = 0;
const famKept = [];
for (const fam of Object.values(families)) {
  const partners = fam.partners.filter((id) => keptIds.has(id));
  const children = fam.children.filter((c) => keptIds.has(c.person));
  if (!partners.length && !children.length) continue;
  if (partners.length + children.length < 2 && !fam.events.length) continue;
  famRef.set(fam.id, `@F${++famN}@`);
  famKept.push({ fam, partners, children });
}

for (const p of kept) {
  const { given, surname, nick } = splitName(p.name);
  add(0, `${indiRef.get(p.id)} INDI`);
  add(1, 'NAME', `${given} /${surname}/`.trim());
  if (given) add(2, 'GIVN', given);
  if (surname) add(2, 'SURN', surname);
  if (nick) add(2, 'NICK', nick);
  for (const aka of p.aka || []) {
    const a = splitName(aka);
    add(1, 'NAME', `${a.given} /${a.surname}/`.trim());
    add(2, 'TYPE', 'aka');
  }
  add(1, 'SEX', p.sex === 'M' || p.sex === 'F' ? p.sex : 'U');
  for (const f of p.facts) {
    const tag = FACT_TAG[f.type];
    if (tag) event(1, tag, f);
    else event(1, 'EVEN', f, f.type);
  }
  for (const { fam, children } of famKept) {
    const link = children.find((c) => c.person === p.id);
    if (link) {
      add(1, 'FAMC', famRef.get(fam.id));
      add(2, 'NOTE', `Ouder-kindrelatie: ${link.grade} (${GRADE_NL[link.grade]}), bronnen ${(link.sources || []).join(', ') || 'geen'}${link.note ? `. ${link.note}` : ''}`);
    }
    if (fam.partners.includes(p.id)) add(1, 'FAMS', famRef.get(fam.id));
  }
  if (p.line === 'hypothesis') add(1, 'NOTE', 'Onderdeel van een onbewezen hypothese.');
  if (p.notes) add(1, 'NOTE', p.notes);
  add(1, 'REFN', p.id);
}

for (const { fam, partners, children } of famKept) {
  add(0, `${famRef.get(fam.id)} FAM`);
  const ps = partners.map((id) => people[id]);
  const husb = ps.find((x) => x.sex === 'M');
  const wife = ps.find((x) => x !== husb);
  if (husb) add(1, 'HUSB', indiRef.get(husb.id));
  if (wife) add(1, wife.sex === 'M' ? 'HUSB' : 'WIFE', indiRef.get(wife.id));
  for (const c of children) add(1, 'CHIL', indiRef.get(c.person));
  for (const e of fam.events) event(1, EVENT_TAG[e.type] || 'EVEN', e, EVENT_TAG[e.type] ? null : e.type);
  if (fam.union) {
    add(1, 'NOTE', `Paar: ${fam.union.grade} (${GRADE_NL[fam.union.grade]}), bronnen ${(fam.union.sources || []).join(', ')}`);
  }
  if (fam.notes) add(1, 'NOTE', fam.notes);
  add(1, 'REFN', fam.id);
}

for (const s of Object.values(sources)) {
  add(0, `${sourRef.get(s.id)} SOUR`);
  if (!includeLiving && s.read === 'F') {
    add(1, 'TITL', `${s.id} Familiekennis`);
    add(1, 'REFN', s.id);
    continue;
  }
  add(1, 'TITL', `${s.id} ${s.title}`);
  const publ = [s.archive, s.reference].filter(Boolean).join(', ');
  if (publ) add(1, 'PUBL', publ);
  const note = [s.date && `Datum: ${s.date}`, s.place && `Plaats: ${s.place}`, s.read && `Gelezen: ${s.read} (${GRADE_NL[s.read]})`, s.summary, s.url].filter(Boolean).join('\n');
  if (note) add(1, 'NOTE', note);
  add(1, 'REFN', s.id);
}

add(0, 'TRLR');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, lines.join('\n') + '\n');
const skipped = Object.keys(people).length - kept.length;
console.log(`${out}\n${kept.length} personen, ${famKept.length} gezinnen, ${Object.keys(sources).length} bronnen${skipped ? `; ${skipped} (mogelijk) levende personen weggelaten (--include-living om ze mee te nemen)` : ''}.`);
