#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ENGINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const COMMANDS = {
  start: 'server.js',
  init: 'tools/init.js',
  check: 'tools/check.js',
  find: 'tools/find.js',
  show: 'tools/show.js',
  'next-id': 'tools/next-id.js',
  ask: 'tools/ask.js',
  reviews: 'tools/reviews.js',
  export: 'tools/export-gedcom.js',
  geocode: 'tools/geocode.js',
  provenance: 'tools/provenance.js',
  add: 'tools/add.js',
  set: 'tools/add.js',
  remove: 'tools/add.js',
  rename: 'tools/add.js',
  task: 'tools/add.js',
  'remove-file': 'tools/add.js',
  capture: 'tools/add.js',
  search: 'tools/search.js',
  fetch: 'tools/fetch.js',
  scans: 'tools/scans.js',
  compare: 'tools/compare.js',
  hosts: 'tools/hosts.js',
  enhance: 'tools/enhance.js',
  book: 'tools/book.js',
  status: 'tools/status.js',
  budget: 'tools/budget.js',
};

const [cmd, ...rest] = process.argv.slice(2);
if (!COMMANDS[cmd]) {
  console.log(`Gebruik: kwartiertje <commando> [argumenten]

  init        nieuwe stamboommap opzetten in de huidige map
  start       viewer op http://localhost:4747
  check       alles controleren (--all toont ook meldingen; --only <bestand>… alleen die bestanden)
  status      kort overzicht: fouten, controlevragen, taken, afkoelende hosts
  find        personen, bronnen en taken zoeken
  show        persoon, gezin, bron (Bxx) of vraag (Vxx) tonen
  next-id     volgende vrije nummers
  ask         controlevraag over een scan klaarzetten
  reviews     controlevragen tonen en afsluiten
  export      GEDCOM-export
  geocode     coördinaten voor nieuwe plaatsen opzoeken (--addresses: voor adressen)
  add         bron, persoon, feit, gezin, kind, taak of tak vastleggen (kwartiertje add voor de opties)
  set         een veld wijzigen: graad, gelezen, tak, naam (kwartiertje set --help)
  task        onderzoekstaak afronden of schrappen (task done|drop <Rxx>)
  remove      dubbele persoon of gezin weghalen (naar archive/removed/)
  rename      id van een persoon of gezin veranderen, met alle verwijzingen
  remove-file scan bij een bron weghalen (naar archive/removed/)
  capture     bestanden bij een bron zetten (= add file)
  search      zoeken in de index van Open Archieven (--show voor één akte)
  fetch       scan van een url ophalen en bij een bron zetten
  scans       wachtrij van scans die via de browser moeten
  compare     twee kwartierstaten naast elkaar: zelfde personen, aktes, plaatsen en tijden
  hosts       welke archiefservers afkoelen na te veel verzoeken
  enhance     leesbare uitsnede van een scan (contrast, kanaal, stroken)
  budget      één totaal aan nieuwe bronnen (en een eindtijd) voor alle agents samen
  book        boeken zonder index: opname bij datum, en wat er al doorgelezen is
  provenance  herkomst van scans vastleggen

Elk commando heeft --help. De stamboommap is de dichtstbijzijnde map met data/config.yaml, of KWARTIERTJE_DIR.`);
  process.exit(cmd ? 2 : 0);
}
const HELP = {
  start: 'Gebruik: kwartiertje start [--with <andere stamboommap>]…   viewer op http://localhost:4747 (PORT=… voor een andere poort); --with maakt die map vergelijkbaar in Samen (alleen lezen)',
  check: `Gebruik: kwartiertje check [--all] [--only <pad>[,<pad>]…]
  --all    ook de meldingen (info) tonen
  --only   alleen problemen in deze bestanden (data/people/x.yaml, ook met komma's); exit 1 bij fouten`,
  status: 'Gebruik: kwartiertje status [--json]   personen, bronnen, fouten, controlevragen, taken, afkoelende hosts, voorouders per generatie\n       kwartiertje status --gen <n>   voorouders in generatie n zonder (beide) ouders',
  'next-id': 'Gebruik: kwartiertje next-id   volgende vrije Bxx en Vxx (nieuwe bronnen krijgen hun nummer van add source; voorspel het niet)',
  reviews: `Gebruik: kwartiertje reviews [--all]                   open (en beantwoorde) controlevragen
       kwartiertje reviews close <Vxx> "<wat er met het antwoord is gedaan>"
       kwartiertje reviews --backfill [n]              voorlopige lezingen die het vragen waard zijn`,
  export: 'Gebruik: kwartiertje export [--out <bestand.ged>] [--include-living]   GEDCOM-export',
  geocode: `Gebruik: kwartiertje geocode                 coördinaten opzoeken voor plaatsen die nog niet in data/places.yaml staan, en toevoegen
       kwartiertje geocode "<plaats>" […]    alleen opzoeken en tonen, schrijft niets
       kwartiertje geocode --addresses       adressen uit feiten op de kaart zetten in data/addresses.yaml (--redo: niet-gecontroleerde opnieuw, --dry-run)
       --country nl,de,dk,be                 landen om in te zoeken (standaard nl)

Zoekt in Nederland, tenzij --country anders zegt: een buitenlandse plaats landt anders op een Nederlandse straat met
dezelfde naam. Controleer elk resultaat met "geen plaatsknoop", oude gemeenten en namen die in meer provincies
voorkomen, en zet daarna checked: true.`,
  provenance: 'Gebruik: kwartiertje provenance [--verify]   herkomstregels in data/scans.tsv aanvullen; --verify controleert de checksums\n       kwartiertje provenance --origin <bestand> <url>   verkeerd overgetikte origin van één bestand verbeteren',
  init: null,
  hosts: null,
  scans: null,
  compare: null,
  book: null,
  budget: null,
};
if (rest.includes('--help') || rest.includes('-h')) {
  if (HELP[cmd]) {
    console.log(HELP[cmd]);
    process.exit(0);
  }
  if (!(cmd in HELP)) rest.splice(0, rest.length, '--help');
}
process.argv = [process.argv[0], path.join(ENGINE, COMMANDS[cmd]), ...(cmd === 'capture' ? ['file', ...rest] : cmd === 'task' ? ['task-edit', ...rest] : cmd === 'set' || cmd === 'remove' || cmd === 'rename' || cmd === 'remove-file' ? [cmd, ...rest] : rest)];
await import(pathToFileURL(path.join(ENGINE, COMMANDS[cmd])).href);
