import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { SCANS } from './paths.js';
import { readManifest, appendManifestRow } from './manifest.js';

export const METHODS = ['download', 'screenshot', 'uitsnede', 'gebruiker', 'onbekend'];
export const DOWNLOADS = process.env.KWARTIERTJE_DOWNLOADS || path.join(os.homedir(), 'Downloads');
const PARTIAL = /\.(crdownload|download|part|tmp)$|^~\$|^\./;

export const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

export function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

// The newest finished files in the downloads folder, newest last, no older than maxAgeMin (or than since, a Date).
// With waitSec, waits that long for a running download to finish and for enough files to arrive.
export function recentDownloads(count, maxAgeMin = 30, { since, waitSec = 0 } = {}) {
  const deadline = Date.now() + waitSec * 1000;
  for (;;) {
    try {
      return pickDownloads(count, maxAgeMin, since);
    } catch (e) {
      if (Date.now() >= deadline) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000);
    }
  }
}

function pickDownloads(count, maxAgeMin, since) {
  if (!fs.existsSync(DOWNLOADS)) throw new Error(`Downloadmap ${DOWNLOADS} bestaat niet (zet KWARTIERTJE_DOWNLOADS).`);
  const now = Date.now();
  const files = fs.readdirSync(DOWNLOADS)
    .filter((f) => !PARTIAL.test(f))
    .map((f) => ({ file: path.join(DOWNLOADS, f), stat: fs.statSync(path.join(DOWNLOADS, f)) }))
    .filter((x) => x.stat.isFile() && now - x.stat.mtimeMs < maxAgeMin * 60_000 && (!since || x.stat.mtimeMs >= since.getTime()))
    .sort((a, b) => a.stat.mtimeMs - b.stat.mtimeMs);
  if (fs.readdirSync(DOWNLOADS).some((f) => /\.(crdownload|download|part)$/.test(f))) {
    throw new Error('Er loopt nog een download; probeer het zo opnieuw.');
  }
  if (files.length < count) throw new Error(`Maar ${files.length} bestand(en) in ${DOWNLOADS} ${since ? `sinds ${since.toTimeString().slice(0, 8)}` : `van de laatste ${maxAgeMin} minuten`}; verwacht ${count}. Geef --wait <seconden>, --max-age <minuten> of --file.`);
  return files.slice(-count).map((x) => x.file);
}

function moveFile(from, to) {
  try {
    fs.renameSync(from, to);
  } catch (e) {
    if (e.code !== 'EXDEV') throw e;
    fs.copyFileSync(from, to);
    fs.unlinkSync(from);
  }
}

// Moves (or with keep: copies) files into scans/<sourceId>/ and writes a provenance row for each.
export function importFiles(sourceId, specs) {
  const dir = path.join(SCANS, sourceId);
  fs.mkdirSync(dir, { recursive: true });
  const manifest = readManifest();
  const bySha = new Map([...manifest.values()].map((r) => [r.sha256, r.file]));
  const added = [];
  for (const spec of specs) {
    if (!fs.existsSync(spec.path)) throw new Error(`Bestand ${spec.path} bestaat niet.`);
    if (!METHODS.includes(spec.method)) throw new Error(`--method moet een van ${METHODS.join(', ')} zijn.`);
    const hash = sha256(spec.path);
    const known = bySha.get(hash);
    if (known) {
      added.push({ file: known, existing: true });
      continue;
    }
    const ext = path.extname(spec.path);
    const base = (spec.name || path.basename(spec.path, ext)).replace(/[^\p{L}\p{N}._-]+/gu, '_');
    let name = `${base}${ext.toLowerCase()}`;
    for (let i = 2; fs.existsSync(path.join(dir, name)); i++) name = `${base}-${i}${ext.toLowerCase()}`;
    const target = path.join(dir, name);
    if (spec.keep) fs.copyFileSync(spec.path, target);
    else moveFile(spec.path, target);
    const file = `${sourceId}/${name}`;
    appendManifestRow({ file, sha256: hash, bytes: fs.statSync(target).size, origin: spec.origin || '', retrieved: stamp(), method: spec.method, note: spec.note || '' });
    bySha.set(hash, file);
    added.push({ file, existing: false });
  }
  return added;
}
