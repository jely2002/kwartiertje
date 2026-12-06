import { load } from '../lib/load.js';
import { readHosts, cooling } from '../lib/hosts.js';
import { readQueue, OPEN } from '../lib/queue.js';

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
const books = Object.values(D.books || {}).map((b) => ({ id: b.id, title: b.title, ranges: (b.read || []).length }));

const status = {
  people: Object.keys(D.people).length,
  sources: Object.keys(D.sources).length,
  errors: count('error'),
  warnings: count('warning'),
  reviews: { answered, open },
  tasks: { open: tasks.length, priority1: tasks.filter((t) => t.priority === 1).length },
  cooling: cool,
  scans,
  books,
};

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(status, null, 2));
} else {
  const lines = [
    `${status.people} personen, ${status.sources} bronnen. check: ${status.errors} fouten, ${status.warnings} waarschuwingen.`,
    answered.length ? `Beantwoorde controlevragen om te verwerken: ${answered.join(', ')} (kwartiertje reviews).` : null,
    open.length ? `Open controlevragen: ${open.length}.` : null,
    `Open taken: ${status.tasks.open} (${status.tasks.priority1} met prioriteit 1).`,
    scans.waiting || scans.person ? `Scanwachtrij: ${scans.waiting} te halen${scans.person ? `, ${scans.person} wachten op jou` : ''} (kwartiertje scans).` : null,
    ...cool.map((c) => `Koelt af: ${c.host} tot ${new Date(c.until).toTimeString().slice(0, 5)} (${c.reason}).`),
    books.length ? `Boeken met paginakaart: ${books.map((b) => b.id).join(', ')}.` : null,
  ];
  console.log(lines.filter(Boolean).join('\n'));
}
