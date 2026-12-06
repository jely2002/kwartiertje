import { load } from '../lib/load.js';
import { birthYear, lifespan, normalizeName } from '../lib/describe.js';

const args = process.argv.slice(2);
const query = args.filter((a) => !a.startsWith('--')).join(' ').trim();
if (!query) {
  console.error('Gebruik: kwartiertje find <tekst> [jaartal]   bijv. kwartiertje find cornelis 1747');
  process.exit(2);
}

const D = load();
const tokens = query.split(/\s+/);
const years = tokens.filter((t) => /^\d{4}$/.test(t)).map(Number);
const words = tokens.filter((t) => !/^\d{4}$/.test(t)).map(normalizeName);

const people = Object.values(D.people)
  .map((p) => {
    const hay = normalizeName([p.name, ...(p.aka || []), p.id, ...p.facts.map((f) => `${f.place || ''} ${f.address || ''}`)].join(' '));
    if (!words.every((w) => hay.includes(w))) return null;
    const by = birthYear(p);
    const dist = years.length ? (by == null ? 99 : Math.min(...years.map((y) => Math.abs(y - by)))) : 0;
    if (years.length && dist > 10) return null;
    return { p, dist };
  })
  .filter(Boolean)
  .sort((a, b) => a.dist - b.dist || (birthYear(a.p) ?? 9999) - (birthYear(b.p) ?? 9999));

const sources = Object.values(D.sources).filter((s) => {
  const hay = normalizeName([s.id, s.title, s.summary, s.place, s.reference, s.archive, s.notes, ...(s.files || [])].join(' '));
  const sy = Number(String(s.date ?? '').match(/\d{4}/)?.[0]);
  return words.every((w) => hay.includes(w)) && (!years.length || years.some((y) => Math.abs(y - sy) <= 2));
});

const tasks = D.research.filter((r) => words.length && words.every((w) => normalizeName(r.text).includes(w)));

const out = [];
out.push(`Personen (${people.length}):`);
for (const { p } of people.slice(0, 40)) out.push(`  ${p.id}  ${p.name}${lifespan(p) ? `  ${lifespan(p)}` : ''}${p.line === 'direct' ? '  [directe lijn]' : p.line === 'hypothesis' ? '  [hypothese]' : ''}`);
if (people.length > 40) out.push(`  … ${people.length - 40} meer`);
out.push(`Bronnen (${sources.length}):`);
for (const s of sources.slice(0, 30)) out.push(`  ${s.id}  [${s.read ?? '?'}] ${s.date ?? ''} ${s.title}`);
if (sources.length > 30) out.push(`  … ${sources.length - 30} meer`);
if (tasks.length) {
  out.push(`Onderzoekstaken (${tasks.length}):`);
  for (const r of tasks) out.push(`  ${r.id} (prio ${r.priority}) ${r.text.slice(0, 110)}${r.text.length > 110 ? '…' : ''}`);
}
out.push('', 'Details: kwartiertje show <id>');
console.log(out.join('\n'));
