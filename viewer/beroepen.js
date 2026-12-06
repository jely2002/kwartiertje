// Occupations grouped by HISCLASS (van Leeuwen & Maas), merged into six groups: the five-class version with lower-skilled (9) split from unskilled (10–12).
// The class is matched on keywords; config.yaml can fix a reading with
// occupations: { "<beroep>": <HISCLASS 1-12> }.

export const BANDS = [
  { id: 1, name: 'Elite', sub: 'hogere leidinggevenden en professionals (1–2)', classes: [1, 2], color: '#0a2a5a' },
  { id: 2, name: 'Middenklasse', sub: 'lagere leidinggevenden, professionals, klerken, winkeliers (3–5)', classes: [3, 4, 5], color: '#0e3d7e' },
  { id: 3, name: 'Geschoold', sub: 'opzichters en geschoolde vakmensen (6–7)', classes: [6, 7], color: '#1757ac' },
  { id: 4, name: 'Boeren en vissers', sub: 'zelfstandig op land of water (8)', classes: [8], color: '#257de0' },
  { id: 5, name: 'Lagergeschoold', sub: 'matrozen, knechten, dienstboden, voerlieden (9)', classes: [9], color: '#519ced' },
  { id: 6, name: 'Ongeschoold', sub: 'arbeiders, daglonen, landarbeiders (10–12)', classes: [10, 11, 12], color: '#84b9f3' },
];
const bandOf = (hisclass) => BANDS.find((b) => b.classes.includes(hisclass));

// First match wins, so the specific forms (boerenknecht) come before the general ones (boer).
const RULES = [
  [/zonder beroep|geen beroep|^z\.?b\.?$/, null],
  [/software|ingenieur|engineer|arts\b|dokter|notaris|advocaat|predikant|dominee|pastoor|priester/, 2],
  [/havenmeester|opzichter van|directeur|gezagvoerder|kapitein/, 3],
  [/leraar|docent|onderwijzer|schoolmeester|deurwaarder|commissionair|winkelier|koopman|herbergier|kastelein|tapper|wehmutter|vroedvrouw|verloskundige/, 4],
  [/beambte|klerk|kantoor|boekhouder|schrijver|gerechtsdienaar|politie|veldwachter/, 5],
  [/meester\b|magazijnmeester|wachtmeester|kwartiermeester|bootsman|ploegbaas|voorman|baas\b/, 6],
  [/knecht|knegt|meid|dienstbode|dienstbaar|huishoudster|bediende|untermüller|bosschieter/, 9],
  [/landarbeider|dagloner|daglooner|daglønner|polderwerker|vervener|arbeid|werkman|werkster|handlanger|wegwerker|gaswerker|bootwerker|sloepman|poetser/, 11],
  [/landbouw|bouwman|boer|veehouder|landbol|warmoez|tuinier|bloemist|visser|visscher|kweker/, 8],
  [/schoenmaker|metselaar|timmerman|drukker|bakker|vleeschhouwer|sigarenmaker|jachtopziener|boswachter|glazenmaker|smid|werktuig|draaier|kleermaker|kleermaak|naaister|verver|zeilmaker|molenaar|reparateur|schipper|schilder|kuiper|wever|slager|chauffeur/, 7],
  [/matroos|zeeman|soldaat|stoker|remmer|wisselwachter|brugop|koetsier|voerman|vrachtrijder|tuinman|bewerker|bezorger|kramer|slijter|uitdrager|verkoper|verkoopster|melkboer/, 9],
];

export function classify(value, overrides = {}) {
  const text = String(value ?? '').toLowerCase().replace(/\(.*?\)/g, '').trim();
  if (!text) return null;
  for (const [k, v] of Object.entries(overrides)) if (k.toLowerCase() === text) return v ? { hisclass: Number(v), band: bandOf(Number(v)), text } : null;
  const rule = RULES.find(([re]) => re.test(text));
  if (!rule) return { hisclass: null, band: null, text };
  return rule[1] ? { hisclass: rule[1], band: bandOf(rule[1]), text } : null;
}

const yearOf = (d) => { const m = String(d ?? '').match(/\d{4}/); return m ? Number(m[0]) : null; };
const SVG = 'http://www.w3.org/2000/svg';

export function mountBeroepen(root, ctx) {
  const { D, IX, esc } = ctx;
  const overrides = D.config.occupations || {};
  const birth = (p) => yearOf((p.facts.find((f) => f.type === 'birth' || f.type === 'baptism') || {}).date);

  const ancestors = new Set();
  const walk = (id) => {
    if (!id || ancestors.has(id)) return;
    ancestors.add(id);
    for (const { fam } of (IX.parentsOf[id] || []).slice(0, 1)) fam.partners.forEach(walk);
  };
  walk(D.config.root);

  const records = [];
  for (const p of Object.values(D.people)) {
    for (const f of p.facts) {
      if (f.type !== 'occupation' || !f.value) continue;
      const c = classify(f.value, overrides);
      if (!c) continue;
      const dated = yearOf(f.date);
      const b = birth(p);
      records.push({ person: p, fact: f, ...c, year: dated ?? (b ? b + 30 : null), estimated: !dated, ancestor: ancestors.has(p.id) });
    }
  }

  const saved = localStorage.getItem('beroepen.only') === '1';
  root.innerHTML = `
    <h1>Beroepen</h1>
    <p class="muted">Ingedeeld naar HISCLASS (van Leeuwen &amp; Maas), de sociale klassen die de historische demografie gebruikt, samengevoegd tot zes groepen. De indeling gaat op trefwoord en is een benadering; een beroep anders indelen kan met <code>occupations:</code> in <code>config.yaml</code>.</p>
    <label class="small"><input type="checkbox" id="only-anc" ${saved ? 'checked' : ''}> alleen directe voorouders van ${esc(D.people[D.config.root]?.name || 'de startpersoon')}</label>
    <div class="beroepen-out"></div>`;
  const out = root.querySelector('.beroepen-out');
  const toggle = root.querySelector('#only-anc');
  toggle.addEventListener('change', () => { localStorage.setItem('beroepen.only', toggle.checked ? '1' : '0'); render(); });
  render();

  function render() {
    const recs = toggle.checked ? records.filter((r) => r.ancestor) : records;
    const classified = recs.filter((r) => r.band);
    const people = new Set(recs.map((r) => r.person.id));
    const mob = mobility(classified);
    out.innerHTML = `
      <div class="stats">
        <div class="card"><div class="big">${people.size}</div>personen met een beroep</div>
        <div class="card"><div class="big">${classified.length} / ${recs.length}</div>vermeldingen ingedeeld</div>
        <div class="card"><div class="big">${mob.up}</div>kinderen hoger dan hun ouder</div>
        <div class="card"><div class="big">${mob.same}</div>in dezelfde groep</div>
        <div class="card"><div class="big">${mob.down}</div>lager dan hun ouder</div>
      </div>
      <div class="legend beroepen-legend">${BANDS.map((b) => `<span><i style="background:${b.color}"></i>${b.name} <span class="muted small">${b.sub}</span></span>`).join('')}</div>
      <h2>Klasse door de tijd</h2>
      <p class="small muted">Elke stip is een vermelding van een beroep. Open stippen hebben geen datum en staan op geboortejaar + 30. Wijs een stip aan: doorgetrokken lijnen gaan naar ouders en kinderen (hun vermelding die het dichtst bij dat jaar ligt), de stippellijn volgt de loopbaan van de persoon zelf. Klik om de persoon te openen.</p>
      <div class="chart-wrap"><svg class="occ-scatter" viewBox="0 0 1000 400" role="img" aria-label="Beroepen per klasse door de tijd"></svg><div class="chart-tip" hidden></div></div>
      <h2>Verdeling per kwart eeuw</h2>
      <p class="small muted">Aandeel per groep onder de personen met een beroep in die 25 jaar. Vage kolommen tellen minder dan vijf personen.</p>
      <div class="chart-wrap"><svg class="occ-bars" viewBox="0 0 1000 260" role="img" aria-label="Aandeel per klasse per 25 jaar"></svg><div class="chart-tip" hidden></div></div>
      <h2>Ouder en kind</h2>
      ${mobTable(mob.pairs)}
      <h2>Alle beroepen</h2>
      ${occTable(recs)}`;
    scatter(out.querySelector('.occ-scatter'), classified);
    bars(out.querySelector('.occ-bars'), classified);
  }

  function main(list, id) {
    const own = list.filter((r) => r.person.id === id && r.year);
    return own.sort((a, b) => a.year - b.year)[0] || list.find((r) => r.person.id === id);
  }

  function mobility(list) {
    const ids = new Set(list.map((r) => r.person.id));
    const pairs = [];
    for (const id of ids) {
      const child = main(list, id);
      for (const { fam } of (IX.parentsOf[id] || []).slice(0, 1)) {
        for (const pid of fam.partners) {
          if (!ids.has(pid)) continue;
          const parent = main(list, pid);
          pairs.push({ parent, child, dir: Math.sign(parent.band.id - child.band.id) });
        }
      }
    }
    pairs.sort((a, b) => (a.child.year ?? 9999) - (b.child.year ?? 9999));
    return { pairs, up: pairs.filter((p) => p.dir > 0).length, same: pairs.filter((p) => p.dir === 0).length, down: pairs.filter((p) => p.dir < 0).length };
  }

  function mobTable(pairs) {
    if (!pairs.length) return '<p class="muted">Geen ouder en kind die allebei een ingedeeld beroep hebben.</p>';
    const arrow = { 1: '↑ hoger', 0: '= gelijk', '-1': '↓ lager' };
    return `<table>
      <tr><th>Ouder</th><th>Beroep</th><th></th><th>Kind</th><th>Beroep</th></tr>
      ${pairs.map((p) => `<tr>
        <td>${ctx.pLink ? ctx.pLink(p.parent.person.id) : esc(p.parent.person.name)}</td><td>${esc(p.parent.fact.value)} <span class="muted small">${p.parent.band.name}</span></td>
        <td class="nowrap">${arrow[p.dir]}</td>
        <td>${ctx.pLink ? ctx.pLink(p.child.person.id) : esc(p.child.person.name)}</td><td>${esc(p.child.fact.value)} <span class="muted small">${p.child.band.name}</span></td>
      </tr>`).join('')}
    </table>`;
  }

  function occTable(list) {
    const by = new Map();
    for (const r of list) {
      const e = by.get(r.text) || { text: r.text, band: r.band, hisclass: r.hisclass, years: [], people: new Map() };
      if (r.year && !r.estimated) e.years.push(r.year);
      e.people.set(r.person.id, r.person);
      by.set(r.text, e);
    }
    const rows = [...by.values()].sort((a, b) => (a.band?.id ?? 9) - (b.band?.id ?? 9) || b.people.size - a.people.size || a.text.localeCompare(b.text));
    const span = (ys) => (ys.length ? (Math.min(...ys) === Math.max(...ys) ? `${ys[0]}` : `${Math.min(...ys)}–${Math.max(...ys)}`) : '');
    return `<table>
      <tr><th>Beroep</th><th>Groep</th><th class="num">HISCLASS</th><th class="num">Personen</th><th>Jaren</th><th>Wie</th></tr>
      ${rows.map((e) => `<tr>
        <td>${esc(e.text)}</td>
        <td>${e.band ? `<i class="swatch-sq" style="background:${e.band.color}"></i> ${e.band.name}` : '<span class="muted">niet ingedeeld</span>'}</td>
        <td class="num">${e.hisclass ?? ''}</td>
        <td class="num">${e.people.size}</td>
        <td class="nowrap">${span(e.years)}</td>
        <td class="small">${[...e.people.values()].slice(0, 4).map((p) => `<a href="#/persoon/${p.id}">${esc(p.name)}</a>`).join(', ')}${e.people.size > 4 ? ` en ${e.people.size - 4} meer` : ''}</td>
      </tr>`).join('')}
    </table>`;
  }

  function el(tag, attrs, parent) {
    const n = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    parent?.appendChild(n);
    return n;
  }

  function tipper(svg) {
    const tip = svg.parentElement.querySelector('.chart-tip');
    return {
      show(evt, html) {
        tip.innerHTML = html;
        tip.hidden = false;
        const box = svg.parentElement.getBoundingClientRect();
        const x = evt.clientX - box.left;
        tip.style.left = `${Math.min(x + 14, box.width - tip.offsetWidth - 4)}px`;
        tip.style.top = `${evt.clientY - box.top + 14}px`;
      },
      hide() { tip.hidden = true; },
    };
  }

  function scatter(svg, list) {
    const dated = list.filter((r) => r.year);
    if (!dated.length) { svg.outerHTML = '<p class="muted">Geen beroepen met een jaartal.</p>'; return; }
    const W = 1000; const H = 400; const L = 150; const R = 16; const T = 10; const B = 30;
    const ys = dated.map((r) => r.year);
    const x0 = Math.floor(Math.min(...ys) / 25) * 25; const x1 = Math.ceil((Math.max(...ys) + 1) / 25) * 25;
    const x = (y) => L + ((y - x0) / (x1 - x0)) * (W - L - R);
    const rowH = (H - T - B) / BANDS.length;
    const rowY = (band) => T + (band.id - 0.5) * rowH;
    const jitter = (r) => { let h = 0; for (const ch of r.person.id + r.text) h = (h * 31 + ch.charCodeAt(0)) | 0; return ((Math.abs(h) % 1000) / 1000 - 0.5) * rowH * 0.7; };

    BANDS.forEach((b, i) => {
      if (i % 2 === 0) el('rect', { x: L, y: T + i * rowH, width: W - L - R, height: rowH, fill: '#f5f1e8' }, svg);
      const t = el('text', { x: L - 10, y: rowY(b) + 4, 'text-anchor': 'end', class: 'axis-label' }, svg);
      t.textContent = b.name;
    });
    for (let y = x0; y <= x1; y += 25) {
      el('line', { x1: x(y), x2: x(y), y1: T, y2: H - B, stroke: '#e2dbcc', 'stroke-width': 1 }, svg);
      if (y % 50 === 0) { const t = el('text', { x: x(y), y: H - B + 18, 'text-anchor': 'middle', class: 'axis-label' }, svg); t.textContent = y; }
    }

    const links = el('g', {}, svg);
    const pos = new Map();
    const tip = tipper(svg);
    const kin = (id) => [
      ...(IX.parentsOf[id] || []).slice(0, 1).flatMap(({ fam }) => fam.partners),
      ...(IX.partnerIn[id] || []).flatMap((fam) => fam.children.map((c) => c.person)),
    ];
    for (const r of dated) {
      const cx = x(r.year); const cy = rowY(r.band) + jitter(r);
      if (!pos.has(r.person.id)) pos.set(r.person.id, []);
      pos.get(r.person.id).push({ cx, cy, year: r.year });
    }
    for (const list of pos.values()) list.sort((a, b) => a.year - b.year);
    const line = (a, b, dashed) => el('line', { x1: a.cx, y1: a.cy, x2: b.cx, y2: b.cy, stroke: '#24211d', 'stroke-width': 2, 'stroke-opacity': 0.7, ...(dashed ? { 'stroke-dasharray': '5 4' } : {}) }, links);
    for (const r of dated) {
      const cx = x(r.year); const cy = rowY(r.band) + jitter(r);
      const dot = el('circle', {
        cx, cy, r: 4.5, class: 'occ-dot',
        fill: r.estimated ? '#fffdf8' : r.band.color, stroke: r.estimated ? r.band.color : '#fffdf8', 'stroke-width': r.estimated ? 1.8 : 1.5,
      }, svg);
      const hit = el('circle', { cx, cy, r: 9, fill: 'transparent', style: 'cursor:pointer' }, svg);
      const html = `<strong>${esc(r.person.name)}</strong><br>${esc(r.fact.value)}<br><span class="muted">${r.estimated ? `geen datum, geschat ${r.year}` : r.year}${r.fact.place ? `, ${esc(r.fact.place)}` : ''}</span><br><span class="muted">${r.band.name}, HISCLASS ${r.hisclass}</span>`;
      hit.addEventListener('mouseenter', (evt) => {
        dot.setAttribute('r', 6.5);
        links.innerHTML = '';
        const own = pos.get(r.person.id);
        own.slice(1).forEach((p, i) => line(own[i], p, true));
        const here = { cx, cy };
        for (const id of kin(r.person.id)) {
          const theirs = pos.get(id);
          if (!theirs) continue;
          const near = theirs.reduce((best, p) => (Math.abs(p.year - r.year) < Math.abs(best.year - r.year) ? p : best));
          line(here, near, false);
        }
        tip.show(evt, html);
      });
      hit.addEventListener('mousemove', (evt) => tip.show(evt, html));
      hit.addEventListener('mouseleave', () => { dot.setAttribute('r', 4.5); links.innerHTML = ''; tip.hide(); });
      hit.addEventListener('click', () => { location.hash = `#/persoon/${r.person.id}`; });
    }
  }

  function bars(svg, list) {
    const dated = list.filter((r) => r.year);
    if (!dated.length) { svg.outerHTML = ''; return; }
    const W = 1000; const H = 260; const L = 40; const R = 10; const T = 22; const B = 26;
    const buckets = new Map();
    for (const r of dated) {
      const k = Math.floor(r.year / 25) * 25;
      if (!buckets.has(k)) buckets.set(k, new Map());
      const m = buckets.get(k);
      if (!m.has(r.band.id)) m.set(r.band.id, new Set());
      m.get(r.band.id).add(r.person.id);
    }
    const keys = [...buckets.keys()].sort((a, b) => a - b);
    const slot = (W - L - R) / keys.length;
    const bw = Math.min(56, slot - 8);
    const y = (f) => T + (1 - f) * (H - T - B);
    const tip = tipper(svg);
    for (const f of [0, 0.5, 1]) {
      el('line', { x1: L, x2: W - R, y1: y(f), y2: y(f), stroke: '#e2dbcc' }, svg);
      const t = el('text', { x: L - 6, y: y(f) + 4, 'text-anchor': 'end', class: 'axis-label' }, svg); t.textContent = `${f * 100}%`;
    }
    keys.forEach((k, i) => {
      const m = buckets.get(k);
      const total = [...m.values()].reduce((n, s) => n + s.size, 0);
      const cx = L + slot * (i + 0.5);
      let acc = 0;
      for (const b of BANDS) {
        const n = m.get(b.id)?.size || 0;
        if (!n) continue;
        const top = y(acc + n / total); const bottom = y(acc);
        const seg = el('rect', { x: cx - bw / 2, y: top + 1, width: bw, height: Math.max(0, bottom - top - 2), fill: b.color, rx: 2, 'fill-opacity': total < 5 ? 0.35 : 1 }, svg);
        seg.addEventListener('mousemove', (evt) => tip.show(evt, `<strong>${k}–${k + 24}</strong><br>${b.name}: ${n} van ${total} personen (${Math.round((n / total) * 100)}%)`));
        seg.addEventListener('mouseleave', () => tip.hide());
        acc += n / total;
      }
      const t = el('text', { x: cx, y: H - B + 16, 'text-anchor': 'middle', class: 'axis-label' }, svg); t.textContent = k;
      const nt = el('text', { x: cx, y: T - 8, 'text-anchor': 'middle', class: 'axis-label muted' }, svg); nt.textContent = `n=${total}`;
    });
  }
}
