import * as L from '/vendor/leaflet/leaflet-src.esm.js';
import { kin, related } from '/viewer/related.js';

// Two sides told apart by lightness, not only hue: dark filled for A, light with a dark rim for B.
const INK_A = { color: '#1d2f4a', fillColor: '#1d2f4a' };
const INK_B = { color: '#5c4300', fillColor: '#f3c25b' };
const STATE_KEY = 'samen.state';

export function mountSamen(root, ctx) {
  const { D, esc } = ctx;
  const saved = JSON.parse(localStorage.getItem(STATE_KEY) || '{}');
  const people = Object.values(D.people).sort((a, b) => a.name.localeCompare(b.name));
  const label = (p) => `${p.name}${ctx.lifespan(p) ? ` (${ctx.lifespan(p)})` : ''}`;
  const byLabel = new Map(people.map((p) => [label(p), p.id]));

  root.innerHTML = `
    <h1>Samen</h1>
    <p class="muted">Twee kwartierstaten naast elkaar: wie op beide voorkomt, dezelfde aktes, wie tegelijk op dezelfde plek woonde. Levende personen en familiekennis tellen niet mee. Het zijn sporen, geen bewijs.</p>
    <form class="samen-form">
      <label><span class="swatch a"></span> A <input name="a" list="samen-people" placeholder="persoon in deze map"></label>
      <label><span class="swatch b"></span> B <select name="bside"><option value="">persoon in deze map</option></select>
        <input name="b" list="samen-people" placeholder="persoon in deze map"></label>
      <label>binnen <input name="km" type="number" min="0" max="100" value="${saved.km ?? 10}"> km</label>
      <label>en <input name="years" type="number" min="0" max="100" value="${saved.years ?? 15}"> jaar</label>
      <button type="submit">Vergelijk</button>
      <datalist id="samen-people">${people.map((p) => `<option value="${esc(label(p))}">`).join('')}</datalist>
    </form>
    <div class="samen-out"><p class="muted">Kies twee kanten. Een andere stamboommap komt erbij met <code>kwartiertje start --with &lt;map&gt;</code>.</p></div>`;

  const form = root.querySelector('form');
  const out = root.querySelector('.samen-out');
  const rootPerson = D.people[D.config.root];
  form.a.value = saved.a && D.people[saved.a] ? label(D.people[saved.a]) : rootPerson ? label(rootPerson) : '';
  if (saved.b && D.people[saved.b]) form.b.value = label(D.people[saved.b]);

  fetch('/api/compare/sides').then((r) => r.json()).then((sides) => {
    for (const s of sides) form.bside.insertAdjacentHTML('beforeend', `<option value="${esc(s.id)}">${esc(s.label)}: ${esc(s.rootName || s.root)}</option>`);
    if (saved.bside && sides.some((s) => s.id === saved.bside)) form.bside.value = saved.bside;
    else if (sides.length && !saved.b) form.bside.value = sides[0].id;
    sync();
    if (form.bside.value || form.b.value) run();
  });

  const sync = () => { form.b.hidden = Boolean(form.bside.value); };
  form.bside.addEventListener('change', sync);
  form.addEventListener('submit', (e) => { e.preventDefault(); run(); });

  const idOf = (v) => byLabel.get(v) || (D.people[v] ? v : '');

  async function run() {
    const a = idOf(form.a.value);
    const b = form.bside.value || idOf(form.b.value);
    if (!b) { out.innerHTML = '<p class="muted">Kies kant B.</p>'; return; }
    localStorage.setItem(STATE_KEY, JSON.stringify({ a, b: form.bside.value ? '' : b, bside: form.bside.value, km: form.km.value, years: form.years.value }));
    out.innerHTML = '<p class="muted">Bezig…</p>';
    const q = new URLSearchParams({ a, b, km: form.km.value, years: form.years.value, limit: 60 });
    const res = await fetch(`/api/compare?${q}`);
    const r = await res.json();
    if (!res.ok) { out.innerHTML = `<p class="error">${esc(r.error)}</p>`; return; }
    render(r, Number(form.years.value));
  }

  function render(r, window) {
    const linkA = (id, name) => (D.people[id] ? `<a href="#/persoon/${id}">${esc(name)}</a>` : esc(name));
    const linkB = (id, name) => (r.sameFolder && D.people[id] ? `<a href="#/persoon/${id}">${esc(name)}</a>` : esc(name));
    const years = [...r.pointsA, ...r.pointsB].flatMap((p) => p.years);
    const lo = Math.min(...years);
    const hi = Math.max(...years);
    const strength = (s) => `<span class="lead-${s}">${s}</span>`;
    const ptLine = (p, side) => `${esc(ctx.FACT_NL[p.type] || ctx.EVENT_NL[p.type] || p.type)} ${esc(ctx.fmtDate(p.date) || '?')} ${esc(p.place)}${side === 'a' && p.sources.length ? ` ${p.sources.map(ctx.sLink).join(', ')}` : p.sources.length ? ` <span class="muted">[${esc(p.sources.join(', '))}]</span>` : ''}`;

    const sections = [];
    if (r.sameFolder) {
      sections.push(`<h2>Gedeelde voorouders</h2>${r.common.length ? `<ul>${r.common.map((c) => `<li>${linkA(c.id, c.name)} <span class="muted">generatie ${c.genA} bij A, ${c.genB} bij B</span></li>`).join('')}</ul>` : '<p class="muted">Geen: de kwartierstaten raken elkaar niet.</p>'}`);
    } else if (!r.samePerson.length && !r.sameDeed.length && !r.ruledOut.length) {
      sections.push('<p class="muted small">Geen persoon of akte die aan beide kanten voorkomt.</p>');
    } else {
      if (r.shared.length) {
        const bSide = form.bside.value;
        sections.push(`<h2>Gedeelde voorouders</h2>${r.shared.map((s) => `<div class="samen-shared"><p><strong>${s.people.map((p) => linkA(p.a, p.name)).join(' en ')}</strong> zijn voorouders van beide: ${s.genA} generaties boven ${esc(r.a.rootName)}, ${s.genB} boven ${esc(r.b.rootName)} (${esc(kin(s.genA, s.genB))}).</p>
          <p class="small">${s.viaA ? `A stamt af via ${linkA(s.viaA.id, s.viaA.name)}` : ''}${s.viaB ? `, B via ${esc(s.viaB.name)}` : ''}${bSide ? ` · <a href="#/verband/${esc(r.a.root)}/${esc(bSide)}:${esc(r.b.root)}">Verband met bewijs per stap</a>` : ''}</p></div>`).join('')}`);
      }
      const ruledOut = r.ruledOut.length ? `<details class="samen-niet"><summary>${r.ruledOut.length} ${r.ruledOut.length === 1 ? 'naamgenoot' : 'naamgenoten'} uitgesloten</summary><ul>${r.ruledOut.map((s) => `<li>${strength('niet')} ${linkA(s.a, s.name)} <span class="muted">${esc(s.why)}</span></li>`).join('')}</ul></details>` : '';
      sections.push(`<h2>Mogelijk dezelfde persoon</h2>${r.samePerson.length ? `<ul>${r.samePerson.map((s) => `<li>${strength(s.strength)} ${linkA(s.a, s.name)} <span class="muted">gen. ${s.genA} / ${s.genB}; ${esc(s.why)}</span></li>`).join('')}</ul>` : '<p class="muted">Geen.</p>'}${ruledOut}`);
      sections.push(`<h2>Dezelfde akte of scan</h2>${r.sameDeed.length ? `<ul>${r.sameDeed.map((d) => `<li>${esc(d.match)}: ${esc(d.title)}<br><span class="small">A ${d.sourcesA.map(ctx.sLink).join(', ')}: ${esc(d.peopleA.join(', '))} · B ${esc(d.sourcesB.join(', '))}: ${esc(d.peopleB.join(', '))}</span></li>`).join('')}</ul>` : '<p class="muted">Geen.</p>'}`);
    }
    sections.push(`<h2>Tegelijk op dezelfde plek</h2>${r.together.length ? `<ol class="samen-leads">${r.together.map((t, i) => `<li data-i="${i}">${strength(t.strength)} ${linkA(t.a, t.nameA)} × ${linkB(t.b, t.nameB)} <span class="muted">${t.city ? 'grote stad, ' : ''}${t.km} km${t.gap ? `, ${t.gap} jaar` : ''}${t.support > 1 ? `, ${t.support} feitparen` : ''}</span>
      <div class="small"><span class="swatch a"></span> ${ptLine(t.pointA, 'a')}<br><span class="swatch b"></span> ${ptLine(t.pointB, r.sameFolder ? 'a' : 'b')}</div></li>`).join('')}</ol>` : '<p class="muted">Geen paren binnen deze afstand en tijd.</p>'}`);
    if (r.explained.length) sections.push(`<h2>Verklaard door de gedeelde voorouders</h2><ul>${r.explained.slice(0, 20).map((e) => `<li>${linkA(e.a, e.nameA)} × ${linkB(e.b, e.nameB)} <span class="muted">${esc(related(e))}; ${esc(e.place)} ${e.year}</span></li>`).join('')}</ul>`);
    if (r.siblings.length) sections.push(`<h2>Zelfde patroniem, zelfde plaats</h2><p class="muted small">Mogelijk broers of zussen: hun vaders hadden dezelfde voornaam. Een spoor, geen bewijs.</p><ul>${r.siblings.slice(0, 20).map((s) => `<li>${linkA(s.a, s.nameA)} × ${linkB(s.b, s.nameB)} <span class="muted">${esc(s.placeA)} ${s.yearA} / ${esc(s.placeB)} ${s.yearB}</span></li>`).join('')}</ul>`);
    const shared = r.places.filter((p) => p.overlap >= 0);
    sections.push(`<h2>Gedeelde plaatsen</h2>${shared.length ? `<table><tr><th>Plaats</th><th>A</th><th>B</th></tr>${shared.slice(0, 30).map((p) => `<tr><td>${esc(p.placeA === p.placeB ? p.placeA : `${p.placeA} / ${p.placeB}`)}${p.placeA === p.placeB ? '' : ` <span class="muted">${p.km} km</span>`}${p.city ? ' <span class="muted">grote stad</span>' : ''}</td><td>${p.yearsA[0]}–${p.yearsA[1]} (${p.peopleA})</td><td>${p.yearsB[0]}–${p.yearsB[1]} (${p.peopleB})</td></tr>`).join('')}</table>` : '<p class="muted">Geen.</p>'}`);
    if (r.surnames.length) sections.push(`<h2>Zelfde achternaam in de buurt</h2><p class="muted small">Een spoor om uit te zoeken, geen verwantschap.</p><ul>${r.surnames.slice(0, 20).map((s) => `<li>${esc(s.surname)}: ${linkA(s.idA, s.a)} (${esc(s.placeA)} ${s.yearA}) · ${linkB(s.idB, s.b)} (${esc(s.placeB)} ${s.yearB}) <span class="muted">${s.km} km</span></li>`).join('')}</ul>`);
    sections.push(`<h2>Per halve eeuw</h2><table><tr><th></th><th><span class="swatch a"></span> ${esc(r.a.rootName || 'A')}</th><th><span class="swatch b"></span> ${esc(r.b.rootName || 'B')}</th></tr>${r.timeline.map((t) => `<tr><td class="nowrap">${t.from}–${t.to}</td><td>${esc(t.a.join(', ') || '–')}</td><td>${esc(t.b.join(', ') || '–')}</td></tr>`).join('')}</table>`);

    out.innerHTML = `
      <p class="small"><span class="swatch a"></span> A: ${esc(r.a.rootName)} · ${r.a.people} voorouders, ${r.a.placed} feiten op de kaart${r.a.unplaced ? ` (${r.a.unplaced} zonder coördinaten)` : ''}
        &nbsp; <span class="swatch b"></span> B: ${esc(r.b.rootName)} · ${r.b.people} voorouders, ${r.b.placed} feiten op de kaart${r.b.unplaced ? ` (${r.b.unplaced} zonder coördinaten)` : ''}</p>
      <div class="samen-grid">
        <div class="samen-mapcol">
          <div class="samen-map"></div>
          <div class="samen-time"><label><input type="checkbox" name="all" checked> alle jaren</label>
            <input type="range" name="year" min="${lo}" max="${hi}" value="${Math.round((lo + hi) / 2)}" disabled>
            <span class="samen-year muted"></span></div>
        </div>
        <div class="samen-lists">${sections.join('')}</div>
      </div>`;

    const map = L.map(out.querySelector('.samen-map')).setView(D.config.map?.center || [52.2, 5.1], D.config.map?.zoom || 8);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
    const layer = L.layerGroup().addTo(map);
    const slider = out.querySelector('[name=year]');
    const all = out.querySelector('[name=all]');
    const yearLabel = out.querySelector('.samen-year');

    const groups = (pts) => {
      const g = {};
      for (const p of pts) (g[p.at.name] ||= { at: p.at, pts: [] }).pts.push(p);
      return Object.values(g);
    };
    function draw() {
      layer.clearLayers();
      const y = Number(slider.value);
      const visible = (p) => all.checked || (p.years[0] - window <= y && p.years[1] + window >= y);
      yearLabel.textContent = all.checked ? '' : `${y} (±${window} jaar)`;
      for (const [pts, ink, r0, side] of [[r.pointsA, INK_A, 6, 'A'], [r.pointsB, INK_B, 6, 'B']]) {
        for (const g of groups(pts.filter(visible))) {
          const names = [...new Set(g.pts.map((p) => p.name))];
          L.circleMarker([g.at.lat, g.at.lon], { ...ink, radius: Math.min(14, r0 + Math.sqrt(g.pts.length) * 1.5), weight: 1.5, fillOpacity: side === 'A' ? 0.85 : 0.95 })
            .bindTooltip(`<strong>${side}: ${esc(g.at.name)}</strong><br>${names.slice(0, 8).map(esc).join('<br>')}${names.length > 8 ? `<br>… en ${names.length - 8} meer` : ''}`)
            .addTo(layer);
        }
      }
    }
    slider.addEventListener('input', draw);
    all.addEventListener('change', () => { slider.disabled = all.checked; draw(); });
    draw();
    // Zoom to where the sides meet; the far-flung outliers stay reachable by zooming out.
    const meet = r.together.slice(0, 15).flatMap((t) => [[t.pointA.at.lat, t.pointA.at.lon], [t.pointB.at.lat, t.pointB.at.lon]]);
    const smaller = (r.pointsA.length < r.pointsB.length ? r.pointsA : r.pointsB).map((p) => [p.at.lat, p.at.lon]);
    const coords = meet.length ? meet : smaller;
    if (coords.length) map.fitBounds(L.latLngBounds(coords), { padding: [40, 40], maxZoom: 10 });

    out.querySelectorAll('.samen-leads li').forEach((li) => li.addEventListener('click', (e) => {
      if (e.target.closest('a')) return;
      const t = r.together[Number(li.dataset.i)];
      all.checked = false;
      slider.disabled = false;
      slider.value = Math.round((t.pointA.years[0] + t.pointB.years[0]) / 2);
      draw();
      map.flyToBounds(L.latLngBounds([[t.pointA.at.lat, t.pointA.at.lon], [t.pointB.at.lat, t.pointB.at.lon]]), { padding: [80, 80], maxZoom: 12 });
      out.querySelectorAll('.samen-leads li').forEach((x) => x.classList.toggle('on', x === li));
    }));
  }
}
