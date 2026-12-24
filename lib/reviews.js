import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

import { DATA } from './paths.js';
import { pdfImage } from './pdfimage.js';

export const REVIEW_DIR = path.join(DATA, 'reviews');
export const REVIEW_KINDS = { reading: 'Lezing controleren', crop: 'Betere uitsnede', identity: 'Zelfde persoon?', other: 'Overig' };
export const REVIEW_STATUS = { open: 'Open', answered: 'Beantwoord', closed: 'Afgerond' };
export const VERDICTS = { yes: 'Ja / klopt', no: 'Nee / anders', unsure: 'Weet niet / onleesbaar', done: 'Uitsnede geleverd', answer: 'Antwoord' };
export const CONFIRMING = new Set(['yes', 'no']);

const KEY_ORDER = ['id', 'created', 'asked_by', 'priority', 'kind', 'source', 'file', 'region', 'question', 'reading', 'checked', 'people', 'status', 'answer', 'resolution'];

export function reviewPath(id) {
  return path.join(REVIEW_DIR, `${id}.yaml`);
}

export function writeReview(review) {
  const ordered = {};
  for (const k of KEY_ORDER) if (review[k] !== undefined && review[k] !== null && !k.startsWith('_')) ordered[k] = review[k];
  for (const [k, v] of Object.entries(review)) if (!(k in ordered) && !k.startsWith('_') && v !== undefined) ordered[k] = v;
  fs.mkdirSync(REVIEW_DIR, { recursive: true });
  const text = yaml.dump(ordered, { lineWidth: 120, noRefs: true, flowLevel: -1, schema: yaml.CORE_SCHEMA })
    .replace(/^region:\n((?: *- .+\n){4})/m, (_m, items) => `region: [${items.trim().split('\n').map((l) => l.trim().slice(2)).join(', ')}]\n`);
  fs.writeFileSync(reviewPath(review.id), text);
}

export function readReview(id) {
  const file = reviewPath(id);
  if (!/^V\d+$/.test(id) || !fs.existsSync(file)) return null;
  return yaml.load(fs.readFileSync(file, 'utf8'), { schema: yaml.CORE_SCHEMA });
}

export function nextReviewId() {
  const ids = fs.existsSync(REVIEW_DIR) ? fs.readdirSync(REVIEW_DIR).map((f) => Number((f.match(/^V(\d+)\.yaml$/) || [])[1] || 0)) : [];
  return `V${String(Math.max(0, ...ids) + 1).padStart(2, '0')}`;
}

export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export async function imageSize(file) {
  if (/\.pdf$/i.test(file)) {
    const image = await pdfImage(file);
    return sizeOf(image, image.length);
  }
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(65536);
    return sizeOf(buf, fs.readSync(fd, buf, 0, buf.length, 0));
  } finally {
    fs.closeSync(fd);
  }
}

function sizeOf(buf, n) {
  if (buf.readUInt32BE(0) === 0x89504e47) return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < n) {
      if (buf[i] !== 0xff) { i++; continue; }
      const marker = buf[i + 1];
      const len = buf.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
      i += 2 + len;
    }
  }
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const chunk = buf.toString('ascii', 12, 16);
    if (chunk === 'VP8X') return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
    if (chunk === 'VP8 ') return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
    if (chunk === 'VP8L') { const b = buf.readUInt32LE(21); return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 }; }
  }
  return null;
}
