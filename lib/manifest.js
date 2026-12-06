import fs from 'node:fs';
import path from 'node:path';
import { DATA } from './paths.js';

export const MANIFEST_COLUMNS = ['file', 'sha256', 'bytes', 'origin', 'retrieved', 'method', 'note'];
const FILE = path.join(DATA, 'scans.tsv');

export function readManifest(dataDir) {
  const rows = new Map();
  const file = dataDir ? path.join(dataDir, 'scans.tsv') : FILE;
  if (!fs.existsSync(file)) return rows;
  const lines = fs.readFileSync(file, 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));
  for (const line of lines.slice(1)) {
    const cells = line.split('\t');
    const row = Object.fromEntries(MANIFEST_COLUMNS.map((c, i) => [c, cells[i] ?? '']));
    rows.set(row.file, row);
  }
  return rows;
}

export function appendManifestRow(row) {
  const cells = MANIFEST_COLUMNS.map((c) => String(row[c] ?? '').replace(/[\t\n]/g, ' '));
  if (!fs.existsSync(FILE)) fs.writeFileSync(FILE, `${MANIFEST_COLUMNS.join('\t')}\n`);
  const text = fs.readFileSync(FILE, 'utf8');
  fs.appendFileSync(FILE, `${text.endsWith('\n') ? '' : '\n'}${cells.join('\t')}\n`);
}
