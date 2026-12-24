import { politeFetch } from './hosts.js';

export const API = 'https://api.openarch.nl/1.0/records';
const REF = /(?:^|openarch(?:ieven)?\.nl\/)([a-z0-9]+):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;
const GUID = /[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}/i;

export function parseRef(text) {
  const s = String(text ?? '');
  const m = s.match(REF);
  if (m) return { archive: m[1].toLowerCase(), id: m[2] };
  const groningen = /allegroningers\.nl\/.*deeds\//i.test(s) && s.match(GUID);
  return groningen ? { archive: 'gra', id: groningen[0] } : null;
}
export const recordUrl = ({ archive, id }) => `https://www.openarchieven.nl/${archive}:${id}`;
export const guidIn = (text) => String(text ?? '').match(GUID)?.[0].replace(/-/g, '').toLowerCase() ?? null;

// {a2a_X: {a2a_X: "v"}} → {X: "v"}
function plain(o) {
  if (Array.isArray(o)) return o.map(plain);
  if (!o || typeof o !== 'object') return o;
  const out = {};
  for (const [k, v] of Object.entries(o)) {
    const key = k.replace(/^a2a_/, '');
    const unwrap = (x) => (x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).length === 1 && key in x ? x[key] : x);
    const inner = plain(v);
    out[key] = Array.isArray(inner) ? inner.map(unwrap) : unwrap(inner);
  }
  return out;
}
const arr = (v) => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);
const text = (v) => (v === undefined || v === null || typeof v === 'object' ? '' : String(v).trim());
const strip = (v) => text(v).replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const label = (v) => text(v).replace(/^other:/, '');
const placeOf = (p) => {
  const s = text(p?.Place ?? p);
  return /^-?$/.test(s) ? '' : s.split(' / ').pop();
};

function dateOf(d) {
  if (!d) return '';
  if (typeof d !== 'object') return text(d);
  const parts = [d.Year, d.Month, d.Day].map(text);
  if (!/^\d{4}$/.test(parts[0])) return text(d.LiteralDate);
  const out = [parts[0]];
  for (const n of parts.slice(1)) {
    if (!(Number(n) > 0)) break;
    out.push(n.padStart(2, '0'));
  }
  return out.join('-');
}

// Whatever the index holds that has no field of its own below is still shown, as "Key: value".
function leaves(o, key = '') {
  if (o === undefined || o === null) return [];
  if (Array.isArray(o)) return o.flatMap((x) => leaves(x, key));
  if (typeof o !== 'object') return strip(o) && strip(o) !== '-' ? [`${key}: ${strip(o)}`] : [];
  return Object.entries(o).flatMap(([k, v]) => leaves(v, k));
}

const remarksOf = (v) => arr(v)
  .map((r) => ({ key: text(r?.Key), value: strip(typeof r === 'object' ? r.Value : r) }))
  .filter((r) => r.value && !/^(A2Acollection|Indexbestand)\b/.test(r.value));
const remarkText = (r) => (!r.key || /^(diversen|opmerking)$/i.test(r.key) ? r.value : `${r.key.replace(/_/g, ' ')}: ${r.value}`);

function personOf(p) {
  const { pid, PersonName, Gender, Age, BirthDate, BirthPlace, Residence, Profession, MaritalStatus, PersonRemark, ...rest } = p;
  const n = arr(PersonName)[0] || {};
  const name = ['PersonNameFirstName', 'PersonNamePatronym', 'PersonNamePrefixLastName', 'PersonNameLastName'].map((k) => text(n[k])).filter(Boolean).join(' ') || text(n.PersonNameLiteral);
  const known = (v) => (/^(-|onbekend)$/i.test(text(v)) ? '' : text(v));
  const birth = [dateOf(BirthDate), placeOf(BirthPlace)].filter(Boolean).join(' ');
  return {
    pid, name,
    details: [
      { Man: 'm', Vrouw: 'v' }[text(Gender)] || '',
      text(Age?.PersonAgeLiteral ?? Age) || leaves(Age).join(', '),
      birth && `geb. ${birth}`,
      leaves(Residence).length ? `wonend ${placeOf(Residence) || leaves(Residence).join(', ')}` : '',
      known(MaritalStatus),
      arr(Profession).map(known).filter(Boolean).join(', '),
      ...remarksOf(PersonRemark).map(remarkText),
      ...leaves(rest),
    ].filter(Boolean),
  };
}

export function fullSize(uri) {
  if (!uri) return uri;
  if (uri.endsWith('/info.json')) return uri.replace(/info\.json$/, 'full/max/0/default.jpg');
  const memorix = uri.match(/^https?:\/\/images\.memorix\.nl\/([^/]+)\/(?:thumb\/[^/]+|download\/[^/]+)\/([0-9a-f-]{36})/i);
  if (memorix) return `https://download-images.memorix.nl/${memorix[1]}/download/fullsize/${memorix[2]}.jpg`;
  const tresoar = uri.match(/^https?:\/\/tresoar-images\.memorix\.nl\/([^/]+)\/thumb\/[^/]+\/([0-9a-f-]{36})/i);
  if (tresoar) return `https://tresoar-images.memorix.nl/${tresoar[1]}/download/fullsize/${tresoar[2]}.jpg`;
  return uri;
}

export function parseRecord(data, ref) {
  const rec = plain(Array.isArray(data) ? data[0] : data) || {};
  const src = rec.Source || {};
  const r = src.SourceReference || {};
  const persons = new Map(arr(rec.Person).map((p) => [p.pid, { ...personOf(p), roles: [], relations: [] }]));
  for (const rel of arr(rec.RelationEP)) for (const k of arr(rel.PersonKeyRef)) persons.get(k)?.roles.push(label(rel.RelationType));
  for (const rel of [...arr(rec.RelationPP), ...arr(rec.RelationP)]) {
    const [a, b] = arr(rel.PersonKeyRef);
    if (persons.has(a) && persons.has(b)) persons.get(b).relations.push(`${label(rel.RelationType)} van ${persons.get(a).name}`);
  }
  return {
    ...ref,
    url: recordUrl(ref),
    original: text(src.SourceDigitalOriginal),
    type: label(src.SourceType),
    events: arr(rec.Event).map((e) => ({ type: label(e.EventType), date: dateOf(e.EventDate), place: placeOf(e.EventPlace), religion: text(e.EventReligion?.ReligionLiteral ?? e.EventReligion), remarks: remarksOf(e.EventRemark).map(remarkText) })),
    date: dateOf(src.SourceDate),
    place: placeOf(src.SourcePlace),
    persons: [...persons.values()],
    reference: { institution: text(r.InstitutionName), archive: text(r.Archive), collection: text(r.Collection), book: text(r.Book), inventory: text(r.RegistryNumber), folio: text(r.Folio), deed: text(r.DocumentNumber) },
    remarks: remarksOf(src.SourceRemark).map(remarkText),
    scans: arr(src.SourceAvailableScans?.Scan ?? src.SourceAvailableScans).map((s) => ({ order: text(s.OrderSequenceNumber), uri: fullSize(text(s.Uri)), viewer: text(s.UriViewer) })).filter((s) => s.uri || s.viewer),
  };
}

export const fetchRaw = (ref) => politeFetch(`${API}/show.json?${new URLSearchParams({ archive: ref.archive, identifier: ref.id, lang: 'nl' })}`);
export const fetchRecord = async (ref) => parseRecord(await fetchRaw(ref), ref);

// Remarks that only repeat the reference or are about the website, not about the deed.
const NOISE = /^(link NT|Vrijwilliger|archiefnaam|bron|deel|register periode|periode|Jaar document|Verkeerde akte|Folionummer)\b|^Bekijk akten?$/i;
const people = (rec, role) => rec.persons.filter((p) => p.roles.some((r) => role.test(r)));
const SUBJECT = [/^bruidegom$/i, /^(dopeling|gedoopte)$/i, /^overledene$/i, /^(kind|geborene)$/i, /^(geregistreerde|registrant|hoofdpersoon|erflater|inschrijving)/i];

const eventName = (rec) => {
  const t = (rec.events[0]?.type || rec.type || 'Akte').replace(/^(BS|DTB)\s+/, '');
  if (/^huw\.? contract/i.test(t)) return 'Huwelijkscontract';
  return { Trouwen: 'Huwelijk', Dopen: 'Doop' }[t] || t;
};

export function kindOf(rec) {
  const t = `${rec.type} ${rec.events[0]?.type || ''}`;
  const all = `${t} ${rec.reference.collection} ${rec.reference.book}`;
  const year = Number((rec.events[0]?.date || rec.date).slice(0, 4));
  if (/\bBS\b/.test(t)) return 'burgerlijke-stand';
  if (/bevolkingsreg|gezinskaart|persoonskaart|woningkaart/i.test(t)) return 'bevolkingsregister';
  if (/successie/i.test(t)) return 'memorie-van-successie';
  if (/notari|testament|contract|boedel/i.test(t)) return 'notarieel';
  if (/milit|stamboek|monsterrol|loteling/i.test(t)) return 'militie';
  if (/schepen|gerecht|trouwgeld|impost/i.test(all)) return 'overig';
  if (/\bDTB\b|doop|dopen|begra/i.test(t) || (/trouw|huwelijk/i.test(t) && year && year < 1811)) return 'kerkregister';
  if (/geboorte|huwelijk|overlijden/i.test(t) && year >= 1811) return 'burgerlijke-stand';
  return 'overig';
}

export function describeRecord(rec) {
  const ev = rec.events[0] || {};
  const date = ev.date || rec.date;
  const place = ev.place || rec.place;
  const subject = SUBJECT.map((r) => people(rec, r)[0]).find(Boolean) || rec.persons[0];
  const bride = people(rec, /^bruid$/i)[0];
  const who = [subject?.name, bride && bride !== subject ? bride.name : null].filter(Boolean).join(' en ');
  const r = rec.reference;
  const book = (r.book || r.collection).replace(/[;,\s]+$/, '');
  const folio = r.folio || rec.remarks.join('; ').match(/Folionummer: ([^;\s]+)/i)?.[1];
  const deed = r.deed === r.archive ? '' : r.deed;
  const notes = [...(ev.remarks || []), ...rec.remarks].filter((x) => !NOISE.test(x)).map((x) => x.replace(/\s+Jaar document: .*$/, '').replace(/\.$/, ''));
  const lines = rec.persons.map((p) => `${p.roles.join(', ').toLowerCase() || p.relations.map((x) => x[0].toLowerCase() + x.slice(1)).join(', ') || 'genoemd'} ${p.name}${p.details.length ? ` (${p.details.join(', ')})` : ''}`);
  const church = ev.religion || `${r.book} ${r.collection}`.match(/\b(rk|rooms\S*|ned\S* herv\S*|hervormd\S*|luthers\S*|doopsgezind\S*|remonstrants\S*|waals\S*)\b/i)?.[0].replace(/^rk$/i, 'rooms-katholiek');
  return {
    title: `${eventName(rec)} ${who}${place || date ? `, ${[place, date.slice(0, 4)].filter(Boolean).join(' ')}` : ''}`,
    kind: kindOf(rec),
    date: date || undefined,
    place: place || undefined,
    church,
    archive: r.institution || undefined,
    reference: [r.archive && `toegang ${r.archive}`, r.inventory && `inv.nr. ${r.inventory}`, book && (r.archive || r.inventory ? `(${book})` : book), folio && `folio ${folio}`, deed && `akte ${deed}`].filter(Boolean).join(', ').replace(/, \(/, ' (') || undefined,
    url: rec.url,
    summary: `Index (Open Archieven): ${lines.join('; ')}.${notes.length ? ` Opmerking in de index: ${notes.join('; ')}.` : ''}`,
  };
}
