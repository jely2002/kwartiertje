import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { ENGINE } from '../lib/paths.js';

import { FEATURES } from '../viewer/features.js';

const USAGE = `Gebruik: kwartiertje init [map] --title "Familie De Vries" [opties]

  --root "<volledige naam>"   startpersoon (meestal jijzelf); wordt als levend vastgelegd
  --born <jaar>               geboortejaar van de startpersoon (voor het id)
  --sex M|F                   geslacht van de startpersoon
  --reviewer <naam>           wie controlevragen beantwoordt (standaard de voornaam van --root)
  --features a,b              wat er extra gestructureerd wordt bijgehouden (standaard niets):
${Object.entries(FEATURES).map(([k, v]) => `                                ${k}: ${v}`).join('\n')}`;

const args = process.argv.slice(2);
const opts = {};
const pos = [];
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--')) opts[args[i].slice(2)] = args[++i];
  else pos.push(args[i]);
}
if (!opts.title) {
  console.error(USAGE);
  process.exit(2);
}

const dir = path.resolve(pos[0] || '.');
const data = path.join(dir, 'data');
if (fs.existsSync(path.join(data, 'config.yaml'))) {
  console.error(`${path.join(data, 'config.yaml')} bestaat al; er is hier al een stamboom.`);
  process.exit(1);
}

const slug = (s) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const TUSSEN = /^(van|de|der|den|ten|ter|te|het|'t|von|du|la|le)$/i;
const surnameOf = (name) => {
  const parts = name.replace(/\s*\([^)]*\)/g, '').trim().split(/\s+/);
  let i = parts.length - 1;
  while (i > 1 && TUSSEN.test(parts[i - 1])) i--;
  return parts.slice(i).join(' ');
};

const written = [];
const write = (rel, text) => {
  const file = path.join(dir, rel);
  if (fs.existsSync(file)) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  written.push(rel);
};
const dump = (obj) => yaml.dump(obj, { lineWidth: 120, noRefs: true });

let rootId;
let branch;
if (opts.root) {
  const surname = surnameOf(opts.root);
  const label = surname.charAt(0).toUpperCase() + surname.slice(1);
  branch = { key: slug(surname) || 'hoofdtak', label };
  rootId = slug(`${opts.root.split(/\s+/)[0]} ${surname} ${opts.born || ''}`);
  const person = { id: rootId, name: opts.root, branch: branch.key, line: 'direct', living: true };
  if (opts.sex) person.sex = opts.sex.toUpperCase();
  if (opts.born) person.facts = [{ type: 'birth', date: String(opts.born), grade: 'F', sources: [], note: 'Eigen gegeven; voeg een bron toe.' }];
  write(`data/people/${rootId}.yaml`, dump(person));
}

const features = String(opts.features || '').split(',').map((s) => s.trim()).filter(Boolean);
for (const f of features) if (!FEATURES[f]) {
  console.error(`Onbekende feature "${f}". Kies uit: ${Object.keys(FEATURES).join(', ')}.`);
  process.exit(2);
}
const reviewer = opts.reviewer || (opts.root ? opts.root.split(/\s+/)[0] : null);
write('data/config.yaml', [
  `root: ${rootId || ''}`,
  `title: ${JSON.stringify(opts.title)}`,
  '# Wie controlevragen (data/reviews/) mag beantwoorden in de viewer.',
  `reviewers: [${reviewer ? JSON.stringify(reviewer) : ''}]`,
  `# Wat er extra wordt bijgehouden: ${Object.keys(FEATURES).join(', ')}. Een lege lijst: geen van beide.`,
  `features: [${features.join(', ')}]`,
  '# Takken voor filteren in de viewer. Volgorde = volgorde in de keuzelijst.',
  'branches:',
  branch ? `  ${branch.key}: ${JSON.stringify(branch.label)}` : '  hoofdtak: Hoofdtak',
  '',
].join('\n'));
write('data/research/todo.yaml', '[]\n');
write('data/places.yaml', '# Coördinaten per plaatsnaam voor de kaart. Aangevuld met `kwartiertje geocode` (OpenStreetMap Nominatim).\n# Zet checked: true na controle; corrigeer lat/lon met de hand waar nodig. `aka` zijn andere schrijfwijzen in de data.\n{}\n');
write('data/unsorted.yaml', '[]\n');
for (const sub of ['families', 'sources', 'reviews', 'voyages', 'areas', 'books']) write(`data/${sub}/.gitkeep`, '');
write('scans/_unsorted/.gitkeep', '');
write('data/notes/werkwijze.md', fs.readFileSync(path.join(ENGINE, 'templates', 'werkwijze.md'), 'utf8'));
write('.gitignore', 'node_modules/\nscans/\nreference/\narchive/\nexport/\n.kwartiertje/\n.DS_Store\n');

const agents = path.relative(dir, path.join(ENGINE, 'AGENTS.md')) || 'AGENTS.md';
write('CLAUDE.md', `# ${opts.title}

Genealogy research with Kwartiertje. The workflow, data model and rules are in:

@${agents}

## This family

- Root person: ${rootId ? `\`${rootId}\`` : '(not chosen yet; set root in data/config.yaml)'}.
- Family knowledge (grade F) can contain names of living relatives. Do not copy those into other notes unnecessarily.
- Agreements that only apply to this family go here.
`);

const pkgFile = path.join(dir, 'package.json');
if (fs.existsSync(pkgFile)) {
  const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
  pkg.scripts = pkg.scripts || {};
  for (const cmd of ['start', 'check', 'find', 'show', 'next-id', 'add', 'capture', 'search', 'fetch', 'hosts', 'enhance', 'book', 'ask', 'reviews', 'export', 'geocode', 'provenance']) {
    if (!pkg.scripts[cmd] || /no test specified/.test(pkg.scripts[cmd])) pkg.scripts[cmd] = `kwartiertje ${cmd}`;
  }
  fs.writeFileSync(pkgFile, `${JSON.stringify(pkg, null, 2)}\n`);
  written.push('package.json (scripts)');
}

console.log(`Stamboom opgezet in ${dir}:\n  ${written.join('\n  ')}`);
console.log(`\nVolgende stap: kwartiertje check, daarna kwartiertje start.${rootId ? '' : ' Kies eerst een startpersoon (root in data/config.yaml).'}`);
