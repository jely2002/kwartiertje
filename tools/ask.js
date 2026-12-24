import path from 'node:path';
import { load, SCANS } from '../lib/load.js';
import { REVIEW_KINDS, writeReview, nextReviewId, today, imageSize } from '../lib/reviews.js';

const USAGE = `Gebruik: kwartiertje ask <Bxx> "<vraag>" [opties]

  --kind reading|crop|identity|other   standaard reading
  --file <pad>        bestand uit files: van de bron (nodig als de bron meer bestanden heeft)
  --region x,y,b,h    gebied als fracties van het beeld (0–1)
  --px x,y,b,h        gebied in pixels; wordt omgerekend met de afmetingen van het bestand
  --reading "<tekst>" jouw lezing, onzekere woorden tussen aanhalingstekens
  --checked "<tekst>" wat je al hebt nagekeken om het zelf op te lossen (verplicht bij reading en identity)
  --people a,b        betrokken personen
  --priority 1|2|3    1 = eerst (standaard 2)
  --by <naam>         wie de vraag stelt (standaard claude)`;

const args = process.argv.slice(2);
const opts = {};
const pos = [];
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--')) opts[args[i].slice(2)] = args[++i];
  else pos.push(args[i]);
}
const [sourceArg, question] = pos;
if (!sourceArg || !question) {
  console.error(USAGE);
  process.exit(2);
}
const fail = (msg) => {
  console.error(msg);
  process.exit(1);
};

const D = load();
const source = D.sources[sourceArg.toUpperCase()];
if (!source) fail(`Bron ${sourceArg} bestaat niet.`);
const kind = opts.kind || 'reading';
if (!REVIEW_KINDS[kind]) fail(`--kind moet een van ${Object.keys(REVIEW_KINDS).join(', ')} zijn.`);

let file = opts.file && String(opts.file).replace(/^(\.\/)?scans\//, '');
if (file && !source.files.includes(file)) file = source.files.find((f) => f.endsWith(`/${file}`)) || file;
if (file && !source.files.includes(file)) fail(`${file} staat niet in files: van ${source.id}. Kies uit:\n  ${source.files.join('\n  ')}`);
if (!file && source.files.length === 1) file = source.files[0];
if (!file && source.files.length > 1) fail(`${source.id} heeft ${source.files.length} bestanden; geef --file:\n  ${source.files.join('\n  ')}`);

const nums = (s) => s.split(',').map(Number);
let region;
if (opts.region) region = nums(opts.region);
if (opts.px) {
  if (!file) fail('--px vraagt om een bestand.');
  const size = await imageSize(path.join(SCANS, file));
  if (!size) fail(`Kan de afmetingen van ${file} niet lezen; geef --region als fracties.`);
  const [x, y, w, h] = nums(opts.px);
  region = [x / size.width, y / size.height, w / size.width, h / size.height];
}
if (region) {
  region = region.map((n) => Math.round(n * 10000) / 10000);
  if (region.length !== 4 || region.some((n) => Number.isNaN(n) || n < 0 || n > 1)) fail('Gebied moet vier getallen zijn en binnen het beeld vallen.');
  if (!file) fail('Een gebied vraagt om een bestand.');
}

const CROSS_CHECK = `Kijk eerst of andere bronnen het beslissen, en zeg met --checked "…" wat je nagekeken hebt:
  - dezelfde persoon in andere aktes: geboorte, huwelijk, overlijden, de aktes van kinderen en ouders
    (npx kwartiertje search "<naam>" en npx kwartiertje find "<naam>");
  - een patroniem of tweede voornaam als vadersnaam (Grietje "Hiddemij" Bos → Hendriks, als de vader Hendrik heette);
  - dezelfde naam elders in deze akte (handtekeningen, kantlijn, getuigen) en in de rest van de map.
Lost dat het op, leg de lezing dan vast met die bron erbij in plaats van te vragen.`;
if (['reading', 'identity'].includes(kind) && !String(opts.checked || '').trim()) fail(CROSS_CHECK);

const people = opts.people ? opts.people.split(',').map((s) => s.trim()).filter(Boolean) : [];
for (const pid of people) if (!D.people[pid]) fail(`Persoon ${pid} bestaat niet.`);

const priority = opts.priority ? Number(opts.priority) : 2;
if (![1, 2, 3].includes(priority)) fail('--priority moet 1, 2 of 3 zijn.');

const id = nextReviewId();
writeReview({
  id, created: today(), asked_by: opts.by || 'claude', priority, kind, source: source.id, file, region,
  question, reading: opts.reading, checked: opts.checked, people: people.length ? people : undefined, status: 'open',
});
console.log(`${id} aangemaakt: data/reviews/${id}.yaml`);
console.log(`Beantwoorden: http://localhost:${process.env.PORT || 4747}/#/controle/${id}`);
