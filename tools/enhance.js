import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { PROJECT, SCANS } from '../lib/paths.js';
import { STATE } from '../lib/edit.js';
import { pdfJpeg } from '../lib/pdfimage.js';

const USAGE = `Gebruik: kwartiertje enhance <bestand> [opties]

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
  --save <Bxx>       bewaar het resultaat ook bij de bron als uitsnede (method uitsnede)

Elk resultaat meldt welk pixelgebied van het origineel het toont, zodat je het met ask --px kunt aanwijzen.`;

const args = process.argv.slice(2);
const opts = {};
const pos = [];
for (let i = 0; i < args.length; i++) {
  if (['--plain', '--invert'].includes(args[i])) opts[args[i].slice(2)] = true;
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

const input = [pos[0], path.join(SCANS, pos[0]), path.join(PROJECT, pos[0])].find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
if (!input) fail(`Bestand ${pos[0]} niet gevonden (ook niet onder scans/).`);

let source = input;
if (/\.pdf$/i.test(input)) {
  source = pdfJpeg(input);
  if (!source) fail(`${pos[0]} is een pdf zonder ingebedde jpeg; zet de pagina eerst om naar een afbeelding.`);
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
const outDir = path.join(STATE, 'views');
fs.mkdirSync(outDir, { recursive: true });
const stem = path.basename(input).replace(/\.\w+$/, '');
const channel = opts.channel || 'gray';
if (!['gray', 'r', 'g', 'b'].includes(channel)) fail('--channel moet gray, r, g of b zijn.');
const rotate = opts.rotate ? Number(opts.rotate) : 0;
if (![0, 90, 180, 270].includes(rotate)) fail('--rotate moet 90, 180 of 270 zijn.');

console.log(`${path.relative(PROJECT, input)}: ${W}×${H} px`);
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
  const tag = crypto.createHash('sha1').update(JSON.stringify([input, t, channel, opts.plain, opts.invert, max, rotate])).digest('hex').slice(0, 6);
  const out = path.join(outDir, `${stem}-${tiles.length > 1 ? `t${i + 1}-` : ''}${tag}.jpg`);
  await img.jpeg({ quality: 88 }).toFile(out);
  outputs.push(out);
  console.log(`${path.relative(PROJECT, out)}  toont --px ${t.left},${t.top},${t.width},${t.height}  schaal ${scale.toFixed(2)}`);
}

if (opts.save) {
  if (outputs.length > 1) fail('--save werkt met één uitsnede, niet met --tiles.');
  const note = `uitsnede --px ${box.left},${box.top},${box.width},${box.height}${opts.plain ? '' : `, ${channel}, contrast`}`;
  process.argv = [process.argv[0], 'add', 'file', opts.save.toUpperCase(), '--file', outputs[0], '--keep', '--method', 'uitsnede', '--origin', `scans/${path.relative(SCANS, input)}`, '--file-note', note];
  await import('./add.js');
}
