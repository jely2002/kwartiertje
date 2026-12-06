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
  capture: 'tools/add.js',
  search: 'tools/search.js',
  fetch: 'tools/fetch.js',
  hosts: 'tools/hosts.js',
  enhance: 'tools/enhance.js',
  book: 'tools/book.js',
  status: 'tools/status.js',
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
  geocode     coördinaten voor nieuwe plaatsen opzoeken
  add         bron, persoon, feit, gezin, kind of taak vastleggen (kwartiertje add voor de opties)
  capture     bestanden bij een bron zetten (= add file)
  search      zoeken in de index van Open Archieven (--show voor één akte)
  fetch       scan van een url ophalen en bij een bron zetten
  hosts       welke archiefservers afkoelen na te veel verzoeken
  enhance     leesbare uitsnede van een scan (contrast, kanaal, stroken)
  book        boeken zonder index: opname bij datum, en wat er al doorgelezen is
  provenance  herkomst van scans vastleggen

De stamboommap is de dichtstbijzijnde map met data/config.yaml, of KWARTIERTJE_DIR.`);
  process.exit(cmd ? 2 : 0);
}
process.argv = [process.argv[0], path.join(ENGINE, COMMANDS[cmd]), ...(cmd === 'capture' ? ['file', ...rest] : rest)];
await import(pathToFileURL(path.join(ENGINE, COMMANDS[cmd])).href);
