export const LIKENESS = /\b(aangezicht|signalement|voorhoofd|wenkbrauwen|merkbare tekenen|ogen (?:blauw|bruin|grijs|grauw|groen)|(?:blauwe|bruine|grijze|grauwe|groene) ogen|haar (?:bruin|blond|zwart|rood|grijs)|(?:bruin|blond|zwart|rood|grijs) haar|blond|pokdalig|litteken|\d el \d palmen|lengte \d|\d[,.]\d{2,3} ?m(?:eter)?\b|\d{4} mm)/i;
export const MILITARY = /\b(soldaat|soldaten|soldat|milicien|militie|loteling|regiment|bataljon|compagnie|kompagnie|fuselier|grenadier|kanonnier|artillerie|huzaar|dragonder|jager|korporaal|sergeant|luitenant|kapitein-luitenant|invalide|veteraan|veteran|musketier|krijgsgevangene|schutterij|garnizoen|in (?:krijgs)?dienst)\b/i;
const COURT = /\b(veroordeeld|gevangen|gevangenis|strafinrichting|huis van detentie|hof van assisen|schepenbank|rechtbank|proces|vonnis|boete|verbannen|gegeseld|doodgeschoten|geweerschot|vermoord|verdronken|schipbreuk|failliet|brand)\b/i;
const LIVELY = /\b(eigenaar|bezat|kocht|verkocht|schip|zee|voer|kapitein|tekende|handtekening|merkteken|kruisje|notaris|herberg|molen|boerderij|winkel|failliet|cholera|pest|armen|bedeeld|pro deo|trouwgeld|verhuisde|vertrok|kwam uit|familieoverlevering)/i;
const SPECIAL_KINDS = { notarieel: 'notariële akte', 'notariele-akte': 'notariële akte', 'memorie-van-successie': 'nalatenschap', bevolkingsregister: null, familie: 'familieverhaal' };
const RARE = { signature: 'handtekening', property: 'bezit', membership: 'lidmaatschap', migration: 'migratie' };

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const sentencesOf = (text) => String(text || '').replace(/\s+/g, ' ').split(/(?<=[.!?])\s+(?=[A-ZÀ-Ý"'])/).filter(Boolean);

function aboutPerson(p, src) {
  const words = norm(p.name).split(/[\s-]+/).filter((w) => w.length > 2 && !['van', 'der', 'den', 'het', 'ter'].includes(w));
  if (words.length < 2) return false;
  const title = ` ${norm(src.title).replace(/[^a-z0-9]+/g, ' ')} `;
  return title.includes(` ${words[0]} `) && title.includes(` ${words.at(-1)} `);
}

export function scorePerson(D, p, ctx) {
  const own = (p._evidence || []).map((id) => D.sources[id]).filter(Boolean);
  const ownFactSources = new Set(p.facts.flatMap((f) => f.sources || []));
  const factText = p.facts.map((f) => `${f.value || ''} ${f.note || ''}`).join(' ');
  const milSources = own.filter((s) => s.kind === 'militie' && ownFactSources.has(s.id) && aboutPerson(p, s));
  const bioS = sentencesOf(p.bio);
  const voyages = ctx.voyagesOf[p.id] || 0;
  const areas = ctx.areasOf[p.id]?.size || 0;

  const likeness = LIKENESS.test(factText) || milSources.some((s) => LIKENESS.test(s.summary)) || bioS.some((s) => LIKENESS.test(s) && !/\b(zijn|haar) (zoon|vader|broer|dochter)\b/i.test(s));
  const military = milSources.length > 0 || p.facts.some((f) => f.type === 'occupation' && MILITARY.test(f.value || '')) || MILITARY.test(factText);
  const court = COURT.test(factText) || bioS.some((s) => COURT.test(s));
  const rare = [...new Set(p.facts.filter((f) => RARE[f.type] && f.grade !== 'H').map((f) => f.type))];
  const kinds = [...new Set(own.map((s) => SPECIAL_KINDS[s.kind]).filter(Boolean))];
  const lively = bioS.filter((s) => LIVELY.test(s)).length;

  const why = [];
  let score = 0;
  const add = (pts, label) => { score += pts; if (label) why.push(label); };
  if (p.portrait) add(40, 'foto');
  if (likeness) add(25, 'signalement');
  if (military) add(15, 'militair');
  if (voyages) add(10 + 3 * (voyages - 1), `${voyages} ${voyages === 1 ? 'reis' : 'reizen'}`);
  if (areas) add(12, 'op de kadasterkaart');
  if (court) add(10, 'rechtszaak of ongeluk');
  for (const k of kinds) add(6, k);
  for (const t of rare) add(4, RARE[t]);
  if (p.highlight) add(20);
  add(Math.min(lively * 2, 8));
  add(Math.min(Math.max(own.length - 6, 0) * 0.5, 4));
  if (!p.bio && !p.highlight) score = (p.portrait ? 40 : 0) + (score - (p.portrait ? 40 : 0)) * 0.5;
  return { score, why, sources: own.length };
}

export function scoreContext(D) {
  const areasOf = {};
  for (const a of Object.values(D.areas || {})) for (const [, id] of `${a.title} ${a.note}`.matchAll(/\[\[([a-z0-9-]+)\]\]/g)) (areasOf[id] ??= new Set()).add(a.id);
  const voyagesOf = {};
  for (const v of Object.values(D.voyages || {})) for (const id of v.people || []) voyagesOf[id] = (voyagesOf[id] || 0) + 1;
  return { areasOf, voyagesOf };
}

export const MIN_SCORE = 14;
