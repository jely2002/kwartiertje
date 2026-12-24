import { load } from '../lib/load.js';
import { browserOnly, cooling, hostOf, readHosts } from '../lib/hosts.js';
import { parseRef, fetchRecord } from '../lib/openarch.js';
import { readQueue, updateQueue, freeStale, now, OPEN } from '../lib/queue.js';

const USAGE = `Gebruik: kwartiertje scans                         de wachtrij: scans die nog via de browser moeten, per host
       kwartiertje scans want <Bxx> <url> "<wat>"     scan op de wachtrij zetten (record- of viewer-URL)
                                                      --seen als je zelf gezien hebt dat er een scan is die de index niet noemt
       kwartiertje scans next [--host <host>]         volgende scan pakken (staat dan op "bezig")
       kwartiertje scans done <Qn> ["<notitie>"]       klaar (capture bij dezelfde bron doet dit zelf)
       kwartiertje scans person <Qn> "<wat er nodig is>"   alleen de persoon kan verder (captcha, login, betaalde download)
       kwartiertje scans fail <Qn> "<reden>"           lukt niet (geen scan, verkeerde akte)
       kwartiertje scans open <Qn>                    weer op de wachtrij zetten
  --all    ook afgehandelde scans tonen
  --json   als JSON`;

const args = process.argv.slice(2);
const opts = {};
const pos = [];
for (let i = 0; i < args.length; i++) {
  if (['--host', '--by'].includes(args[i])) opts[args[i].slice(2)] = args[++i];
  else if (args[i].startsWith('--')) opts[args[i].slice(2)] = true;
  else pos.push(args[i]);
}
const [cmd, ...rest] = pos;

const fail = (msg, code = 1) => {
  console.error(msg);
  process.exit(code);
};
const line = (it) => `${it.id.padEnd(4)} ${it.source.padEnd(5)} ${it.state.padEnd(6)} ${it.what}${it.note ? `  (${it.note})` : ''}\n     ${it.url}`;

function show(items) {
  const byHost = {};
  for (const it of items) (byHost[it.host] ||= []).push(it);
  const state = readHosts();
  for (const [host, list] of Object.entries(byHost)) {
    const tags = [browserOnly(host, state) ? 'alleen browser' : 'script kan', cooling(host, state) ? 'koelt af' : null].filter(Boolean).join(', ');
    console.log(`\n${host} (${tags})`);
    for (const it of list) console.log(line(it));
  }
}

// AlleGroningers links every scan it has in the index; without one the register is not digitised.
const INDEX_KNOWS = new Set(['gra']);
async function refuseWithoutScan(source, url) {
  const ref = parseRef(url) || parseRef(source.url);
  if (!INDEX_KNOWS.has(ref?.archive)) return;
  let rec;
  try {
    rec = await fetchRecord(ref);
  } catch {
    return;
  }
  if (!rec.scans.length) fail(`Niet op de wachtrij: de index noemt geen scan bij ${source.id} (${rec.reference.institution}), dus het register is niet gedigitaliseerd. Is de scan echt nodig: add task … --needs visit. Heb je hem op de site gezien: --seen.`);
}

const setState = (id, state, note) => updateQueue((q) => {
  const it = q.items.find((x) => x.id === id.toUpperCase());
  if (!it) fail(`${id} staat niet op de wachtrij.`);
  Object.assign(it, { state, updated: now(), ...(note ? { note } : {}) });
  return it;
});

if (args.includes('--help') || args.includes('-h')) {
  console.log(USAGE);
} else if (!cmd) {
  const q = await updateQueue((x) => { freeStale(x); return x; });
  const items = q.items.filter((it) => opts.all || OPEN.includes(it.state) || it.state === 'person');
  if (opts.json) {
    console.log(JSON.stringify(items, null, 2));
  } else if (!items.length) {
    console.log('De wachtrij is leeg.');
  } else {
    const waiting = items.filter((it) => OPEN.includes(it.state));
    const person = items.filter((it) => it.state === 'person');
    console.log(`${waiting.length} scans te halen${person.length ? `, ${person.length} wachten op de persoon` : ''}.`);
    show(items);
  }
} else if (cmd === 'want') {
  const [sid, url, ...what] = rest;
  if (!sid || !url || !what.length) fail(`Gebruik: kwartiertje scans want <Bxx> <url> "<wat>"`);
  const D = load();
  const source = D.sources[sid.toUpperCase()];
  if (!source) fail(`Bron ${sid} bestaat niet. Maak hem eerst met add source (read I), dan de scan op de wachtrij.`);
  if (!/^https?:\/\/[^\s"']+$/.test(url)) fail(`"${url}" is geen webadres. Geef de record- of viewer-URL, zonder aanhalingstekens erin.`);
  if (!opts.seen) await refuseWithoutScan(source, url);
  const host = hostOf(url);
  const it = await updateQueue((q) => {
    const dup = q.items.find((x) => x.source === source.id && x.url === url && (OPEN.includes(x.state) || x.state === 'person'));
    if (dup) return { ...dup, dup: true };
    const item = { id: `Q${q.next++}`, source: source.id, url, host, what: what.join(' '), by: opts.by, added: now(), updated: now(), state: 'open' };
    q.items.push(item);
    return item;
  });
  console.log(it.dup ? `Stond er al: ${it.id}.` : `${it.id} op de wachtrij: ${source.id} bij ${host}.`);
  if (!it.dup && !browserOnly(host)) console.log(`Let op: ${host} staat niet als alleen-browser bekend. Is er een directe beeld-URL, probeer dan eerst kwartiertje fetch <url> ${source.id}.`);
  console.log(`id: ${it.id}`);
} else if (cmd === 'next') {
  const it = await updateQueue((q) => {
    freeStale(q);
    const state = readHosts();
    const pick = q.items.find((x) => x.state === 'open' && (!opts.host || x.host === opts.host) && !cooling(x.host, state));
    if (pick) Object.assign(pick, { state: 'busy', updated: now() });
    return pick;
  });
  if (!it) {
    console.log(opts.host ? `Niets meer open voor ${opts.host}.` : 'Niets meer open (of alles wat open is koelt af).');
    process.exit(5);
  }
  console.log(opts.json ? JSON.stringify(it, null, 2) : `${line(it)}\nHaal de scan in de browser, dan: kwartiertje capture ${it.source} --download --origin <url>   (zet ${it.id} vanzelf op klaar)`);
} else if (['done', 'person', 'fail', 'open'].includes(cmd)) {
  const [id, ...note] = rest;
  if (!id) fail(USAGE);
  if ((cmd === 'person' || cmd === 'fail') && !note.length) fail(`Geef aan waarom: kwartiertje scans ${cmd} ${id} "<reden>"`);
  const it = await setState(id, cmd, note.join(' '));
  console.log(`${it.id} (${it.source}): ${{ done: 'klaar', person: 'wacht op de persoon', fail: 'lukt niet', open: 'weer open' }[cmd]}.`);
} else {
  fail(USAGE, 2);
}
