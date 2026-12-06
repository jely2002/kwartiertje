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
};

const [cmd, ...rest] = process.argv.slice(2);
if (!COMMANDS[cmd]) {
  console.log(`Gebruik: kwartiertje <commando> [argumenten]

  init        nieuwe stamboommap opzetten in de huidige map
  start       viewer op http://localhost:4747
  check       alles controleren (--all toont ook meldingen)
  find        personen, bronnen en taken zoeken
  show        persoon, gezin, bron (Bxx) of vraag (Vxx) tonen
  next-id     volgende vrije nummers
  ask         controlevraag over een scan klaarzetten
  reviews     controlevragen tonen en afsluiten
  export      GEDCOM-export
  geocode     coördinaten voor nieuwe plaatsen opzoeken
  provenance  herkomst van scans vastleggen

De stamboommap is de dichtstbijzijnde map met data/config.yaml, of KWARTIERTJE_DIR.`);
  process.exit(cmd ? 2 : 0);
}
process.argv = [process.argv[0], path.join(ENGINE, COMMANDS[cmd]), ...rest];
await import(pathToFileURL(path.join(ENGINE, COMMANDS[cmd])).href);
