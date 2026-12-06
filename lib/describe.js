import { yearOf } from './load.js';

export const FACT_NL = {
  birth: 'geboorte', baptism: 'doop', death: 'overlijden', burial: 'begraven', occupation: 'beroep',
  residence: 'woonplaats', religion: 'religie', signature: 'handtekening', property: 'bezit/transactie',
  membership: 'lidmaatschap', migration: 'verhuizing', name: 'naam', other: 'overig',
};
export const EVENT_NL = { marriage: 'huwelijk', banns: 'ondertrouw', 'marriage-contract': 'huwelijksvoorwaarden', divorce: 'scheiding', other: 'overig' };

const RANK = { A: 0, I: 1, F: 2, S: 3, H: 4 };
export const byGrade = (a, b) => (RANK[a.grade] ?? 9) - (RANK[b.grade] ?? 9);

export function bestFact(person, types) {
  return (person.facts || [])
    .filter((f) => types.includes(f.type) && f.grade !== 'H' && yearOf(f.date))
    .sort(byGrade)[0];
}

export const birthYear = (p) => yearOf(bestFact(p, ['birth', 'baptism'])?.date);

export function hasDeath(p) {
  return (p.facts || []).some((f) => ['death', 'burial'].includes(f.type) && f.grade !== 'H');
}

export function lifespan(p) {
  const b = bestFact(p, ['birth', 'baptism']);
  const d = bestFact(p, ['death', 'burial']);
  const by = b ? `${/ca\.|vermoedelijk|–/.test(b.date) ? 'ca. ' : ''}${yearOf(b.date)}` : null;
  const dy = d ? `${/vóór/.test(d.date) ? 'vóór ' : ''}${yearOf(d.date)}` : null;
  if (!by && !dy) return '';
  return `${by || '?'}–${dy || (p.living ? '' : '?')}`;
}

export function normalizeName(name) {
  return String(name)
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(jr|sr)\.?/g, ' ')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/ph/g, 'f').replace(/ij|y/g, 'i').replace(/ck|c(?=[aou])/g, 'k').replace(/([a-z])\1+/g, '$1')
    .replace(/[^a-z ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const POSSIBLY_LIVING_YEARS = 100;

export function possiblyLiving(p, now = new Date().getFullYear()) {
  if (p.living === true) return true;
  if (p.living === false) return false;
  if (hasDeath(p)) return false;
  const by = birthYear(p);
  return by != null && by > now - POSSIBLY_LIVING_YEARS;
}
