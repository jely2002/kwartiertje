import { readHosts, cooling, cool, clear, hostOf } from '../lib/hosts.js';

const USAGE = `Gebruik: kwartiertje hosts                          welke hosts afkoelen en wanneer ze weer mogen
       kwartiertje hosts cool <host|url> [minuten] "<reden>"   host laten afkoelen (ook na een blokkade in de browser)
       kwartiertje hosts clear <host|url>          afkoelen opheffen
       kwartiertje hosts check <host|url>          exit 3 als de host afkoelt (voor scripts en hooks)`;

const [cmd, target, ...rest] = process.argv.slice(2);
const time = (iso) => new Date(iso).toTimeString().slice(0, 5);

if (!cmd) {
  const state = readHosts();
  const rows = Object.entries(state).filter(([h]) => cooling(h, state));
  if (!rows.length) console.log('Geen host koelt af.');
  for (const [h, e] of rows) console.log(`${h.padEnd(32)} tot ${time(e.until)}  ${e.reason}`);
  const recent = Object.entries(state).filter(([h, e]) => !cooling(h, state) && e.last).sort((a, b) => b[1].last.localeCompare(a[1].last)).slice(0, 8);
  if (recent.length) console.log(`\nLaatst gebruikt: ${recent.map(([h, e]) => `${h} ${time(e.last)}`).join(', ')}`);
} else if (cmd === 'cool' && target) {
  const minutes = /^\d+$/.test(rest[0] || '') ? Number(rest.shift()) : undefined;
  const e = await cool(hostOf(target), minutes, rest.join(' ') || 'handmatig');
  console.log(`${hostOf(target)} koelt af tot ${time(e.until)} (${e.minutes} min).`);
} else if (cmd === 'clear' && target) {
  await clear(hostOf(target));
  console.log(`${hostOf(target)} mag weer.`);
} else if (cmd === 'check' && target) {
  const e = cooling(hostOf(target));
  if (e) {
    console.log(`${hostOf(target)} koelt af tot ${time(e.until)}: ${e.reason}`);
    process.exit(3);
  }
} else {
  console.log(USAGE);
  process.exit(2);
}
