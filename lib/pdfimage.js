import fs from 'node:fs';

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
