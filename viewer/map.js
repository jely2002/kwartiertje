import * as L from '/vendor/leaflet/leaflet-src.esm.js';
import { BANDS, classify } from '/viewer/beroepen.js';
import { DENOMS, DENOM, religionEvidence } from '/viewer/denominations.js';
import { featuresOf } from '/viewer/features.js';

const TYPES = {
  birth: { group: 'born', label: 'geboren' },
  baptism: { group: 'born', label: 'gedoopt' },
  death: { group: 'died', label: 'overleden' },
  burial: { group: 'died', label: 'begraven' },
  residence: { group: 'lived', label: 'woonde' },
  occupation: { group: 'lived', label: 'werkte' },
  migration: { group: 'lived', label: 'kwam van' },
  marriage: { group: 'married', label: 'trouwde' },
  banns: { group: 'married', label: 'ondertrouw' },
};
const GROUPS = { born: 'Geboren', married: 'Getrouwd', lived: 'Woonde of werkte', died: 'Overleden' };
const GROUP_HEAD = { born: 'birth', married: 'marriage', died: 'death' };
const GRADE_RANK = { A: 0, I: 1, F: 2, S: 3, H: 4 };
const RANK = { A: 0, I: 1, F: 2, S: 3, H: 4 };
const STATE_KEY = 'map.state';
const THEME_WINDOW = 25;
const STREET_ZOOM = 13;
const STREET_WINDOW = 20;
// one hue, light to dark: early to late, readable without telling hues apart
const RAMP = [[226, 214, 190], [46, 36, 26]];
const rampColor = (t) => `rgb(${RAMP[0].map((a, i) => Math.round(a + (RAMP[1][i] - a) * Math.min(1, Math.max(0, t)))).join(',')})`;
const PRECISION_NL = { house: 'op huisnummer', street: 'alleen de straat bekend', place: 'alleen de plaats bekend' };

const placeKey = (s) => String(s ?? '').toLowerCase().replace(/,.*$/, '').replace(/\s+/g, ' ').trim();

const DASH = { A: null, I: '7 5', S: '7 5', F: '7 5', H: '1 6' };
const VOYAGE_INK = '#2b5d8a';
const KIND_NL = { marine: 'marine', voc: 'VOC', koopvaardij: 'koopvaardij', migratie: 'verhuizing', overig: 'reis' };

export function mountMap(root, ctx, focusArea) {
  const { D, IX, esc, badge, sLink, inline } = ctx;
  const ix = {};
  for (const [name, p] of Object.entries(D.places || {})) for (const k of [name, ...(p.aka || [])]) ix[placeKey(k)] = { name, ...p };
  const placeOf = (s) => ix[placeKey(s)] || null;
  const yearOf = (d) => { const m = String(d ?? '').match(/\d{4}/); return m ? Number(m[0]) : null; };

  const addrOf = (place, address) => {
    const a = address && D.addresses?.[place]?.[address];
    return a && (a.precision === 'house' || a.precision === 'street') && Number.isFinite(a.lat) ? { ...a, key: `${a.lat},${a.lon}` } : null;
  };

  // ---------- gebeurtenissen ----------
  const events = [];
  const RANKG = { A: 0, I: 1, F: 2, S: 3 };
  const exact = (d) => { const s = String(d ?? ''); return /ca\.|vóór|voor|na |vermoedelijk|–|\?/.test(s) ? 0 : /^\d{4}-\d{1,2}-\d{1,2}$/.test(s) ? 3 : /^\d{4}-\d{1,2}$/.test(s) ? 2 : 1; };
  const ONCE = new Set(['birth', 'baptism', 'death', 'burial']);
  for (const p of Object.values(D.people)) {
    // one birth, baptism, death and burial per person: the best graded, then the most exact
    const best = {};
    for (const f of p.facts) {
      if (!ONCE.has(f.type) || !f.place || f.grade === 'H') continue;
      const cur = best[f.type];
      const score = (x) => [-(RANKG[x.grade] ?? 9), x._primary && exact(x.date) ? 1 : 0, exact(x.date)];
      const better = (a, b) => { const [x, y] = [score(a), score(b)]; for (let k = 0; k < 3; k++) if (x[k] !== y[k]) return x[k] > y[k]; return false; };
      if (!cur || better(f, cur)) best[f.type] = f;
    }
    for (const f of p.facts) {
      if (!f.place || !TYPES[f.type] || f.grade === 'H') continue;
      if (ONCE.has(f.type) && best[f.type] !== f) continue;
      const pl = placeOf(f.place);
      if (pl) events.push({ place: pl.name, type: f.type, year: yearOf(f.date), date: f.date, grade: f.grade, people: [p.id], value: f.value, address: f.address, addr: addrOf(pl.name, f.address) });
    }
  }
  for (const fam of Object.values(D.families)) {
    for (const e of fam.events) {
      if (!e.place || !TYPES[e.type] || e.grade === 'H') continue;
      const pl = placeOf(e.place);
      if (pl) events.push({ place: pl.name, type: e.type, year: yearOf(e.date), date: e.date, grade: e.grade, people: fam.partners.filter((x) => D.people[x]), address: e.address, addr: addrOf(pl.name, e.address) });
    }
  }
  const focusPerson = D.people[focusArea] ? focusArea : null;
  const kidsOf = new Set(focusPerson ? (IX.partnerIn[focusPerson] || []).flatMap((fam) => fam.children.map((c) => c.person)) : []);
  const ofFocus = (e) => e.people.includes(focusPerson) || (kidsOf.has(e.people[0]) && TYPES[e.type].group === 'born');
  const features = featuresOf(D.config);
  const nearPlace = (p, f, year) => {
    const near = p.facts
      .filter((g) => g !== f && g.place && placeOf(g.place) && yearOf(g.date) && Math.abs(yearOf(g.date) - year) <= 10 && g.grade !== 'H')
      .sort((a, b) => Math.abs(yearOf(a.date) - year) - Math.abs(yearOf(b.date) - year))[0];
    return near ? { pl: placeOf(near.place), derived: `${TYPES[near.type]?.label || near.type} ${yearOf(near.date)}` } : null;
  };
  const THEMES = {};
  if (features.has('occupations')) {
    const items = [];
    let total = 0;
    for (const p of Object.values(D.people)) {
      for (const f of p.facts) {
        if (f.type !== 'occupation' || !f.value || f.grade === 'H') continue;
        const c = classify(f.value, D.config.occupations || {});
        if (!c?.band) continue;
        total++;
        const year = yearOf(f.date);
        if (!year) continue;
        const at = f.place && placeOf(f.place) ? { pl: placeOf(f.place), derived: false } : nearPlace(p, f, year);
        if (at) items.push({ place: at.pl.name, year, person: p.id, value: f.value, key: c.band, grade: f.grade, derived: at.derived, detail: `${c.band.name}, HISCLASS ${c.hisclass}` });
      }
    }
    THEMES.classes = {
      chip: 'Beroepsklasse', title: 'Beroepsklasse', panel: 'Beroepen', link: ['#/beroepen', 'Alle beroepen'], items, ordinal: true,
      keys: BANDS.map((b, i) => ({ ...b, order: i })),
      note: `Kleur: de groep waar de meeste mensen die er werkten in vielen (bij gelijkspel die het dichtst bij het gemiddelde); grootte: aantal personen. ${items.length} van ${total} ingedeelde vermeldingen staan op de kaart; zonder plaats in de akte telt de plaats van een ander feit van die persoon binnen tien jaar.`,
    };
    for (const it of items) it.key = THEMES.classes.keys.find((k) => k.id === it.key.id);
  }
  if (features.has('religion')) {
    const ev = religionEvidence(D);
    const items = [];
    let total = 0;
    for (const [pid, list] of Object.entries(ev)) {
      const p = D.people[pid];
      for (const e of list) {
        if (e.grade === 'H' || !e.year) continue;
        total++;
        const at = e.place && placeOf(e.place) ? { pl: placeOf(e.place), derived: false } : nearPlace(p, null, e.year);
        if (at) items.push({ place: at.pl.name, year: e.year, person: pid, value: e.label, denom: e.denom, grade: e.grade, derived: at.derived, detail: e.sources.join(', ') });
      }
    }
    const keys = DENOMS.map((d, i) => ({ ...d, order: i }));
    for (const it of items) it.key = keys.find((k) => k.id === it.denom);
    THEMES.churches = {
      chip: 'Kerk', title: 'Kerkgenootschap', panel: 'Kerk', link: ['#/religie', 'Alle kerkgegevens'], items, ordinal: false,
      keys: keys.filter((k) => items.some((it) => it.key === k)),
      note: `Kleur: de kerk van de meeste mensen in die plaats (eigen gegeven, het kerkboek van doop, huwelijk of begrafenis, of de doop van een kind); grootte: aantal personen. ${items.length} van ${total} vermeldingen staan op de kaart.`,
    };
  }
  const years = events.map((e) => e.year).filter(Boolean);
  const thisYear = new Date().getFullYear();
  const minY = years.length ? Math.min(...years) : thisYear;
  const maxY = years.length ? Math.max(...years) : thisYear;
  const branches = D.config.branches || {};

  const saved = JSON.parse(sessionStorage.getItem(STATE_KEY) || 'null');
  const st = { groups: Object.keys(GROUPS), branch: '', direct: false, until: maxY, route: true, areas: true, voyages: true, layer: '', allYears: false, ...saved };
  const hasAddresses = events.some((e) => e.addr);
  if (!THEMES[st.layer]) st.layer = '';
  st.until = Math.min(Math.max(st.until, minY), maxY);
  if (focusArea && D.areas?.[focusArea]) st.areas = true;
  const focusVoyage = focusArea && D.voyages?.[focusArea];
  if (focusVoyage) Object.assign(st, { voyages: true, until: maxY });
  if (focusPerson) Object.assign(st, { voyages: true, until: maxY, layer: '' });

  root.innerHTML = `
    <div class="mapview">
      <div class="map"></div>
      <div class="board-toolbar map-toolbar">
        ${focusPerson ? `<a class="chip map-person" href="#/plaatsen" title="Terug naar alle personen">${esc(D.people[focusPerson].name)} <span aria-hidden="true">×</span></a>` : ''}
        ${Object.entries(GROUPS).map(([k, label]) => `<label class="chip"><input type="checkbox" data-group="${k}" ${st.groups.includes(k) ? 'checked' : ''}> ${label}</label>`).join('')}
        ${focusPerson ? '' : `<select class="map-branch"><option value="">Alle takken</option>${Object.entries(branches).map(([k, l]) => `<option value="${esc(k)}" ${st.branch === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
        <label class="chip"><input type="checkbox" data-opt="direct" ${st.direct ? 'checked' : ''}> Directe lijn</label>
        <label class="chip"><input type="checkbox" data-opt="route" ${st.route ? 'checked' : ''}> Route vaderlijn</label>`}
        ${focusPerson ? '' : Object.entries(THEMES).filter(([, t]) => t.items.length).map(([k, t]) => `<label class="chip"><input type="checkbox" data-layer="${k}" ${st.layer === k ? 'checked' : ''}> ${t.chip}</label>`).join('')}
        ${Object.keys(D.areas || {}).length ? `<label class="chip"><input type="checkbox" data-opt="areas" ${st.areas ? 'checked' : ''}> Percelen</label>` : ''}
        ${Object.keys(D.voyages || {}).length ? `<label class="chip"><input type="checkbox" data-opt="voyages" ${st.voyages ? 'checked' : ''}> Reizen</label>` : ''}
        ${hasAddresses && !focusPerson ? `<label class="chip map-allyears" hidden title="Op straatniveau toont de kaart standaard ${STREET_WINDOW} jaar tot het gekozen jaar"><input type="checkbox" data-opt="allYears" ${st.allYears ? 'checked' : ''}> Alle jaren</label>` : ''}
      </div>
      <div class="map-time"${years.length ? '' : ' hidden'}>
        <button class="map-play" title="Afspelen door de tijd">▶</button>
        <input type="range" min="${minY}" max="${maxY}" value="${st.until}" step="1">
        <span class="map-year">t/m ${st.until}</span>
      </div>
      <div class="class-legend" hidden></div>
      <aside class="evidence" hidden></aside>
    </div>`;

  const panel = root.querySelector('.evidence');
  const map = L.map(root.querySelector('.map'), { zoomControl: true, attributionControl: true }).setView(D.config.map?.center || [52.2, 5.1], D.config.map?.zoom || 9);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18,
    className: 'paper-tiles',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);
  const areaLayer = L.layerGroup().addTo(map);
  const markers = L.layerGroup().addTo(map);
  const routeLayer = L.layerGroup().addTo(map);
  const voyageLayer = L.layerGroup().addTo(map);
  const legend = root.querySelector('.class-legend');

  const streetMode = () => hasAddresses && !st.layer && map.getZoom() >= STREET_ZOOM;
  const windowed = () => streetMode() && !st.allYears && !focusPerson;
  const inFilter = (e) => {
    if (!st.groups.includes(TYPES[e.type].group)) return false;
    if (e.year && e.year > st.until) return false;
    if (windowed() && (!e.year || e.year <= st.until - STREET_WINDOW)) return false;
    if (focusPerson) return ofFocus(e);
    if (st.direct && !e.people.some((id) => D.people[id]?.line === 'direct')) return false;
    if (st.branch && !e.people.some((id) => D.people[id]?.branch === st.branch)) return false;
    return true;
  };

  // vaderlijn: van de wortel steeds de vader, met de vroegste plaats per persoon
  const fatherLine = () => {
    const line = [];
    let id = D.config.root;
    const seen = new Set();
    while (id && D.people[id] && !seen.has(id)) {
      seen.add(id);
      line.push(id);
      const pf = (IX.parentsOf[id] || [])[0];
      id = pf?.fam.partners.find((x) => D.people[x]?.sex === 'M');
    }
    return line.reverse().map((pid) => {
      const facts = D.people[pid].facts.filter((f) => f.place && placeOf(f.place) && f.grade !== 'H');
      const order = (f) => (['birth', 'baptism'].includes(f.type) ? 0 : 1) * 10000 + (yearOf(f.date) || 9999);
      const f = facts.sort((a, b) => order(a) - order(b))[0];
      return f ? { id: pid, place: placeOf(f.place), year: yearOf(f.date) } : null;
    }).filter(Boolean);
  };

  let selected = null;
  let selectedArea = null;
  let selectedVoyage = focusVoyage ? focusVoyage.id : null;
  const weaker = (...gs) => gs.filter(Boolean).sort((a, b) => RANK[b] - RANK[a])[0];
  const fmt = (d) => String(d ?? '').replace(/(\d{4})-(\d{2})-(\d{2})/g, '$3-$2-$1').replace(/(\d{4})-(\d{2})(?!\d)/g, '$2-$1');
  const voyageOn = (v) => {
    if (focusPerson) return v.people.includes(focusPerson);
    if (st.direct && !v.people.some((id) => D.people[id]?.line === 'direct')) return false;
    if (st.branch && !v.people.some((id) => D.people[id]?.branch === st.branch)) return false;
    return true;
  };

  function drawVoyages() {
    voyageLayer.clearLayers();
    if (!st.voyages) return;
    for (const v of Object.values(D.voyages || {})) {
      if (!voyageOn(v)) continue;
      const on = selectedVoyage === v.id;
      const open = (e) => { L.DomEvent.stopPropagation(e); selectedVoyage = v.id; selected = null; selectedArea = null; openVoyage(v); draw(); };
      // knip af op het tijdfilter; via-punten volgen de stop ervoor
      let year = yearOf(v.from);
      const shown = [];
      for (const s of v.stops) {
        if (!s.via) year = yearOf(s.date) ?? year;
        if (year && year > st.until) break;
        shown.push(s);
      }
      while (shown.length && shown[shown.length - 1].via) shown.pop();
      let prev = null;
      let path = [];
      for (const s of shown) {
        path.push([s.lat, s.lon]);
        if (s.via) continue;
        if (prev) {
          const g = weaker(v.grade, prev.grade || v.grade, s.grade || v.grade);
          L.polyline(path, { color: VOYAGE_INK, weight: on ? 3.5 : 2, opacity: on ? 0.95 : selectedVoyage ? 0.25 : 0.7, dashArray: DASH[g], lineCap: 'round' })
            .bindTooltip(`${esc(v.title)} <span class="muted">${g}</span>`, { sticky: true, className: 'map-label' })
            .on('click', open).addTo(voyageLayer);
        }
        prev = s;
        path = [[s.lat, s.lon]];
      }
      for (const s of shown.filter((x) => !x.via)) {
        L.circleMarker([s.lat, s.lon], { radius: on ? 5 : 3.5, color: VOYAGE_INK, weight: 1.5, fillColor: '#fffdf8', fillOpacity: 1 })
          .bindTooltip(`${esc(s.place || s.name)}${s.date ? ` <span class="muted">${esc(fmt(s.date))}</span>` : ''}`, { direction: 'right', className: 'map-label' })
          .on('click', open).addTo(voyageLayer);
      }
    }
  }

  function openVoyage(v) {
    const proof = (x) => `${badge(x.grade || v.grade)} <span class="muted small">${(x.sources || []).map(sLink).join(', ')}</span>`;
    const stops = v.stops.filter((s) => !s.via).map((s) => `<li>
        <span class="me-year">${esc(fmt(s.date) || '?')}</span>
        <span class="me-who">${esc(s.place || s.name)}${s.event ? ` <span class="muted">· ${esc(s.event)}</span>` : ''}${s.note ? `<div class="muted small">${inline(s.note)}</div>` : ''} <span class="muted small">${(s.sources || []).map(sLink).join(', ')}</span></span>
        <span class="me-grade">${badge(s.grade || v.grade)}</span></li>`).join('');
    const facts = [['Schip', v.ship], ['Rang', v.rank], ['Commandant', v.commander]].filter(([, x]) => x)
      .map(([k, x]) => `<div><span class="muted">${k}:</span> ${esc(x)}</div>`).join('');
    panel.innerHTML = `
      <header><div><h2>${esc(v.title)}</h2>
      <div class="ev-years">${v.people.map((id) => `<a href="#/kaart/${id}">${esc(D.people[id]?.name || id)}</a>`).join(', ')} · ${esc(KIND_NL[v.kind] || v.kind)} · ${esc([fmt(v.from), fmt(v.to)].filter(Boolean).join(' – '))}</div></div>
      <button class="close" title="Sluiten (Esc)">×</button></header>
      <section>
        ${facts}
        <p>Aan boord / onderweg: ${proof(v)}</p>
        ${v.note ? `<p>${inline(v.note)}</p>` : ''}
        <h3>Stops</h3><ul class="map-events">${stops}</ul>
        <p class="muted small">Lijn: doorgetrokken = A, gestreept = I/S/F, gestippeld = H (de zwakste van reis en de twee stops). Tussenpunten op zee zijn getekend, niet uit een bron.</p>
      </section>`;
    panel.hidden = false;
    panel.querySelector('.close').addEventListener('click', () => { panel.hidden = true; selectedVoyage = null; draw(); });
  }
  function drawAreas() {
    areaLayer.clearLayers();
    if (!st.areas) return;
    for (const area of Object.values(D.areas || {})) {
      for (const ft of area.features) {
        const pr = ft.properties;
        const on = selectedArea === ft;
        L.geoJSON(ft, {
          style: {
            color: '#24211d',
            weight: on ? 2.5 : 1.4,
            dashArray: pr.grade === 'H' ? '5 4' : null,
            fillColor: '#24211d',
            fillOpacity: on ? 0.34 : 0.18,
          },
        })
          .bindTooltip(esc(pr.name), { sticky: true, className: 'map-label' })
          .on('click', (e) => { L.DomEvent.stopPropagation(e); selectedArea = ft; selected = null; selectedVoyage = null; openArea(area, ft); draw(); })
          .addTo(areaLayer);
      }
    }
  }

  function openArea(area, ft) {
    const pr = ft.properties;
    const history = area.history.map((h) => `<li>
        <span class="me-year">${esc(h.date)}</span>
        <span class="me-who">${inline(h.text)} <span class="muted small">${(h.sources || []).map(sLink).join(', ')}</span></span>
        <span class="me-grade">${badge(h.grade)}</span></li>`).join('');
    panel.innerHTML = `
      <header><div><h2>${esc(area.name)}</h2>
      ${area.title ? `<div class="ev-years">${inline(area.title)}</div>` : ''}
      <div class="muted small">${esc(pr.name)}${pr.hisgis ? ` · HisGIS ${esc(pr.hisgis)}` : ''}</div></div>
      <button class="close" title="Sluiten (Esc)">×</button></header>
      <section>
        ${pr.note ? `<p>${inline(pr.note)} ${badge(pr.grade)} <span class="muted small">${(pr.sources || []).map(sLink).join(', ')}</span></p>` : ''}
        ${history ? `<h3>Geschiedenis</h3><ul class="map-events">${history}</ul>` : ''}
        ${area.note ? `<p class="muted small">${inline(area.note)}</p>` : ''}
      </section>`;
    panel.hidden = false;
    panel.querySelector('.close').addEventListener('click', () => { panel.hidden = true; selectedArea = null; draw(); });
  }

  function draw() {
    if (!focusPerson) sessionStorage.setItem(STATE_KEY, JSON.stringify(st));
    ctx.saveView({ p: (!st.layer && !panel.hidden && selected) || '' });
    drawAreas();
    drawVoyages();
    markers.clearLayers();
    routeLayer.clearLayers();
    const theme = THEMES[st.layer];
    const street = streetMode();
    legend.hidden = !theme && !street;
    root.querySelector('.map-allyears')?.toggleAttribute('hidden', !street);
    if (theme) {
      drawTheme(theme);
      yearEl.textContent = `${st.until - THEME_WINDOW + 1}–${st.until}`;
    } else yearEl.textContent = windowed() ? `${st.until - STREET_WINDOW + 1}–${st.until}` : `t/m ${st.until}`;
    const byPlace = {};
    const byAddress = {};
    for (const e of theme ? [] : events.filter(inFilter)) {
      if (street && e.addr) (byAddress[e.addr.key] = byAddress[e.addr.key] || []).push(e);
      else (byPlace[e.place] = byPlace[e.place] || []).push(e);
    }
    if (street) drawAddresses(byAddress);
    for (const [name, list] of Object.entries(byPlace)) {
      const pl = D.places[name];
      const direct = list.some((e) => e.people.some((id) => D.people[id]?.line === 'direct'));
      const people = new Set(list.flatMap((e) => e.people));
      const r = street ? 7 + Math.sqrt(people.size) * 0.8 : 5 + Math.sqrt(people.size) * 3.2;
      const m = L.circleMarker([pl.lat, pl.lon], street ? {
        radius: r,
        color: '#24211d',
        weight: name === selected ? 2.5 : 1.2,
        dashArray: '3 3',
        fillColor: '#fffdf8',
        fillOpacity: 0.7,
      } : {
        radius: r,
        color: '#24211d',
        weight: name === selected ? 3 : 1.2,
        fillColor: direct ? '#24211d' : '#9a9184',
        fillOpacity: direct ? 0.78 : 0.55,
      }).addTo(markers);
      m.bindTooltip(street ? `${esc(name)} <span class="muted">${people.size} zonder adres op de kaart</span>` : `${esc(name)} <span class="muted">${people.size}</span>`, { permanent: !street && (name === selected || people.size >= (map.getZoom() >= 10 ? 2 : map.getZoom() >= 9 ? 6 : 12)), direction: 'right', offset: [r, 0], className: 'map-label' });
      m.on('click', () => { selected = name; selectedArea = null; selectedVoyage = null; openPlace(name, list); draw(); });
    }
    if (focusPerson) drawLifeRoute();
    else if (st.route && !street) {
      const pts = fatherLine().filter((p) => !p.year || p.year <= st.until);
      if (pts.length > 1) {
        L.polyline(pts.map((p) => [p.place.lat, p.place.lon]), { color: '#24211d', weight: 2.5, opacity: 0.85, dashArray: '6 6' }).addTo(routeLayer);
      }
      pts.forEach((p, i) => {
        L.marker([p.place.lat, p.place.lon], {
          icon: L.divIcon({ className: 'route-step', html: `<span title="${esc(D.people[p.id].name)}">${i + 1}</span>`, iconSize: [18, 18], iconAnchor: [-6, 22] }),
          interactive: false,
        }).addTo(routeLayer);
      });
    }
    if (selected && byPlace[selected] && !panel.hidden) openPlace(selected, byPlace[selected]);
    if (selected && byAddress[selected] && !panel.hidden) openAddress(byAddress[selected]);
  }

  function drawAddresses(byAddress) {
    const [from, to] = windowed() ? [st.until - STREET_WINDOW + 1, st.until] : [minY, maxY];
    legend.innerHTML = `<strong>Adressen</strong> <span class="muted">${windowed() ? `${from}–${to}` : `t/m ${st.until}`}</span>
      <div class="ramp"><span>${from}</span><i style="background:linear-gradient(90deg, ${rampColor(0)}, ${rampColor(1)})"></i><span>${to}</span></div>
      <div><i style="background:${rampColor(0.6)}"></i>huisnummer bekend</div>
      <div><i style="background:#fffdf8;border:2px solid ${rampColor(0.6)}"></i>alleen de straat</div>
      <div class="muted small">Kleur: het laatste jaar op dat adres; grootte: aantal personen. Gebeurtenissen zonder te plaatsen adres blijven bij de plaats. ${windowed() ? `Standaard ${STREET_WINDOW} jaar; zet Alle jaren aan voor alles tot het gekozen jaar.` : ''}</div>`;
    for (const [key, list] of Object.entries(byAddress)) {
      const a = list[0].addr;
      const people = new Set(list.flatMap((e) => e.people));
      const last = Math.max(...list.map((e) => e.year || from));
      const color = rampColor((last - from) / Math.max(1, to - from));
      const r = 4 + Math.sqrt(people.size) * 2.4;
      const on = selected === key;
      const house = a.precision === 'house';
      L.circleMarker([a.lat, a.lon], {
        radius: r,
        color: house ? '#24211d' : color,
        weight: on ? 3 : house ? 1 : 2.5,
        fillColor: house ? color : '#fffdf8',
        fillOpacity: house ? 0.92 : 0.85,
      })
        .bindTooltip(`${esc(a.now || list[0].address)} <span class="muted">${people.size}</span>`, { direction: 'right', offset: [r, 0], className: 'map-label' })
        .on('click', (ev) => { L.DomEvent.stopPropagation(ev); selected = key; selectedArea = null; selectedVoyage = null; openAddress(list); draw(); })
        .addTo(markers);
    }
  }

  function openAddress(list) {
    const a = list[0].addr;
    const written = [...new Set(list.map((e) => e.address))];
    const rows = [...list].sort((x, y) => (x.year || 9999) - (y.year || 9999)).map((e) => `<li>
        <span class="me-year">${e.year || '?'}</span>
        <span class="me-who">${e.people.map((id) => `<a href="#/plaatsen/${id}" title="Verhuizingen op de kaart">${esc(D.people[id].name)}</a>`).join(' × ')} <span class="muted">· ${esc(TYPES[e.type].label)}${e.value ? ` · ${esc(e.value)}` : ''}</span>${written.length > 1 ? ` <span class="me-addr">${esc(e.address)}</span>` : ''}</span>
        <span class="me-grade">${badge(e.grade)}</span></li>`).join('');
    const people = new Set(list.flatMap((e) => e.people));
    panel.innerHTML = `
      <header><div><h2>${esc(a.now || written[0])}</h2>
      <div class="ev-years">${esc(list[0].place)} · ${people.size} ${people.size === 1 ? 'persoon' : 'personen'}</div>
      <div class="muted small">${written.length === 1 && written[0] !== a.now ? `In de bron: ${esc(written[0])} · ` : ''}${PRECISION_NL[a.precision]} · ${esc(a.via || '')}${a.checked ? '' : ' · nog niet gecontroleerd'}</div>
      ${a.alternatives?.length ? `<div class="muted small">Kan ook zijn: ${a.alternatives.map(esc).join('; ')}</div>` : ''}</div>
      <button class="close" title="Sluiten (Esc)">×</button></header>
      <section><ul class="map-events">${rows}</ul>
      <p class="muted small">Klik een naam om de verhuizingen van die persoon op de kaart te zien.</p></section>`;
    panel.hidden = false;
    panel.querySelector('.close').addEventListener('click', () => { panel.hidden = true; selected = null; draw(); });
  }

  // levensloop: gebeurtenissen met jaar, op volgorde, opeenvolgende gelijke plaatsen samengevoegd
  const lifeSteps = (street = false) => {
    const steps = [];
    const mine = events.filter((x) => ofFocus(x) && x.year).sort((a, b) => a.year - b.year);
    const addressed = new Set(street ? mine.filter((x) => x.addr).map((x) => x.place) : []);
    for (const e of mine) {
      if (street && !e.addr && addressed.has(e.place) && steps.at(-1)?.place === e.place) { steps.at(-1).events.push(e); continue; }
      const at = street && e.addr ? { key: e.addr.key, lat: e.addr.lat, lon: e.addr.lon, label: e.addr.now || e.address } : { key: e.place, lat: D.places[e.place].lat, lon: D.places[e.place].lon, label: e.place };
      if (steps.at(-1)?.at.key === at.key) steps.at(-1).events.push(e);
      else steps.push({ place: e.place, at, year: e.year, events: [e] });
    }
    return steps;
  };
  function drawLifeRoute() {
    const street = streetMode();
    const steps = lifeSteps(street).filter((x) => x.year <= st.until && x.events.some(inFilter));
    if (steps.length > 1) L.polyline(steps.map((x) => [x.at.lat, x.at.lon]), { color: '#24211d', weight: 2.5, opacity: 0.85, dashArray: '6 6' }).addTo(routeLayer);
    steps.forEach((x, i) => {
      L.marker([x.at.lat, x.at.lon], {
        icon: L.divIcon({ className: 'route-step', html: `<span title="${esc(x.at.label)} ${x.year}">${i + 1}</span>`, iconSize: [18, 18], iconAnchor: [-6, 22] }),
        interactive: false,
      }).addTo(routeLayer);
    });
  }
  const eventLabel = (e) => {
    const kid = !e.people.includes(focusPerson);
    const who = kid ? `kind ${D.people[e.people[0]].name.split(' ')[0]} ` : '';
    const other = e.people.filter((id) => id !== focusPerson).map((id) => D.people[id].name);
    return `${who}${TYPES[e.type].label}${!kid && other.length ? ` met ${other.join(', ')}` : ''}${e.value ? ` · ${e.value}` : ''}`;
  };
  function openPerson() {
    const p = D.people[focusPerson];
    const steps = lifeSteps(streetMode());
    const undated = events.filter((x) => ofFocus(x) && !x.year);
    const row = (e) => `<li data-place="${esc(e.place)}"${e.addr ? ` data-lat="${e.addr.lat}" data-lon="${e.addr.lon}"` : ''}>
        <span class="me-year">${/vóór|voor/.test(String(e.date)) && e.year ? `vóór ${e.year}` : /ca\./.test(String(e.date)) && e.year ? `ca. ${e.year}` : e.year || '?'}</span>
        <span class="me-who"><a href="#" class="me-place">${esc(e.place)}</a> <span class="muted">· ${esc(eventLabel(e))}</span>${e.address ? ` <span class="me-addr">${e.addr ? `<a href="#" class="me-street" title="Op de kaart, op straatniveau">${esc(e.address)}</a>` : esc(e.address)}</span>` : ''}</span>
        <span class="me-grade">${badge(e.grade)}</span></li>`;
    panel.innerHTML = `
      <header><div><h2>${esc(p.name)}</h2><div class="ev-years">${esc(ctx.lifespan(p))} · ${((n) => `${n} ${n === 1 ? 'plaats' : 'plaatsen'}`)(new Set([...steps.map((x) => x.place), ...undated.map((x) => x.place)]).size)}</div>
      <div class="small"><a href="#/persoon/${p.id}">Persoon</a> · <a href="#/kaart/${p.id}">Persoonskaart</a></div></div>
      <button class="close" title="Sluiten (Esc)">×</button></header>
      <section>
        ${steps.length || undated.length ? `<ul class="map-events person-steps">${steps.map((x, i) => x.events.map((e, j) => row(e).replace('<span class="me-year">', `<span class="me-year">${j ? '' : `<b class="step-no">${i + 1}</b> `}`)).join('')).join('')}${undated.map(row).join('')}</ul>
        <p class="muted small">Nummers volgen de stippellijn op de kaart. Doop of geboorte van kinderen telt mee als plek waar het gezin woonde.</p>` : '<p class="muted">Geen gebeurtenissen met een bekende plaats.</p>'}
      </section>`;
    panel.hidden = false;
    panel.querySelector('.close').addEventListener('click', () => { panel.hidden = true; });
    panel.querySelectorAll('.me-place').forEach((a) => a.addEventListener('click', (ev) => {
      ev.preventDefault();
      const pl = D.places[a.closest('li').dataset.place];
      map.flyTo([pl.lat, pl.lon], Math.max(map.getZoom(), 11));
    }));
    panel.querySelectorAll('.me-street').forEach((a) => a.addEventListener('click', (ev) => {
      ev.preventDefault();
      const li = a.closest('li');
      map.flyTo([Number(li.dataset.lat), Number(li.dataset.lon)], Math.max(map.getZoom(), 15));
    }));
  }

  function themeItems(theme, until = st.until) {
    return theme.items.filter((j) => j.year > until - THEME_WINDOW && j.year <= until)
      .filter((j) => !st.direct || D.people[j.person]?.line === 'direct')
      .filter((j) => !st.branch || D.people[j.person]?.branch === st.branch);
  }

  function drawTheme(theme) {
    legend.innerHTML = `<strong>${theme.title}</strong> <span class="muted">${st.until - THEME_WINDOW + 1}–${st.until}</span>
      ${theme.keys.map((k) => `<div><i style="background:${k.color}"></i>${k.name}</div>`).join('')}
      <div class="muted small">${theme.note}</div>`;
    const byPlace = {};
    for (const j of themeItems(theme)) (byPlace[j.place] = byPlace[j.place] || []).push(j);
    for (const [name, list] of Object.entries(byPlace)) {
      const pl = D.places[name];
      const perPerson = new Map();
      for (const j of list) if (!perPerson.has(j.person) || j.year < perPerson.get(j.person).year) perPerson.set(j.person, j);
      const own = [...perPerson.values()];
      const r = 6 + Math.sqrt(own.length) * 4;
      const split = theme.keys.map((k) => [k, own.filter((j) => j.key === k).length]).filter(([, n]) => n);
      const mean = own.reduce((n, j) => n + j.key.order, 0) / own.length;
      const top = Math.max(...split.map(([, n]) => n));
      const key = split.filter(([, n]) => n === top).map(([k]) => k).sort((a, b) => (theme.ordinal ? Math.abs(a.order - mean) - Math.abs(b.order - mean) : a.order - b.order))[0];
      L.circleMarker([pl.lat, pl.lon], { radius: r, color: '#24211d', weight: name === selected ? 3 : 1.2, fillColor: key.color, fillOpacity: 0.9 })
        .bindTooltip(`<strong>${esc(name)}</strong> <span class="muted">${own.length} ${own.length === 1 ? 'persoon' : 'personen'}</span><br>${split.map(([k, n]) => `${n} ${k.name.toLowerCase()}`).join(', ')}`, { direction: 'right', offset: [r, 0], className: 'map-label' })
        .on('click', () => { selected = name; selectedArea = null; selectedVoyage = null; openThemePlace(theme, name, list); draw(); })
        .addTo(markers);
    }
    if (selected && byPlace[selected] && !panel.hidden) openThemePlace(theme, selected, byPlace[selected]);
  }

  function openThemePlace(theme, name, list) {
    const items = [...list].sort((a, b) => a.key.order - b.key.order || a.year - b.year);
    panel.innerHTML = `
      <header><div><h2>${esc(name)}</h2><div class="ev-years">${theme.panel} ${st.until - THEME_WINDOW + 1}–${st.until}</div></div>
      <button class="close" title="Sluiten (Esc)">×</button></header>
      <section><ul class="map-events">${items.map((j) => `<li>
        <span class="me-year">${j.year}</span>
        <span class="me-who"><a href="#/kaart/${j.person}">${esc(D.people[j.person].name)}</a> <span class="muted">· ${esc(j.value)}</span><div class="muted small">${j.derived ? `plaats afgeleid (${esc(j.derived)}) · ` : ''}<i class="swatch-sq" style="background:${j.key.color}"></i>${esc(theme.ordinal ? j.detail : `${j.key.name} · ${j.detail}`)}</div></span>
        <span class="me-grade">${badge(j.grade)}</span></li>`).join('')}</ul>
      <p class="muted small"><a href="${theme.link[0]}">${theme.link[1]} →</a></p></section>`;
    panel.hidden = false;
    panel.querySelector('.close').addEventListener('click', () => { panel.hidden = true; selected = null; draw(); });
  }

  function openPlace(name, list) {
    const pl = D.places[name];
    const rows = Object.entries(GROUPS).map(([g, label]) => {
      const merged = new Map();
      for (const e of list.filter((x) => TYPES[x.type].group === g)) {
        const k = `${e.people.join('|')}#${e.value || ''}#${e.address || ''}`;
        const m = merged.get(k);
        if (!m) { merged.set(k, { ...e, types: [e.type], years: [e.year] }); continue; }
        if (!m.types.includes(e.type)) m.types.push(e.type);
        m.years.push(e.year);
        if ((GRADE_RANK[e.grade] ?? 9) < (GRADE_RANK[m.grade] ?? 9)) m.grade = e.grade;
      }
      const items = [...merged.values()].map((m) => {
        const ys = [...new Set(m.years.filter(Boolean))].sort((a, b) => a - b);
        const kinds = g !== 'lived' && (m.types.length > 1 || m.types[0] !== GROUP_HEAD[g]) ? m.types.map((t) => TYPES[t].label).join(', ') : '';
        return { ...m, year: ys[0] || null, yearText: ys.length ? (ys.length > 1 ? `${ys[0]}–${ys.at(-1)}` : `${ys[0]}`) : '?', kinds };
      }).sort((a, b) => (a.year || 9999) - (b.year || 9999));
      if (!items.length) return '';
      return `<h3>${label} (${items.length})</h3><ul class="map-events">${items.map((e) => `<li>
        <span class="me-year">${e.yearText}</span>
        <span class="me-who">${e.people.map((id) => `<a href="#/kaart/${id}">${esc(D.people[id].name)}</a>`).join(' × ')}${e.kinds ? ` <span class="muted">· ${esc(e.kinds)}</span>` : ''}${e.value ? ` <span class="muted">· ${esc(e.value)}</span>` : ''}${e.address ? ` <span class="me-addr">${esc(e.address)}</span>` : ''}</span>
        <span class="me-grade">${badge(e.grade)}</span></li>`).join('')}</ul>`;
    }).join('');
    const ppl = new Set(list.flatMap((e) => e.people));
    panel.innerHTML = `
      <header><div><h2>${esc(name)}</h2><div class="ev-years">${ppl.size} ${ppl.size === 1 ? 'persoon' : 'personen'} · ${list.length} gebeurtenis${list.length === 1 ? '' : 'sen'}</div>
      <div class="muted small">${esc(pl.found || '')}${pl.checked ? '' : ' · ligging nog niet gecontroleerd'}</div>
      ${!streetMode() && list.some((e) => e.addr) ? `<div class="small"><a href="#" class="to-streets">Adressen op de kaart (${new Set(list.filter((e) => e.addr).map((e) => e.addr.key)).size}) →</a></div>` : ''}
      ${focusPerson ? `<div class="small"><a href="#" class="back-person">← ${esc(D.people[focusPerson].name)}</a></div>` : ''}</div>
      <button class="close" title="Sluiten (Esc)">×</button></header>
      <section>${rows}</section>`;
    panel.hidden = false;
    panel.querySelector('.close').addEventListener('click', () => { panel.hidden = true; selected = null; draw(); });
    panel.querySelector('.back-person')?.addEventListener('click', (ev) => { ev.preventDefault(); selected = null; openPerson(); draw(); });
    panel.querySelector('.to-streets')?.addEventListener('click', (ev) => {
      ev.preventDefault();
      const pts = list.filter((e) => e.addr).map((e) => [e.addr.lat, e.addr.lon]);
      panel.hidden = true;
      selected = null;
      const b = L.latLngBounds(pts);
      map.flyTo(b.getCenter(), Math.min(16, Math.max(STREET_ZOOM, map.getBoundsZoom(b, false, L.point(60, 60)))));
    });
  }

  function busyWindow(theme) {
    if (themeItems(theme).length) return;
    let best = st.until;
    let most = -1;
    for (let y = minY; y <= maxY; y += 5) {
      const n = themeItems(theme, y).length;
      if (n > most) { most = n; best = y; }
    }
    st.until = best;
    root.querySelector('.map-time input').value = best;
  }

  function fitNL(theme) {
    const nl = theme.items.map((j) => D.places[j.place]).filter((p) => p.lat > 50.7 && p.lat < 53.6 && p.lon > 3.3 && p.lon < 7.3);
    if (nl.length) map.fitBounds(L.latLngBounds(nl.map((p) => [p.lat, p.lon])), { padding: [80, 80] });
  }

  // ---------- bediening ----------
  root.querySelector('.map-toolbar').addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.group) st.groups = [...root.querySelectorAll('[data-group]:checked')].map((x) => x.dataset.group);
    if (t.dataset.opt) st[t.dataset.opt] = t.checked;
    if (t.dataset.layer) {
      st.layer = t.checked ? t.dataset.layer : '';
      root.querySelectorAll('[data-layer]').forEach((x) => { if (x !== t) x.checked = false; });
      selected = null;
      if (st.layer) { busyWindow(THEMES[st.layer]); fitNL(THEMES[st.layer]); }
    }
    if (t.classList.contains('map-branch')) st.branch = t.value;
    draw();
  });
  const slider = root.querySelector('.map-time input');
  const yearEl = root.querySelector('.map-year');
  const setYear = (y) => { st.until = y; slider.value = y; draw(); };
  slider.addEventListener('input', () => setYear(Number(slider.value)));
  let timer = null;
  const playBtn = root.querySelector('.map-play');
  playBtn.addEventListener('click', () => {
    if (timer) { clearInterval(timer); timer = null; playBtn.textContent = '▶'; return; }
    if (st.until >= maxY) setYear(minY);
    playBtn.textContent = '❚❚';
    timer = setInterval(() => {
      if (!document.body.contains(playBtn) || st.until >= maxY) { clearInterval(timer); timer = null; playBtn.textContent = '▶'; return; }
      setYear(Math.min(maxY, st.until + 5));
    }, 220);
  });
  const onKey = (e) => {
    if (!document.body.contains(panel)) return document.removeEventListener('keydown', onKey);
    if (e.key === 'Escape' && !panel.hidden) { panel.hidden = true; selected = null; selectedArea = null; selectedVoyage = null; draw(); }
  };
  document.addEventListener('keydown', onKey);

  let wasStreet = false;
  let autoJump = null;
  map.on('zoomend', () => {
    const street = streetMode();
    if (street && !wasStreet && windowed()) busyStreetWindow();
    if (!street && wasStreet && autoJump && st.until === autoJump.to) { st.until = autoJump.from; root.querySelector('.map-time input').value = st.until; }
    if (!street) autoJump = null;
    if (street !== wasStreet && focusPerson && !panel.hidden && !selected) openPerson();
    wasStreet = street;
    draw();
  });
  function busyStreetWindow() {
    const b = map.getBounds();
    const shown = (until) => events.filter((e) => e.addr && e.year && e.year <= until && e.year > until - STREET_WINDOW && b.contains([e.addr.lat, e.addr.lon]) && st.groups.includes(TYPES[e.type].group) && (!st.direct || e.people.some((id) => D.people[id]?.line === 'direct')) && (!st.branch || e.people.some((id) => D.people[id]?.branch === st.branch))).length;
    if (shown(st.until)) return;
    let best = st.until;
    let most = 0;
    for (let y = minY + STREET_WINDOW - 1; y <= maxY; y++) { const n = shown(y); if (n > most) { most = n; best = y; } }
    autoJump = { from: st.until, to: best };
    st.until = best;
    root.querySelector('.map-time input').value = best;
  }
  if (st.layer) busyWindow(THEMES[st.layer]);
  draw();
  const all = Object.values(D.places).filter((p) => events.some((e) => D.places[e.place] === p && (!focusPerson || ofFocus(e))));
  if (focusPerson) openPerson();
  const area = focusArea && D.areas?.[focusArea];
  const v = ctx.view;
  const restored = v.z && Number.isFinite(Number(v.lat)) && Number.isFinite(Number(v.lng));
  if (restored) map.setView([Number(v.lat), Number(v.lng)], Number(v.z), { animate: false });
  if (streetMode()) { wasStreet = true; if (windowed()) busyStreetWindow(); if (focusPerson) openPerson(); draw(); }
  if (focusVoyage) {
    if (!restored) map.fitBounds(L.latLngBounds(focusVoyage.stops.map((s) => [s.lat, s.lon])), { paddingTopLeft: [60, 80], paddingBottomRight: [500, 80] });
    openVoyage(focusVoyage);
  } else if (restored) {
    if (v.p && !st.layer) {
      const list = events.filter((e) => e.place === v.p && inFilter(e));
      if (list.length) { selected = v.p; openPlace(v.p, list); draw(); panel.scrollTop = Number(v.es) || 0; }
    }
  } else if (area) {
    map.fitBounds(L.geoJSON({ type: 'FeatureCollection', features: area.features }).getBounds(), { padding: [60, 60] });
  } else if (st.layer) fitNL(THEMES[st.layer]);
  else if (focusPerson && all.length) map.fitBounds(L.latLngBounds(all.map((p) => [p.lat, p.lon])), { paddingTopLeft: [60, 80], paddingBottomRight: [500, 80], maxZoom: 11 });
  else if (all.length) map.fitBounds(L.latLngBounds(all.map((p) => [p.lat, p.lon])), { padding: [60, 60] });
  const saveMap = () => {
    const c = map.getCenter();
    ctx.saveView({ lat: c.lat.toFixed(5), lng: c.lng.toFixed(5), z: map.getZoom() });
  };
  map.on('moveend', saveMap);
  saveMap();
  panel.addEventListener('scroll', () => ctx.saveView({ es: Math.round(panel.scrollTop) || '' }), { passive: true });
}
