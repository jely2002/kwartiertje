import { load } from '../lib/load.js';
import { REVIEW_KINDS, VERDICTS, readReview, writeReview } from '../lib/reviews.js';

// npm run reviews                      open and answered questions; answered ones in full
// kwartiertje reviews --all             closed ones too
// kwartiertje reviews close V12 "<wat er met het antwoord is gedaan>"
// kwartiertje reviews --backfill [n]    provisional readings worth asking about, most relied-on first

const args = process.argv.slice(2);
const D = load();
const flat = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

if (args[0] === 'close') {
  const [, id, resolution] = args;
  const r = id && readReview(id);
  if (!r) {
    console.error('Gebruik: kwartiertje reviews close <Vxx> "<wat er met het antwoord is gedaan>"');
    process.exit(2);
  }
  if (!resolution) {
    console.error('Geef een resolution: wat is er met het antwoord gedaan?');
    process.exit(2);
  }
  if (r.status === 'open' && !r.answer) console.log(`${id} had nog geen antwoord; afgesloten als ingetrokken.`);
  writeReview({ ...r, status: 'closed', resolution });
  console.log(`${id} afgerond.`);
  const files = (r.answer?.files || []).filter((f) => !D.sources[r.source]?.files.includes(f));
  if (files.length) console.log(`Zet nog in files: van ${r.source}: ${files.join(', ')}`);
  process.exit(0);
}

if (args[0] === '--backfill') {
  const limit = Number(args[1]) || 20;
  const cites = {};
  const add = (list, weight) => (list || []).forEach((s) => (cites[s] = (cites[s] || 0) + weight));
  const w = (pid) => (D.people[pid]?.line === 'direct' ? 3 : 1);
  for (const p of Object.values(D.people)) p.facts.forEach((f) => add(f.sources, w(p.id)));
  for (const fam of Object.values(D.families)) {
    const fw = Math.max(...fam.partners.map(w));
    if (fam.union) add(fam.union.sources, fw);
    fam.events.forEach((e) => add(e.sources, fw));
    fam.children.forEach((c) => add(c.sources, Math.max(fw, w(c.person))));
  }
  const asked = new Set(Object.values(D.reviews).map((r) => r.source));
  const list = Object.values(D.sources)
    .filter((s) => s.read === 'A' && /lezing voorlopig/i.test(s.notes || '') && !asked.has(s.id) && s.files.length)
    .map((s) => ({ s, score: cites[s.id] || 0 }))
    .sort((a, b) => b.score - a.score || a.s.id.localeCompare(b.s.id, 'en', { numeric: true }));
  console.log(`${list.length} bronnen met een voorlopige lezing en nog geen controlevraag. Meest gebruikt eerst (directe lijn telt drie keer):\n`);
  for (const { s, score } of list.slice(0, limit)) {
    const quoted = [...(s.notes || '').matchAll(/["“„]([^"”]{2,40})["”]/g)].map((m) => m[1].trim()).filter((q) => /\p{L}{2}/u.test(q)).slice(0, 4);
    console.log(`  ${s.id.padEnd(5)} gewicht ${String(score).padStart(2)}  ${flat(s.title)}${quoted.length ? `\n         onzeker: ${quoted.map((q) => `"${q}"`).join(', ')}` : ''}`);
  }
  if (list.length > limit) console.log(`\n  … en ${list.length - limit} meer (kwartiertje reviews --backfill ${list.length}).`);
  process.exit(0);
}

const showAll = args.includes('--all');
const all = Object.values(D.reviews).sort((a, b) => (a.priority || 2) - (b.priority || 2) || a.id.localeCompare(b.id, 'en', { numeric: true }));
const groups = [
  ['Beantwoord, nog verwerken', all.filter((r) => r.status === 'answered')],
  ['Open', all.filter((r) => r.status === 'open')],
  ...(showAll ? [['Afgerond', all.filter((r) => r.status === 'closed')]] : []),
];
for (const [title, list] of groups) {
  console.log(`${title} (${list.length}):`);
  if (!list.length) console.log('  (geen)');
  for (const r of list) {
    console.log(`  ${r.id} [${REVIEW_KINDS[r.kind] || r.kind}] ${r.source}${r.file ? ` scans/${r.file}` : ''}${r.region ? ` gebied ${r.region.join(',')}` : ''}`);
    console.log(`     vraag: ${flat(r.question)}`);
    if (r.reading) console.log(`     lezing: ${flat(r.reading)}`);
    if (r.people.length) console.log(`     personen: ${r.people.join(', ')}`);
    if (r.answer) {
      console.log(`     antwoord (${r.answer.by}, ${r.answer.date || '?'}): ${VERDICTS[r.answer.verdict] || r.answer.verdict}${r.answer.text ? ` — ${flat(r.answer.text)}` : ''}`);
      for (const f of r.answer.files || []) console.log(`     nieuw bestand: scans/${f}`);
    }
    if (r.resolution) console.log(`     verwerkt: ${flat(r.resolution)}`);
  }
  console.log('');
}
if (!showAll) console.log(`${all.filter((r) => r.status === 'closed').length} afgerond (toon met --all).`);
