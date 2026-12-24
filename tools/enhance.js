import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { PROJECT, SCANS } from '../lib/paths.js';
import { STATE } from '../lib/edit.js';
import { pdfImage, pdfPage, pdfPageCount } from '../lib/pdfimage.js';

const USAGE = `Gebruik: kwartiertje enhance <bestand> [opties]
         kwartiertje enhance --sheet <bestand|map|pdf> […] [--pages 10-30] [--cols 4] [--thumb 400]

Maakt een leesbare uitsnede van een scan: grijs of één kleurkanaal, contrast opgerekt, lokaal contrast (CLAHE)
en verscherpt. Het origineel blijft ongewijzigd; de uitsnede komt in .kwartiertje/views/.

  --px x,y,b,h       gebied in pixels van het origineel
  --region x,y,b,h   gebied als fracties (0–1)
  --channel gray|r|g|b   kanaal (standaard gray; b of r helpt bij verbleekte of gekleurde inkt)
  --plain            alleen uitsnijden en schalen, geen bewerking
  --invert           negatief
  --rotate 90|180|270   draai het resultaat (een dwars of ondersteboven gescande bladzijde); --px blijft in pixels van het origineel
  --max <px>         langste zijde van het resultaat (standaard 1600)
  --tiles <n>        deel het gebied op in n horizontale stroken met wat overlap; elke strook apart
  --page <n>         bladzijde van een pdf met meer bladzijden (ook JBIG2- en faxscans)
  --sheet            overzichtsblad: veel beelden klein naast elkaar met hun naam, om snel het goede te vinden;
                     een pdf telt per bladzijde (--pages kiest welke), hoogstens 12 beelden per blad
  --save <Bxx>       bewaar het resultaat ook bij de bron als uitsnede (method uitsnede)

Elk resultaat meldt welk pixelgebied van het origineel het toont, zodat je het met ask --px kunt aanwijzen.`;

const args = process.argv.slice(2);
const opts = {};
const pos = [];
for (let i = 0; i < args.length; i++) {
  if (['--plain', '--invert', '--sheet'].includes(args[i])) opts[args[i].slice(2)] = true;
  else if (args[i].startsWith('--')) opts[args[i].slice(2)] = args[++i];
  else pos.push(args[i]);
}
const fail = (msg) => {
  console.error(msg);
  process.exit(1);
};
if (!pos[0]) {
  console.log(USAGE);
  process.exit(0);
}

const outDir = path.join(STATE, 'views');
fs.mkdirSync(outDir, { recursive: true });
const locate = (name) => [name, path.join(SCANS, name), path.join(PROJECT, name)].find((p) => fs.existsSync(p)) ?? fail(`${name} niet gevonden (ook niet onder scans/).`);

if (opts.sheet) {
  await contactSheets();
  process.exit(0);
}

const input = locate(pos[0]);
if (fs.statSync(input).isDirectory()) fail(`${pos[0]} is een map; gebruik --sheet voor een overzicht.`);

let source = input;
const page = opts.page === undefined ? null : Number(opts.page);
if (page !== null && !(Number.isInteger(page) && page > 0)) fail('--page moet een bladzijdenummer zijn.');
if (/\.pdf$/i.test(input)) {
  try {
    const count = await pdfPageCount(input);
    source = page ? await pdfPage(input, page) : await pdfImage(input);
    if (count > 1 && !page) console.log(`Deze pdf heeft ${count} bladzijden; kies er een met --page <n>, of bekijk ze met --sheet.`);
  } catch (e) {
    fail(e.message);
  }
} else if (page) {
  fail('--page is voor pdf-bestanden.');
}
const meta = await sharp(source, { limitInputPixels: false }).metadata();
const W = meta.width;
const H = meta.height;
const nums = (s) => s.split(',').map(Number);
let box = { left: 0, top: 0, width: W, height: H };
if (opts.px) {
  const [x, y, w, h] = nums(opts.px);
  box = { left: x, top: y, width: w, height: h };
} else if (opts.region) {
  const [x, y, w, h] = nums(opts.region);
  box = { left: x * W, top: y * H, width: w * W, height: h * H };
}
box = Object.fromEntries(Object.entries(box).map(([k, v]) => [k, Math.round(v)]));
box.left = Math.max(0, Math.min(box.left, W - 1));
box.top = Math.max(0, Math.min(box.top, H - 1));
box.width = Math.max(1, Math.min(box.width, W - box.left));
box.height = Math.max(1, Math.min(box.height, H - box.top));
if (Object.values(box).some(Number.isNaN)) fail('Gebied moet vier getallen zijn.');

const n = Math.max(1, Number(opts.tiles || 1));
const overlap = n > 1 ? Math.round(box.height * 0.04) : 0;
const step = box.height / n;
const tiles = Array.from({ length: n }, (_, i) => {
  const top = Math.max(box.top, Math.round(box.top + i * step - overlap));
  const bottom = Math.min(box.top + box.height, Math.round(box.top + (i + 1) * step + overlap));
  return { left: box.left, top, width: box.width, height: bottom - top };
});

const max = Number(opts.max || 1600);
const stem = `${path.basename(input).replace(/\.\w+$/, '')}${page ? `-p${page}` : ''}`;
const channel = opts.channel || 'gray';
if (!['gray', 'r', 'g', 'b'].includes(channel)) fail('--channel moet gray, r, g of b zijn.');
const rotate = opts.rotate ? Number(opts.rotate) : 0;
if (![0, 90, 180, 270].includes(rotate)) fail('--rotate moet 90, 180 of 270 zijn.');

console.log(`${path.relative(PROJECT, input)}${page ? ` bladzijde ${page}` : ''}: ${W}×${H} px`);
const outputs = [];
for (const [i, t] of tiles.entries()) {
  let img = sharp(source, { limitInputPixels: false }).extract(t);
  const scale = Math.min(max / Math.max(t.width, t.height), 3);
  img = img.resize(Math.round(t.width * scale), Math.round(t.height * scale), { kernel: 'lanczos3' });
  if (!opts.plain) {
    img = channel === 'gray' ? img.grayscale() : img.extractChannel({ r: 'red', g: 'green', b: 'blue' }[channel]);
    img = img.normalise({ lower: 1, upper: 99 }).clahe({ width: 64, height: 64, maxSlope: 3 }).sharpen({ sigma: 1 });
  }
  if (opts.invert) img = img.negate({ alpha: false });
  if (rotate) img = sharp(await img.png().toBuffer()).rotate(rotate);
  const tag = crypto.createHash('sha1').update(JSON.stringify([input, page, t, channel, opts.plain, opts.invert, max, rotate])).digest('hex').slice(0, 6);
  const out = path.join(outDir, `${stem}-${tiles.length > 1 ? `t${i + 1}-` : ''}${tag}.jpg`);
  await img.jpeg({ quality: 88 }).toFile(out);
  outputs.push(out);
  console.log(`${path.relative(PROJECT, out)}  toont --px ${t.left},${t.top},${t.width},${t.height}  schaal ${scale.toFixed(2)}`);
}

if (opts.save) {
  if (outputs.length > 1) fail('--save werkt met één uitsnede, niet met --tiles.');
  const note = `uitsnede ${page ? `bladzijde ${page} ` : ''}--px ${box.left},${box.top},${box.width},${box.height}${opts.plain ? '' : `, ${channel}, contrast`}`;
  process.argv = [process.argv[0], 'add', 'file', opts.save.toUpperCase(), '--file', outputs[0], '--keep', '--method', 'uitsnede', '--origin', `scans/${path.relative(SCANS, input)}`, '--file-note', note];
  await import('./add.js');
}

async function contactSheets() {
  const IMAGE = /\.(jpe?g|png|tiff?|webp|pdf)$/i;
  const files = pos.map(locate).flatMap((p) => (fs.statSync(p).isDirectory()
    ? fs.readdirSync(p).filter((f) => IMAGE.test(f)).sort((a, b) => a.localeCompare(b, 'nl', { numeric: true })).map((f) => path.join(p, f))
    : [p]));
  const range = opts.pages ? String(opts.pages).match(/^(\d+)(?:-(\d+))?$/) ?? fail('--pages: 12 of 10-30.') : null;
  const wanted = (n) => !range || (n >= Number(range[1]) && n <= Number(range[2] ?? range[1]));
  const items = [];
  for (const file of files) {
    const name = path.basename(file);
    const count = /\.pdf$/i.test(file) ? await pdfPageCount(file) : 1;
    if (count === 1) items.push({ label: name, read: async () => (/\.pdf$/i.test(file) ? pdfImage(file) : file) });
    else for (let n = 1; n <= count; n++) if (wanted(n)) items.push({ label: `${name} p. ${n}`, read: () => pdfPage(file, n) });
  }
  if (!items.length) fail('Geen beelden om te tonen.');
  const cols = Math.max(1, Math.min(8, Number(opts.cols || 4)));
  const thumb = Math.max(150, Math.min(900, Number(opts.thumb || 400)));
  const bar = 26;
  const per = 12;
  const MAX_ITEMS = 60;
  if (items.length > MAX_ITEMS) fail(`${items.length} beelden is te veel ineens; kies er hoogstens ${MAX_ITEMS} (losse bestanden, of --pages voor een pdf).`);
  for (let s = 0; s * per < items.length; s++) {
    const part = items.slice(s * per, (s + 1) * per);
    const width = Math.min(cols, part.length) * thumb;
    const height = Math.ceil(part.length / cols) * (thumb + bar);
    const layers = [];
    for (const [i, it] of part.entries()) {
      const left = (i % cols) * thumb;
      const top = Math.floor(i / cols) * (thumb + bar);
      const short = it.label.length > thumb / 8 ? `…${it.label.slice(-Math.floor(thumb / 8) + 1)}` : it.label;
      const text = short.replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c]);
      layers.push({ input: Buffer.from(`<svg width="${thumb}" height="${bar}"><rect width="100%" height="100%" fill="#222"/><text x="6" y="18" font-family="sans-serif" font-size="14" fill="#fff">${text}</text></svg>`), left, top });
      const small = await sharp(await it.read(), { limitInputPixels: false }).rotate().resize(thumb - 8, thumb - 8, { fit: 'inside' }).png().toBuffer();
      layers.push({ input: small, left: left + 4, top: top + bar + 4 });
    }
    const tag = crypto.createHash('sha1').update(JSON.stringify([part.map((p) => p.label), files, cols, thumb])).digest('hex').slice(0, 6);
    const out = path.join(outDir, `sheet-${tag}.jpg`);
    await sharp({ create: { width, height, channels: 3, background: '#808080' } }).composite(layers).jpeg({ quality: 85 }).toFile(out);
    console.log(`${path.relative(PROJECT, out)}  ${part[0].label} t/m ${part.at(-1).label} (${part.length})`);
  }
}
