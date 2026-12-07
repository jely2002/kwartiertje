import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { load, DATA, SCANS, PROJECT } from '../lib/load.js';
import { ARCHIVE } from '../lib/paths.js';
import { readManifest, MANIFEST_COLUMNS } from '../lib/manifest.js';

// kwartiertje provenance                 add a row for every scan without one (checksum, size, file date, origin guessed from the source)
// kwartiertje provenance --import f   take rows from a TSV (file, origin, retrieved, method, note) for files that have no known origin yet
// kwartiertje provenance --verify     recompute every checksum and report changed or missing files
// kwartiertje provenance --origin <file> <url>   correct the origin of one row (a mistyped URL), in place

const FILE = path.join(DATA, 'scans.tsv');
const HEADER = '# Herkomst van de bestanden in scans/. Een regel per bestand; checksum en grootte maken wijzigingen zichtbaar (kwartiertje provenance --verify).\n# method: download, screenshot (schermafdruk uit een viewer), uitsnede, gebruiker (door de onderzoeker aangeleverd), onbekend. retrieved zonder tijd met "(bestandsdatum)" is de wijzigingsdatum van het bestand, niet de downloaddatum.\n';

const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const args = process.argv.slice(2);
const rows = readManifest();
const D = load();
const sourceOf = {};
for (const s of Object.values(D.sources)) for (const f of s.files || []) sourceOf[f] = s;

const moved = {};
const movesFile = path.join(ARCHIVE, 'moves.tsv');
if (fs.existsSync(movesFile)) {
  for (const line of fs.readFileSync(movesFile, 'utf8').split('\n')) {
    const [from, to] = line.split('\t');
    if (to?.startsWith('scans/')) moved[to.slice(6)] = from;
  }
}

function guess(file) {
  const s = sourceOf[file];
  const base = path.basename(file);
  const na = base.match(/^NL-HaNA_([\d.]+)_(\d+)_(\d+)\.\w+$/);
  if (na) return { origin: `https://www.nationaalarchief.nl/onderzoeken/archief/${na[1]}/invnr/${na[2]}/file/${base.replace(/\.\w+$/, '')}`, note: 'origin afgeleid uit de bestandsnaam' };
  const notes = [];
  if (moved[file]) notes.push(`verplaatst uit ${moved[file]}`);
  if (s?.url) notes.push('origin is de recordpagina van de bron, niet de beeldserver');
  return { origin: s?.url || '', note: notes.join('; ') };
}

function write() {
  const body = [...rows.values()].sort((a, b) => a.file.localeCompare(b.file, 'nl', { numeric: true }))
    .map((r) => MANIFEST_COLUMNS.map((c) => String(r[c] ?? '').replace(/[\t\n]/g, ' ')).join('\t'));
  fs.writeFileSync(FILE, HEADER + MANIFEST_COLUMNS.join('\t') + '\n' + body.join('\n') + '\n');
}

if (args[0] === '--origin') {
  const [, file, url] = args;
  if (!file || !url) { console.error('Gebruik: kwartiertje provenance --origin <bestand onder scans/, bv. B12/foto.jpg> <url>'); process.exit(1); }
  if (!/^https?:\/\/\S+$/.test(url)) { console.error(`"${url}" is geen URL.`); process.exit(1); }
  const key = file.replace(/^scans\//, '');
  const row = rows.get(key);
  if (!row) { console.error(`Geen regel voor ${key} in data/scans.tsv.`); process.exit(1); }
  if (row.origin === url) { console.log(`${key} heeft deze origin al.`); process.exit(0); }
  const today = new Date().toISOString().slice(0, 10);
  const fixed = { ...row, origin: url, note: [row.note, `origin verbeterd ${today}`].filter(Boolean).join('; ') };
  const lines = fs.readFileSync(FILE, 'utf8').split('\n');
  const i = lines.findIndex((l) => l.split('\t')[0] === key);
  lines[i] = MANIFEST_COLUMNS.map((c) => String(fixed[c] ?? '').replace(/[\t\n]/g, ' ')).join('\t');
  fs.writeFileSync(FILE, lines.join('\n'));
  console.log(`${key}\n  was:  ${row.origin}\n  nu:   ${url}`);
  process.exit(0);
}

const files = (function list(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name.startsWith('.')) return [];
    const p = path.join(dir, e.name);
    return e.isDirectory() ? list(p) : [path.relative(SCANS, p)];
  });
})(SCANS).filter((f) => !f.startsWith('_unsorted/'));

if (args[0] === '--verify') {
  let bad = 0;
  for (const r of rows.values()) {
    const full = path.join(SCANS, r.file);
    if (!fs.existsSync(full)) { console.log(`ontbreekt   ${r.file}`); bad++; continue; }
    if (sha(full) !== r.sha256) { console.log(`gewijzigd   ${r.file}`); bad++; }
  }
  for (const f of files) if (!rows.has(f)) { console.log(`geen regel  ${f}`); bad++; }
  console.log(bad ? `${bad} afwijking(en).` : `${rows.size} bestanden, alle checksums kloppen.`);
  process.exit(bad ? 1 : 0);
}

if (args[0] === '--import') {
  let n = 0;
  for (const line of fs.readFileSync(args[1], 'utf8').split('\n')) {
    const [file, origin, retrieved, method, note] = line.split('\t');
    if (!file || !fs.existsSync(path.join(SCANS, file))) continue;
    const cur = rows.get(file);
    if (cur && cur.method !== 'onbekend') continue;
    const full = path.join(SCANS, file);
    rows.set(file, { file, sha256: sha(full), bytes: fs.statSync(full).size, origin, retrieved, method, note });
    n++;
  }
  write();
  console.log(`${n} regel(s) bijgewerkt uit ${args[1]}.`);
  process.exit(0);
}

let added = 0;
for (const f of files) {
  if (rows.has(f)) continue;
  const full = path.join(SCANS, f);
  const st = fs.statSync(full);
  const g = guess(f);
  rows.set(f, { file: f, sha256: sha(full), bytes: st.size, origin: g.origin, retrieved: `${st.mtime.toISOString().slice(0, 10)} (bestandsdatum)`, method: 'onbekend', note: g.note });
  added++;
}
write();
console.log(`${added} regel(s) toegevoegd; ${rows.size} in ${path.relative(PROJECT, FILE)}.`);
