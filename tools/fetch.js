import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { politeFetch, Cooldown, BrowserOnly } from '../lib/hosts.js';
import { importFiles } from '../lib/scans.js';

const USAGE = `Gebruik: kwartiertje fetch <url> <Bxx> [--name <bestandsnaam>] [--note "…"]

Haalt een scan (afbeelding of pdf) rechtstreeks op, met de gespreide verzoeken van kwartiertje hosts,
zet hem in scans/Bxx/ met de url als herkomst, en voegt hem toe aan files: van de bron.
Lukt het niet (blokkade, webpagina in plaats van een bestand), haal de scan dan via de browser
en zet hem erbij met: kwartiertje capture <Bxx> --download --origin <url>`;

const args = process.argv.slice(2);
const opts = {};
const pos = [];
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--')) opts[args[i].slice(2)] = args[++i];
  else pos.push(args[i]);
}
const [url, sourceId] = pos;
if (!url || !/^B\d+$/i.test(sourceId || '')) {
  console.log(USAGE);
  process.exit(2);
}

const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/tiff': '.tif', 'application/pdf': '.pdf' };
try {
  const { bytes, type } = await politeFetch(url, { as: 'bytes', timeout: 120_000 });
  const ext = EXT[type.split(';')[0].trim()];
  if (!ext) throw new Error(`Geen afbeelding of pdf maar ${type || 'onbekend type'}.`);
  const base = opts.name || decodeURIComponent(new URL(url).pathname.split('/').filter((s) => s && !/^(full|max|0|default\.jpg|\d+,\d+|!?\d+,\d*)$/.test(s)).pop() || 'scan').replace(/\.\w+$/, '');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kwartiertje-'));
  const file = path.join(tmp, `${base}${ext}`);
  fs.writeFileSync(file, bytes);
  process.argv = [process.argv[0], 'add', 'file', sourceId.toUpperCase(), '--file', file, '--method', 'download', '--origin', url, ...(opts.note ? ['--file-note', opts.note] : [])];
  await import('./add.js');
  fs.rmSync(tmp, { recursive: true, force: true });
} catch (e) {
  console.error(e.message);
  process.exit(e instanceof Cooldown ? 3 : e instanceof BrowserOnly ? 4 : 1);
}
