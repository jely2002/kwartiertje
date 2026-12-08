import { resolveSide, loadSide, compare, format } from '../lib/compare.js';

const USAGE = `Gebruik: kwartiertje compare <kant> [<kant>] [opties]

  Twee kwartierstaten naast elkaar: wie er op beide voorkomt, dezelfde aktes, wie tegelijk in dezelfde
  plaats woonde, gedeelde plaatsen en achternamen, en waar elke kant per halve eeuw zat.

  Een kant is een persoon met al zijn voorouders:
    <persoon-id>             in deze stamboommap
    <map>                    de startpersoon (root) van een andere stamboommap
    <map>:<persoon-id>       een persoon in een andere map
  Met één kant wordt die vergeleken met de startpersoon van deze map.

  --km n           afstand die als "dezelfde plek" telt (standaard 10)
  --years n        jaren verschil die als "dezelfde tijd" telt (standaard 15)
  --limit n        hoeveel paren te tonen (standaard 25)
  --include-living ook levende en mogelijk levende personen (standaard niet)
  --json           alles als JSON

Leest de andere map alleen; er wordt niets geschreven.`;

const args = process.argv.slice(2);
const opts = { km: 10, years: 15, limit: 25 };
const pos = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (['--km', '--years', '--limit'].includes(a)) opts[a.slice(2)] = Number(args[++i]);
  else if (a === '--json' || a === '--include-living') opts[a === '--json' ? 'json' : 'includeLiving'] = true;
  else if (a === '--help' || a === '-h') opts.help = true;
  else pos.push(a);
}
if (opts.help || !pos.length || pos.length > 2) {
  console.log(USAGE);
  process.exit(opts.help ? 0 : 2);
}

let A;
let B;
try {
  const specs = pos.length === 1 ? [{ dir: null, person: null }, resolveSide(pos[0])] : pos.map((s) => resolveSide(s));
  A = loadSide(specs[0], opts);
  B = loadSide(specs[1], opts);
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
const r = compare(A, B, { maxKm: opts.km, maxYears: opts.years, limit: opts.limit });

if (opts.json) {
  const strip = (t) => ({ ...t, pointA: { type: t.pointA.type, date: t.pointA.date, place: t.pointA.place, sources: t.pointA.sources }, pointB: { type: t.pointB.type, date: t.pointB.date, place: t.pointB.place, sources: t.pointB.sources } });
  console.log(JSON.stringify({ ...r, together: r.together.map(strip) }, null, 2));
  process.exit(0);
}

const { yrs, kin, related } = format;
const head = (t) => console.log(`\n## ${t}`);
const side = (s) => `${s.rootName} (${s.label}): ${s.people} voorouders, ${s.placed} feiten met plaats en jaar${s.unplaced ? `, ${s.unplaced} zonder coördinaten (draai kwartiertje geocode in die map)` : ''}`;
console.log(`A  ${side(r.a)}\nB  ${side(r.b)}`);
console.log(`Zelfde plek: binnen ${opts.km} km; zelfde tijd: binnen ${opts.years} jaar. Levende personen en familiekennis (F) tellen niet mee.`);

if (r.sameFolder) {
  head('Gedeelde voorouders');
  if (!r.common.length) console.log('Geen: de twee kwartierstaten raken elkaar niet.');
  for (const c of r.common.slice(0, opts.limit)) console.log(`${c.name} (${c.id}): generatie ${c.genA} bij A, ${c.genB} bij B`);
} else {
  if (r.shared.length) {
    head('Gedeelde voorouders');
    for (const s of r.shared) {
      console.log(`${s.people.map((p) => p.name).join(' en ')}: ${s.genA} generaties boven ${r.a.rootName}, ${s.genB} boven ${r.b.rootName} (${kin(s.genA, s.genB)}).`);
      if (s.viaA || s.viaB) console.log(`   A stamt af via ${s.viaA?.name ?? '?'}, B via ${s.viaB?.name ?? '?'}.`);
    }
    console.log('Zo sterk als de zwakste schakel in beide lijnen: controleer de cijfers in de Verband-weergave (kwartiertje start --with <map>).');
  }
  head('Mogelijk dezelfde persoon');
  if (!r.samePerson.length) console.log('Geen naam met een passend geboortejaar aan beide kanten.');
  for (const s of r.samePerson) console.log(`${s.strength.padEnd(8)} ${s.name}: A ${s.a} (gen. ${s.genA}), B ${s.b} (gen. ${s.genB}); ${s.why}`);
  for (const s of r.ruledOut) console.log(`niet     ${s.name}: A ${s.a}, B ${s.b}; ${s.why}`);
  head('Dezelfde akte of scan');
  if (!r.sameDeed.length) console.log('Geen bron die aan beide kanten voorkomt.');
  for (const d of r.sameDeed) console.log(`${d.match}: ${d.title}\n   A ${d.sourcesA.join(', ')}: ${d.peopleA.join(', ')}\n   B ${d.sourcesB.join(', ')}: ${d.peopleB.join(', ')}`);
}

head('Tegelijk op dezelfde plek');
if (!r.together.length) console.log('Geen paren binnen deze afstand en tijd.');
for (const t of r.together) {
  const pt = (p) => `${p.type} ${p.date ?? '?'} ${p.place}${p.sources.length ? ` [${p.sources.join(', ')}]` : ''}`;
  console.log(`${t.strength.padEnd(8)} ${t.nameA} × ${t.nameB}: ${t.city ? 'grote stad, ' : ''}${t.km} km, ${t.gap ? `${t.gap} jaar uit elkaar` : 'zelfde jaren'}${t.support > 1 ? `, ${t.support} feitparen` : ''}\n   A ${pt(t.pointA)}\n   B ${pt(t.pointB)}`);
}

if (r.explained.length) {
  head('Verklaard door de gedeelde voorouders');
  for (const e of r.explained.slice(0, opts.limit)) console.log(`${e.nameA} × ${e.nameB}: ${related(e)}, ${e.place} ${e.year}`);
}
if (r.siblings.length) {
  head('Zelfde patroniem, zelfde plaats (mogelijk broers of zussen)');
  for (const s of r.siblings.slice(0, opts.limit)) console.log(`${s.nameA} × ${s.nameB}: ${s.placeA} ${s.yearA} / ${s.placeB} ${s.yearB}${s.km ? `, ${s.km} km` : ''}`);
}

head('Gedeelde plaatsen');
const shared = r.places.filter((p) => p.overlap >= 0).slice(0, opts.limit);
if (!shared.length) console.log('Geen plaatsen die beide kanten in dezelfde tijd delen.');
for (const p of shared) console.log(`${p.placeA === p.placeB ? p.placeA : `${p.placeA} / ${p.placeB} (${p.km} km)`}${p.city ? ' (grote stad)' : ''}: A ${yrs(p.yearsA)} (${p.peopleA}), B ${yrs(p.yearsB)} (${p.peopleB})`);
const apart = r.places.filter((p) => p.overlap < 0).length;
if (apart) console.log(`(en ${apart} plaatsparen waar beide kanten op een ander moment zaten; --json toont ze)`);

head('Zelfde achternaam in de buurt (spoor, geen bewijs)');
if (!r.surnames.length) console.log('Geen.');
for (const s of r.surnames.slice(0, opts.limit)) console.log(`${s.surname}: A ${s.a} (${s.placeA} ${s.yearA}), B ${s.b} (${s.placeB} ${s.yearB}), ${s.km} km`);

head('Per halve eeuw');
for (const t of r.timeline) console.log(`${t.from}–${t.to}  A: ${t.a.join(', ') || '–'}\n${' '.repeat(11)}B: ${t.b.join(', ') || '–'}`);
