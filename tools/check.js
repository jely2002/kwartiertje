import { load } from '../lib/load.js';

const { people, families, sources, problems } = load();
const order = { error: 0, warning: 1, info: 2 };
const showInfo = process.argv.includes('--all');
const onlyAt = process.argv.indexOf('--only');
const only = onlyAt >= 0 ? new Set(process.argv.slice(onlyAt + 1).filter((a) => !a.startsWith('--'))) : null;
const shown = only ? problems.filter((p) => only.has(p.where)) : problems;

for (const p of shown.sort((a, b) => order[a.level] - order[b.level] || a.where.localeCompare(b.where))) {
  if (p.level === 'info' && !showInfo) continue;
  console.log(`${p.level.padEnd(7)} ${p.where}: ${p.message}`);
}

const count = (level) => shown.filter((p) => p.level === level).length;
if (only) {
  process.exit(count('error') ? 1 : 0);
}
console.log(
  `\n${Object.keys(people).length} personen, ${Object.keys(families).length} gezinnen, ${Object.keys(sources).length} bronnen. ` +
    `${count('error')} fouten, ${count('warning')} waarschuwingen, ${count('info')} meldingen${showInfo ? '' : ' (toon met --all)'}.`,
);
process.exit(count('error') ? 1 : 0);
