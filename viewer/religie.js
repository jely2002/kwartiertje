import { DENOMS, DENOM, GROUP_NL, UNKNOWN, CIVIL_START, SEARCH_NL, religionEvidence, mainDenom, mixedMarriages, unknownReligion } from '/viewer/denominations.js';

const SVG = 'http://www.w3.org/2000/svg';
const swatch = (d) => `<i class="swatch-sq" style="background:${DENOM[d].color}"></i> ${DENOM[d].name}`;

export function mountReligie(root, ctx) {
  const { D, esc, sLink, pLink } = ctx;
  const ev = religionEvidence(D);
  const mixed = mixedMarriages(D, ev);
  const books = Object.values(D.sources).filter((s) => s.kind === 'kerkregister');
  const untagged = books.filter((s) => !s.denomination);
  const used = DENOMS.filter((d) => Object.values(ev).some((list) => list.some((e) => e.denom === d.id)));
  const crossing = mixed.filter((m) => m.crossing).length;
  const unknown = unknownReligion(D, ev);
  const untaggedPeople = unknown.filter((u) => u.kind === 'untagged');
  const notFound = unknown.filter((u) => u.kind === 'none');
  const early = notFound.filter((u) => u.early).sort((a, b) => a.early.year - b.early.year);
  const inRegister = (u) => u.searched.some((s) => s.depth === 'register');
  const signal = early.filter(inRegister);
  const indexOnly = early.filter((u) => u.searched.length && !inRegister(u));
  const unsearched = early.filter((u) => !u.searched.length);
  const searchLine = (s) => `${esc(SEARCH_NL[s.for] || s.for)} in ${esc(s.where).replace(/\bB\d+\b/g, (b) => sLink(b))}${s.denomination ? ` (${esc(DENOM[s.denomination]?.name || s.denomination)})` : ''}${s.years ? `, ${esc(s.years)}` : ''}${s.via ? ` <span class="muted">via ${esc(s.via)}</span>` : ''}${s.depth === 'register' ? '' : ' <span class="tag hint">alleen index</span>'}`;
  const KIND_NL = { 'burgerlijke-stand': 'burgerlijke stand', bevolkingsregister: 'bevolkingsregister', notarieel: 'notarieel', index: 'index', secundair: 'secundair', familie: 'familie', militie: 'militie', overig: 'overig', 'memorie-van-successie': 'successie' };
  const kindsOf = (id) => { const p = D.people[id]; return [...new Set(p.facts.flatMap((f) => f.sources || []).map((s) => D.sources[s]?.kind).filter(Boolean))].map((k) => KIND_NL[k] || k).join(', '); };
  const withUnknown = localStorage.getItem('religie.unknown') !== '0';

  root.innerHTML = `
    <h1>Religie</h1>
    <p class="muted">Het kerkgenootschap van een persoon komt uit een eigen gegeven (een religie- of lidmaatfeit), uit het kerkboek waarin de doop, het huwelijk of de begrafenis staat, of uit het kerkboek waarin de kinderen gedoopt zijn. Een kerkboek krijgt zijn kerk met <code>kwartiertje set Bxx denomination &lt;kerk&gt;</code>.</p>
    <div class="stats">
      <div class="card"><div class="big">${Object.keys(ev).length}</div>personen met een kerk</div>
      <div class="card"><div class="big">${books.length - untagged.length} / ${books.length}</div>kerkboeken met hun kerk</div>
      <div class="card"><div class="big">${mixed.length}</div>gemengde huwelijken</div>
      <div class="card"><div class="big">${crossing}</div>daarvan over de grens protestants, katholiek of joods</div>
      <div class="card"><div class="big">${signal.length}</div>ouders met een gezin vóór ${CIVIL_START}, register doorgelezen en niet gevonden${unsearched.length || indexOnly.length ? ` <span class="muted small">(${[indexOnly.length && `${indexOnly.length} alleen in een index`, unsearched.length && `${unsearched.length} nog niet gezocht`].filter(Boolean).join(', ')})</span>` : ''}</div>
    </div>
    <div class="legend beroepen-legend">${used.map((d) => `<span><i style="background:${d.color}"></i>${d.name}${d.sub ? ` <span class="muted small">${esc(d.sub)}</span>` : ''}</span>`).join('') || '<span class="muted">Nog geen kerkgegevens.</span>'}${withUnknown ? Object.values(UNKNOWN).map((u) => `<span><i style="background:${u.color};outline:1px dashed #b9b1a3"></i>${u.name}</span>`).join('') : ''}</div>
    <h2>Kerk door de tijd</h2>
    <p class="small muted">Aandeel per kerk in die 25 jaar. Iemand die van kerk wisselde telt in beide. Onbekend staat op het geboortejaar (of het eerste jaartal); na ${CIVIL_START} is dat vooral iemand die alleen uit de burgerlijke stand bekend is. Vage kolommen tellen minder dan vijf personen.</p>
    <label class="small"><input type="checkbox" id="rel-unknown" ${withUnknown ? 'checked' : ''}> onbekend meetellen</label>
    <div class="chart-wrap"><svg class="rel-bars" viewBox="0 0 1000 260" role="img" aria-label="Aandeel per kerk per 25 jaar"></svg><div class="chart-tip" hidden></div></div>
    <h2>Gemengde huwelijken</h2>
    <p class="small muted">Paren van wie de partners uit verschillende kerken komen, of van wie de kinderen in een andere kerk gedoopt zijn dan die van een ouder. De kerk van een partner komt hier uit gegevens buiten dit huwelijk; het gezamenlijke trouwboek zegt alleen waar ze trouwden.</p>
    ${mixedTable()}
    <h2>Personen</h2>
    ${peopleTable()}
    <h2>Kerk onbekend</h2>
    ${unknownTables()}
    <h2>Kerkboeken zonder kerk (${untagged.length})</h2>
    ${untagged.length ? `<p class="small muted">Zolang een kerkboek geen kerk heeft, telt het hier niet mee en weet een onderzoeker niet in welk boek hij verder moet zoeken. Het inventarisnummer of de titel van het archief zegt het meestal (DTB Hervormd, RK parochie, Luthers).</p>
    <details><summary>Toon de lijst</summary><table>
      <tr><th>Bron</th><th>Titel</th><th>Archief</th><th>Plaats</th></tr>
      ${untagged.map((s) => `<tr><td>${sLink(s.id)}</td><td>${esc(s.title || '')}</td><td class="small">${esc([s.archive, s.reference].filter(Boolean).join(', '))}</td><td>${esc(s.place || '')}</td></tr>`).join('')}
    </table></details>` : '<p class="muted">Alle kerkboeken hebben hun kerk.</p>'}`;
  bars(root.querySelector('.rel-bars'));
  root.querySelector('#rel-unknown').addEventListener('change', (e) => {
    localStorage.setItem('religie.unknown', e.target.checked ? '1' : '0');
    mountReligie(root, ctx);
  });

  function earlyCell(u) {
    return `${u.early.year} <span class="muted small">${u.early.what}${u.early.child ? ` (${pLink(u.early.child)})` : ''}</span>`;
  }

  function unknownTables() {
    const row = (u, extra) => `<tr><td>${pLink(u.id)}</td><td class="nowrap">${u.year ?? '<span class="muted">?</span>'}${u.year && !u.birth ? ' <span class="muted small">(eerste jaartal)</span>' : ''}</td><td class="small">${extra}</td></tr>`;
    const later = notFound.filter((u) => !u.early);
    return `
    <h3>Register doorgelezen, niet gevonden: gezin vóór ${CIVIL_START} (${signal.length})</h3>
    <p class="small muted">Hun huwelijk of de geboorte van een kind valt vóór de burgerlijke stand, dus dat hoort in een kerkboek te staan. Het register zelf is doorgelezen en er stond niets. Dat is een zeldzaam signaal: een kerk die lastiger te vinden is, zoals joods, doopsgezind of een kleine lutherse gemeente, of een gezin dat elders woonde. Kijk welke kerken van de woonplaats nog niet doorzocht zijn.</p>
    ${signal.length ? `<table><tr><th>Persoon</th><th>Gezin vóór ${CIVIL_START}</th><th>Gezocht</th></tr>${signal.map((u) => `<tr><td>${pLink(u.id)}</td><td class="nowrap">${earlyCell(u)}</td><td class="small">${u.searched.map(searchLine).join('<br>')}</td></tr>`).join('')}</table>` : `<p class="muted">Nog niemand. Leg een zoektocht zonder resultaat vast met <code>kwartiertje add searched &lt;persoon|fam-id&gt; --for baptism --where B12 --years 1740-1770 --depth register</code>.</p>`}
    <h3>Alleen in een index gezocht: gezin vóór ${CIVIL_START} (${indexOnly.length})</h3>
    <p class="small muted">Een index van kerkboeken is zelden volledig. Dat ze er niet in staan zegt pas iets als het register zelf is doorgelezen.</p>
    ${indexOnly.length ? `<details><summary>Toon de lijst</summary><table><tr><th>Persoon</th><th>Gezin vóór ${CIVIL_START}</th><th>Gezocht</th></tr>${indexOnly.map((u) => `<tr><td>${pLink(u.id)}</td><td class="nowrap">${earlyCell(u)}</td><td class="small">${u.searched.map(searchLine).join('<br>')}</td></tr>`).join('')}</table></details>` : '<p class="muted">Niemand.</p>'}
    <h3>Nog niet gezocht: gezin vóór ${CIVIL_START} (${unsearched.length})</h3>
    <p class="small muted">Hun doop of huwelijk is nog niet in een kerkboek opgezocht. Zolang dat niet gebeurd is, zegt het ontbreken niets.</p>
    ${unsearched.length ? `<details><summary>Toon de lijst</summary><table><tr><th>Persoon</th><th>Gezin vóór ${CIVIL_START}</th><th>Bekend uit</th></tr>${unsearched.map((u) => `<tr><td>${pLink(u.id)}</td><td class="nowrap">${earlyCell(u)}</td><td class="small">${esc(kindsOf(u.id)) || '<span class="muted">—</span>'}</td></tr>`).join('')}</table></details>` : '<p class="muted">Niemand.</p>'}
    <h3>In een kerkboek zonder kerk (${untaggedPeople.length})</h3>
    <p class="small muted">Hun kerk is te achterhalen: geef het boek zijn kerk en ze tellen mee.</p>
    ${untaggedPeople.length ? `<details><summary>Toon de lijst</summary><table><tr><th>Persoon</th><th>Jaar</th><th>Boeken</th></tr>${untaggedPeople.map((u) => row(u, u.books.map((s) => sLink(s)).join(' '))).join('')}</table></details>` : '<p class="muted">Niemand.</p>'}
    <h3>Overige mensen zonder kerkgegeven (${later.length})</h3>
    <p class="small muted">Geen gezin vóór ${CIVIL_START} bekend. Na ${CIVIL_START} vult een kerkboek de burgerlijke stand alleen aan; dat het ontbreekt zegt weinig.</p>`;
  }

  function evidenceList(list) {
    const span = (ys) => { const v = ys.filter(Boolean); if (!v.length) return ''; const a = Math.min(...v); const b = Math.max(...v); return a === b ? ` ${a}` : ` ${a}–${b}`; };
    const byDenom = new Map();
    for (const e of list) (byDenom.get(e.denom) || byDenom.set(e.denom, []).get(e.denom)).push(e);
    return [...byDenom].map(([denom, items]) => {
      const kids = items.filter((e) => e.how === 'child');
      const rest = new Map();
      for (const e of items.filter((x) => x.how !== 'child')) {
        const k = `${e.label}${e.raw && e.raw !== e.denom ? ` (“${e.raw}”)` : ''}`;
        (rest.get(k) || rest.set(k, []).get(k)).push(e);
      }
      const parts = [...rest].map(([label, es]) => `${esc(label)}${span(es.map((e) => e.year))}`);
      if (kids.length) parts.push(`${kids.length === 1 ? '1 kind' : `${kids.length} kinderen`} gedoopt${span(kids.map((e) => e.year))}`);
      const srcs = [...new Set(items.flatMap((e) => e.sources))];
      return `<div>${swatch(denom)} <span class="muted small">${parts.join(', ')} · ${srcs.slice(0, 6).map((s) => sLink(s)).join(' ')}${srcs.length > 6 ? ` en ${srcs.length - 6} meer` : ''}</span></div>`;
    }).join('');
  }

  function mixedTable() {
    if (!mixed.length) return '<p class="muted">Geen paren met verschillende kerken gevonden.</p>';
    return `<table>
      <tr><th>Jaar</th><th>Paar</th><th>Kerk van de partners</th><th>Kinderen gedoopt</th><th></th></tr>
      ${mixed.map((m) => `<tr>
        <td class="nowrap">${m.year ?? ''}</td>
        <td>${m.partners.map((id) => pLink(id, { years: false })).join(' × ')}</td>
        <td>${m.own.map((d) => (d ? swatch(d) : '<span class="muted">onbekend</span>')).join('<br>')}</td>
        <td>${m.kids.map(swatch).join('<br>') || '<span class="muted">—</span>'}</td>
        <td class="small">${m.crossing ? `over de kerkgrens (${[...new Set([...m.own, ...m.kids].filter(Boolean).map((d) => GROUP_NL[DENOM[d].group]))].join(' en ')})` : 'binnen protestants'}</td>
      </tr>`).join('')}
    </table>`;
  }

  function peopleTable() {
    const rows = Object.entries(ev).map(([id, list]) => ({ id, list, main: mainDenom(list), year: Math.min(...list.map((e) => e.year ?? 9999)) }))
      .sort((a, b) => DENOM[a.main].order - DENOM[b.main].order || a.year - b.year);
    if (!rows.length) return '<p class="muted">Nog geen kerkgegevens.</p>';
    return `<table>
      <tr><th>Persoon</th><th>Kerk</th><th>Waaruit</th></tr>
      ${rows.map((r) => `<tr><td>${pLink(r.id)}</td><td class="nowrap">${swatch(r.main)}</td><td>${evidenceList(r.list)}</td></tr>`).join('')}
    </table>`;
  }

  function el(tag, attrs, parent) {
    const n = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    parent?.appendChild(n);
    return n;
  }

  function bars(svg) {
    const buckets = new Map();
    for (const [id, list] of Object.entries(ev)) {
      for (const e of list) {
        if (!e.year) continue;
        const k = Math.floor(e.year / 25) * 25;
        if (!buckets.has(k)) buckets.set(k, new Map());
        const m = buckets.get(k);
        if (!m.has(e.denom)) m.set(e.denom, new Set());
        m.get(e.denom).add(id);
      }
    }
    const SEGS = [...DENOMS.map((d) => ({ id: d.id, name: d.name, color: d.color })), ...Object.entries(UNKNOWN).map(([id, u]) => ({ id, name: u.name, color: u.color, unknown: true }))];
    if (withUnknown) {
      for (const u of unknown) {
        if (!u.year) continue;
        const k = Math.floor(u.year / 25) * 25;
        if (!buckets.has(k)) buckets.set(k, new Map());
        const m = buckets.get(k);
        if (!m.has(u.kind)) m.set(u.kind, new Set());
        m.get(u.kind).add(u.id);
      }
    }
    const keys = [...buckets.keys()].sort((a, b) => a - b);
    if (!keys.length) { svg.outerHTML = '<p class="muted">Geen kerkgegevens met een jaartal.</p>'; return; }
    const tip = svg.parentElement.querySelector('.chart-tip');
    const show = (evt, html) => {
      tip.innerHTML = html;
      tip.hidden = false;
      const box = svg.parentElement.getBoundingClientRect();
      tip.style.left = `${Math.min(evt.clientX - box.left + 14, box.width - tip.offsetWidth - 4)}px`;
      tip.style.top = `${evt.clientY - box.top + 14}px`;
    };
    const W = 1000; const H = 260; const L = 40; const R = 10; const T = 22; const B = 26;
    const slot = (W - L - R) / keys.length;
    const bw = Math.min(56, slot - 8);
    const y = (f) => T + (1 - f) * (H - T - B);
    for (const f of [0, 0.5, 1]) {
      el('line', { x1: L, x2: W - R, y1: y(f), y2: y(f), stroke: '#e2dbcc' }, svg);
      const t = el('text', { x: L - 6, y: y(f) + 4, 'text-anchor': 'end', class: 'axis-label' }, svg); t.textContent = `${f * 100}%`;
    }
    keys.forEach((k, i) => {
      const m = buckets.get(k);
      const total = [...m.values()].reduce((n, s) => n + s.size, 0);
      const cx = L + slot * (i + 0.5);
      let acc = 0;
      for (const d of SEGS) {
        const n = m.get(d.id)?.size || 0;
        if (!n) continue;
        const top = y(acc + n / total); const bottom = y(acc);
        const seg = el('rect', { x: cx - bw / 2, y: top + 1, width: bw, height: Math.max(0, bottom - top - 2), fill: d.color, rx: 2, 'fill-opacity': total < 5 ? 0.35 : 1, ...(d.unknown ? { stroke: '#b9b1a3', 'stroke-width': 1, 'stroke-dasharray': d.id === 'none' ? '3 2' : '' } : {}) }, svg);
        seg.addEventListener('mousemove', (evt) => show(evt, `<strong>${k}–${k + 24}</strong><br>${d.name}: ${n} van ${total} (${Math.round((n / total) * 100)}%)`));
        seg.addEventListener('mouseleave', () => { tip.hidden = true; });
        acc += n / total;
      }
      const t = el('text', { x: cx, y: H - B + 16, 'text-anchor': 'middle', class: 'axis-label' }, svg); t.textContent = k;
      const nt = el('text', { x: cx, y: T - 8, 'text-anchor': 'middle', class: 'axis-label muted' }, svg); nt.textContent = `n=${total}`;
    });
  }
}
