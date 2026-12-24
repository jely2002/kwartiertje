import fs from 'node:fs';
import { load } from '../lib/load.js';
import { STATE } from '../lib/edit.js';
import { BUDGET_FILE, activeBudget, budgetState, clockTime, nextTime } from '../lib/budget.js';

const USAGE = `Gebruik: kwartiertje budget                                       wat er nog over is
       kwartiertje budget start --sources <n> [--until HH:MM]   één totaal voor alle agents samen in deze map
       kwartiertje budget stop                                  budget opheffen

Zolang het budget loopt telt add source mee en weigert hij als het op is; indexvondsten kunnen dan nog als lead (add lead).
Het vervalt na 24 uur. Bij een run met /onderzoek regelt de run dit zelf.`;

const args = process.argv.slice(2);
const [cmd] = args;
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const fail = (msg) => {
  console.error(msg);
  process.exit(1);
};
const show = (b, now) => {
  const s = budgetState(b, now);
  console.log(`Budget${b.by === 'run' ? ' van de lopende run' : ''}: ${s.used} van ${b.sources} nieuwe bronnen gebruikt, nog ${s.left}${b.until ? `; eindtijd ${clockTime(b.until)}${s.late ? ' (voorbij: rond af)' : ''}` : ''}.`);
};

if (args.includes('--help') || args.includes('-h')) {
  console.log(USAGE);
} else if (!cmd) {
  const b = activeBudget();
  if (b) show(b, Object.keys(load().sources).length);
  else console.log(`Geen budget.\n\n${USAGE}`);
} else if (cmd === 'start') {
  const current = activeBudget();
  if (current?.by === 'run') fail('Er loopt een run met een eigen budget (/onderzoek).');
  const sources = Number(opt('--sources'));
  if (!Number.isInteger(sources) || sources < 1) fail('--sources moet een aantal zijn, voor alle agents samen.');
  const until = opt('--until') === undefined ? undefined : nextTime(opt('--until')) ?? fail('--until moet een tijd zijn als 06:00.');
  const now = Object.keys(load().sources).length;
  const budget = { sources, startSources: now, until, startedAt: new Date().toISOString() };
  fs.mkdirSync(STATE, { recursive: true });
  fs.writeFileSync(BUDGET_FILE, `${JSON.stringify(budget, null, 2)}\n`);
  show(budget, now);
} else if (cmd === 'stop') {
  fs.rmSync(BUDGET_FILE, { force: true });
  console.log('Budget opgeheven.');
} else {
  console.log(USAGE);
  process.exit(2);
}
