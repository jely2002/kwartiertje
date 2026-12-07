import { load } from '../lib/load.js';
import { FACT_NL, EVENT_NL, lifespan } from '../lib/describe.js';
const searchedLines = (doc, pad) => (doc.searched || []).map((s) => `${pad}gezocht, niets: ${s.for} in ${s.where}${s.denomination ? ` (${s.denomination})` : ''}${s.years ? `, ${s.years}` : ''}${s.via ? ` via ${s.via}` : ''}${s.depth === 'register' ? ', register doorgelezen' : ', alleen index'} [${s.date}]${s.note ? ` – ${s.note}` : ''}`);
import { REVIEW_KINDS, REVIEW_STATUS, VERDICTS } from '../lib/reviews.js';

const ids = process.argv.slice(2).filter((a) => a !== '--help' && a !== '-h');
if (!ids.length) {
  console.error('Gebruik: kwartiertje show <persoon-id | fam-id | Bxx | Vxx> [...]');
  process.exit(2);
}

const D = load();
const parentsOf = {};
const partnerIn = {};
const cites = {};
const cite = (list, text) => (list || []).forEach((s) => (cites[s] = cites[s] || []).push(text));
for (const p of Object.values(D.people)) for (const f of p.facts) cite(f.sources, `${p.id}: ${FACT_NL[f.type] || f.type} ${f.date ?? ''} [${f.grade}]`);
for (const fam of Object.values(D.families)) {
  for (const pid of fam.partners) (partnerIn[pid] = partnerIn[pid] || []).push(fam);
  for (const c of fam.children) (parentsOf[c.person] = parentsOf[c.person] || []).push({ fam, link: c });
  if (fam.union) cite(fam.union.sources, `${fam.id}: paar [${fam.union.grade}]`);
  for (const e of fam.events) cite(e.sources, `${fam.id}: ${EVENT_NL[e.type] || e.type} ${e.date ?? ''} [${e.grade}]`);
  for (const c of fam.children) cite(c.sources, `${fam.id}: kind ${c.person} [${c.grade}]`);
}

const ev = (x) => (x ? `[${x.grade}${x.sources?.length ? ' ' + x.sources.join(',') : ''}]` : '');
const who = (id) => {
  const p = D.people[id];
  if (!p) return `${id} (BESTAAT NIET)`;
  const ls = lifespan(p);
  return `${p.name}${ls ? ` ${ls}` : ''} (${id})`;
};
const note = (n) => (n ? ` — ${n.replace(/\s+/g, ' ')}` : '');
const out = [];

function showPerson(p) {
  const flags = [p.sex, p.branch ? `tak ${D.config.branches?.[p.branch] || p.branch}` : null, p.line === 'direct' ? 'directe lijn' : p.line === 'hypothesis' ? 'hypothese' : null, p.living ? 'levend' : p._possiblyLiving ? 'mogelijk levend' : null].filter(Boolean);
  out.push(`# ${who(p.id)}`, `${flags.join(', ')} · ${p._file}`);
  if (p.aka?.length) out.push(`ook: ${p.aka.join('; ')}`);
  if (p.distinct_from?.length) out.push(`niet dezelfde als: ${p.distinct_from.join(', ')}`);
  if (p.bio) out.push(`bio: ja${p._bioMissing?.length ? `, mist ${p._bioMissing.join(', ')}` : ', bij'}`);
  else if (p._evidence?.length >= 6) out.push(`bio: nog geen (${p._evidence.length} bronnen)`);
  out.push('', 'Feiten:');
  if (!p.facts.length) out.push('  (geen)');
  for (const f of p.facts) out.push(`  ${FACT_NL[f.type] || f.type}${f.value ? `: ${f.value}` : ''} ${f.date ?? ''}${f.place ? `, ${[f.address, f.place].filter(Boolean).join(', ')}` : ''} ${ev(f)}${note(f.note)}`.replace(/\s+\[/, ' ['));
  out.push('', 'Ouders:');
  const parents = parentsOf[p.id] || [];
  if (!parents.length) out.push('  (onbekend)');
  for (const { fam, link } of parents) {
    out.push(`  ${fam.partners.map(who).join(' × ')} — ${fam.id} ${ev(link)}${note(link.note)}`);
    const sibs = fam.children.filter((c) => c.person !== p.id);
    if (sibs.length) out.push(`    broers/zussen: ${sibs.map((c) => `${who(c.person)} ${ev(c)}`).join('; ')}`);
  }
  out.push('', 'Partners en kinderen:');
  const fams = partnerIn[p.id] || [];
  if (!fams.length) out.push('  (geen)');
  for (const fam of fams) {
    const others = fam.partners.filter((x) => x !== p.id);
    out.push(`  ${others.length ? others.map(who).join(', ') : '(partner onbekend)'} — ${fam.id} ${ev(fam.union)}`);
    for (const e of fam.events) out.push(`    ${EVENT_NL[e.type] || e.type} ${e.date ?? ''}${e.place ? `, ${[e.address, e.place].filter(Boolean).join(', ')}` : ''} ${ev(e)}${note(e.note)}`);
    for (const c of fam.children) out.push(`    kind: ${who(c.person)} ${ev(c)}${note(c.note)}`);
    if (fam.notes) out.push(`    notitie: ${fam.notes.replace(/\s+/g, ' ')}`);
    out.push(...searchedLines(fam, '    '));
  }
  if (p.notes) out.push('', `Notities: ${p.notes.replace(/\s+/g, ' ')}`);
  if (p.searched?.length) out.push('', ...searchedLines(p, ''));
  const tasks = D.research.filter((r) => (r.people || []).includes(p.id));
  if (tasks.length) out.push('', 'Onderzoek:', ...tasks.map((r) => `  ${r.id} (prio ${r.priority}, ${r.status}): ${r.text}`));
  const used = new Set();
  p.facts.forEach((f) => (f.sources || []).forEach((s) => used.add(s)));
  parents.forEach(({ link }) => (link.sources || []).forEach((s) => used.add(s)));
  fams.forEach((fam) => [fam.union, ...fam.events].filter(Boolean).forEach((x) => (x.sources || []).forEach((s) => used.add(s))));
  if (used.size) out.push('', 'Bronnen:', ...[...used].sort().map((s) => `  ${s} [${D.sources[s]?.read ?? '?'}] ${D.sources[s]?.title ?? 'BESTAAT NIET'}`));
}

function showFamily(fam) {
  out.push(`# ${fam.id}`, fam._file, '', `Partners: ${fam.partners.map(who).join(' × ')} ${ev(fam.union)}`);
  for (const e of fam.events) out.push(`  ${EVENT_NL[e.type] || e.type} ${e.date ?? ''}${e.place ? `, ${[e.address, e.place].filter(Boolean).join(', ')}` : ''} ${ev(e)}${note(e.note)}`);
  out.push('Kinderen:');
  if (!fam.children.length) out.push('  (geen)');
  for (const c of fam.children) out.push(`  ${who(c.person)} ${ev(c)}${note(c.note)}`);
  if (fam.notes) out.push('', `Notities: ${fam.notes.replace(/\s+/g, ' ')}`);
  if (fam.searched?.length) out.push('', ...searchedLines(fam, ''));
}

function showSource(s) {
  out.push(`# ${s.id} ${s.title}`, `${s._file} · gelezen: ${s.read ?? '?'}${s.kind ? ` · ${s.kind}` : ''}`);
  for (const [k, v] of [['datum', s.date], ['plaats', s.place], ['archief', s.archive], ['signatuur', s.reference], ['url', s.url], ['status', s.status], ['register', s.register]]) if (v) out.push(`${k}: ${v}`);
  if (s.files.length) out.push(`bestanden: ${s.files.map((f) => `scans/${f}`).join(', ')}`);
  if (s.summary) out.push('', s.summary);
  if (s.notes) out.push('', s.notes.trim());
  out.push('', 'Onderbouwt:', ...((cites[s.id] || []).map((c) => `  ${c}`)));
  if (!cites[s.id]) out.push('  (nog niets)');
  if (s._checked?.length) out.push('', 'Door een mens gecontroleerd:', ...s._checked.map((c) => `  ${c.review} ${c.by} ${c.date || ''}: ${VERDICTS[c.verdict]}${c.text ? ` — ${c.text}` : ''}`));
  if (s._reviews?.length) out.push('', 'Controlevragen:', ...s._reviews.map((id) => `  ${id} (${REVIEW_STATUS[D.reviews[id].status]}): ${D.reviews[id].question.replace(/\s+/g, ' ')}`));
}

function showReview(r) {
  out.push(`# ${r.id} ${REVIEW_KINDS[r.kind] || r.kind} · ${REVIEW_STATUS[r.status] || r.status}`, `${r._file} · gesteld ${r.created || '?'} door ${r.asked_by || '?'} · prio ${r.priority || 2}`);
  out.push(`bron: ${r.source} ${D.sources[r.source]?.title ?? 'BESTAAT NIET'}`);
  if (r.file) out.push(`bestand: scans/${r.file}${r.region ? ` gebied ${r.region.join(', ')}` : ''}`);
  out.push(`vraag: ${r.question}`);
  if (r.reading) out.push(`lezing: ${r.reading}`);
  if (r.people.length) out.push(`personen: ${r.people.map(who).join('; ')}`);
  if (r.answer) {
    out.push('', `antwoord van ${r.answer.by} (${r.answer.date || '?'}): ${VERDICTS[r.answer.verdict] || r.answer.verdict}`);
    if (r.answer.text) out.push(r.answer.text);
    for (const f of r.answer.files || []) out.push(`nieuw bestand: scans/${f}`);
  }
  if (r.resolution) out.push('', `verwerkt: ${r.resolution}`);
}

for (const id of ids) {
  if (out.length) out.push('', '---', '');
  if (D.people[id]) showPerson(D.people[id]);
  else if (D.families[id]) showFamily(D.families[id]);
  else if (D.sources[id.toUpperCase()]) showSource(D.sources[id.toUpperCase()]);
  else if (D.reviews[id.toUpperCase()]) showReview(D.reviews[id.toUpperCase()]);
  else out.push(`Niet gevonden: ${id}. Zoek met: kwartiertje find <tekst>`);
}
console.log(out.join('\n'));
