import { marked } from '/vendor/marked/marked.esm.js';
import { mountFocus } from '/viewer/focus.js';
import { mountDescendants } from '/viewer/descendants.js';
import { mountLink } from '/viewer/link.js';
import { mountFamilies } from '/viewer/families.js';
import { mountMap } from '/viewer/map.js';
import { mountSamen } from '/viewer/samen.js';
import { mountBeroepen } from '/viewer/beroepen.js';
import { mountReligie } from '/viewer/religie.js';
import { mountNamen } from '/viewer/namen.js';
import { mountUitgelicht, highlightStrip } from '/viewer/uitgelicht.js';
import { featuresOf } from '/viewer/features.js';
import { religionEvidence, SEARCH_NL, DENOM } from '/viewer/denominations.js';
import { dnaLine, DNA_TITLE } from '/viewer/kin.js';
import { mountReview, openReviews, checkedMark } from '/viewer/review.js';

const app = document.getElementById('app');
let D = null;
let IX = null;

const GRADE_RANK = { A: 0, I: 1, F: 2, S: 3, H: 4 };
const FACT_NL = {
  birth: 'Geboorte', baptism: 'Doop', death: 'Overlijden', burial: 'Begraven', occupation: 'Beroep',
  residence: 'Woonplaats', religion: 'Religie', signature: 'Handtekening', property: 'Bezit / transactie',
  membership: 'Lidmaatschap', migration: 'Verhuizing', name: 'Naam', other: 'Overig',
};
const EVENT_NL = { marriage: 'Huwelijk', banns: 'Ondertrouw / afkondiging', 'marriage-contract': 'Huwelijksvoorwaarden', divorce: 'Scheiding', other: 'Overig' };
const KIND_NL = {
  'burgerlijke-stand': 'Burgerlijke stand', kerkregister: 'Kerkregister', notarieel: 'Notarieel', 'memorie-van-successie': 'Memorie van successie',
  bevolkingsregister: 'Bevolkingsregister', militie: 'Militieregister', index: 'Index', secundair: 'Secundair', familie: 'Familie', overig: 'Overig',
};

// ---------- helpers ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const yearOf = (d) => { const m = String(d ?? '').match(/\d{4}/); return m ? Number(m[0]) : null; };
const sortKey = (d) => { const m = String(d ?? '').match(/(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/); return m ? `${m[1]}-${m[2] || '00'}-${m[3] || '00'}` : '9999'; };
const fmtDate = (d) => (d == null ? '' : String(d).replace(/(\d{4})-(\d{2})-(\d{2})/g, '$3-$2-$1').replace(/(\d{4})-(\d{2})(?![\d])/g, '$2-$1'));
const byGrade = (a, b) => (GRADE_RANK[a.grade] ?? 9) - (GRADE_RANK[b.grade] ?? 9);
const encPath = (p) => p.split('/').map(encodeURIComponent).join('/');

const badge = (g) => (g ? `<span class="g g-${esc(g)}" title="${esc(D.grades[g] || g)}">${esc(g)}</span>` : '');
const sLink = (id) => (D.sources[id] ? `<a href="#/bron/${id}" title="${esc(D.sources[id].title)}">${id}</a>` : esc(id));
const srcs = (list) => (list || []).map(sLink).join(', ');
const evidence = (item) => (item ? `${badge(item.grade)} ${srcs(item.sources)}` : '<span class="muted">—</span>');

function lifespan(p) {
  const exact = (d) => { const s = String(d ?? ''); return /ca\.|vóór|voor|na |vermoedelijk|–|\?/.test(s) ? 0 : /^\d{4}-\d{1,2}-\d{1,2}$/.test(s) ? 3 : /^\d{4}-\d{1,2}$/.test(s) ? 2 : 1; };
  const pick = (types) => p.facts.filter((f) => types.includes(f.type) && f.grade !== 'H' && yearOf(f.date)).sort((a, b) => byGrade(a, b) || (b._primary && exact(b.date) ? 1 : 0) - (a._primary && exact(a.date) ? 1 : 0) || exact(b.date) - exact(a.date))[0];
  const b = pick(['birth', 'baptism']);
  const d = pick(['death', 'burial']);
  const by = b ? `${/ca\.|vermoedelijk|–/.test(b.date) ? 'ca. ' : ''}${yearOf(b.date)}` : null;
  const dy = d ? `${/vóór/.test(d.date) ? 'vóór ' : ''}${yearOf(d.date)}` : null;
  if (!by && !dy) return '';
  return `${by || '?'}–${dy || (p.living ? '' : '?')}`;
}

function pLink(id, { years = true } = {}) {
  const p = D.people[id];
  if (!p) return `<span class="muted">${esc(id)}</span>`;
  const cls = p.line === 'direct' ? 'name-direct' : p.line === 'hypothesis' ? 'name-hypothesis' : '';
  const ls = years ? lifespan(p) : '';
  return `<a href="#/persoon/${id}" class="${cls}">${esc(p.name)}</a>${ls ? ` <span class="muted small">(${ls})</span>` : ''}`;
}

function famLabel(fam) {
  return fam.partners.map((id) => D.people[id]?.name || id).join(' × ');
}

function linkify(text) {
  return String(text)
    .replace(/\[\[([a-z0-9-]+)\]\]/g, (m, id) => {
      if (D.people[id]) return `[${D.people[id].name}](#/persoon/${id})`;
      if (D.families[id]) return `[${famLabel(D.families[id])}](#/persoon/${D.families[id].partners[0]})`;
      return m;
    })
    .replace(/(?<![\w/#.-])B(\d{2,3})\b/g, (m) => (D.sources[m] ? `[${m}](#/bron/${m})` : m))
    .replace(/(?<![\w/#.-])V(\d{2,4})\b/g, (m) => (D.reviews?.[m] ? `[${m}](#/controle/${m})` : m));
}
const md = (text) => (text ? `<div class="md">${marked.parse(linkify(text))}</div>` : '');
const inline = (text) => (text ? marked.parseInline(linkify(text)) : '');
const bioHtml = (p) => {
  if (!p.bio) return '';
  const stale = p._bioMissing?.length ? `<p class="bio-stale">Nog niet verwerkt in dit verhaal: ${p._bioMissing.map(sLink).join(', ')}</p>` : '';
  return `<div class="bio">${md(p.bio)}${stale}</div>`;
};

const site = () => D?.config.title || 'Kwartiertje';

// ---------- data ----------
function buildIndex() {
  const parentsOf = {};
  const partnerIn = {};
  const cites = {};
  const cite = (ids, entry) => (ids || []).forEach((s) => (cites[s] = cites[s] || []).push(entry));

  for (const p of Object.values(D.people)) {
    for (const f of p.facts) cite(f.sources, { href: `#/persoon/${p.id}`, label: p.name, what: `${FACT_NL[f.type] || f.type}${f.value ? `: ${f.value}` : ''}${f.date ? ` ${fmtDate(f.date)}` : ''}`, grade: f.grade, person: p.id });
  }
  for (const fam of Object.values(D.families)) {
    const href = `#/persoon/${fam.partners[0]}`;
    for (const pid of fam.partners) (partnerIn[pid] = partnerIn[pid] || []).push(fam);
    if (fam.union) cite(fam.union.sources, { href, label: famLabel(fam), what: 'Paar', grade: fam.union.grade, fam: fam.id });
    for (const e of fam.events) cite(e.sources, { href, label: famLabel(fam), what: `${EVENT_NL[e.type] || e.type}${e.date ? ` ${fmtDate(e.date)}` : ''}`, grade: e.grade, fam: fam.id });
    for (const c of fam.children) {
      (parentsOf[c.person] = parentsOf[c.person] || []).push({ fam, link: c });
      cite(c.sources, { href: `#/persoon/${c.person}`, label: D.people[c.person]?.name || c.person, what: `Kind van ${famLabel(fam)}`, grade: c.grade, fam: fam.id, person: c.person });
    }
  }
  const fullness = (x) => (x.link.grade === 'H' ? 0 : x.fam.partners.length);
  for (const list of Object.values(parentsOf)) list.sort((a, b) => fullness(b) - fullness(a) || byGrade(a.link, b.link));
  IX = { parentsOf, partnerIn, cites, ...looseGroups() };
}

function looseGroups() {
  const adj = {};
  const link = (a, b) => { (adj[a] ??= []).push(b); (adj[b] ??= []).push(a); };
  for (const fam of Object.values(D.families)) {
    const ids = [...fam.partners, ...fam.children.map((c) => c.person)].filter((id) => D.people[id]);
    for (const id of ids.slice(1)) link(ids[0], id);
  }
  const groupOf = {};
  const groups = [];
  for (const id of Object.keys(D.people)) {
    if (id in groupOf) continue;
    const members = [];
    const stack = [id];
    groupOf[id] = groups.length;
    while (stack.length) {
      const x = stack.pop();
      members.push(x);
      for (const y of adj[x] || []) if (!(y in groupOf)) { groupOf[y] = groups.length; stack.push(y); }
    }
    groups.push(members);
  }
  const main = groupOf[D.config.root];
  const loose = groups.filter((_, i) => i !== main).map((members) => {
    members.sort((a, b) => sortKey(birthDate(a)).localeCompare(sortKey(birthDate(b))) || D.people[a].name.localeCompare(D.people[b].name));
    const years = members.flatMap((id) => D.people[id].facts.map((f) => yearOf(f.date)).filter(Boolean));
    return { members, start: members[0], from: years.length ? Math.min(...years) : null, to: years.length ? Math.max(...years) : null };
  }).sort((a, b) => b.members.length - a.members.length || (a.from ?? 9999) - (b.from ?? 9999));
  const looseOf = {};
  for (const g of loose) for (const id of g.members) looseOf[id] = g;
  return { loose, looseOf };
}

async function loadData() {
  D = await (await fetch('/api/data', { cache: 'no-store' })).json();
  buildIndex();
  const errors = D.problems.filter((p) => p.level === 'error').length;
  const warnings = D.problems.filter((p) => p.level === 'warning').length;
  const nOpen = openReviews(D).length;
  counts = {
    reviews: nOpen ? String(nOpen) : '',
    problems: errors || warnings ? `(${errors ? `${errors} fout` : ''}${errors && warnings ? ', ' : ''}${warnings ? `${warnings} waarsch.` : ''})` : '',
  };
  document.getElementById('work-count').textContent = nOpen + errors ? String(nOpen + errors) : '';
}
let counts = { reviews: '', problems: '' };

// ---------- pagina's ----------
function directLine() {
  const rows = [];
  let id = D.config.root;
  const seen = new Set();
  let gen = 1;
  while (id && D.people[id] && !seen.has(id)) {
    seen.add(id);
    const parents = (IX.parentsOf[id] || [])[0];
    rows.push({ gen, id, parents });
    if (!parents) break;
    const ps = parents.fam.partners.map((pid) => D.people[pid]).filter(Boolean);
    const next = ps.find((p) => p.sex === 'M' && p.line) || ps.find((p) => p.line) || ps.find((p) => p.sex === 'M') || ps[0];
    id = next?.id;
    gen += 1;
  }
  return rows;
}

function branchProgress() {
  const stats = {};
  const seen = new Set();
  const queue = [{ id: D.config.root, slot: 1, gen: 1, grade: null }];
  while (queue.length) {
    const { id, slot, gen, grade } = queue.shift();
    const p = D.people[id];
    if (!p || seen.has(id)) continue;
    seen.add(id);
    const b = p.branch || '';
    const st = (stats[b] = stats[b] || { branch: b, first: slot, ids: [], maxGen: 0, oldest: null, grades: {}, slots: 0, filled: 0, open: [] });
    st.ids.push(id);
    st.maxGen = Math.max(st.maxGen, gen);
    const by = yearOf(p.facts.find((f) => ['birth', 'baptism'].includes(f.type) && f.grade !== 'H' && yearOf(f.date))?.date);
    if (by && (!st.oldest || by < st.oldest)) st.oldest = by;
    if (grade) st.grades[grade] = (st.grades[grade] || 0) + 1;
    const par = [...(IX.parentsOf[id] || [])].sort((a, b) => 'AISFH'.indexOf(a.link.grade) - 'AISFH'.indexOf(b.link.grade))[0];
    const ps = par ? par.fam.partners.map((x) => D.people[x]).filter(Boolean) : [];
    const father = ps.find((x) => x.sex === 'M');
    const mother = ps.find((x) => x.sex !== 'M');
    st.slots += 2;
    st.filled += (father ? 1 : 0) + (mother ? 1 : 0);
    if (!father || !mother) st.open.push({ id, missing: !father && !mother ? '' : !father ? 'vader' : 'moeder', gen });
    if (father) queue.push({ id: father.id, slot: slot * 2, gen: gen + 1, grade: par.link.grade });
    if (mother) queue.push({ id: mother.id, slot: slot * 2 + 1, gen: gen + 1, grade: par.link.grade });
  }
  return Object.values(stats).sort((a, b) => a.first - b.first);
}

let showAllBranches = false;
const BRANCH_ROWS = 12;
function progressTable() {
  const all = branchProgress();
  const rows = showAllBranches ? all : all.slice(0, BRANCH_ROWS);
  const gradeBar = (g) => {
    const total = Object.values(g).reduce((n, x) => n + x, 0);
    if (!total) return '';
    return `<div class="gbar" title="${esc(Object.entries(g).map(([k, n]) => `${k}: ${n}`).join(', '))}">${Object.keys(D.grades)
      .filter((k) => g[k])
      .map((k) => `<span class="gb-${k}" style="flex:${g[k]}"></span>`).join('')}</div>`;
  };
  return `
    <table class="progress">
      <tr><th>Tak</th><th class="num">Voorouders</th><th class="num">Diepste gen.</th><th>Ouders bekend</th><th>Bewijs schakels</th><th>Open einden</th></tr>
      ${rows.map((r) => {
        const pct = Math.round((100 * r.filled) / r.slots);
        const open = [...r.open].sort((a, b) => a.gen - b.gen);
        return `<tr>
          <td><a href="#/personen" data-branch="${esc(r.branch)}">${esc(branchLabel(r.branch) || '(geen tak)')}</a></td>
          <td class="num">${r.ids.length}</td>
          <td class="num nowrap">${r.maxGen}${r.oldest ? ` <span class="muted small">(${r.oldest})</span>` : ''}</td>
          <td class="nowrap"><div class="pbar" title="${r.filled} van ${r.slots} ouders bekend"><span style="width:${pct}%"></span></div> <span class="small">${pct}%</span></td>
          <td>${gradeBar(r.grades)}</td>
          <td class="small">${open.slice(0, 4).map((o) => `${pLink(o.id)}${o.missing ? ` <span class="muted">(${o.missing} onbekend)</span>` : ''}`).join(', ')}${open.length > 4 ? ` <span class="muted">+${open.length - 4}</span>` : ''}</td>
        </tr>`;
      }).join('')}
    </table>
    ${all.length > BRANCH_ROWS ? `<p><button type="button" class="linkbtn" id="toggle-branches">${showAllBranches ? 'Minder takken tonen' : `Alle ${all.length} takken tonen`}</button></p>` : ''}
    <p class="small muted">Per tak de voorouders in de kwartierstaat van ${esc(D.people[D.config.root]?.name || '')}. "Ouders bekend" telt van elke voorouder in de tak of vader en moeder gevonden zijn; open einden staan per generatie, de dichtstbijzijnde eerst. De bewijsbalk geeft per voorouder de graad van de schakel naar het kind, van donker (${badge('A')}) naar licht en gestreept (${badge('H')}).</p>`;
}

function pageOverview() {
  const rows = directLine();
  const open = D.research.filter((r) => r.status !== 'done').sort((a, b) => a.priority - b.priority);
  const errors = D.problems.filter((p) => p.level === 'error').length;
  const nScans = Object.values(D.sources).reduce((n, s) => n + s.files.length, 0);
  return `
    <h1>${esc(D.config.title || 'Kwartiertje')}</h1>
    <div class="stats">
      <div class="card"><div class="big">${Object.keys(D.people).length}</div>personen</div>
      <div class="card"><div class="big">${Object.keys(D.sources).length}</div>bronnen</div>
      <div class="card"><div class="big">${nScans}</div>gekoppelde bestanden</div>
      <div class="card"><div class="big">${open.length}</div><a href="#/onderzoek">open onderzoekstaken</a></div>
      ${openReviews(D).length ? `<div class="card"><div class="big">${openReviews(D).length}</div><a href="#/controle">vragen om te controleren</a></div>` : ''}
      ${pageOn('beroepen') ? `<div class="card"><div class="big">${Object.values(D.people).filter((p) => p.facts.some((f) => f.type === 'occupation')).length}</div><a href="#/beroepen">personen met een beroep</a></div>` : ''}
      ${pageOn('religie') ? `<div class="card"><div class="big">${Object.keys(religionEvidence(D)).length}</div><a href="#/religie">personen met een kerk</a></div>` : ''}
      ${IX.loose.length ? `<div class="card"><div class="big">${IX.loose.length}</div><a href="#/personen">losse groepen (${IX.loose.reduce((n, g) => n + g.members.length, 0)} personen)</a></div>` : ''}
      <div class="card"><div class="big">${D.unsorted.length}</div><a href="#/problemen">bestanden niet gekoppeld</a></div>
      ${errors ? `<div class="card"><div class="big">${errors}</div><a href="#/problemen">fouten in data</a></div>` : ''}
    </div>
    <div class="legend">${Object.entries(D.grades).map(([g, t]) => `<span>${badge(g)} ${esc(t)}</span>`).join('')}</div>

    ${(() => { const strip = highlightStrip({ D, esc, lifespan, inline }); return strip ? `<h2>Uitgelicht</h2>${strip}` : ''; })()}

    <h2>Voortgang per tak</h2>
    ${progressTable()}

    <h2>Directe lijn en bewijs per schakel</h2>
    <table>
      <tr><th class="num">Gen.</th><th>Persoon</th><th>Ouders</th><th>Bewijs ouder–kind</th><th>Toelichting</th></tr>
      ${rows.map((r) => `
        <tr>
          <td class="num">${r.gen}</td>
          <td>${pLink(r.id)}</td>
          <td>${r.parents ? r.parents.fam.partners.map((x) => pLink(x)).join('<br>') : '<span class="muted">onbekend</span>'}</td>
          <td class="nowrap">${r.parents ? evidence(r.parents.link) : ''}</td>
          <td class="note">${r.parents?.link.note ? inline(r.parents.link.note) : ''}</td>
        </tr>`).join('')}
    </table>
    <p class="small muted">Volgt telkens het beste bewezen ouderpaar, via de vaderlijke lijn. Schakels met ${badge('H')} zijn onbewezen.</p>

    <h2>Hoogste prioriteit onderzoek</h2>
    ${researchTable(open.filter((r) => r.priority <= 2))}
    <p><a href="#/onderzoek">Alle taken en notities →</a></p>`;
}

function factsTable(p) {
  if (!p.facts.length) return '<p class="muted">Nog geen feiten vastgelegd.</p>';
  const facts = [...p.facts].sort((a, b) => sortKey(a.date).localeCompare(sortKey(b.date)) || byGrade(a, b));
  return `<table>
    <tr><th>Gegeven</th><th>Datum</th><th>Plaats / waarde</th><th>Bewijs</th><th>Toelichting</th></tr>
    ${facts.map((f) => `<tr>
      <td>${esc(FACT_NL[f.type] || f.type)}</td>
      <td class="nowrap">${esc(fmtDate(f.date))}</td>
      <td>${esc([f.value, f.address, f.place].filter(Boolean).join(', '))}</td>
      <td class="nowrap">${evidence(f)}</td>
      <td class="note">${inline(f.note)}</td>
    </tr>`).join('')}
  </table>`;
}

function eventsList(fam) {
  if (!fam.events.length) return '';
  return `<ul>${fam.events.map((e) => `<li>${esc(EVENT_NL[e.type] || e.type)} ${esc(fmtDate(e.date))}${e.place ? `, ${esc([e.address, e.place].filter(Boolean).join(', '))}` : ''} ${evidence(e)}${e.note ? `<div class="note">${inline(e.note)}</div>` : ''}</li>`).join('')}</ul>`;
}


const NEEDS_NL = { visit: 'studiezaal', request: 'opvragen', paid: 'betaald' };
const depthTag = (s) => (s.depth === 'register' ? '<span class="tag ok">register doorgelezen</span>' : '<span class="tag hint">alleen index</span>');

function searchedList(doc, own = false) {
  if (!doc.searched?.length) return '';
  const items = doc.searched.map((s) => `<li>${esc(SEARCH_NL[s.for] || s.for)} in ${esc(s.where).replace(/\bB\d+\b/g, (b) => sLink(b))}${s.denomination ? ` (${esc(DENOM[s.denomination]?.name || s.denomination)})` : ''}${s.years ? `, ${esc(s.years)}` : ''}${s.via ? ` <span class="muted">via ${esc(s.via)}</span>` : ''}: niets gevonden ${depthTag(s)} <span class="muted small">${esc(s.date)}</span>${s.note ? `<br><span class="small">${esc(s.note)}</span>` : ''}</li>`).join('');
  return own ? `<ul>${items}</ul>` : `<div class="fam-meta">Gezocht zonder resultaat:<ul>${items}</ul></div>`;
}

function childrenList(fam, skip) {
  const kids = [...fam.children].sort((a, b) => sortKey(birthDate(a.person)).localeCompare(sortKey(birthDate(b.person))));
  if (!kids.length) return '<p class="muted small">Geen kinderen vastgelegd.</p>';
  return `<ul>${kids.map((c) => `<li>${c.person === skip ? `<strong>${esc(D.people[c.person]?.name)}</strong> <span class="muted small">(deze persoon)</span>` : pLink(c.person)} ${evidence(c)}${c.note ? `<div class="note">${inline(c.note)}</div>` : ''}</li>`).join('')}</ul>`;
}

function birthDate(id) {
  const p = D.people[id];
  const f = p?.facts.filter((x) => ['birth', 'baptism'].includes(x.type) && x.grade !== 'H' && yearOf(x.date)).sort(byGrade)[0];
  return f?.date;
}

function dnaHtml(id) {
  const root = D.config.root;
  if (!root || id === root || !D.people[root]) return '';
  const dna = dnaLine(D, root, id);
  if (!dna) return '';
  return `<p class="person-dna" title="${esc(DNA_TITLE)}">Verwacht gedeeld DNA met ${esc(D.people[root].name.split(' ')[0])}: <strong>${esc(dna.text)}</strong> · <a href="#/verband/${root}/${id}">verband</a></p>`;
}

function voyagesHtml(id) {
  const list = Object.values(D.voyages || {}).filter((v) => v.people.includes(id)).sort((a, b) => sortKey(a.from).localeCompare(sortKey(b.from)));
  if (!list.length) return '';
  return `<h2>Reizen</h2><ul>${list.map((v) => `<li><a href="#/plaatsen/${v.id}">${esc(v.title)}</a> <span class="muted">${esc([fmtDate(v.from), fmtDate(v.to)].filter(Boolean).join(' – '))}${v.rank ? ` · ${esc(v.rank)}` : ''}</span> ${evidence(v)}</li>`).join('')}</ul>`;
}

function pagePerson(id) {
  const p = D.people[id];
  if (!p) return `<h1>Onbekende persoon</h1><p>${esc(id)}</p>`;
  const parents = IX.parentsOf[id] || [];
  const partner = IX.partnerIn[id] || [];
  const tags = [
    p.line === 'direct' ? '<span class="tag direct">directe lijn</span>' : '',
    p.line === 'hypothesis' ? '<span class="tag hypothesis">hypothese</span>' : '',
    IX.looseOf[id] ? `<a class="tag loose" href="#/personen" title="Via geen enkel gezin met ${esc(D.people[D.config.root]?.name || 'de hoofdpersoon')} verbonden">losse groep van ${IX.looseOf[id].members.length}</a>` : '',
    p.living ? '<span class="tag living">levend, niet in export</span>' : p._possiblyLiving ? '<span class="tag living">mogelijk levend, niet in export</span>' : '',
    p.branch ? `<a class="tag" href="#/personen" data-branch="${esc(p.branch)}">tak ${esc(branchLabel(p.branch))}</a>` : '',
  ].join(' ');
  const research = D.research.filter((r) => (r.people || []).includes(id));
  const cited = new Set();
  p.facts.forEach((f) => (f.sources || []).forEach((s) => cited.add(s)));
  [...parents.map((x) => x.link), ...partner.flatMap((f) => [f.union, ...f.events].filter(Boolean))].forEach((x) => (x.sources || []).forEach((s) => cited.add(s)));

  const portrait = p.portrait ? `<figure class="portrait"><a href="/scans/${encPath(p.portrait.file)}" target="_blank"><img src="/scans/${encPath(p.portrait.file)}" alt="Portret van ${esc(p.name)}" style="object-position:${esc(p.portrait.position || '50% 35%')}"></a>
      <figcaption>Foto: ${sLink(p.portrait.source)}</figcaption></figure>` : '';

  return `
    <div class="person-top"><div>
    <div class="person-head">
      <h1>${esc(p.name)}</h1><span class="years">${esc(lifespan(p))}</span> ${tags}
    </div>
    ${p.aka?.length ? `<p class="muted">Ook: ${p.aka.map(esc).join(', ')}</p>` : ''}
    ${dnaHtml(id)}
    <p class="small"><a href="#/kaart/${id}">Persoonskaart</a> · <a href="#/stamboom/${id}">Kwartierstaat</a> · <a href="#/nakomelingen/${id}">Nakomelingen</a> · <a href="#/verband/${D.config.root}/${id}">Verband</a> · <a href="#/plaatsen/${id}">Plaatsen</a> · <span class="muted">${esc(p._file)}</span></p>
    </div>${portrait}</div>

    ${p.bio ? `<h2>Levensloop</h2>${bioHtml(p)}` : ''}

    <h2>Gegevens</h2>
    ${factsTable(p)}
    ${voyagesHtml(id)}

    <div class="grid2">
      <div>
        <h2>Ouders</h2>
        ${parents.length ? parents.map(({ fam, link }) => `
          <div class="card">
            <h3>${fam.partners.map((x) => pLink(x)).join(' × ')}</h3>
            <div class="fam-meta">Kind van dit paar: ${evidence(link)}</div>
            ${link.note ? `<div class="note">${inline(link.note)}</div>` : ''}
            ${eventsList(fam)}
            <h3>Broers en zussen</h3>
            ${childrenList(fam, id)}
          </div>`).join('') : '<p class="muted">Onbekend.</p>'}
      </div>
      <div>
        <h2>Partners en kinderen</h2>
        ${partner.length ? partner.map((fam) => {
          const others = fam.partners.filter((x) => x !== id);
          return `<div class="card">
            <h3>${others.length ? others.map((x) => pLink(x)).join(', ') : '<span class="muted">Partner onbekend</span>'}</h3>
            ${fam.union ? `<div class="fam-meta">Paar: ${evidence(fam.union)}</div>` : ''}
            ${eventsList(fam)}
            ${fam.notes ? `<div class="note">${md(fam.notes)}</div>` : ''}
            ${searchedList(fam)}
            <h3>Kinderen</h3>
            ${childrenList(fam)}
          </div>`;
        }).join('') : '<p class="muted">Geen.</p>'}
      </div>
    </div>

    ${p.notes ? `<h2>Notities</h2>${md(p.notes)}` : ''}
    ${p.searched?.length ? `<h2>Gezocht zonder resultaat</h2>${searchedList(p, true)}` : ''}
    ${research.length ? `<h2>Onderzoek</h2>${researchTable(research)}` : ''}

    <h2>Bronnen</h2>
    ${cited.size ? `<ul>${[...cited].sort().map((s) => `<li>${sLink(s)} ${badge(D.sources[s]?.read)} ${esc(D.sources[s]?.title || '')} ${checkedMark(D.sources[s], esc)}</li>`).join('')}</ul>` : '<p class="muted">Geen.</p>'}`;
}

// ---------- kwartierstaat ----------
let treeGens = 5;
function pageTree(id) {
  id = id || D.config.root;
  const p = D.people[id];
  if (!p) return `<h1>Onbekende persoon</h1>`;
  const G = treeGens;
  const W = 200, BH = 42, GAP = 56, ROW = 50;
  const height = Math.pow(2, G - 1) * ROW;
  const nodes = [];
  const edges = [];

  const place = (pid, g, i, link) => {
    const person = D.people[pid];
    if (!person || g >= G) return null;
    const x = 10 + g * (W + GAP);
    const y = ((i + 0.5) * height) / Math.pow(2, g) - BH / 2 + 10;
    nodes.push({ person, x, y, root: g === 0 });
    const parents = (IX.parentsOf[pid] || [])[0];
    if (parents) {
      const ps = parents.fam.partners.map((x) => D.people[x]).filter(Boolean);
      let father = ps.find((x) => x.sex === 'M');
      let mother = ps.find((x) => x !== father);
      if (!father && mother?.sex !== 'F') { father = mother; mother = undefined; }
      for (const [par, slot] of [[father, 2 * i], [mother, 2 * i + 1]]) {
        if (!par) continue;
        const pos = place(par.id, g + 1, slot, parents.link);
        if (pos) edges.push({ from: { x: x + W, y: y + BH / 2 }, to: { x: pos.x, y: pos.y + BH / 2 }, grade: parents.link.grade });
      }
    }
    return { x, y };
  };
  place(id, 0, 0);

  const svgW = 20 + G * (W + GAP);
  const svgH = height + 20;
  const trunc = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
  const svg = `<svg width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}" xmlns="http://www.w3.org/2000/svg">
    ${edges.map((e) => {
      const mx = (e.from.x + e.to.x) / 2;
      return `<path class="edge ${e.grade}" d="M${e.from.x},${e.from.y} H${mx} V${e.to.y} H${e.to.x}"><title>${esc(D.grades[e.grade] || '')}</title></path>
        <text class="grade" x="${e.to.x - 12}" y="${e.to.y - 4}">${e.grade}</text>`;
    }).join('')}
    ${nodes.map((n) => `<a href="#/persoon/${n.person.id}" class="node ${n.person.line || ''} ${n.root ? 'root' : ''}">
      <title>${esc(n.person.name)}</title>
      <rect x="${n.x}" y="${n.y}" width="${W}" height="${BH}" rx="4"/>
      <text x="${n.x + 8}" y="${n.y + 17}">${esc(trunc(n.person.name, 28))}</text>
      <text class="sub" x="${n.x + 8}" y="${n.y + 33}">${esc(lifespan(n.person))}</text>
    </a>`).join('')}
  </svg>`;

  return `
    <h1>Kwartierstaat van ${pLink(id, { years: false })}</h1>
    <div class="tree-controls">
      <label>Generaties <select id="gens">${[3, 4, 5, 6, 7, 8].map((n) => `<option ${n === G ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <a href="#/nakomelingen/${id}">Nakomelingen</a>
      <span class="muted small">Klik op een persoon om die te openen. Lijnen: dik = ${badge('A')}, grijs = ${badge('I')}, gestreept = ${badge('S')}, streep-punt = ${badge('F')}, gestippeld = ${badge('H')}.</span>
    </div>
    <div class="tree-wrap">${svg}</div>
    <h3>Kwartierstaat vanaf</h3>
    <p>${Object.values(D.people).filter((x) => x.line === 'direct' || x.line === 'hypothesis').map((x) => `<a href="#/stamboom/${x.id}">${esc(x.name)}</a>`).join(' · ')}</p>`;
}

function pageDescendants(id) {
  const p = D.people[id];
  if (!p) return `<h1>Onbekende persoon</h1>`;
  const walk = (pid, depth) => {
    if (depth > 14) return '';
    const fams = IX.partnerIn[pid] || [];
    if (!fams.length) return '';
    return fams.map((fam) => {
      const others = fam.partners.filter((x) => x !== pid);
      const marriage = fam.events.find((e) => e.type === 'marriage');
      const kids = [...fam.children].sort((a, b) => sortKey(birthDate(a.person)).localeCompare(sortKey(birthDate(b.person))));
      return `<li><span class="muted">× ${others.length ? others.map((x) => pLink(x)).join(', ') : 'onbekend'}${marriage?.date ? `, ${esc(fmtDate(marriage.date))}` : ''}</span>
        ${kids.length ? `<ul class="desc">${kids.map((c) => `<li>${pLink(c.person)} ${badge(c.grade)}<ul class="desc">${walk(c.person, depth + 1)}</ul></li>`).join('')}</ul>` : ''}</li>`;
    }).join('');
  };
  return `<h1>Nakomelingen van ${pLink(id)}</h1>
    <p class="small"><a href="#/nakomelingen/${id}">Als boom</a> · <a href="#/stamboom/${id}">Kwartierstaat</a></p>
    <ul class="desc root"><li>${pLink(id)}<ul class="desc">${walk(id, 0)}</ul></li></ul>`;
}

// ---------- lijsten ----------
let personFilter = '';
let branchFilter = '';
const branchLabel = (b) => D.config.branches?.[b] || b || '';
function looseTable() {
  if (!IX.loose.length) return '';
  const rootName = D.people[D.config.root]?.name || 'de hoofdpersoon';
  return `<h2>Losse groepen</h2>
    <p class="muted small">Deze personen zijn via geen enkel gezin met ${esc(rootName)} verbonden, dus ze staan niet in de stamboom, Verband of de kaarten vanaf de hoofdpersoon.</p>
    <table class="loose">
      <tr><th>Groep</th><th class="num">Personen</th><th>Jaren</th><th></th></tr>
      ${IX.loose.map((g) => `<tr><td>${g.members.slice(0, 4).map((id) => pLink(id, { years: false })).join(', ')}${g.members.length > 4 ? ` <span class="muted">en ${g.members.length - 4} meer</span>` : ''}</td>
        <td class="num">${g.members.length}</td>
        <td class="nowrap">${g.from ? (g.from === g.to ? g.from : `${g.from}–${g.to}`) : '<span class="muted">—</span>'}</td>
        <td class="nowrap"><a href="#/kaart/${g.start}">Persoonskaart</a></td></tr>`).join('')}
    </table>
    <h2>Alle personen</h2>`;
}

function pagePeople() {
  const q = personFilter.toLowerCase();
  const list = Object.values(D.people)
    .filter((p) => !q || [p.name, ...(p.aka || []), p.id].join(' ').toLowerCase().includes(q))
    .filter((p) => !branchFilter || p.branch === branchFilter)
    .sort((a, b) => sortKey(birthDate(a.id)).localeCompare(sortKey(birthDate(b.id))) || a.name.localeCompare(b.name));
  return `<h1>Personen</h1>
    <div class="filters"><input type="search" id="pfilter" placeholder="Filter op naam…" value="${esc(personFilter)}">
      <select id="pbranch"><option value="">Alle takken</option>${Object.entries(D.config.branches || {}).map(([k, label]) => `<option value="${esc(k)}" ${branchFilter === k ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select>
      <span class="muted">${list.length} van ${Object.keys(D.people).length}</span></div>
    ${!q && !branchFilter ? looseTable() : ''}
    <table>
      <tr><th>Naam</th><th>Jaren</th><th>Tak</th><th>Ouders</th><th class="num">Feiten</th></tr>
      ${list.map((p) => {
        const par = (IX.parentsOf[p.id] || [])[0];
        return `<tr><td>${pLink(p.id, { years: false })}${p.line === 'hypothesis' ? ' <span class="tag hypothesis">hypothese</span>' : ''}${p._possiblyLiving ? ` <span class="tag living">${p.living ? 'levend' : 'mogelijk levend'}</span>` : ''}</td>
          <td class="nowrap">${esc(lifespan(p))}</td>
          <td class="nowrap">${esc(branchLabel(p.branch))}</td>
          <td>${par ? `${par.fam.partners.map((x) => esc(D.people[x]?.name)).join(' × ')} ${badge(par.link.grade)}` : '<span class="muted">—</span>'}</td>
          <td class="num">${p.facts.length}</td></tr>`;
      }).join('')}
    </table>`;
}

let srcFilter = { q: '', read: '', kind: '', sort: 'id' };
function pageSources() {
  const q = srcFilter.q.toLowerCase();
  const list = Object.values(D.sources)
    .filter((s) => (!q || [s.id, s.title, s.place, s.summary, s.reference].join(' ').toLowerCase().includes(q)) && (!srcFilter.read || (srcFilter.read === 'chk' ? s._checked?.length : srcFilter.read === 'vraag' ? (s._reviews || []).some((id) => D.reviews[id].status !== 'closed') : s.read === srcFilter.read)) && (!srcFilter.kind || s.kind === srcFilter.kind))
    .sort((a, b) => (srcFilter.sort === 'date' ? sortKey(a.date).localeCompare(sortKey(b.date)) : Number(a.id.slice(1)) - Number(b.id.slice(1))));
  const kinds = [...new Set(Object.values(D.sources).map((s) => s.kind).filter(Boolean))].sort();
  return `<h1>Bronnen</h1>
    <div class="filters">
      <input type="search" id="sfilter" placeholder="Filter op titel, plaats, signatuur…" value="${esc(srcFilter.q)}">
      <select id="sread"><option value="">Alle leesniveaus</option>${['A', 'I', 'S', 'F'].map((g) => `<option value="${g}" ${srcFilter.read === g ? 'selected' : ''}>${g}: ${esc(D.grades[g])}</option>`).join('')}<option value="chk" ${srcFilter.read === 'chk' ? 'selected' : ''}>✓ Door een mens gecontroleerd</option><option value="vraag" ${srcFilter.read === 'vraag' ? 'selected' : ''}>Met open controlevraag</option></select>
      <select id="skind"><option value="">Alle soorten</option>${kinds.map((k) => `<option value="${k}" ${srcFilter.kind === k ? 'selected' : ''}>${esc(KIND_NL[k] || k)}</option>`).join('')}</select>
      <select id="ssort"><option value="id" ${srcFilter.sort === 'id' ? 'selected' : ''}>Op nummer</option><option value="date" ${srcFilter.sort === 'date' ? 'selected' : ''}>Op datum</option></select>
      <span class="muted">${list.length} van ${Object.keys(D.sources).length}</span>
    </div>
    <table>
      <tr><th>ID</th><th>Datum</th><th>Plaats</th><th>Titel</th><th>Gelezen</th><th class="num">Onderbouwt</th><th class="num">Bestanden</th></tr>
      ${list.map((s) => `<tr>
        <td>${sLink(s.id)}</td><td class="nowrap">${esc(fmtDate(s.date))}</td><td>${esc(s.place || '')}</td>
        <td><a href="#/bron/${s.id}">${esc(s.title)}</a>${s.status ? `<div class="muted small">${esc(s.status)}</div>` : ''}</td>
        <td class="nowrap">${badge(s.read)}${s._checked?.length ? ' <span class="chk" title="Door een mens gecontroleerd">✓</span>' : ''}${(s._reviews || []).some((id) => D.reviews[id].status === 'open') ? ' <span class="muted small" title="Open controlevraag">?</span>' : ''}</td><td class="num">${(IX.cites[s.id] || []).length || '<span class="muted">0</span>'}</td><td class="num">${s.files.length || ''}</td>
      </tr>`).join('')}
    </table>`;
}

function filesGallery(files, base = '/scans/') {
  return `<div class="files">${files.map((f) => {
    const url = base + encPath(f);
    const name = f.split('/').pop();
    if (/\.pdf$/i.test(f)) return `<figure><figcaption><a href="${url}" target="_blank">${esc(name)}</a> (opent in nieuw tabblad)</figcaption><iframe src="${url}" loading="lazy"></iframe></figure>`;
    if (/\.(jpe?g|png|webp|gif)$/i.test(f)) return `<figure><figcaption><a href="${url}" target="_blank">${esc(name)}</a> · klik op de afbeelding om in te zoomen</figcaption><div class="imgwrap"><img src="${url}" loading="lazy" alt="${esc(name)}"></div></figure>`;
    return `<figure><figcaption><a href="${url}" target="_blank">${esc(name)}</a></figcaption></figure>`;
  }).join('')}</div>`;
}

function pageSource(id) {
  const s = D.sources[id];
  if (!s) return `<h1>Onbekende bron</h1><p>${esc(id)}</p>`;
  const cites = (IX.cites[id] || []).slice().sort((a, b) => a.label.localeCompare(b.label));
  const meta = [
    ['Soort', KIND_NL[s.kind] || s.kind], ['Datum', fmtDate(s.date)], ['Plaats', s.place], ['Archief', s.archive],
    ['Signatuur', s.reference], ['Status', s.status],
  ].filter(([, v]) => v);
  return `
    <h1>${id} · ${esc(s.title)}</h1>
    <p>${badge(s.read)} ${esc(D.grades[s.read] || '')} ${checkedMark(s, esc)} <span class="muted small">· ${esc(s._file)}</span></p>
    <dl class="meta">
      ${meta.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}
      ${s.url ? `<dt>Link</dt><dd><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.url)}</a></dd>` : ''}
      ${s.register ? `<dt>Register</dt><dd><code>${esc(s.register)}</code></dd>` : ''}
    </dl>
    ${s.summary ? `<p><strong>${esc(s.summary)}</strong></p>` : ''}
    ${md(s.notes)}

    <h2>Onderbouwt</h2>
    ${cites.length ? `<table><tr><th>Wie</th><th>Wat</th><th>Grade</th></tr>
      ${cites.map((c) => `<tr><td><a href="${c.href}">${esc(c.label)}</a></td><td>${esc(c.what)}</td><td>${badge(c.grade)}</td></tr>`).join('')}</table>`
      : '<p class="muted">Deze bron onderbouwt nog geen feit of relatie.</p>'}

    ${reviewsTable(s)}

    <h2>Bestanden (${s.files.length})</h2>
    ${s.files.length ? filesGallery(s.files) : '<p class="muted">Geen scan gekoppeld.</p>'}`;
}

function reviewsTable(s) {
  const list = (s._reviews || []).map((id) => D.reviews[id]).filter(Boolean);
  if (!list.length) return '';
  const status = { open: 'open', answered: 'beantwoord', closed: 'afgerond' };
  return `<h2>Controle</h2><table><tr><th>Vraag</th><th>Status</th><th>Antwoord</th></tr>
    ${list.map((r) => `<tr><td><a href="#/controle/${r.id}">${r.id}</a> ${esc(r.question)}</td><td class="nowrap">${status[r.status] || esc(r.status)}</td>
      <td>${r.answer ? `${esc(r.answer.by)}: ${esc(r.answer.text || { yes: 'klopt', no: 'anders', unsure: 'weet niet', done: 'uitsnede', answer: '' }[r.answer.verdict])}` : '<span class="muted">—</span>'}${r.resolution ? `<div class="muted small">${inline(r.resolution)}</div>` : ''}</td></tr>`).join('')}</table>`;
}

function researchTable(list) {
  if (!list.length) return '<p class="muted">Geen.</p>';
  const LONG = 420;
  const text = (r) => {
    const link = `${r.url ? ` <a href="${esc(r.url)}" target="_blank" rel="noopener">link</a>` : ''}${r.result ? `<div class="note"><strong>Resultaat:</strong> ${inline(r.result)}</div>` : ''}`;
    if (r.text.length <= LONG) return `${inline(r.text)}${link}`;
    const cut = r.text.slice(0, LONG).replace(/\s+\S*$/, '');
    return `<details class="longtask"><summary>${inline(cut)} … <span class="more">meer</span></summary>${md(r.text)}</details>${link}`;
  };
  return `<table class="tasks"><tr><th>ID</th><th class="num">Prio</th><th>Taak</th><th>Personen</th><th>Bronnen</th></tr>
    ${list.map((r) => `<tr>
      <td class="nowrap muted small">${esc(r.id || '')}</td>
      <td class="num">${esc(r.priority)}</td>
      <td>${r.needs ? `<span class="tag hint">${esc(NEEDS_NL[r.needs] || r.needs)}</span> ` : ''}${text(r)}</td>
      <td>${(r.people || []).map((x) => pLink(x, { years: false })).join('<br>')}</td>
      <td>${srcs(r.sources)}</td>
    </tr>`).join('')}</table>`;
}

function pageResearch() {
  const byPrio = (a, b) => a.priority - b.priority || String(a.id).localeCompare(String(b.id), 'en', { numeric: true });
  const open = D.research.filter((r) => r.status !== 'done').sort(byPrio);
  const done = D.research.filter((r) => r.status === 'done').sort(byPrio);
  return `<h1>Onderzoek</h1>
    <h2>Taken <span class="muted">(${open.length} open)</span></h2>
    <p class="small muted">Bewerk in <code>data/research/todo.yaml</code>.</p>
    ${researchTable(open)}
    ${done.length ? `<details class="done-tasks"><summary>${done.length} afgeronde taken</summary>${researchTable(done)}</details>` : ''}
    <h2>Notities</h2>
    <ul class="notes-list">${Object.values(D.notes).map((n) => `<li><a href="#/notitie/${n.id}">${esc(n.title)}</a></li>`).join('')}</ul>`;
}

function pageNote(id) {
  const n = D.notes[id];
  if (!n) return `<h1>Onbekende notitie</h1>`;
  return `<p class="small"><a href="#/onderzoek">← Onderzoek</a> · <span class="muted">data/notes/${esc(id)}.md</span></p>${md(n.text)}`;
}

function pageProblems() {
  const order = { error: 0, warning: 1, info: 2 };
  const probs = [...D.problems].sort((a, b) => order[a.level] - order[b.level] || a.where.localeCompare(b.where));
  const label = { error: 'Fout', warning: 'Waarschuwing', info: 'Melding' };
  return `<h1>Problemen</h1>
    <p class="muted">Wordt bij iedere wijziging in <code>data/</code> opnieuw gecontroleerd. Ook op de commandoregel: <code>npm run check</code>.</p>
    ${probs.length ? `<table><tr><th>Niveau</th><th>Bestand</th><th>Melding</th></tr>
      ${probs.map((p) => {
        const m = p.where.match(/data\/sources\/(B\d+)\.yaml/) || [];
        const pm = p.where.match(/data\/people\/([a-z0-9-]+)\.yaml/) || [];
        const vm = p.where.match(/data\/reviews\/(V\d+)\.yaml/) || [];
        const link = m[1] ? `#/bron/${m[1]}` : pm[1] ? `#/persoon/${pm[1]}` : vm[1] ? `#/controle/${vm[1]}` : null;
        return `<tr class="level-${p.level}"><td>${label[p.level]}</td><td>${link ? `<a href="${link}">${esc(p.where)}</a>` : esc(p.where)}</td><td>${esc(p.message)}</td></tr>`;
      }).join('')}</table>` : '<p>Geen problemen.</p>'}

    <h2>Bestanden zonder bron (${D.unsorted.length})</h2>
    <p class="muted small">Koppel een bestand door het naar <code>scans/Bxx/</code> te verplaatsen en op te nemen in <code>files:</code> van die bron. Hints staan in <code>data/unsorted.yaml</code>.</p>
    <table><tr><th>Voorbeeld</th><th>Bestand</th><th>Hint</th></tr>
      ${D.unsorted.map((u) => {
        const url = '/scans/' + encPath(u.file);
        const thumb = /\.(jpe?g|png|webp)$/i.test(u.file) ? `<a href="${url}" target="_blank"><img class="thumb" src="${url}" loading="lazy" alt=""></a>` : `<a href="${url}" target="_blank">PDF openen</a>`;
        return `<tr><td>${thumb}</td><td class="small">${esc(u.file)}</td><td>${u.hint ? inline(u.hint) : '<span class="muted">Nog onbekend</span>'}</td></tr>`;
      }).join('')}
    </table>`;
}

// ---------- router ----------
const GROUPS = {
  overzicht: [['', 'Overzicht'], ['beroepen', 'Beroepen'], ['religie', 'Religie'], ['namen', 'Namen']],
  personen: [['personen', 'Lijst'], ['uitgelicht', 'Uitgelicht'], ['kaart', 'Persoonskaart'], ['stamboom', 'Stamboom'], ['nakomelingen', 'Nakomelingen'], ['families', 'Families'], ['verband', 'Verband']],
  plaatsen: [['plaatsen', 'Kaart'], ['samen', 'Samen']],
  bronnen: [],
  werk: [['onderzoek', 'Onderzoek'], ['controle', 'Controle', 'reviews'], ['problemen', 'Problemen', 'problems']],
};
const SUB_OF = { persoon: 'personen', nakomelingenlijst: 'nakomelingen', bron: 'bronnen', notitie: 'onderzoek' };
const GROUP_OF = { bronnen: 'bronnen' };
for (const [g, pages] of Object.entries(GROUPS)) for (const [p] of pages) GROUP_OF[p] = g;
for (const [p, sub] of Object.entries(SUB_OF)) GROUP_OF[p] = GROUP_OF[sub];
const subnavEl = document.getElementById('subnav');
const PERSON_PAGES = new Set(['persoon', 'kaart', 'stamboom', 'nakomelingen', 'nakomelingenlijst']);
const withPerson = (p, id) => (!id ? p : p === 'personen' ? p : p === 'verband' ? `verband/${D.config.root}/${id}` : `${p}/${id}`);
const FEATURE_OF = { beroepen: 'occupations', religie: 'religion' };
const pageOn = (p) => !FEATURE_OF[p] || featuresOf(D.config).has(FEATURE_OF[p]);
function renderSubnav(group, current, person) {
  const pages = (GROUPS[group] || []).filter(([p]) => pageOn(p));
  subnavEl.hidden = pages.length < 2;
  document.body.classList.toggle('has-sub', pages.length >= 2);
  subnavEl.innerHTML = pages.map(([p, label, count]) => {
    const c = count === 'reviews' ? `<span class="count">${counts.reviews}</span>` : count === 'problems' ? `<span class="muted-count">${counts.problems}</span>` : '';
    return `<a href="#/${withPerson(p, person)}" class="${p === current ? 'active' : ''}">${label}${c}</a>`;
  }).join('');
}
let focusView = null;
let descView = null;

// view state (scroll, pan, zoom, open panel) lives after a ? in the hash, so a reload lands where you were
const hashPath = () => location.hash.split('?')[0];
const viewState = () => Object.fromEntries(new URLSearchParams(location.hash.split('?')[1] || ''));
let viewPatch = null;
let viewTimer = null;
function flushView() {
  clearTimeout(viewTimer);
  if (!viewPatch) return;
  const { path, patch } = viewPatch;
  viewPatch = null;
  if (hashPath() !== path) return;
  const next = { ...viewState(), ...patch };
  const q = new URLSearchParams(Object.entries(next).filter(([, v]) => v !== '' && v != null && v !== false)).toString();
  window.history.replaceState(window.history.state, '', `${path || '#/'}${q ? `?${q}` : ''}`);
}
function saveView(patch) {
  const path = hashPath();
  viewPatch = viewPatch && viewPatch.path === path ? { path, patch: { ...viewPatch.patch, ...patch } } : { path, patch };
  clearTimeout(viewTimer);
  viewTimer = setTimeout(flushView, 250);
}

function route() {
  flushView();
  const [, page = '', arg = '', arg2 = ''] = decodeURIComponent(hashPath()).split('/');
  const group = GROUP_OF[page];
  document.querySelectorAll('.top nav a').forEach((a) => a.classList.toggle('active', a.dataset.nav === group));
  const person = PERSON_PAGES.has(page) && D.people[arg] ? arg : page === 'verband' && D.people[arg2] ? arg2 : '';
  renderSubnav(group, SUB_OF[page] ?? page, person);
  app.classList.toggle('wide', page === 'stamboom' || page === 'verband' || page === 'samen' || page === 'families');
  const full = page === 'kaart' || page === 'plaatsen' || page === 'nakomelingen';
  app.classList.toggle('full', full);
  document.body.classList.toggle('on-board', full);
  const ctx = { D, IX, esc, badge, lifespan, fmtDate, FACT_NL, EVENT_NL, sLink, inline, md, bioHtml, view: viewState(), saveView };
  if (page === 'kaart') {
    const p = D.people[arg];
    document.title = `${p ? `${p.name} · ` : ''}Kaart · ${site()}`;
    if (focusView && document.body.contains(focusView.el)) focusView.go(arg);
    else focusView = mountFocus(app, ctx, arg);
    return;
  }
  focusView = null;
  if (page === 'nakomelingen') {
    const p = D.people[arg];
    document.title = `${p ? `Nakomelingen van ${p.name} · ` : 'Nakomelingen · '}${site()}`;
    if (descView && document.body.contains(descView.el)) descView.go(arg);
    else descView = mountDescendants(app, ctx, arg);
    return;
  }
  descView = null;
  if (page === 'plaatsen') {
    document.title = `Plaatsen · ${site()}`;
    mountMap(app, ctx, arg);
    return;
  }
  if (page === 'controle') {
    mountReview(app, { ...ctx, pLink }, arg);
    const h = app.querySelector('h1')?.textContent;
    document.title = `${arg ? `${arg} · ` : ''}${h && !arg ? h : 'Controle'} · ${site()}`;
    return;
  }
  if (FEATURE_OF[page] && !pageOn(page)) {
    app.innerHTML = `<h1>Niet ingeschakeld</h1><p>Deze stamboom houdt ${page === 'beroepen' ? 'beroepen' : 'kerkgenootschappen'} niet gestructureerd bij. Zet <code>${FEATURE_OF[page]}</code> in <code>features</code> in data/config.yaml om dat aan te zetten.</p>`;
    document.title = site();
    return;
  }
  if (page === 'namen') {
    document.title = `Namen · ${site()}`;
    mountNamen(app, { ...ctx, pLink });
    return;
  }
  if (page === 'uitgelicht') {
    document.title = `Uitgelicht · ${site()}`;
    mountUitgelicht(app, { ...ctx, pLink });
    return;
  }
  if (page === 'religie') {
    document.title = `Religie · ${site()}`;
    mountReligie(app, { ...ctx, pLink });
    return;
  }
  if (page === 'beroepen') {
    document.title = `Beroepen · ${site()}`;
    mountBeroepen(app, { ...ctx, pLink });
    return;
  }
  if (page === 'samen') {
    document.title = `Samen · ${site()}`;
    mountSamen(app, ctx);
    return;
  }
  if (page === 'families') {
    document.title = `Families · ${site()}`;
    mountFamilies(app, ctx);
    return;
  }
  if (page === 'verband') {
    document.title = `Verband · ${site()}`;
    mountLink(app, ctx, arg, arg2);
    return;
  }
  const pages = {
    '': pageOverview, personen: pagePeople, persoon: () => pagePerson(arg), stamboom: () => pageTree(arg), nakomelingenlijst: () => pageDescendants(arg),
    bronnen: pageSources, bron: () => pageSource(arg), onderzoek: pageResearch, notitie: () => pageNote(arg), problemen: pageProblems,
  };
  app.innerHTML = (pages[page] || (() => '<h1>Niet gevonden</h1>'))();
  const title = app.querySelector('h1')?.textContent;
  document.title = title && title !== site() ? `${title} · ${site()}` : site();
  bind();
}

function bind() {
  const on = (sel, ev, fn) => app.querySelector(sel)?.addEventListener(ev, fn);
  const keepFocus = (sel) => { const el = app.querySelector(sel); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } };
  on('#pfilter', 'input', (e) => { personFilter = e.target.value; route(); keepFocus('#pfilter'); });
  app.querySelectorAll('a[data-branch]').forEach((a) => a.addEventListener('click', () => { branchFilter = a.dataset.branch; personFilter = ''; }));
  on('#pbranch', 'change', (e) => { branchFilter = e.target.value; route(); });
  on('#sfilter', 'input', (e) => { srcFilter.q = e.target.value; route(); keepFocus('#sfilter'); });
  on('#sread', 'change', (e) => { srcFilter.read = e.target.value; route(); });
  on('#skind', 'change', (e) => { srcFilter.kind = e.target.value; route(); });
  on('#ssort', 'change', (e) => { srcFilter.sort = e.target.value; route(); });
  on('#gens', 'change', (e) => { treeGens = Number(e.target.value); route(); });
  on('#toggle-branches', 'click', () => { showAllBranches = !showAllBranches; const y = window.scrollY; route(); window.scrollTo(0, y); });
  app.querySelectorAll('.files img').forEach((img) => img.addEventListener('click', () => img.classList.toggle('zoom')));
}

// ---------- zoeken ----------
const searchEl = document.getElementById('search');
const resultsEl = document.getElementById('search-results');
let hits = [];
let sel = 0;
function renderHits() {
  resultsEl.hidden = !hits.length;
  resultsEl.innerHTML = hits.map((h, i) => `<a href="${h.href}" class="${i === sel ? 'sel' : ''}">${h.html}</a>`).join('');
}
searchEl.addEventListener('input', () => {
  const q = searchEl.value.trim().toLowerCase();
  sel = 0;
  if (q.length < 2 || !D) { hits = []; return renderHits(); }
  const people = Object.values(D.people)
    .filter((p) => [p.name, ...(p.aka || [])].join(' ').toLowerCase().includes(q))
    .slice(0, 12)
    .map((p) => ({ href: `#/persoon/${p.id}`, html: `${esc(p.name)} <span class="muted small">${esc(lifespan(p))}</span>` }));
  const sources = Object.values(D.sources)
    .filter((s) => `${s.id} ${s.title}`.toLowerCase().includes(q))
    .slice(0, 8)
    .map((s) => ({ href: `#/bron/${s.id}`, html: `<strong>${s.id}</strong> ${esc(s.title)}` }));
  hits = [...people, ...sources];
  renderHits();
});
searchEl.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, hits.length - 1); renderHits(); e.preventDefault(); }
  if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); renderHits(); e.preventDefault(); }
  if (e.key === 'Enter' && hits[sel]) { location.hash = hits[sel].href; searchEl.value = ''; hits = []; renderHits(); }
  if (e.key === 'Escape') { searchEl.value = ''; hits = []; renderHits(); }
});
resultsEl.addEventListener('click', () => { searchEl.value = ''; hits = []; renderHits(); });
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && document.activeElement.tagName !== 'INPUT') { e.preventDefault(); searchEl.focus(); }
});

// ---------- start ----------
window.history.scrollRestoration = 'manual';
window.addEventListener('hashchange', () => { route(); window.scrollTo(0, Number(viewState().y) || 0); });
window.addEventListener('scroll', () => {
  if (!document.body.classList.contains('on-board')) saveView({ y: Math.round(window.scrollY) || '' });
}, { passive: true });
await loadData();
route();
window.scrollTo(0, Number(viewState().y) || 0);

// what a page rebuild would lose that the URL does not carry: typing focus, inner scroll, open details, zoomed scans
function keepPageState() {
  const a = document.activeElement;
  const typing = a?.id && app.contains(a) ? { id: a.id, s: a.selectionStart, e: a.selectionEnd } : null;
  const SCROLLERS = '.tree-wrap, .heat-wrap, .imgwrap';
  const scrolls = [...app.querySelectorAll(SCROLLERS)].map((el) => [el.scrollLeft, el.scrollTop]);
  const zoomed = [...app.querySelectorAll('.files img')].map((img) => img.classList.contains('zoom'));
  const summary = (d) => d.querySelector('summary')?.textContent.trim();
  const open = new Map([...app.querySelectorAll('details')].map((d) => [summary(d), d.open]));
  const y = window.scrollY;
  return () => {
    app.querySelectorAll('details').forEach((d) => { if (open.has(summary(d))) d.open = open.get(summary(d)); });
    app.querySelectorAll('.files img').forEach((img, i) => img.classList.toggle('zoom', !!zoomed[i]));
    app.querySelectorAll(SCROLLERS).forEach((el, i) => { if (scrolls[i]) [el.scrollLeft, el.scrollTop] = scrolls[i]; });
    window.scrollTo(0, y);
    const el = typing && document.getElementById(typing.id);
    if (el) { el.focus({ preventScroll: true }); try { el.setSelectionRange(typing.s, typing.e); } catch {} }
  };
}

new EventSource('/api/events').addEventListener('message', async () => {
  await loadData();
  flushView();
  const restore = keepPageState();
  focusView = null;
  descView = null;
  route();
  restore();
});
