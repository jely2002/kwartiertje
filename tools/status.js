import { load } from '../lib/load.js';
import { readHosts, cooling } from '../lib/hosts.js';
import { readQueue, OPEN } from '../lib/queue.js';
import { ancestors } from '../lib/compare.js';

const D = load();
const count = (level) => D.problems.filter((p) => p.level === level).length;
const reviews = Object.values(D.reviews || {});
const answered = reviews.filter((r) => r.status === 'answered').map((r) => r.id);
const open = reviews.filter((r) => r.status === 'open').map((r) => r.id);
const tasks = (D.research || []).filter((t) => t.status !== 'done');
const hosts = readHosts();
const cool = Object.entries(hosts).filter(([h]) => cooling(h, hosts)).map(([host, e]) => ({ host, until: e.until, reason: e.reason }));
const queue = readQueue().items;
const scans = { waiting: queue.filter((it) => OPEN.includes(it.state)).length, person: queue.filter((it) => it.state === 'person').length };
const genArg = process.argv.indexOf('--gen');
const genWanted = genArg > -1 ? Number(process.argv[genArg + 1]) : null;
if (genArg > -1 && !(genWanted >= 1)) {
  console.error('Gebruik: kwartiertje status --gen <n>   voorouders in generatie n zonder (beide) ouders');
  process.exit(2);
}

// Per generation: distinct ancestors found (nearest generation wins when a line runs together), out of 2^n,
// and the open ends: ancestors in the generation whose father, mother or both are not known yet.
const parentsOf = {};
for (const f of Object.values(D.families)) for (const c of f.children || []) (parentsOf[c.person] ||= []).push(...(f.partners || []));
const tree = D.people[D.config.root] ? ancestors(D, D.config.root) : new Map();
const generations = [];
for (const [id, a] of tree) {
  if (a.gen === 0) continue;
  const g = (generations[a.gen - 1] ||= { gen: a.gen, known: 0, of: 2 ** a.gen, hypothesis: 0, open: [], half: [] });
  g.known += 1;
  if (a.hypothesis) g.hypothesis += 1;
  const sexes = new Set((parentsOf[id] || []).map((p) => D.people[p]?.sex).filter(Boolean));
  const n = new Set(parentsOf[id] || []).size;
  if (n === 0) g.open.push(id);
  else if (n === 1 || sexes.size === 1) g.half.push(id);
}
const gens = generations.filter(Boolean);
const named = (id) => `${id} (${D.people[id].name})`;

const books = Object.values(D.books || {}).map((b) => ({ id: b.id, title: b.title, ranges: (b.read || []).length }));

const status = {
  people: Object.keys(D.people).length,
  sources: Object.keys(D.sources).length,
  errors: count('error'),
  warnings: count('warning'),
  reviews: { answered, open },
  tasks: { open: tasks.length, priority1: tasks.filter((t) => t.priority === 1).length, offline: tasks.filter((t) => t.needs).length, leads: tasks.filter((t) => t.lead).length },
  cooling: cool,
  scans,
  books,
  generations: gens.map((g) => ({ gen: g.gen, known: g.known, of: g.of, hypothesis: g.hypothesis, noParents: g.open, oneParent: g.half })),
};

if (genWanted) {
  const g = gens.find((x) => x.gen === genWanted);
  if (!g) {
    console.log(`Generatie ${genWanted}: nog geen voorouders gevonden.`);
  } else {
    console.log(`Generatie ${g.gen}: ${g.known} van ${g.of} voorouders bekend${g.hypothesis ? ` (${g.hypothesis} via een hypothese)` : ''}.`);
    if (g.open.length) console.log(`Zonder ouders (${g.open.length}):\n${g.open.map((id) => `  ${named(id)}`).join('\n')}`);
    if (g.half.length) console.log(`Met één ouder (${g.half.length}):\n${g.half.map((id) => `  ${named(id)}`).join('\n')}`);
  }
} else if (process.argv.includes('--json')) {
  console.log(JSON.stringify(status, null, 2));
} else {
  const lines = [
    `${status.people} personen, ${status.sources} bronnen. check: ${status.errors} fouten, ${status.warnings} waarschuwingen.`,
    answered.length ? `Beantwoorde controlevragen om te verwerken: ${answered.join(', ')} (kwartiertje reviews).` : null,
    open.length ? `Open controlevragen: ${open.length}.` : null,
    `Open taken: ${status.tasks.open} (${status.tasks.priority1} met prioriteit 1${status.tasks.offline ? `; ${status.tasks.offline} niet online te doen` : ''}${status.tasks.leads ? `; ${status.tasks.leads} indexvondsten die nog een bron moeten worden, zie task leads` : ''}).`,
    scans.waiting || scans.person ? `Scanwachtrij: ${scans.waiting} te halen${scans.person ? `, ${scans.person} wachten op jou` : ''} (kwartiertje scans).` : null,
    ...cool.map((c) => `Koelt af: ${c.host} tot ${new Date(c.until).toTimeString().slice(0, 5)} (${c.reason}).`),
    gens.length ? `Voorouders per generatie (gevonden van mogelijk):\n${gens.map((g) => {
      const rest = [g.open.length && `${g.open.length} zonder ouders`, g.half.length && `${g.half.length} met één ouder`, g.hypothesis && `${g.hypothesis} via hypothese`].filter(Boolean).join(', ');
      return `  ${String(g.gen).padStart(2)}  ${`${g.known}/${g.of}`.padEnd(9)} ${String(Math.round((100 * g.known) / g.of)).padStart(3)}%${rest ? `   ${rest}` : ''}`;
    }).join('\n')}\n  Namen per generatie: kwartiertje status --gen <n>.` : null,
    books.length ? `Boeken met paginakaart: ${books.map((b) => b.id).join(', ')}.` : null,
  ];
  console.log(lines.filter(Boolean).join('\n'));
}
