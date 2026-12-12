import fs from 'node:fs';
import { readHosts, cooling, cool, clear, hostOf, browserOnly, markBrowser } from '../lib/hosts.js';

const USAGE = `Gebruik: kwartiertje hosts                          welke hosts afkoelen en wanneer ze weer mogen
       kwartiertje hosts cool <host|url> [minuten] "<reden>"   host laten afkoelen (ook na een blokkade in de browser)
       kwartiertje hosts browser <host|url> "<reden>"   host alleen nog via de browser (na een 403 of botmuur in een script)
       kwartiertje hosts clear <host|url>          afkoelen en browser-alleen opheffen
       kwartiertje hosts check <host|url>          exit 3 als de host afkoelt, 4 als hij alleen via de browser gaat`;

const [cmd, target, ...rest] = process.argv.slice(2);
if (target?.startsWith('-')) {
  console.log(USAGE);
  process.exit(target === '--help' || target === '-h' ? 0 : 2);
}
const time = (iso) => new Date(iso).toTimeString().slice(0, 5);

if (!cmd) {
  const state = readHosts();
  const rows = Object.entries(state).filter(([h]) => cooling(h, state));
  if (!rows.length) console.log('Geen host koelt af.');
  for (const [h, e] of rows) console.log(`${h.padEnd(32)} tot ${time(e.until)}  ${e.reason}`);
  const recent = Object.entries(state).filter(([h, e]) => !cooling(h, state) && e.last).sort((a, b) => b[1].last.localeCompare(a[1].last)).slice(0, 8);
  const marked = Object.entries(state).filter(([, e]) => e.browser);
  const known = JSON.parse(fs.readFileSync(new URL('../lib/browser-only.json', import.meta.url), 'utf8'));
  console.log(`\nAlleen via de browser: ${[...marked.map(([h, e]) => `${h} (${e.browser.reason})`), ...Object.keys(known)].join(', ')}`);
  if (recent.length) console.log(`\nLaatst gebruikt: ${recent.map(([h, e]) => `${h} ${time(e.last)}`).join(', ')}`);
} else if (cmd === 'cool' && target) {
  const minutes = /^\d+$/.test(rest[0] || '') ? Number(rest.shift()) : undefined;
  const e = await cool(hostOf(target), minutes, rest.join(' ') || 'handmatig');
  console.log(`${hostOf(target)} koelt af tot ${time(e.until)} (${e.minutes} min).`);
} else if (cmd === 'browser' && target) {
  await markBrowser(hostOf(target), rest.join(' ') || 'handmatig');
  console.log(`${hostOf(target)} gaat voortaan via de browser.`);
} else if (cmd === 'clear' && target) {
  await clear(hostOf(target));
  console.log(`${hostOf(target)} mag weer.`);
} else if (cmd === 'check' && target) {
  const b = browserOnly(hostOf(target));
  if (b) {
    console.log(`${hostOf(target)} alleen via de browser: ${b.reason}`);
    process.exit(4);
  }
  const e = cooling(hostOf(target));
  if (e) {
    console.log(`${hostOf(target)} koelt af tot ${time(e.until)}: ${e.reason}`);
    process.exit(3);
  }
} else {
  console.log(USAGE);
  process.exit(2);
}
