import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { execFileSync } from 'node:child_process';
import { DATA, PROJECT, REFERENCE } from '../lib/paths.js';
import { emit, schemaHeader, appendToList, withLock } from '../lib/edit.js';

const USAGE = `Gebruik: kwartiertje book                                  alle boeken met gelezen bereiken
       kwartiertje book new <id> --title "…" [--url --archive --reference --images n]
       kwartiertje book <id>                             ijkpunten, secties en wat er gelezen is
       kwartiertje book <id> where <datum>               welke opname hoort bij een datum (uit de ijkpunten)
       kwartiertje book <id> anchor <opname> <datum> [--section "Dopen"]   ijkpunt vastleggen
       kwartiertje book <id> read <van>-<tot> "<gezocht>" [--found B12,B13] [--section "Dopen"]
                                                         vastleggen wat doorgelezen is, ook als er niets gevonden is
       kwartiertje book <id> attach <pdf> [--text <txt>] [--origin <url>]
                                                         het hele boek als PDF bij de kaart zetten; de tekstlaag wordt per opname
                                                         doorzoekbaar (pdftotext, of --text met al uitgehaalde tekst, pagina's
                                                         gescheiden door een form feed). PDF en tekst gaan naar reference/books/.
       kwartiertje book <id> search "<woord>" [--context n]   de tekst van het boek doorzoeken; geeft opnamenummers

Een boek is een register zonder naamindex dat je per opname doorbladert (Archion, Arkivalieronline, FamilySearch).
Kijk eerst of het hele boek als PDF te downloaden is: dan lees je het lokaal in plaats van per opname.
Opnamenummers zijn die van de viewer.`;

const DIR = path.join(DATA, 'books');
const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  console.log(USAGE);
  process.exit(0);
}
const opts = {};
const pos = [];
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--')) opts[args[i].slice(2)] = args[++i];
  else pos.push(args[i]);
}
const fail = (msg) => {
  console.error(msg);
  process.exit(1);
};
const file = (id) => path.join(DIR, `${id}.yaml`);
const read = (id) => {
  if (!fs.existsSync(file(id))) fail(`Boek ${id} bestaat niet. Maak het met: kwartiertje book new ${id} --title "…"`);
  return yaml.load(fs.readFileSync(file(id), 'utf8'), { schema: yaml.CORE_SCHEMA });
};
const today = () => new Date().toISOString().slice(0, 10);

function toYear(date) {
  const m = String(date).match(/(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?/);
  if (!m) fail(`Datum ${date} niet herkend; gebruik 1761, 1761-03 of 1761-03-12.`);
  return Number(m[1]) + ((Number(m[2] || 1) - 1) + (Number(m[3] || 1) - 1) / 31) / 12;
}

function where(book, date) {
  const y = toYear(date);
  const anchors = (book.anchors || []).filter((a) => !opts.section || a.section === opts.section).map((a) => ({ ...a, y: toYear(a.date) })).sort((a, b) => a.image - b.image);
  const sections = [...new Set(anchors.map((a) => a.section || ''))];
  if (!anchors.length) fail('Nog geen ijkpunten. Leg er twee vast: kwartiertje book <id> anchor <opname> <datum>');
  for (const sec of sections) {
    const list = anchors.filter((a) => (a.section || '') === sec).sort((a, b) => a.y - b.y);
    if (list.length < 2) {
      console.log(`${sec || 'boek'}: maar één ijkpunt (opname ${list[0].image} = ${list[0].date}); leg er nog een vast.`);
      continue;
    }
    let lo = list[0];
    let hi = list.at(-1);
    for (let i = 0; i < list.length - 1; i++) if (list[i].y <= y && y <= list[i + 1].y) { lo = list[i]; hi = list[i + 1]; }
    if (y < list[0].y) [lo, hi] = [list[0], list[1]];
    if (y > list.at(-1).y) [lo, hi] = [list.at(-2), list.at(-1)];
    const perYear = (hi.image - lo.image) / (hi.y - lo.y || 1);
    const est = Math.round(lo.image + (y - lo.y) * perYear);
    const outside = y < list[0].y || y > list.at(-1).y;
    console.log(`${sec ? `${sec}: ` : ''}opname ≈ ${est}  (${perYear.toFixed(1)} opnamen per jaar tussen ${lo.image} = ${lo.date} en ${hi.image} = ${hi.date}${outside ? '; buiten de ijkpunten, minder zeker' : ''})`);
    const done = (book.read || []).filter((r) => r.from <= est && est <= r.to);
    for (const r of done) console.log(`  al gelezen: ${r.from}–${r.to} voor "${r.for}" (${r.date}${r.found?.length ? `, gevonden ${r.found.join(', ')}` : ', niets gevonden'})`);
  }
}

function summary(book) {
  console.log(`${book.id}: ${book.title}${book.images ? ` (${book.images} opnamen)` : ''}`);
  if (book.url) console.log(`  ${book.url}`);
  for (const s of book.sections || []) console.log(`  sectie ${s.name}: ${s.from}–${s.to}${s.note ? `  ${s.note}` : ''}`);
  const anchors = [...(book.anchors || [])].sort((a, b) => a.image - b.image);
  if (anchors.length) console.log(`  ijkpunten: ${anchors.map((a) => `${a.image}=${a.date}${a.section ? ` (${a.section})` : ''}`).join(', ')}`);
  for (const r of [...(book.read || [])].sort((a, b) => a.from - b.from)) {
    console.log(`  gelezen ${String(`${r.from}–${r.to}`).padEnd(10)} ${r.for}  → ${r.found?.length ? r.found.join(', ') : 'niets'}  (${r.date})`);
  }
  if (book.images && book.read?.length) {
    const seen = new Set();
    for (const r of book.read) for (let i = r.from; i <= r.to; i++) seen.add(i);
    console.log(`  ${seen.size} van ${book.images} opnamen ooit doorgelezen (voor wat dan ook).`);
  }
}

async function append(id, key, item) {
  await withLock(() => {
    const text = fs.readFileSync(file(id), 'utf8');
    const out = appendToList(text, key, item);
    yaml.load(out, { schema: yaml.CORE_SCHEMA });
    fs.writeFileSync(file(id), out);
  });
}

const [id, cmd, ...rest] = pos;
if (!id) {
  if (!fs.existsSync(DIR)) {
    console.log(`Nog geen boeken.\n\n${USAGE}`);
    process.exit(0);
  }
  for (const f of fs.readdirSync(DIR).filter((f) => f.endsWith('.yaml')).sort()) summary(read(f.replace(/\.yaml$/, '')));
} else if (id === 'new') {
  const newId = cmd;
  if (!newId || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(newId)) fail('Geef een id als hoptrup-kerkboek-1740-1790.');
  if (!opts.title) fail('--title is verplicht.');
  if (fs.existsSync(file(newId))) fail(`Boek ${newId} bestaat al.`);
  fs.mkdirSync(DIR, { recursive: true });
  const doc = { id: newId, title: opts.title, archive: opts.archive, reference: opts.reference, url: opts.url, images: opts.images ? Number(opts.images) : undefined };
  fs.writeFileSync(file(newId), `${schemaHeader(file(newId), 'book')}${emit(doc)}\n`);
  console.log(`${path.relative(PROJECT, file(newId))} aangemaakt.`);
} else if (!cmd) {
  summary(read(id));
} else if (cmd === 'where') {
  if (!rest[0]) fail('Geef een datum.');
  where(read(id), rest[0]);
} else if (cmd === 'anchor') {
  const [image, date] = rest;
  read(id);
  if (!/^\d+$/.test(image || '') || !date) fail('Gebruik: book <id> anchor <opname> <datum>');
  toYear(date);
  await append(id, 'anchors', { image: Number(image), date, section: opts.section });
  console.log(`IJkpunt ${image} = ${date} vastgelegd.`);
} else if (cmd === 'read') {
  const [range, what] = rest;
  const m = (range || '').match(/^(\d+)(?:-(\d+))?$/);
  if (!m || !what) fail('Gebruik: book <id> read <van>-<tot> "<gezocht>" [--found B12]');
  read(id);
  const found = opts.found ? opts.found.split(',').map((s) => s.trim().toUpperCase()) : undefined;
  await append(id, 'read', { from: Number(m[1]), to: Number(m[2] || m[1]), for: what, section: opts.section, found, date: today() });
  console.log(`Gelezen ${m[1]}–${m[2] || m[1]} vastgelegd${found ? ` (gevonden ${found.join(', ')})` : ' (niets gevonden)'}.`);
} else if (cmd === 'attach') {
  const pdf = rest[0];
  if (!pdf || !fs.existsSync(pdf)) fail('Gebruik: book <id> attach <pdf> [--text <txt>] [--origin <url>]');
  const book = read(id);
  const libDir = path.join(REFERENCE, 'books');
  fs.mkdirSync(libDir, { recursive: true });
  let text;
  if (opts.text) {
    text = fs.readFileSync(opts.text, 'utf8');
  } else {
    try {
      text = execFileSync('pdftotext', ['-layout', pdf, '-'], { maxBuffer: 1 << 30, encoding: 'utf8' });
    } catch (e) {
      if (e.code === 'ENOENT') fail('pdftotext ontbreekt (brew install poppler). Haal de tekst anders zelf uit de PDF, pagina\'s gescheiden door \\f, en geef --text <bestand>.');
      throw e;
    }
  }
  const pages = text.split('\f');
  if (pages.at(-1).trim() === '') pages.pop();
  const withText = pages.filter((p) => p.trim().length > 20).length;
  const target = path.join(libDir, `${id}.pdf`);
  if (path.resolve(pdf) !== target) {
    try { fs.renameSync(pdf, target); } catch (e) { if (e.code !== 'EXDEV') throw e; fs.copyFileSync(pdf, target); fs.unlinkSync(pdf); }
  }
  fs.writeFileSync(path.join(libDir, `${id}.txt`), pages.join('\f'));
  await withLock(() => {
    const doc = yaml.load(fs.readFileSync(file(id), 'utf8'), { schema: yaml.CORE_SCHEMA });
    const out = { ...doc, images: doc.images || pages.length, local: { pdf: path.relative(PROJECT, target), text: path.relative(PROJECT, path.join(libDir, `${id}.txt`)), pages: pages.length, origin: opts.origin || doc.url, date: today() } };
    fs.writeFileSync(file(id), `${schemaHeader(file(id), 'book')}${emit(out)}\n`);
  });
  console.log(`${book.id}: ${pages.length} pagina's, ${withText} met tekst. PDF en tekst in ${path.relative(PROJECT, libDir)}/.`);
  if (withText < pages.length / 2) console.log('Weinig tekst: de PDF heeft vooral beelden zonder tekstlaag. Lees die met read-scan (enhance werkt op PDF).');
  console.log(`Zoeken: kwartiertje book ${id} search "<woord>"`);
} else if (cmd === 'search') {
  const book = read(id);
  const word = rest.join(' ');
  if (!word) fail('Gebruik: book <id> search "<woord>" [--context n]');
  if (!book.local?.text || !fs.existsSync(path.join(PROJECT, book.local.text))) fail(`Geen tekst bij ${id}. Download het hele boek en: kwartiertje book ${id} attach <pdf>`);
  const pages = fs.readFileSync(path.join(PROJECT, book.local.text), 'utf8').split('\f');
  const ctx = Number(opts.context ?? 0);
  const re = new RegExp(word.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '\\S*').replace(/\?/g, '.'), 'i');
  let hits = 0;
  pages.forEach((page, i) => {
    const lines = page.split('\n');
    lines.forEach((l, j) => {
      if (!re.test(l)) return;
      hits++;
      const from = Math.max(0, j - ctx);
      const shown = lines.slice(from, j + ctx + 1).map((x) => x.trim()).filter(Boolean).join(' / ');
      console.log(`opname ${String(i + 1).padStart(4)}: ${shown}`);
    });
  });
  console.log(`${hits} treffer(s) voor "${word}" in ${pages.length} pagina's. Tekstherkenning mist namen: geen treffer is geen bewijs van afwezigheid.`);
} else {
  console.log(USAGE);
  process.exit(2);
}
