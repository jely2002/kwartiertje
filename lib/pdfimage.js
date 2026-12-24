import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { STATE } from './edit.js';

const MAX_SIDE = 8000;

// Archive viewers often hand out a PDF that wraps one scanned JPEG. Returns the largest JPEG stream in the PDF, or null.
export function pdfJpeg(file) {
  const buf = fs.readFileSync(file);
  if (buf.toString('ascii', 0, 5) !== '%PDF-') return null;
  let best = null;
  for (let i = buf.indexOf('stream'); i >= 0; i = buf.indexOf('stream', i + 6)) {
    let start = i + 6;
    if (buf[start] === 0x0d) start++;
    if (buf[start] === 0x0a) start++;
    if (buf[start] !== 0xff || buf[start + 1] !== 0xd8 || buf[start + 2] !== 0xff) continue;
    const end = buf.indexOf('endstream', start);
    if (end < 0) break;
    let stop = end;
    while (stop > start && (buf[stop - 1] === 0x0a || buf[stop - 1] === 0x0d)) stop--;
    if (!best || stop - start > best.length) best = buf.subarray(start, stop);
    i = end;
  }
  return best;
}

let library;
async function openPdf(file) {
  library ||= import('@hyzyla/pdfium').then((m) => m.PDFiumLibrary.init());
  return (await library).loadDocument(fs.readFileSync(file));
}

export async function pdfPageCount(file) {
  const doc = await openPdf(file);
  try {
    return doc.getPageCount();
  } finally {
    doc.destroy();
  }
}

// One page as PNG, for PDFs pdfJpeg cannot help with (JBIG2 and fax scans, a chosen page). Rendered at the resolution of
// the scan inside, so --px boxes are pixels of the scan; cached, because a large page takes seconds.
export async function pdfPage(file, number = 1) {
  const { size, mtimeMs } = fs.statSync(file);
  const key = crypto.createHash('sha1').update(`${path.resolve(file)}|${size}|${mtimeMs}|${number}`).digest('hex').slice(0, 16);
  const cached = path.join(STATE, 'pdf', `${key}.png`);
  if (fs.existsSync(cached)) return fs.readFileSync(cached);
  const doc = await openPdf(file);
  try {
    const count = doc.getPageCount();
    if (!(number >= 1 && number <= count)) throw new Error(`Bladzijde ${number} bestaat niet; ${path.basename(file)} heeft er ${count}.`);
    const page = doc.getPage(number - 1);
    const { originalWidth: w, originalHeight: h } = page.getOriginalSize();
    let widest = 0;
    for (const o of page.objects()) {
      if (o.type !== 'image') continue;
      try {
        widest = Math.max(widest, (await o.getImageDataRaw()).width);
      } catch {
        // an image without a readable size: the default resolution will do
      }
    }
    const scale = Math.min(widest > w ? widest / w : 200 / 72, MAX_SIDE / Math.max(w, h));
    const png = await page.render({ scale, render: ({ data, width, height }) => sharp(data, { raw: { width, height, channels: 4 }, limitInputPixels: false }).png().toBuffer() });
    fs.mkdirSync(path.dirname(cached), { recursive: true });
    fs.writeFileSync(cached, png.data);
    return Buffer.from(png.data);
  } finally {
    doc.destroy();
  }
}

export const pdfImage = async (file) => pdfJpeg(file) ?? pdfPage(file);
