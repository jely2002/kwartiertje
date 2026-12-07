// Church denominations: one fixed list for religion facts and for the church a register belongs to (source.denomination).
// Shared by the engine (load, add) and the viewer, so no DOM here.

export const DENOMS = [
  { id: 'hervormd', name: 'Hervormd', sub: 'publieke kerk; vóór 1816 Nederduits Gereformeerd, ook Reformiert', group: 'protestants', color: '#257de0' },
  { id: 'rooms-katholiek', name: 'Rooms-katholiek', sub: 'ook statie, parochie, acatholica-boeken van de rk-kerk', group: 'katholiek', color: '#f47230' },
  { id: 'gereformeerd', name: 'Gereformeerd', sub: 'Afscheiding 1834 en Doleantie 1886', group: 'protestants', color: '#00b894' },
  { id: 'luthers', name: 'Luthers', sub: 'Evangelisch-Luthers', group: 'protestants', color: '#f2a600' },
  { id: 'doopsgezind', name: 'Doopsgezind', sub: 'mennonieten', group: 'protestants', color: '#ee7fac' },
  { id: 'remonstrants', name: 'Remonstrants', sub: '', group: 'protestants', color: '#008a17' },
  { id: 'waals', name: 'Waals', sub: 'Waals of Frans gereformeerd', group: 'protestants', color: '#6a4ce2' },
  { id: 'joods', name: 'Joods', sub: 'Nederlands-Israëlietisch, Portugees-Israëlietisch', group: 'joods', color: '#ec4647' },
  { id: 'protestants', name: 'Protestants', sub: 'niet nader bepaald, ook acatholicus', group: 'protestants', color: '#6b6b6b' },
  { id: 'evangelisch', name: 'Evangelisch', sub: 'Duitse Landeskirche', group: 'protestants', color: '#a3a3a3' },
  { id: 'anders', name: 'Anders', sub: '', group: 'anders', color: '#8a8a8a' },
  { id: 'geen', name: 'Geen', sub: 'geen kerkgenootschap', group: 'geen', color: '#c4c4c4' },
];
DENOMS.forEach((d, i) => { d.order = i; });
export const DENOM = Object.fromEntries(DENOMS.map((d) => [d.id, d]));
export const GROUP_NL = { protestants: 'protestants', katholiek: 'katholiek', joods: 'joods', anders: 'anders', geen: 'geen kerk' };

// First match wins.
const ALIASES = [
  [/^geen\b|geen kerk|zonder kerk|^-$/, 'geen'],
  [/niet[ -]?(rooms[ -]?)?kath|acathol|akathol/, 'protestants'],
  [/oud[ -]?kath|altkath/, 'anders'],
  [/^r\.?\s?k\.?$|rooms|kathol|catholi|roomsch|r\.c\b|statie|parochie/, 'rooms-katholiek'],
  [/isra[eë]l|^isr\.?$|joods|jood|^n\.?\s?i\.?$|^p\.?\s?i\.?$|synago/, 'joods'],
  [/doopsgez|menno|mennist|^d\.?\s?g\.?$/, 'doopsgezind'],
  [/remonstr|^rem\.?$/, 'remonstrants'],
  [/luth|^e\.?\s?l\.?$|^ev\.?\s?luth/, 'luthers'],
  [/waals|wallon|frans[- ]geref|église/, 'waals'],
  [/christelijk geref|chr\.?\s?geref|afgesch|dolerend|^c\.?\s?g\.?$|^g\.?\s?k\.?\s?n?$/, 'gereformeerd'],
  [/n(ed)?\.?\s?(duits\s|erduitsch\s)?geref|nederduitsch|^n\.?\s?g\.?$/, 'hervormd'],
  [/herv|^n\.?\s?h\.?$|reformiert|reformed|calvin/, 'hervormd'],
  [/geref/, 'gereformeerd?'],
  [/evang/, 'evangelisch'],
  [/protest/, 'protestants'],
];

// "gereformeerd" alone means the public church before the Afscheiding of 1834, a separated church after it.
export function normalizeDenom(value, year) {
  const t = String(value ?? '').toLowerCase().trim();
  if (!t) return null;
  if (t === 'gereformeerd' && year && year < 1834) return 'hervormd';
  if (DENOM[t]) return t;
  const hit = ALIASES.find(([re]) => re.test(t));
  if (!hit) return null;
  if (hit[1] === 'gereformeerd?') return year && year < 1834 ? 'hervormd' : year ? 'gereformeerd' : 'hervormd';
  return hit[1];
}

const yearOf = (d) => { const m = String(d ?? '').match(/\d{4}/); return m ? Number(m[0]) : null; };
const PERSON_EVENTS = { baptism: 'gedoopt', burial: 'begraven', birth: 'vermeld in kerkboek', death: 'vermeld in kerkboek', membership: 'lidmaat' };
const STRENGTH = { fact: 3, book: 2, family: 2, child: 1 };

// Everything that says which church a person belonged to: their own religion and membership facts, the church
// of the register their baptism, burial or marriage was recorded in, and the church their children were baptised in.
export function religionEvidence(D) {
  const out = {};
  const add = (pid, e) => { if (D.people[pid] && e.denom) (out[pid] ??= []).push(e); };
  const bookOf = (ids) => (ids || []).map((s) => D.sources[s]).find((s) => s?.denomination);
  for (const p of Object.values(D.people)) {
    for (const f of p.facts) {
      const year = yearOf(f.date);
      if (f.type === 'religion' || (f.type === 'membership' && f.value)) {
        const denom = normalizeDenom(f.value, year);
        if (denom) { add(p.id, { denom, year, place: f.place, how: 'fact', label: f.type === 'religion' ? 'eigen gegeven' : 'lidmaat', sources: f.sources || [], grade: f.grade, raw: f.value }); continue; }
      }
      const book = PERSON_EVENTS[f.type] && bookOf(f.sources);
      if (book) add(p.id, { denom: book.denomination, year, place: f.place || book.place, how: 'book', label: PERSON_EVENTS[f.type], sources: [book.id], grade: f.grade });
    }
  }
  for (const fam of Object.values(D.families)) {
    for (const e of fam.events) {
      const book = bookOf(e.sources);
      if (!book) continue;
      for (const pid of fam.partners) add(pid, { denom: book.denomination, year: yearOf(e.date), place: e.place || book.place, how: 'family', label: e.type === 'banns' ? 'ondertrouw in kerkboek' : 'getrouwd in kerkboek', sources: [book.id], grade: e.grade, fam: fam.id });
    }
    for (const c of fam.children) {
      const child = D.people[c.person];
      const bap = child?.facts.find((f) => f.type === 'baptism' && bookOf(f.sources));
      if (!bap) continue;
      const book = bookOf(bap.sources);
      for (const pid of fam.partners) add(pid, { denom: book.denomination, year: yearOf(bap.date), place: bap.place || book.place, how: 'child', label: `kind ${child.name.split(' ')[0]} gedoopt`, sources: [book.id], grade: bap.grade, fam: fam.id, child: child.id });
    }
  }
  for (const list of Object.values(out)) list.sort((a, b) => STRENGTH[b.how] - STRENGTH[a.how] || (a.year ?? 9999) - (b.year ?? 9999));
  return out;
}

// One church per person: the strongest kind of evidence, and within it the most frequent church.
export function mainDenom(list) {
  if (!list?.length) return null;
  const best = STRENGTH[list[0].how];
  const top = list.filter((e) => STRENGTH[e.how] === best);
  const n = {};
  for (const e of top) n[e.denom] = (n[e.denom] || 0) + 1;
  return Object.entries(n).sort((a, b) => b[1] - a[1])[0][0];
}

// Couples whose churches differ, or whose children were baptised outside a parent's church.
export function mixedMarriages(D, ev) {
  const rows = [];
  for (const fam of Object.values(D.families)) {
    if (fam.partners.length < 2) continue;
    const own = fam.partners.map((pid) => mainDenom((ev[pid] || []).filter((e) => e.how !== 'child' && e.fam !== fam.id)) || mainDenom((ev[pid] || []).filter((e) => e.how !== 'child')));
    const kids = [...new Set((ev[fam.partners[0]] || []).filter((e) => e.how === 'child' && e.fam === fam.id).map((e) => e.denom))];
    const known = own.filter(Boolean);
    const all = new Set([...known, ...kids]);
    if (all.size < 2) continue;
    const groups = new Set([...all].map((d) => DENOM[d]?.group));
    const year = (D.families[fam.id].events.map((e) => yearOf(e.date)).find(Boolean)) ?? null;
    rows.push({ fam, partners: fam.partners, own, kids, year, crossing: groups.size > 1 });
  }
  return rows.sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999));
}

export const UNKNOWN = {
  untagged: { name: 'Kerkboek zonder kerk', sub: 'wel in een kerkboek, maar dat boek heeft nog geen kerk', color: '#b9b1a3' },
  none: { name: 'Niet in een kerkboek gevonden', sub: 'nog niet gezocht, of een kerk die lastiger te vinden is (joods, doopsgezind, een kleine lutherse gemeente)', color: '#ebe6dc' },
};
export const CIVIL_START = 1811;
export const SEARCH_NL = { baptism: 'doop', marriage: 'huwelijk', burial: 'begraven', children: 'dopen kinderen', membership: 'lidmaatschap', other: 'anders' };

// People without church evidence, living people left out: either they are in a church register that has no
// denomination yet, or in no church register at all.
export function unknownReligion(D, ev) {
  const out = [];
  const famsOf = {};
  for (const fam of Object.values(D.families)) for (const pid of fam.partners) (famsOf[pid] ??= []).push(fam);
  for (const p of Object.values(D.people)) {
    if (ev[p.id] || p.living || p._possiblyLiving) continue;
    const cited = [
      ...p.facts.flatMap((f) => f.sources || []),
      ...(famsOf[p.id] || []).flatMap((fam) => [...fam.events.flatMap((e) => e.sources || []), ...(fam.union?.sources || [])]),
    ];
    const books = [...new Set(cited)].filter((s) => D.sources[s]?.kind === 'kerkregister' && !D.sources[s].denomination);
    const birth = p.facts.filter((f) => ['birth', 'baptism'].includes(f.type)).map((f) => yearOf(f.date)).find(Boolean);
    const year = birth ?? Math.min(...p.facts.map((f) => yearOf(f.date)).filter(Boolean), 9999);
    const family = (famsOf[p.id] || []).flatMap((fam) => [
      ...fam.events.map((e) => ({ year: yearOf(e.date), what: e.type === 'banns' ? 'ondertrouw' : 'huwelijk' })),
      ...fam.children.flatMap((c) => (D.people[c.person]?.facts || []).filter((f) => ['birth', 'baptism'].includes(f.type)).map((f) => ({ year: yearOf(f.date), what: 'kind geboren', child: c.person }))),
    ]).filter((e) => e.year).sort((a, b) => a.year - b.year);
    const searched = [...(p.searched || []).map((s) => ({ ...s, on: p.id })), ...(famsOf[p.id] || []).flatMap((fam) => (fam.searched || []).map((s) => ({ ...s, on: fam.id })))];
    out.push({ id: p.id, kind: books.length ? 'untagged' : 'none', books, year: year === 9999 ? null : year, birth: !!birth, early: family[0]?.year < CIVIL_START ? family[0] : null, searched });
  }
  return out.sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999));
}
