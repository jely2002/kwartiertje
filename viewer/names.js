// First names: variant groups, birth years (estimated when missing), the naming tradition and repeated names.
// No DOM, so the engine can use it too.

// Group name first, then its variants. A female group names its male stem, so Hendrikje counts as named after Hendrik.
const MALE = {
  Johannes: 'Jan Johan Johann Joannes Jannes Hans Jean John Jantje',
  Cornelis: 'Cornelius Kornelis Kees Cees',
  Pieter: 'Petrus Peter Pier Piet Pieter',
  Willem: 'Wilhelmus Wilhelm Guillaume William Wim',
  Hendrik: 'Hendrick Henricus Hendricus Hendrikus Heinrich Hendrich Henk Hein Henri Henry Hindrik Hendrikus',
  Herman: 'Harm Hermanus Hermannus',
  Jacob: 'Jacobus Jakob Jaap Koos Jacques',
  Gerrit: 'Gerardus Gerard Gerhard Gert Geert Gerd Geerd Gerrijt Geurt Gerrijt',
  Dirk: 'Dirck Diderik Theodorus Derk Dierk',
  Arie: 'Adrianus Adriaan Arij Ary Ariën Adriaen',
  Albert: 'Aalbert Albertus Aalt Aaldert',
  Aart: 'Arnoldus Arnold Arend Arent',
  Klaas: 'Nicolaas Nicolaus Claes Claas Klaes Niklaas',
  Teunis: 'Antonius Anthonie Antonie Theunis Teunis Anton Toon',
  Frans: 'Franciscus François Franz',
  Christiaan: 'Christianus Christian Karsten',
  Jochem: 'Joachim',
  Simon: 'Sijmon Symen Siemen Simen',
  Barend: 'Bernardus Bernhard Berend Berent Barent',
  Leendert: 'Leonardus Leonard Lenard',
  Maarten: 'Martinus Martin Marten',
  Michiel: 'Michael Michaelis Michielis Micheal Michel',
  Karel: 'Carolus Charles Karl Carl',
  Frederik: 'Fredrik Friedrich Frederick Fredericus Frits',
  Joris: 'Georg George Georgius Jurriaan Jurjen Jurgen Jürgen Jurrien',
  Wouter: 'Walter Wolter',
  Lambert: 'Lambertus Lammert',
  Roelof: 'Rudolf Rudolphus Roelf',
  Reinier: 'Reijnier Rener Reinder',
  Evert: 'Everardus Eberhard',
  Abraham: 'Bram',
  Isaak: 'Isaac Izaak',
  Huibert: 'Hubertus Huibregt Huybert Hubert',
  Josephus: 'Joseph Jozef',
  Matthijs: 'Mattheus Matthias Thijs Tijs',
  Bartholomeus: 'Bart Bartel',
  Jeroen: 'Hieronymus',
  Laurens: 'Laurentius Lourens',
  Gijsbert: '',
  Egbert: 'Egbertus',
  Melchert: 'Melchior',
  Paulus: 'Paul Pouwel',
  Philippus: 'Philip Philips Filip Flip',
};
const FEMALE = {
  Johanna: ['Johannes', 'Jannetje Jantje Janna Jannigje Janneke Jenneken Johanne Jannetien Jansje Jaantje Hanna Hannah'],
  Maria: [null, 'Marie Marij Marijtje Marritje Marretje Mietje Marigje Marijgie Marrigje Mary Mietje Marika'],
  Anna: [null, 'Anneke Annetje Antje Anne Anneken Annechien Annigje Annie'],
  Adriana: ['Arie', 'Ariaantje Adriaantje Arijaantje Jaantje'],
  Cornelia: ['Cornelis', 'Neeltje Kee Keetje Cornelie Neel'],
  Margaretha: [null, 'Grietje Grietien Griet Grietie Margriet Margareta Margrietje Greetje'],
  Geertruida: [null, 'Geertruij Geertruid Gertrude Truida Truitje Trui'],
  Elisabeth: [null, 'Elizabeth Lijsbeth Lysbeth Lijsje Betje Elsje Elsien Elsa Liesbeth Bettie'],
  Catharina: [null, 'Catrina Katharina Trijntje Trijn Katrien Kaatje Caatje Catrijn Trijntien'],
  Hendrika: ['Hendrik', 'Hendrikje Henrica Hendrina Hendrijntje Heintje Riek Hendrica Hendrikien'],
  Gerarda: ['Gerrit', 'Gerritje Geertje Geertien Gerritdina Gerritdien'],
  Petronella: ['Pieter', 'Pietertje Pieternella Pieternel Nelletje Pietje'],
  Wilhelmina: ['Willem', 'Willemtje Willemina Willemijn Willemtien Mina Mien Wilmpje Willempje'],
  Jacoba: ['Jacob', 'Jacomina Jaapje Kobi Coba Jacobje'],
  Aaltje: [null, 'Aletta Alida Aleida Adelheid Aaltien Aeltje'],
  Dirkje: ['Dirk', 'Dirksje Theodora Dirkien Dirckie Dirkie Dirckje'],
  Klaasje: ['Klaas', 'Nicolaasje Claasje Nicolette'],
  Teuntje: ['Teunis', 'Antonia Antonetta Theuntje'],
  Helena: [null, 'Leentje Lena Heleen Helena Lenie'],
  Albertje: ['Albert', 'Aalbertje Albertina'],
  Evertje: ['Evert', 'Everdina'],
  Christina: ['Christiaan', 'Stijntje Christine Kristina Stijn'],
  Agnes: [null, 'Agnieta Niesje Agneta'],
  Hermina: ['Herman', 'Harmina Harmke Harmtje Hermanna'],
  Simontje: ['Simon', 'Sijmontje Siemtje'],
  Barendje: ['Barend', 'Bernardina Berendina Dina'],
  Martha: [null, ''],
  Sophia: [null, 'Sofia Fijtje'],
  Josina: ['Josephus', 'Josephina'],
};

const KEY = new Map();
const STEM = new Map();
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');
for (const [g, vars] of Object.entries(MALE)) {
  for (const v of [g, ...vars.split(' ').filter(Boolean)]) if (!KEY.has(norm(v))) KEY.set(norm(v), g);
  STEM.set(g, g);
}
// Female forms win where a spelling is listed for both (Jantje is mostly a girl; nameGroup checks the sex).
for (const [g, [stem, vars]] of Object.entries(FEMALE)) {
  for (const v of [g, ...vars.split(' ').filter(Boolean)]) KEY.set(norm(v), g);
  STEM.set(g, stem || g);
}

export const firstName = (p) => String(p?.name ?? '').trim().split(/\s+/)[0].replace(/[^\p{L}'-]/gu, '');
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

// The group a first name belongs to; names not in the list group with their own spelling.
export function nameGroup(name, sex) {
  const k = norm(name);
  if (!k) return null;
  let g = KEY.get(k);
  if (g === 'Johanna' && sex === 'M' && k === 'jantje') g = 'Johannes';
  return g || cap(String(name).replace(/[^\p{L}'-]/gu, ''));
}
// For the naming tradition: Hendrikje and Hendrik share a stem.
export const nameStem = (group) => STEM.get(group) || group;

const yearOf = (d) => { const m = String(d ?? '').match(/\d{4}/); return m ? Number(m[0]) : null; };
const AGE = /(?:oud|leeftijd|aged?)\s+(\d{1,3})\s*(?:jaar|jaren)?|(\d{1,3})\s+jaar(?:\s+oud)?/i;

// Birth year: from a birth or baptism, else estimated from an age in a dated record, a first marriage or a first child.
export function birthYears(D) {
  const out = {};
  const famsOf = {};
  for (const fam of Object.values(D.families)) for (const pid of fam.partners) (famsOf[pid] ??= []).push(fam);
  const born = (p) => p.facts.filter((f) => ['birth', 'baptism'].includes(f.type)).map((f) => yearOf(f.date)).find(Boolean);
  for (const p of Object.values(D.people)) {
    const y = born(p);
    if (y) { out[p.id] = { year: y, est: false }; continue; }
    const aged = p.facts.map((f) => { const m = String(f.note ?? '').match(AGE); const fy = yearOf(f.date); const n = m ? Number(m[1] || m[2]) : null; return fy && n && n < 110 ? fy - n : null; }).find(Boolean);
    if (aged) { out[p.id] = { year: aged, est: true, how: 'leeftijd in een akte' }; continue; }
    const fams = famsOf[p.id] || [];
    const wed = Math.min(...fams.flatMap((f) => f.events.filter((e) => ['marriage', 'banns'].includes(e.type)).map((e) => yearOf(e.date))).filter(Boolean), 9999);
    if (wed < 9999) { out[p.id] = { year: wed - (p.sex === 'F' ? 24 : 27), est: true, how: 'huwelijksjaar' }; continue; }
    const kid = Math.min(...fams.flatMap((f) => f.children.map((c) => D.people[c.person]).filter(Boolean).map(born)).filter(Boolean), 9999);
    if (kid < 9999) out[p.id] = { year: kid - (p.sex === 'F' ? 26 : 29), est: true, how: 'eerste kind' };
  }
  return out;
}

const dateKey = (d) => { const m = String(d ?? '').match(/(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/); return m ? Number(m[1]) * 10000 + Number(m[2] || 6) * 100 + Number(m[3] || 15) : null; };
const birthKey = (p) => p.facts.filter((f) => ['birth', 'baptism'].includes(f.type)).map((f) => dateKey(f.date)).find(Boolean) ?? null;

const parentsOf = (D, pid) => {
  const fam = Object.values(D.families).find((f) => f.children.some((c) => c.person === pid));
  if (!fam) return { father: null, mother: null };
  const ps = fam.partners.map((x) => D.people[x]).filter(Boolean);
  return { father: ps.find((p) => p.sex === 'M') || null, mother: ps.find((p) => p.sex === 'F') || null };
};

// The Dutch custom: first son after the father's father, second after the mother's father;
// first daughter after the mother's mother, second after the father's mother.
export const TRADITION = [
  { sex: 'M', n: 1, side: 'vaders vader', who: (g) => g.ff },
  { sex: 'M', n: 2, side: 'moeders vader', who: (g) => g.mf },
  { sex: 'F', n: 1, side: 'moeders moeder', who: (g) => g.mm },
  { sex: 'F', n: 2, side: 'vaders moeder', who: (g) => g.fm },
];

export function namingTradition(D) {
  const rows = [];
  for (const fam of Object.values(D.families)) {
    const ps = fam.partners.map((x) => D.people[x]).filter(Boolean);
    const father = ps.find((p) => p.sex === 'M');
    const mother = ps.find((p) => p.sex === 'F');
    if (!father || !mother) continue;
    const kids = fam.children.map((c) => D.people[c.person]).filter(Boolean).map((p) => ({ p, key: birthKey(p) }));
    if (kids.length < 1 || kids.some((k) => k.key === null)) continue;
    kids.sort((a, b) => a.key - b.key);
    const fp = parentsOf(D, father.id); const mp = parentsOf(D, mother.id);
    const g = { ff: fp.father, fm: fp.mother, mf: mp.father, mm: mp.mother };
    const grand = Object.entries(g).filter(([, p]) => p).map(([k, p]) => ({ k, p, stem: nameStem(nameGroup(firstName(p), p.sex)) }));
    const seen = { M: [], F: [] };
    const checks = [];
    for (const { p } of kids) {
      if (!seen[p.sex]) continue;
      const group = nameGroup(firstName(p), p.sex);
      if (seen[p.sex].includes(group)) continue;
      seen[p.sex].push(group);
      const n = seen[p.sex].length;
      const rule = TRADITION.find((t) => t.sex === p.sex && t.n === n);
      if (!rule) continue;
      const expected = rule.who(g);
      const after = grand.filter((x) => x.stem === nameStem(group));
      checks.push({ child: p, n, rule, expected, group, match: expected ? nameStem(nameGroup(firstName(expected), expected.sex)) === nameStem(group) : null, after });
    }
    if (checks.length) rows.push({ fam, father, mother, g, checks });
  }
  return rows;
}

// A name given twice to children of the same sex in one family: the elder child usually died before the younger was born.
export function repeatedNames(D) {
  const out = [];
  for (const fam of Object.values(D.families)) {
    const kids = fam.children.map((c) => D.people[c.person]).filter(Boolean).map((p) => ({ p, key: birthKey(p), group: nameGroup(firstName(p), p.sex) }));
    const by = {};
    for (const k of kids) (by[`${k.p.sex}|${k.group}`] ??= []).push(k);
    for (const list of Object.values(by)) {
      if (list.length < 2) continue;
      list.sort((a, b) => (a.key ?? 99999999) - (b.key ?? 99999999));
      for (let i = 0; i < list.length - 1; i++) {
        const older = list[i].p; const younger = list[i + 1].p;
        const death = older.facts.filter((f) => ['death', 'burial'].includes(f.type)).map((f) => dateKey(f.date)).find(Boolean) ?? null;
        const state = death === null ? 'zoek' : list[i + 1].key && death > list[i + 1].key ? 'botst' : 'klopt';
        out.push({ fam, older, younger, group: list[i].group, state, from: list[i].key, to: list[i + 1].key });
      }
    }
  }
  const order = { botst: 0, zoek: 1, klopt: 2 };
  return out.sort((a, b) => order[a.state] - order[b.state] || (a.from ?? 0) - (b.from ?? 0));
}
