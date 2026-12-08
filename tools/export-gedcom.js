import fs from 'node:fs';
import path from 'node:path';
import { load } from '../lib/load.js';
import { EXPORT, PROJECT } from '../lib/paths.js';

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

// [[person-id]] links in bios and notes become the person's name; someone left out as (possibly) living
// stays unnamed.
const text = (s) => String(s).replace(/\[\[([a-z0-9-]+)\]\]/g, (_, id) => (!people[id] ? id : keptIds.has(id) ? people[id].name : 'een (mogelijk) levend familielid'));

// Before fixed surnames (1811 in the Netherlands) "Klaas Harmens" is a first name and a patronymic, not a surname.
// A word counts as a patronymic only when, without its ending, it is a first name used in this tree
// (Harmens from Harmen, Wouters from Wouter, Jensen from Jens), so Bosman or Timmer stay surnames.
const fold = (w) => w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ij|y/g, 'i').replace(/c/g, 'k').replace(/th/g, 't').replace(/(.)\1+/g, '$1').replace(/[aeiou]+$/, '');
const FIRST = new Set(Object.values(people).map((p) => fold(p.name.split(' ')[0])).filter((w) => w.length >= 3));
const ENDINGS = ['szoon', 'sdochter', 'sdr.', 'sdr', 'szn.', 'szn', 'sz.', 'sz', 'sen', 'en', 'se', 'es', 's', 'dr.', 'dr', 'x'];
const isPatronymic = (w) => /^[A-ZÀ-Ý]/u.test(w) && ENDINGS.some((e) => w.toLowerCase().endsWith(e) && w.length > e.length + 2 && FIRST.has(fold(w.slice(0, -e.length))));
function earliestYear(p) {
  const ys = p.facts.map((f) => String(f.date ?? '').match(/\d{4}/)).filter(Boolean).map((m) => Number(m[0]));
  return ys.length ? Math.min(...ys) : null;
}
const FORM = { jpg: 'jpeg', jpeg: 'jpeg', png: 'png', tif: 'tiff', tiff: 'tiff', pdf: 'pdf', gif: 'gif', webp: 'webp' };
const scanPath = (file) => path.relative(path.dirname(out), path.join(PROJECT, 'scans', file)).split(path.sep).join('/');
function media(level, file, title) {
  add(level, 'OBJE');
  add(level + 1, 'FILE', scanPath(file));
  add(level + 2, 'FORM', FORM[path.extname(file).slice(1).toLowerCase()] || path.extname(file).slice(1).toLowerCase());
  if (title) add(level + 2, 'TITL', title);
}

function splitName(name, p) {
  const clean = name.replace(/\s*\(([^)]+)\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  const nick = (name.match(/\(([^)]+)\)/) || [])[1];
  const words = clean.split(' ');
  if (words.length === 1) return { given: clean, surname: '', nick };
  const year = p && earliestYear(p);
  if (words.length === 2 && year != null && year < 1811 && isPatronymic(words[1])) return { given: clean, surname: '', nick };
  let i = words.findIndex((w, k) => k > 0 && PARTICLES.has(w.toLowerCase()));
  if (i < 0) i = words.length - 1;
  return { given: words.slice(0, i).join(' '), surname: words.slice(i).join(' '), nick };
}

function citations(level, item) {
  for (const s of item.sources || []) {
    add(level, 'SOUR', sourRef.get(s));
    add(level + 1, 'QUAY', QUAY[item.grade]);
  }
  const note = [`Bewijs: ${item.grade} (${GRADE_NL[item.grade]})`, item.note && text(item.note)].filter(Boolean).join('. ');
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
  const { given, surname, nick } = splitName(p.name, p);
  add(0, `${indiRef.get(p.id)} INDI`);
  add(1, 'NAME', `${given} /${surname}/`.trim());
  if (given) add(2, 'GIVN', given);
  if (surname) add(2, 'SURN', surname);
  if (nick && /^\p{L}[\p{L} .'-]*$/u.test(nick)) add(2, 'NICK', nick);
  else if (nick) add(2, 'NOTE', `In de naam: (${nick})`);
  for (const aka of p.aka || []) {
    const remark = (String(aka).match(/\(([^)]*)\)/) || [])[1];
    const a = splitName(String(aka).replace(/\([^)]*\)/g, ' '), p);
    add(1, 'NAME', `${a.given} /${a.surname}/`.trim());
    add(2, 'TYPE', 'aka');
    if (remark) add(2, 'NOTE', remark);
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
      add(2, 'NOTE', `Ouder-kindrelatie: ${link.grade} (${GRADE_NL[link.grade]}), bronnen ${(link.sources || []).join(', ') || 'geen'}${link.note ? `. ${text(link.note)}` : ''}`);
    }
    if (fam.partners.includes(p.id)) add(1, 'FAMS', famRef.get(fam.id));
  }
  if (p.portrait?.file) media(1, p.portrait.file, 'Portret');
  if (p.line === 'hypothesis') add(1, 'NOTE', 'Onderdeel van een onbewezen hypothese.');
  if (p.bio) add(1, 'NOTE', text(p.bio));
  if (p.notes) add(1, 'NOTE', `Onderzoek: ${text(p.notes)}`);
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
  if (fam.notes) add(1, 'NOTE', text(fam.notes));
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
  const note = [s.date && `Datum: ${s.date}`, s.place && `Plaats: ${s.place}`, s.read && `Gelezen: ${s.read} (${GRADE_NL[s.read]})`, s.summary && text(s.summary), s.url].filter(Boolean).join('\n');
  if (note) add(1, 'NOTE', note);
  for (const f of s.files || []) media(1, f);
  add(1, 'REFN', s.id);
}

add(0, 'TRLR');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, lines.join('\n') + '\n');
const skipped = Object.keys(people).length - kept.length;
console.log(`${out}\n${kept.length} personen, ${famKept.length} gezinnen, ${Object.keys(sources).length} bronnen${skipped ? `; ${skipped} (mogelijk) levende personen weggelaten (--include-living om ze mee te nemen)` : ''}.`);
