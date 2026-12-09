// Writes the logo files to docs/logo/ and the viewer's favicon and header mark: node tools/logo.js
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { ENGINE } from '../lib/paths.js';

const OUT = path.join(ENGINE, 'docs', 'logo');
const C = { ink: '#24211d', paper: '#f5f1e8', accent: '#2b4c6f', accentDark: '#5d82ad', inkDark: '#1c1a17' };
const CUT = 'M15 87 C14.4 66 14 40 15 16 C22 15.2 30 15.8 37.5 17.6 C58 22.8 75 38 82.4 58 C85.6 67 86.6 77 86.2 87.4 C64 88.4 40 88.6 15 87 Z';
const SEC = 'M18 84 V22 A62 62 0 0 1 80 84 Z';
const card = (x, y, f, deg = 0) => `<rect x="${x}" y="${y}" width="16" height="12" rx="2.4" fill="${f}"${deg ? ` transform="rotate(${deg} ${x + 8} ${y + 6})"` : ''}/>`;
const collage = (front, back, cards) => [
  `<path d="${CUT}" fill="${back}" transform="translate(5 -5)"/>`,
  `<path d="${CUT}" fill="${front}"/>`,
  `<path d="M32.4 67C31.8 60 32.6 50 32.1 43M41 74.3C46 73.8 51.5 74.8 57.2 74.2" fill="none" stroke="${cards}" stroke-width="3" stroke-linecap="round"/>`,
  card(24, 30, cards, -4), card(58, 68, cards, 3), card(24, 68, cards, -1.5),
].join('\n  ');
const rounded = (fill, cards) => [
  `<path d="${SEC}" fill="${fill}" stroke="${fill}" stroke-width="10" stroke-linejoin="round"/>`,
  `<path d="M32 67V43M41 74H57" fill="none" stroke="${cards}" stroke-width="4.5" stroke-linecap="round"/>`,
  card(24, 30, cards), card(58, 68, cards), card(24, 68, cards),
].join('\n  ');
const svg = (viewBox, body, title, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"${extra} role="img" aria-label="${title}">\n  ${body}\n</svg>\n`;
const SERIF = `'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif`;
const wordmark = (mark, color) => `<g transform="translate(-10 -7)">\n  ${mark}\n  </g>\n  <text x="104" y="63" font-family="${SERIF}" font-size="54" font-weight="600" fill="${color}">Kwartiertje</text>`;
const files = {
  'logo.svg': svg('10 7 86 86', collage(C.ink, C.accent, C.paper), 'Kwartiertje'),
  'logo-dark.svg': svg('10 7 86 86', collage(C.paper, C.accentDark, C.inkDark), 'Kwartiertje'),
  'favicon.svg': svg('9 11 80 80', rounded(C.accent, C.paper), 'Kwartiertje'),
  'logo-wordmark.svg': svg('0 0 408 86', wordmark(collage(C.ink, C.accent, C.paper), C.ink), 'Kwartiertje'),
  'logo-wordmark-dark.svg': svg('0 0 408 86', wordmark(collage(C.paper, C.accentDark, C.inkDark), '#e6edf3'), 'Kwartiertje'),
  'social-preview.svg': svg('0 0 1280 640', `<rect width="1280" height="640" fill="${C.paper}"/>
  <g transform="translate(118 150) scale(3.9) translate(-10 -7)">
  ${collage(C.ink, C.accent, C.paper)}
  </g>
  <text x="520" y="292" font-family="${SERIF}" font-size="112" font-weight="600" fill="${C.ink}">Kwartiertje</text>
  <text x="524" y="360" font-family="${SERIF}" font-size="34" fill="#57514a">Every claim has a graded source.</text>
  <text x="524" y="406" font-family="${SERIF}" font-size="34" fill="#57514a">An AI agent searches, you decide.</text>`, 'Kwartiertje', ' width="1280" height="640"'),
};
for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(OUT, name), body);
fs.copyFileSync(path.join(OUT, 'favicon.svg'), path.join(ENGINE, 'viewer', 'favicon.svg'));
fs.copyFileSync(path.join(OUT, 'logo.svg'), path.join(ENGINE, 'viewer', 'logo.svg'));
await sharp(path.join(OUT, 'social-preview.svg')).png().toFile(path.join(OUT, 'social-preview.png'));
console.log([...Object.keys(files), 'social-preview.png'].map((f) => `docs/logo/${f}`).join('\n'));
