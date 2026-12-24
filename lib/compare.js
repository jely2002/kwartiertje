import fs from 'node:fs';
import path from 'node:path';
import { load } from './load.js';
import { normalizeName, possiblyLiving, birthYear } from './describe.js';
import { placeIndex } from './places.js';
import { readManifest } from './manifest.js';
import { kin, related } from '../viewer/related.js';
import { PROJECT } from './paths.js';

// "1784-11-28" → [1784, 1784]; "ca. 1745" → [1740, 1750]; "vóór 1786" → [1766, 1786]; "na 1780" → [1780, 1800].
export function yearRange(date) {
  if (date == null) return null;
  const s = String(date).toLowerCase();
  const years = (s.match(/\d{4}/g) || []).map(Number);
  if (!years.length) return null;
  let lo = Math.min(...years);
  let hi = Math.max(...years);
  if (/\b(ca|circa|omstreeks|rond|ongeveer|vermoedelijk|about|abt)\b|~/.test(s)) [lo, hi] = [lo - 5, hi + 5];
  if (/v[oó]{1,2}r|before|uiterlijk/.test(s)) lo -= 20;
  else if (/\bna\b|after|vanaf/.test(s)) hi += 20;
  return [lo, hi];
}

const PARTICLES = new Set(['van', 'de', 'der', 'den', 'ter', 'ten', 'te', 'het', "'t", 'la', 'le', 'du', 'von', 'zu', 'vom', 'op', 'in', "d'"]);

export function surnameKey(name) {
  const words = normalizeName(name).split(' ').filter(Boolean);
  const last = [...words].reverse().find((w) => !PARTICLES.has(w));
  if (!last || words.length < 2) return null;
  return last.replace(/z/g, 's').replace(/dt$|d$/, 't').replace(/ae/g, 'a').replace(/(.)\1+/g, '$1');
}

// Being born in the same big city says little; these never count as a strong lead. places.yaml can say city: true or false.
const CITIES = new Set(['amsterdam', 'rotterdam', "'s-gravenhage", 'den haag', 'utrecht', 'haarlem', 'leiden', 'groningen', 'dordrecht', 'delft', 'antwerpen', 'brussel', 'gent', 'luik', 'hamburg', 'bremen', 'keulen', 'köln', 'berlijn', 'berlin', 'londen', 'london', 'parijs', 'paris', 'kopenhagen', 'københavn', 'batavia', 'new york']);
const CITY_PEOPLE = 20;

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

function km(a, b) {
  const dLat = (a.lat - b.lat) * 111.2;
  const dLon = (a.lon - b.lon) * 111.2 * Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180));
  return Math.hypot(dLat, dLon);
}

// A side is a person and everyone above them: "folder:person", "folder" (its root person) or "person" (in this folder).
export function resolveSide(spec, here = process.cwd()) {
  const [a, b] = String(spec).split(/:(?=[a-z0-9-]+$)/);
  const isFolder = (p) => fs.existsSync(path.join(path.resolve(here, p), 'data', 'config.yaml'));
  if (b !== undefined && isFolder(a)) return { dir: path.resolve(here, a), person: b };
  if (isFolder(spec)) return { dir: path.resolve(here, spec), person: null };
  return { dir: null, person: spec };
}

export function ancestors(D, root) {
  const parentsOf = {};
  for (const f of Object.values(D.families)) for (const c of f.children || []) (parentsOf[c.person] ||= []).push({ fam: f, grade: c.grade });
  const out = new Map([[root, { gen: 0, via: [] }]]);
  const queue = [root];
  while (queue.length) {
    const id = queue.shift();
    for (const { fam, grade } of parentsOf[id] || []) {
      for (const p of fam.partners || []) {
        if (out.has(p) || !D.people[p]) continue;
        out.set(p, { gen: out.get(id).gen + 1, hypothesis: grade === 'H' || out.get(id).hypothesis });
        queue.push(p);
      }
    }
  }
  return out;
}

export function loadSide({ dir, person }, { includeLiving = false } = {}) {
  dir = dir || PROJECT;
  const D = load(dir);
  const root = person || D.config.root;
  if (!D.people[root]) throw new Error(`Persoon ${root} bestaat niet in ${dir || 'deze map'}.`);
  const tree = ancestors(D, root);
  const placeOf = placeIndex(D.places);
  const hidden = (p) => !includeLiving && (p.living === true || possiblyLiving(p));
  const people = [...tree.entries()].map(([id, t]) => ({ ...t, id, p: D.people[id] })).filter((x) => !hidden(x.p));
  const ids = new Set(people.map((x) => x.id));
  const crowd = {};
  for (const p of Object.values(D.people)) for (const f of p.facts || []) if (f.place) (crowd[placeOf(f.place)?.name ?? f.place] ||= new Set()).add(p.id);
  const isCity = (entry) => entry.city ?? (CITIES.has(entry.name.toLowerCase()) || CITIES.has(entry.name.split(',').at(-1).trim().toLowerCase()) || /place=city\b/.test(entry.found || '') || (crowd[entry.name]?.size || 0) >= CITY_PEOPLE);
  const points = [];
  const add = (pid, type, date, place, grade, sources) => {
    if (!place || grade === 'F') return;
    const years = yearRange(date);
    const at = placeOf(place);
    points.push({ person: pid, type, date, years, place, at: at && at.lat != null ? { name: at.name, lat: at.lat, lon: at.lon, city: isCity(at) } : null, grade, sources: sources || [] });
  };
  for (const { id, p } of people) for (const f of p.facts || []) add(id, f.type, f.date, f.place, f.grade, f.sources);
  for (const f of Object.values(D.families)) {
    const mine = (f.partners || []).filter((x) => ids.has(x));
    for (const e of f.events || []) for (const pid of mine) add(pid, e.type, e.date, e.place, e.grade, e.sources);
  }
  const lifeOf = {};
  for (const { id, p } of people) {
    const ys = points.filter((pt) => pt.person === id && pt.years).flatMap((pt) => pt.years);
    const born = birthYear(p);
    lifeOf[id] = ys.length || born ? [born ?? Math.min(...ys), Math.max(...ys, born ?? -Infinity)] : null;
  }
  const manifest = readManifest(path.join(dir, 'data'));
  return { D, dir, root, people, points, lifeOf, manifest, label: D.config.title || dir || 'deze map' };
}

const RANK = { zeker: -1, sterk: 0, mogelijk: 1, zwak: 2 };
const DEATH = new Set(['death', 'burial']);

// Keys that identify a deed across folders: a record uuid, archive plus reference, or the scan's checksum.
function sourceKeys(side, id) {
  const s = side.D.sources[id];
  if (!s) return [];
  const keys = new Set([...String(`${s.url || ''} ${s.reference || ''}`).matchAll(UUID)].map((m) => m[0].toLowerCase()));
  if (s.archive && s.reference) keys.add(`${s.archive}|${s.reference}`.toLowerCase().replace(/\s+/g, ' '));
  for (const f of s.files || []) {
    const sha = side.manifest.get(f)?.sha256;
    if (sha) keys.add(`sha:${sha}`);
  }
  return [...keys];
}

// Every source that names a person: their facts, their marriages and their own parent link.
function personSources(side, id) {
  const out = new Set();
  for (const f of side.D.people[id]?.facts || []) for (const s of f.sources || []) out.add(s);
  for (const fam of Object.values(side.D.families)) {
    const ev = [];
    if ((fam.partners || []).includes(id)) ev.push(fam.union, ...(fam.events || []));
    for (const c of fam.children || []) if (c.person === id) ev.push(c);
    for (const e of ev) for (const s of e?.sources || []) out.add(s);
  }
  return out;
}

// The ages at which someone can plausibly marry or have children, and the longest life.
const MIN_MARRIAGE = 15;
const MIN_PARENT = { M: 15, F: 16 };
const MAX_MOTHER = 48;
const MAX_LIFE = 105;
const isBefore = (date) => /v[oó]{1,2}r|before|uiterlijk/i.test(String(date));

// What the facts, marriages and children say about each life in a folder:
// deadBy: the latest a death can be; alive: the latest year known alive; bornBy: the latest a birth can be;
// births: the children with a known birth. Hypotheses do not count.
function lifeBoundsOf(D) {
  const families = {};
  for (const f of Object.values(D.families)) for (const p of f.partners || []) (families[p] ||= []).push(f);
  const memo = {};
  const bounds = (id) => {
    if (memo[id]) return memo[id];
    const p = D.people[id];
    const out = (memo[id] = { alive: -Infinity, deadBy: Infinity, bornBy: Infinity, births: [] });
    if (!p) return out;
    const seenAlive = [];
    for (const f of p.facts || []) {
      const r = yearRange(f.date);
      if (!r || f.grade === 'H') continue;
      if (DEATH.has(f.type)) {
        out.deadBy = Math.min(out.deadBy, r[1]);
        if (!isBefore(f.date)) seenAlive.push(f.type === 'burial' ? r[0] - 1 : r[0]);
      } else if (!/\bwijlen\b|overleden/i.test(f.note || '')) seenAlive.push(r[0]);
      out.bornBy = Math.min(out.bornBy, r[1]);
    }
    for (const fam of families[id] || []) {
      for (const e of fam.events || []) {
        const r = e.type === 'marriage' && e.grade !== 'H' ? yearRange(e.date) : null;
        if (!r) continue;
        if (!isBefore(e.date)) seenAlive.push(r[0]);
        out.bornBy = Math.min(out.bornBy, r[1] - MIN_MARRIAGE);
      }
      for (const c of fam.children || []) {
        const kid = D.people[c.person];
        if (!kid || c.grade === 'H' || kid.living === true || possiblyLiving(kid)) continue;
        out.bornBy = Math.min(out.bornBy, bounds(c.person).bornBy - (MIN_PARENT[p.sex] ?? 15));
        const birth = (kid.facts || []).find((f) => (f.type === 'birth' || f.type === 'baptism') && f.grade !== 'H' && yearRange(f.date) && !isBefore(f.date));
        if (!birth) continue;
        const years = yearRange(birth.date);
        out.births.push({ years, date: String(birth.date).replace(/(\d{4})-\d{2}(-\d{2})?/g, '$1') });
        seenAlive.push(p.sex === 'F' ? years[0] : years[0] - 1);
      }
    }
    // A record after the death, or beyond any lifetime, is no sign of life: indexes often do not say "deceased".
    const last = Math.min(out.deadBy, out.bornBy + MAX_LIFE);
    for (const y of seenAlive) if (y <= last) out.alive = Math.max(out.alive, y);
    return out;
  };
  return bounds;
}

// Why two lives cannot be one person, or null.
function cannotBeOne(la, lb, sex) {
  if (la.deadBy < lb.alive - 1) return `A overleden uiterlijk ${la.deadBy}, B nog in leven ${lb.alive}`;
  if (lb.deadBy < la.alive - 1) return `B overleden uiterlijk ${lb.deadBy}, A nog in leven ${la.alive}`;
  if (la.alive - lb.bornBy > MAX_LIFE) return `B geboren uiterlijk ${lb.bornBy}, A nog in leven ${la.alive}`;
  if (lb.alive - la.bornBy > MAX_LIFE) return `A geboren uiterlijk ${la.bornBy}, B nog in leven ${lb.alive}`;
  if (sex === 'F') {
    const span = MAX_MOTHER - MIN_PARENT.F;
    for (const x of la.births) for (const y of lb.births) if (x.years[0] - y.years[1] > span || y.years[0] - x.years[1] > span) return `kind van A geboren ${x.date}, kind van B ${y.date}: te ver uit elkaar voor één moeder`;
  }
  return null;
}

// The patronymic in a name ("Klaas Harmens", "Jan Pietersz van Dam"): the stem of the father's first name, or null.
export function patronymicStem(name) {
  const words = normalizeName(name).split(' ').filter(Boolean).slice(1);
  for (const w of words) {
    if (PARTICLES.has(w)) continue;
    const m = w.match(/^([a-z]{3,}?)(szoon|sdochter|sdr|sen|sz|es|se|s|dr)$/);
    if (m && m[1].length >= 4) return m[1].replace(/[aeiouy]+$/, '');
  }
  return null;
}

function parentsMap(D) {
  const up = {};
  for (const fam of Object.values(D.families)) for (const c of fam.children || []) (up[c.person] ||= []).push(...(fam.partners || []));
  return up;
}

// Steps from a person up to each of their ancestors.
function stepsUp(up, id) {
  const out = new Map([[id, 0]]);
  const q = [id];
  while (q.length) {
    const u = q.shift();
    for (const p of up[u] || []) if (!out.has(p)) { out.set(p, out.get(u) + 1); q.push(p); }
  }
  return out;
}
const nameOf = (side, id) => side.D.people[id]?.name || id;
const yrs = (r) => (r ? (r[0] === r[1] ? `${r[0]}` : `${r[0]}–${r[1]}`) : '?');

export function compare(A, B, { maxKm = 10, maxYears = 15, limit = 40 } = {}) {
  const sameFolder = (A.dir || '') === (B.dir || '');
  const result = { a: summarise(A), b: summarise(B), sameFolder, common: [], samePerson: [], ruledOut: [], shared: [], sameDeed: [], together: [], explained: [], siblings: [], places: [], surnames: [], timeline: [] };

  // 1. Within one folder: ancestors both sides share.
  if (sameFolder) {
    const inB = new Map(B.people.map((x) => [x.id, x]));
    for (const x of A.people) if (inB.has(x.id)) result.common.push({ id: x.id, name: nameOf(A, x.id), genA: x.gen, genB: inB.get(x.id).gen });
    result.common.sort((x, y) => x.genA + x.genB - (y.genA + y.genB));
  }

  // 2. The same deed or the same scan on both sides.
  const deedKeys = (side) => {
    const out = new Map();
    const cited = new Set(side.people.flatMap((x) => [...personSources(side, x.id)]));
    for (const id of cited) for (const k of sourceKeys(side, id)) (out.get(k) || out.set(k, []).get(k)).push(id);
    return out;
  };
  if (!sameFolder) {
    const ka = deedKeys(A);
    const kb = deedKeys(B);
    const seen = new Set();
    for (const [k, idsA] of ka) {
      if (!kb.has(k)) continue;
      const pair = `${idsA.join(',')}|${kb.get(k).join(',')}`;
      if (seen.has(pair)) continue;
      seen.add(pair);
      const who = (side, ids) => side.people.filter((x) => ids.some((s) => personSources(side, x.id).has(s))).map((x) => nameOf(side, x.id));
      result.sameDeed.push({ sourcesA: idsA, sourcesB: kb.get(k), title: A.D.sources[idsA[0]].title, peopleA: who(A, idsA), peopleB: who(B, kb.get(k)), match: k.startsWith('sha:') ? 'zelfde scan' : 'zelfde akte' });
    }
  }

  // 3. Across folders: possibly the same person. A name alone is a lead; the same deed, a partner who matches too,
  // or the same id make it stronger; lives that cannot overlap rule it out.
  if (!sameFolder) {
    const key = (side, x) => normalizeName(side.D.people[x.id].name);
    const deedsOf = (side, id) => new Set([...personSources(side, id)].flatMap((s) => sourceKeys(side, s)));
    const bByName = {};
    for (const x of B.people) (bByName[key(B, x)] ||= []).push(x);
    const boundsA = lifeBoundsOf(A.D);
    const boundsB = lifeBoundsOf(B.D);
    const cand = [];
    for (const x of A.people) {
      for (const y of bByName[key(A, x)] || []) {
        const ba = birthYear(x.p);
        const bb = birthYear(y.p);
        if (ba != null && bb != null && Math.abs(ba - bb) > 3) continue;
        const why = cannotBeOne(boundsA(x.id), boundsB(y.id), x.p.sex);
        if (why) {
          result.ruledOut.push({ a: x.id, b: y.id, name: A.D.people[x.id].name, why });
          continue;
        }
        const db = deedsOf(B, y.id);
        const shared = [...deedsOf(A, x.id)].filter((k) => db.has(k));
        cand.push({ x, y, ba, bb, shared: shared.length, sameId: x.id === y.id });
      }
    }
    const matched = new Set(cand.map((c) => `${c.x.id}|${c.y.id}`));
    const partners = (side, id) => Object.values(side.D.families).filter((f) => (f.partners || []).includes(id)).flatMap((f) => f.partners.filter((p) => p !== id));
    for (const c of cand) {
      const couple = partners(A, c.x.id).some((pa) => partners(B, c.y.id).some((pb) => matched.has(`${pa}|${pb}`)));
      const why = [c.ba != null && c.bb != null ? `geboren ${c.ba} / ${c.bb}` : 'geboortejaar onbekend aan één kant'];
      if (c.shared) why.push(`${c.shared === 1 ? 'dezelfde akte' : `${c.shared} dezelfde aktes`}`);
      if (couple) why.push('partner komt ook overeen');
      if (c.sameId) why.push('zelfde id');
      const strength = c.shared && (couple || c.sameId || (c.ba != null && c.ba === c.bb)) ? 'zeker' : c.shared || couple || (c.ba != null && c.ba === c.bb) ? 'sterk' : 'mogelijk';
      result.samePerson.push({ a: c.x.id, b: c.y.id, name: A.D.people[c.x.id].name, genA: c.x.gen, genB: c.y.gen, strength, why: why.join('; ') });
    }
    result.samePerson.sort((p, q) => RANK[p.strength] - RANK[q.strength] || p.genA - q.genA);
  }

  // Shared ancestors: the confirmed matches that are nearest to both roots, couples kept together.
  const bridges = result.samePerson.filter((s) => s.strength === 'zeker');
  const bridgeA = new Map(bridges.map((s) => [s.a, s]));
  const bridgeB = new Map(bridges.map((s) => [s.b, s]));
  const upA = parentsMap(A.D);
  const upB = parentsMap(B.D);
  if (bridges.length) {
    const memoA = {};
    const memoB = {};
    const ancA = (id) => (memoA[id] ||= stepsUp(upA, id));
    const ancB = (id) => (memoB[id] ||= stepsUp(upB, id));
    // nearest: no other bridge sits between it and the roots
    const nearest = bridges.filter((s) => !bridges.some((o) => o !== s && ancA(o.a).has(s.a) && ancA(A.root).has(o.a)));
    const childToward = (up, anc, id) => Object.keys(up).find((c) => up[c].includes(id) && anc.has(c));
    const seen = new Set();
    for (const s of nearest.sort((p, q) => p.genA + p.genB - (q.genA + q.genB))) {
      if (seen.has(s.a)) continue;
      const mates = nearest.filter((o) => o.genA === s.genA && o.genB === s.genB && partners2(A.D, s.a).includes(o.a));
      for (const m of [s, ...mates]) seen.add(m.a);
      const viaA = childToward(upA, ancA(A.root), s.a);
      const viaB = childToward(upB, ancB(B.root), s.b);
      result.shared.push({ people: [s, ...mates].map((m) => ({ a: m.a, b: m.b, name: m.name })), genA: s.genA, genB: s.genB, viaA: viaA ? { id: viaA, name: nameOf(A, viaA) } : null, viaB: viaB ? { id: viaB, name: nameOf(B, viaB) } : null });
    }
  }

  // 4. Same place, same time: pairs of people whose dated, placed facts are close in both.
  const pa = A.points.filter((pt) => pt.at && pt.years);
  const pb = B.points.filter((pt) => pt.at && pt.years);
  const pairs = new Map();
  for (const x of pa) {
    for (const y of pb) {
      if (sameFolder && x.person === y.person) continue;
      const dist = km(x.at, y.at);
      if (dist > maxKm) continue;
      const gap = Math.max(0, Math.max(x.years[0], y.years[0]) - Math.min(x.years[1], y.years[1]));
      if (gap > maxYears) continue;
      const la = A.lifeOf[x.person];
      const lb = B.lifeOf[y.person];
      if (la && lb && (la[1] < lb[0] - 1 || lb[1] < la[0] - 1)) continue;
      const k = `${x.person}|${y.person}`;
      const score = dist + gap * 0.5 + (x.at.city || y.at.city ? 50 : 0);
      const prev = pairs.get(k);
      if (!prev || score < prev.score) pairs.set(k, { a: x.person, b: y.person, nameA: nameOf(A, x.person), nameB: nameOf(B, y.person), score, km: Math.round(dist * 10) / 10, gap, pointA: x, pointB: y, support: (prev?.support || 0) + 1 });
      else prev.support++;
    }
  }
  // Pairs the shared ancestors already explain: both descend from (or are) the same matched couple.
  const bridgeOf = (anc, map) => [...anc.keys()].filter((id) => map.has(id));
  const memoUpA = {};
  const memoUpB = {};
  const explain = (t) => {
    if (!bridges.length) return null;
    const ua = (memoUpA[t.a] ||= stepsUp(upA, t.a));
    const ub = (memoUpB[t.b] ||= stepsUp(upB, t.b));
    let best = null;
    for (const ia of bridgeOf(ua, bridgeA)) {
      const s = bridgeA.get(ia);
      if (!ub.has(s.b)) continue;
      const d = ua.get(ia) + ub.get(s.b);
      if (!best || d < best.d) best = { d, up: ua.get(ia), down: ub.get(s.b), via: s };
    }
    return best;
  };
  const sorted = [...pairs.values()].sort((x, y) => x.score - y.score || y.support - x.support);
  const kept = [];
  for (const t of sorted) {
    if (bridgeA.has(t.a) && bridgeB.has(t.b)) continue;
    const e = explain(t);
    if (e) { result.explained.push({ a: t.a, b: t.b, nameA: t.nameA, nameB: t.nameB, upA: e.up, upB: e.down, via: e.via.name, place: t.pointA.place, year: t.pointA.years[0] }); continue; }
    kept.push(t);
  }
  const perPerson = {};
  result.together = kept.filter((t) => {
    const ka = `a:${t.a}`;
    const kb = `b:${t.b}`;
    if ((perPerson[ka] || 0) >= 2 || (perPerson[kb] || 0) >= 2) return false;
    perPerson[ka] = (perPerson[ka] || 0) + 1;
    perPerson[kb] = (perPerson[kb] || 0) + 1;
    return true;
  }).slice(0, limit * 3)
    .map((t) => {
      const city = t.pointA.at.city || t.pointB.at.city;
      const strength = city ? 'zwak' : t.km < 1 && t.gap <= 5 ? 'sterk' : t.km <= maxKm / 2 && t.gap <= maxYears / 2 ? 'mogelijk' : 'zwak';
      return { ...t, city, strength };
    })
    .sort((x, y) => RANK[x.strength] - RANK[y.strength] || x.score - y.score);

  // 4b. The same patronymic in the same place and generation: possibly brothers and sisters.
  if (!sameFolder) {
    const explainedPair = new Set(result.explained.map((e) => `${e.a}|${e.b}`));
    const firstPlaced = (pts, id) => pts.filter((pt) => pt.person === id).sort((x, y) => x.years[0] - y.years[0])[0];
    const stems = (side) => side.people.map((x) => ({ x, stem: patronymicStem(x.p.name) })).filter((s) => s.stem);
    const sb = stems(B);
    for (const { x, stem } of stems(A)) {
      for (const { x: y, stem: s2 } of sb) {
        if (stem !== s2 || explainedPair.has(`${x.id}|${y.id}`) || (bridgeA.has(x.id) && bridgeB.has(y.id))) continue;
        const p1 = firstPlaced(pa, x.id);
        const p2 = firstPlaced(pb, y.id);
        if (!p1 || !p2) continue;
        const dist = km(p1.at, p2.at);
        const gap = Math.abs(p1.years[0] - p2.years[0]);
        if (dist > maxKm / 2 || gap > 25 || p1.at.city || p2.at.city) continue;
        result.siblings.push({ a: x.id, b: y.id, nameA: nameOf(A, x.id), nameB: nameOf(B, y.id), stem, placeA: p1.place, placeB: p2.place, yearA: p1.years[0], yearB: p2.years[0], km: Math.round(dist * 10) / 10 });
      }
    }
    result.siblings.sort((x, y) => x.km - y.km || Math.abs(x.yearA - x.yearB) - Math.abs(y.yearA - y.yearB));
  }

  // 5. Places both sides lived in (or near), with when.
  const byPlace = (pts) => {
    const out = {};
    for (const pt of pts) {
      const e = (out[pt.at.name] ||= { at: pt.at, lo: Infinity, hi: -Infinity, people: new Set() });
      e.lo = Math.min(e.lo, pt.years[0]);
      e.hi = Math.max(e.hi, pt.years[1]);
      e.people.add(pt.person);
    }
    return out;
  };
  const placesA = byPlace(pa);
  const placesB = byPlace(pb);
  for (const [na, ea] of Object.entries(placesA)) {
    for (const [nb, eb] of Object.entries(placesB)) {
      const dist = km(ea.at, eb.at);
      if (dist > maxKm) continue;
      const overlap = Math.min(ea.hi, eb.hi) - Math.max(ea.lo, eb.lo);
      result.places.push({ placeA: na, placeB: nb, km: Math.round(dist * 10) / 10, yearsA: [ea.lo, ea.hi], yearsB: [eb.lo, eb.hi], overlap, peopleA: ea.people.size, peopleB: eb.people.size, at: ea.at, city: ea.at.city || eb.at.city });
    }
  }
  result.places.sort((x, y) => (y.overlap >= 0) - (x.overlap >= 0) || x.city - y.city || x.km - y.km || y.overlap - x.overlap);

  // 6. Surnames both sides carry in the same region: a lead, not a finding.
  const surnames = (side, pts) => {
    const out = {};
    for (const x of side.people) {
      const k = surnameKey(x.p.name);
      if (!k) continue;
      const mine = pts.filter((pt) => pt.person === x.id);
      if (!mine.length) continue;
      (out[k] ||= []).push({ id: x.id, name: x.p.name, pts: mine });
    }
    return out;
  };
  const sa = surnames(A, pa);
  const sb = surnames(B, pb);
  for (const [k, list] of Object.entries(sa)) {
    if (!sb[k]) continue;
    let best = null;
    for (const x of list) for (const y of sb[k]) for (const p1 of x.pts) for (const p2 of y.pts) {
      if (sameFolder && x.id === y.id) continue;
      const dist = km(p1.at, p2.at);
      const gap = Math.abs(p1.years[0] - p2.years[0]);
      if (dist > maxKm * 3 || gap > 60) continue;
      if (!best || dist + gap / 2 < best.dist + best.gap / 2) best = { dist, gap, a: x, b: y, p1, p2 };
    }
    if (best) result.surnames.push({ surname: k, a: best.a.name, b: best.b.name, idA: best.a.id, idB: best.b.id, placeA: best.p1.place, placeB: best.p2.place, yearA: best.p1.years[0], yearB: best.p2.years[0], km: Math.round(best.dist) });
  }
  result.surnames.sort((x, y) => x.km - y.km);

  // 7. Where each side was, per century.
  const centuries = new Set([...pa, ...pb].map((pt) => Math.floor(pt.years[0] / 50) * 50));
  for (const c of [...centuries].sort((x, y) => x - y)) {
    const top = (pts) => {
      const n = {};
      for (const pt of pts) if (Math.floor(pt.years[0] / 50) * 50 === c) n[pt.at.name] = (n[pt.at.name] || 0) + 1;
      return [...new Set(Object.entries(n).sort((x, y) => y[1] - x[1]).map(([name]) => name.trim()))].slice(0, 4);
    };
    result.timeline.push({ from: c, to: c + 49, a: top(pa), b: top(pb) });
  }
  result.together = result.together.slice(0, limit);

  return result;
}

function partners2(D, id) {
  return Object.values(D.families).filter((f) => (f.partners || []).includes(id)).flatMap((f) => f.partners.filter((p) => p !== id));
}

function summarise(side) {
  const placed = side.points.filter((pt) => pt.at && pt.years).length;
  return { label: side.label, root: side.root, rootName: side.D.people[side.root]?.name, people: side.people.length, points: side.points.length, placed, unplaced: side.points.filter((pt) => !pt.at).length };
}

export const format = { yrs, kin, related };
