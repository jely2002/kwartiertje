import fs from 'node:fs';
import path from 'node:path';
import { load } from './load.js';
import { normalizeName, possiblyLiving, birthYear } from './describe.js';
import { placeIndex } from './places.js';
import { readManifest } from './manifest.js';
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
  const isCity = (entry) => entry.city ?? (CITIES.has(entry.name.toLowerCase()) || /place=city\b/.test(entry.found || '') || (crowd[entry.name]?.size || 0) >= CITY_PEOPLE);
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

const RANK = { sterk: 0, mogelijk: 1, zwak: 2 };
const nameOf = (side, id) => side.D.people[id]?.name || id;
const yrs = (r) => (r ? (r[0] === r[1] ? `${r[0]}` : `${r[0]}–${r[1]}`) : '?');

export function compare(A, B, { maxKm = 10, maxYears = 15, limit = 40 } = {}) {
  const sameFolder = (A.dir || '') === (B.dir || '');
  const result = { a: summarise(A), b: summarise(B), sameFolder, common: [], samePerson: [], sameDeed: [], together: [], places: [], surnames: [], timeline: [] };

  // 1. Within one folder: ancestors both sides share.
  if (sameFolder) {
    const inB = new Map(B.people.map((x) => [x.id, x]));
    for (const x of A.people) if (inB.has(x.id)) result.common.push({ id: x.id, name: nameOf(A, x.id), genA: x.gen, genB: inB.get(x.id).gen });
    result.common.sort((x, y) => x.genA + x.genB - (y.genA + y.genB));
  }

  // 2. Across folders: possibly the same person.
  if (!sameFolder) {
    const key = (side, x) => normalizeName(side.D.people[x.id].name);
    const bByName = {};
    for (const x of B.people) (bByName[key(B, x)] ||= []).push(x);
    for (const x of A.people) {
      for (const y of bByName[key(A, x)] || []) {
        const ba = birthYear(x.p);
        const bb = birthYear(y.p);
        if (ba != null && bb != null && Math.abs(ba - bb) > 3) continue;
        const why = [ba != null && bb != null ? `geboren ${ba} / ${bb}` : 'geboortejaar onbekend aan één kant'];
        result.samePerson.push({ a: x.id, b: y.id, name: A.D.people[x.id].name, genA: x.gen, genB: y.gen, strength: ba != null && bb != null && ba === bb ? 'sterk' : 'mogelijk', why: why.join('; ') });
      }
    }
  }

  // 3. The same deed or the same scan on both sides.
  const deedKeys = (side) => {
    const out = new Map();
    const cited = new Set(side.points.flatMap((pt) => pt.sources));
    for (const id of cited) {
      const s = side.D.sources[id];
      if (!s) continue;
      const keys = new Set([...String(`${s.url || ''} ${s.reference || ''}`).matchAll(UUID)].map((m) => m[0].toLowerCase()));
      if (s.archive && s.reference) keys.add(`${s.archive}|${s.reference}`.toLowerCase().replace(/\s+/g, ' '));
      for (const f of s.files || []) {
        const sha = side.manifest.get(f)?.sha256;
        if (sha) keys.add(`sha:${sha}`);
      }
      for (const k of keys) (out.get(k) || out.set(k, []).get(k)).push(id);
    }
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
      const who = (side, ids) => [...new Set(side.points.filter((pt) => pt.sources.some((s) => ids.includes(s))).map((pt) => nameOf(side, pt.person)))];
      result.sameDeed.push({ sourcesA: idsA, sourcesB: kb.get(k), title: A.D.sources[idsA[0]].title, peopleA: who(A, idsA), peopleB: who(B, kb.get(k)), match: k.startsWith('sha:') ? 'zelfde scan' : 'zelfde akte' });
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
  result.together = [...pairs.values()].sort((x, y) => x.score - y.score || y.support - x.support).slice(0, limit * 3)
    .map((t) => {
      const city = t.pointA.at.city || t.pointB.at.city;
      const strength = city ? 'zwak' : t.km < 1 && t.gap <= 5 ? 'sterk' : t.km <= maxKm / 2 && t.gap <= maxYears / 2 ? 'mogelijk' : 'zwak';
      return { ...t, city, strength };
    })
    .sort((x, y) => RANK[x.strength] - RANK[y.strength] || x.score - y.score);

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

function summarise(side) {
  const placed = side.points.filter((pt) => pt.at && pt.years).length;
  return { label: side.label, root: side.root, rootName: side.D.people[side.root]?.name, people: side.people.length, points: side.points.length, placed, unplaced: side.points.filter((pt) => !pt.at).length };
}

export const format = { yrs };
