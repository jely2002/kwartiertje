import { renderEvidence } from '/viewer/evidence.js';
import { classify } from '/viewer/beroepen.js';

const W = 208;
const H = 92;
const GX = 32;
const ROW = 156;
const TRAIL_KEY = 'focus.trail';
const SETTINGS_KEY = 'focus.settings';
const MS = 450;

const dateKey = (d) => { const m = String(d ?? '').match(/(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/); return m ? `${m[1]}-${m[2] || '00'}-${m[3] || '00'}` : ''; };

export function latestOccupation(p, overrides = {}) {
  const jobs = p.facts.filter((f) => f.type === 'occupation' && f.value);
  const real = jobs.filter((f) => classify(f.value, overrides) !== null);
  const pool = real.length ? real : jobs;
  return pool
    .map((f, i) => ({ f, i, key: dateKey(f.date) }))
    .sort((a, b) => b.key.localeCompare(a.key) || 'AIFSH'.indexOf(a.f.grade) - 'AIFSH'.indexOf(b.f.grade) || a.i - b.i)[0]?.f;
}

export function familyHelpers(D, IX) {
  const year = (id) => {
    const f = (D.people[id]?.facts || []).find((x) => ['birth', 'baptism'].includes(x.type) && x.grade !== 'H' && /\d{4}/.test(String(x.date ?? '')));
    return f ? Number(String(f.date).match(/\d{4}/)[0]) : 9999;
  };
  const byBirth = (a, b) => year(a) - year(b);
  const parentFam = (id) => (IX.parentsOf[id] || [])[0];
  const ordered = (fam) => fam.partners.filter((p) => D.people[p]).sort((a, b) => (D.people[a].sex === 'F') - (D.people[b].sex === 'F'));
  const siblings = (id) => {
    const pf = parentFam(id);
    return pf ? pf.fam.children.map((c) => c.person).filter((c) => c !== id && D.people[c]).sort(byBirth) : [];
  };
  const kids = (id) => (IX.partnerIn[id] || []).flatMap((f) => f.children.map((c) => c.person)).filter((c) => D.people[c]);
  // Hoe vaak iemand in de kwartierstaat van id voorkomt; meer dan één keer is kwartierverlies.
  const ancestorCounts = (id) => {
    const n = new Map();
    const walk = (x, below) => (parentFam(x)?.fam.partners || []).forEach((p) => {
      if (!D.people[p] || below.has(p)) return;
      n.set(p, (n.get(p) || 0) + 1);
      walk(p, new Set([...below, p]));
    });
    walk(id, new Set([id]));
    return n;
  };
  return { year, byBirth, parentFam, ordered, siblings, kids, ancestorCounts };
}

export function mountFocus(root, ctx, startId) {
  const { D, IX, esc, badge, lifespan } = ctx;
  const F = familyHelpers(D, IX);

  root.innerHTML = `
    <div class="board focusview" tabindex="0">
      <div class="world"><svg class="edges" width="1" height="1"></svg><div class="cards"></div><div class="badges"></div></div>
      <div class="board-toolbar">
        <div class="board-find">
          <input type="search" placeholder="Ga naar persoon…" autocomplete="off">
          <div class="board-hits" hidden></div>
        </div>
        <button data-act="root" title="Naar ${esc(D.people[D.config.root]?.name || 'begin')}">Begin</button>
        <button data-act="evidence" title="Bewijs van de middelste persoon (spatie)">Bewijs</button>
        <a class="tb-link" data-act="link" href="#/verband">Verband…</a>
        <a class="tb-link" data-act="places" href="#/plaatsen" title="Plaatsen van de middelste persoon op de kaart">Plaatsen</a>
        <span class="tb-sep"></span>
        <label class="tb-set" title="Hoeveel generaties voorouders boven de middelste persoon">Voorouders
          <select data-set="up">${[1, 2, 3, 4, 5].map((n) => `<option value="${n}">${n}</option>`).join('')}</select></label>
        <label class="tb-set" title="Kinderen onder de middelste persoon tonen"><input type="checkbox" data-set="kids"> Kinderen</label>
        <label class="tb-set" title="Broers en zussen naast de middelste persoon tonen"><input type="checkbox" data-set="sibs"> Broers/zussen</label>
      </div>
      <nav class="trail"></nav>
      <div class="board-legend">
        <span><svg width="34" height="8"><line class="e-A" x1="0" y1="4" x2="34" y2="4"/></svg>A origineel</span>
        <span><svg width="34" height="8"><line class="e-I" x1="0" y1="4" x2="34" y2="4"/></svg>I index</span>
        <span><svg width="34" height="8"><line class="e-S" x1="0" y1="4" x2="34" y2="4"/></svg>S secundair</span>
        <span><svg width="34" height="8"><line class="e-F" x1="0" y1="4" x2="34" y2="4"/></svg>F familie</span>
        <span><svg width="34" height="8"><line class="e-H" x1="0" y1="4" x2="34" y2="4"/></svg>H hypothese</span>
        <span><b class="pc-times">2×</b>vaker voorouder</span>
      </div>
      <div class="board-hint">Klik een kaart om erheen te gaan · ↑ vader · ↓ kind · ← → broers en zussen · spatie voor het bewijs</div>
      <aside class="evidence" hidden></aside>
    </div>`;

  const board = root.querySelector('.board');
  const world = root.querySelector('.world');
  const svg = root.querySelector('.edges');
  const cardsEl = root.querySelector('.cards');
  const badgesEl = root.querySelector('.badges');
  const trailEl = root.querySelector('.trail');
  const panel = root.querySelector('.evidence');
  const linkBtn = root.querySelector('[data-act=link]');
  const placesBtn = root.querySelector('[data-act=places]');

  let focus = null;
  let placed = new Map();
  let lastSib = null;
  const cardEl = new Map();
  let trail = JSON.parse(sessionStorage.getItem(TRAIL_KEY) || '[]').filter((id) => D.people[id]);
  const settings = { up: 2, kids: true, sibs: true, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') };
  root.querySelector('[data-set=up]').value = String(settings.up);
  root.querySelector('[data-set=kids]').checked = settings.kids;
  root.querySelector('[data-set=sibs]').checked = settings.sibs;
  root.querySelector('.board-toolbar').addEventListener('change', (e) => {
    const key = e.target.dataset.set;
    if (!key) return;
    settings[key] = e.target.type === 'checkbox' ? e.target.checked : Number(e.target.value);
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    board.focus({ preventScroll: true });
    go(focus, { animate: true });
  });

  // ---------- indeling rond één persoon ----------
  function layout(fid) {
    const nodes = new Map();
    const put = (id, x, y, role, gen = 0) => {
      if (!D.people[id] || nodes.has(id)) return;
      nodes.set(id, { x, y, role, gen });
    };
    put(fid, 0, 0, 'focus');

    const G = settings.up;
    const unit = W + GX;
    const slots = (id, g, i) => {
      if (g > G) return;
      const pf = F.parentFam(id);
      if (!pf) return;
      const ps = F.ordered(pf.fam);
      ps.forEach((p, j) => {
        const slot = 2 * i + (ps.length === 2 ? j : D.people[p].sex === 'F' ? 1 : 0);
        const x = (slot + 0.5 - 2 ** (g - 1)) * 2 ** (G - g) * Math.max(unit, G === 1 ? 2 * unit : unit);
        put(p, x, -g * ROW, g === 1 ? 'parent' : 'grand', g);
        slots(p, g + 1, slot);
      });
    };
    slots(fid, 1, 0);

    const fams = IX.partnerIn[fid] || [];
    const knots = [];
    let right = 0;
    let left = 0;
    fams.forEach((fam, i) => {
      const other = fam.partners.find((p) => p !== fid && D.people[p]);
      if (!other || nodes.has(other)) {
        knots.push({ fam, x: W / 2 });
        return;
      }
      const toRight = i % 2 === 0;
      const x = toRight ? (right += W + 56) : (left -= W + 56);
      put(other, x, 0, 'partner');
      knots.push({ fam, x: toRight ? (W + x) / 2 : (x + W) / 2 });
    });

    let cursor = -Infinity;
    if (settings.kids) knots.sort((a, b) => a.x - b.x).forEach(({ fam, x }) => {
      const kids = fam.children.map((c) => c.person).filter((c) => D.people[c] && !nodes.has(c)).sort(F.byBirth);
      if (!kids.length) return;
      const width = kids.length * (W + GX) - GX;
      const start = Math.max(x - width / 2, cursor);
      kids.forEach((c, i) => put(c, start + i * (W + GX), ROW, 'child'));
      cursor = start + width + GX * 2;
    });

    const sibs = settings.sibs ? F.siblings(fid).filter((s) => !nodes.has(s)) : [];
    return { nodes, sibs };
  }

  // ---------- kaarten ----------
  const sourceCount = (p) => {
    const s = new Set();
    p.facts.forEach((f) => (f.sources || []).forEach((x) => s.add(x)));
    (IX.parentsOf[p.id] || []).forEach(({ link }) => (link.sources || []).forEach((x) => s.add(x)));
    return s.size;
  };
  const subline = (p) => {
    const b = p.facts.filter((f) => ['birth', 'baptism'].includes(f.type) && f.place && f.grade !== 'H').sort((a, b) => 'AIFSH'.indexOf(a.grade) - 'AIFSH'.indexOf(b.grade))[0];
    const occ = latestOccupation(p, D.config.occupations || {});
    return [b?.place, occ?.value].filter(Boolean).join(' · ');
  };
  const more = (id, role, gen) => {
    if ((role === 'grand' || role === 'parent') && gen === settings.up && F.parentFam(id)) return '<span class="more up" title="Heeft ouders">▲</span>';
    if (role === 'child' || (role === 'focus' && !settings.kids)) {
      const n = F.kids(id).length;
      return n ? `<span class="more down" title="${n} kind${n === 1 ? '' : 'eren'}">▼ ${n}</span>` : '';
    }
    if (role === 'partner' && F.parentFam(id)) return '<span class="more up" title="Heeft ouders">▲</span>';
    return '';
  };
  const rootCounts = F.ancestorCounts(D.config.root);
  let focusCounts = new Map();
  const timesBadge = (id, role) => {
    const isAncestor = role === 'parent' || role === 'grand';
    const n = (isAncestor ? focusCounts : role === 'focus' ? rootCounts : null)?.get(id) || 0;
    if (n < 2) return '';
    const whose = D.people[isAncestor ? focus : D.config.root]?.name || '';
    return `<b class="pc-times" title="Komt ${n} keer voor in de kwartierstaat van ${esc(whose)} (kwartierverlies)">${n}×</b>`;
  };
  const cardHtml = (p, role, gen) => {
    const n = sourceCount(p);
    const pic = p.portrait ? `<img class="pc-portrait" src="/scans/${p.portrait.file.split('/').map(encodeURIComponent).join('/')}" alt="" style="object-position:${esc(p.portrait.position || '50% 35%')}">` : '';
    return `${pic}${timesBadge(p.id, role)}<div class="pc-name">${esc(p.name)}</div>
      <div class="pc-years">${esc(lifespan(p)) || '&nbsp;'}</div>
      <div class="pc-sub">${esc(subline(p)) || '&nbsp;'}</div>
      <div class="pc-foot">${more(p.id, role, gen) || '<span></span>'}<span>${n} bron${n === 1 ? '' : 'nen'}</span></div>`;
  };
  const cardClass = (p, role) => ['pcard', `r-${role}`, p.line || '', p.id === D.config.root ? 'root' : '', p._possiblyLiving ? 'living' : '', role !== 'focus' && trail.includes(p.id) ? 'on-trail' : ''].join(' ');

  // ---------- lijnen en graden ----------
  function drawEdges(nodes, sibBox) {
    const parts = [];
    const tags = [];
    const drawnParents = {};
    for (const fam of Object.values(D.families)) {
      if (!fam.partners.some((id) => nodes.has(id))) continue;
      for (const c of fam.children) if (nodes.has(c.person)) drawnParents[c.person] = (drawnParents[c.person] || 0) + 1;
    }
    for (const fam of Object.values(D.families)) {
      const ps = fam.partners.filter((id) => nodes.has(id)).sort((a, b) => nodes.get(a).x - nodes.get(b).x);
      const kids = fam.children.filter((c) => nodes.has(c.person));
      if (!ps.length) continue;
      let kx;
      let ky;
      if (ps.length === 2 && Math.abs(nodes.get(ps[0]).y - nodes.get(ps[1]).y) < 1) {
        const [a, b] = ps.map((id) => nodes.get(id));
        const y = a.y + H / 2;
        parts.push(`<path class="union e-${fam.union?.grade || 'H'}" d="M${a.x + W},${y} H${b.x}"/>`);
        kx = (a.x + W + b.x) / 2;
        ky = y;
        parts.push(`<circle class="knot" cx="${kx}" cy="${ky}" r="3.5"/>`);
      } else {
        const a = nodes.get(ps[0]);
        kx = a.x + W / 2;
        ky = a.y + H;
      }
      for (const c of kids) {
        const n = nodes.get(c.person);
        const cx = n.x + W / 2;
        const mid = n.y - 26;
        parts.push(`<path class="child e-${c.grade}" d="M${kx},${ky} V${mid} H${cx} V${n.y}"/>`);
        tags.push(drawnParents[c.person] > 1 ? { x: kx, y: (ky + mid) / 2, grade: c.grade } : { x: cx, y: n.y - 13, grade: c.grade });
      }
      if (sibBox && kids.some((c) => c.person === focus)) {
        const sx = sibBox.x + sibBox.w / 2;
        parts.push(`<path class="child sibs" d="M${kx},-26 H${sx} V${sibBox.y}"/>`);
      }
    }
    svg.innerHTML = parts.join('');
    badgesEl.innerHTML = tags.map((t) => `<span class="edge-grade" style="transform:translate(${t.x}px,${t.y}px)">${badge(t.grade)}</span>`).join('');
  }

  // ---------- beeld ----------
  function fitTo(nodes, sibBox) {
    const xs = [...nodes.values()].flatMap((n) => [n.x, n.x + W]);
    const ys = [...nodes.values()].flatMap((n) => [n.y, n.y + H]);
    if (sibBox) xs.push(sibBox.x, sibBox.x + sibBox.w), ys.push(sibBox.y, sibBox.y + sibBox.h);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const r = board.getBoundingClientRect();
    const panelW = panel.hidden ? 0 : panel.offsetWidth;
    const top = 110;
    const bottom = 90;
    const availW = r.width - panelW - 80;
    const availH = r.height - top - bottom;
    const k = Math.min(1, availW / (x1 - x0), availH / (y1 - y0));
    const tx = (availW + 80 - (x1 - x0) * k) / 2 - x0 * k;
    const ty = top + (availH - (y1 - y0) * k) / 2 - y0 * k;
    world.style.transform = `translate(${tx}px,${ty}px) scale(${k})`;
    world.style.setProperty('--unzoom', Math.min(2.2, 1 / k));
  }

  function go(fid, { animate = true } = {}) {
    if (!D.people[fid]) fid = D.config.root;
    const from = placed.get(fid);
    const { nodes, sibs } = layout(fid);
    focus = fid;
    focusCounts = F.ancestorCounts(fid);

    const i = trail.indexOf(fid);
    trail = i >= 0 ? trail.slice(0, i + 1) : [...trail, fid].slice(-12);
    sessionStorage.setItem(TRAIL_KEY, JSON.stringify(trail));
    renderTrail();

    for (const [id, el] of cardEl) {
      if (nodes.has(id)) continue;
      el.classList.add('leave');
      cardEl.delete(id);
      setTimeout(() => el.remove(), MS);
    }
    for (const [id, n] of nodes) {
      const p = D.people[id];
      let el = cardEl.get(id);
      if (!el) {
        el = document.createElement('div');
        el.dataset.id = id;
        const origin = from && animate ? { x: from.x + (n.x - placed.get(fid).x) * 0.15, y: from.y + (n.y - placed.get(fid).y) * 0.15 } : n;
        el.style.transform = `translate(${origin.x}px,${origin.y}px)`;
        el.classList.add('enter');
        cardsEl.appendChild(el);
        cardEl.set(id, el);
      }
      el.className = `${cardClass(p, n.role)}${el.classList.contains('enter') ? ' enter' : ''}`;
      el.innerHTML = cardHtml(p, n.role, n.gen);
      el.title = el.classList.contains('on-trail') ? 'Hier ben je langsgekomen' : '';
    }

    let sibBox = null;
    const old = cardsEl.querySelector('.sibbox');
    if (old) old.remove();
    if (sibs.length) {
      const minX = Math.min(...[...nodes.values()].filter((n) => n.y === 0).map((n) => n.x));
      const h = Math.min(H + 60, 44 + sibs.length * 24);
      sibBox = { x: minX - W - 56, y: -Math.max(0, (h - H) / 2), w: W, h };
      const box = document.createElement('div');
      box.className = 'sibbox enter';
      box.style.cssText = `transform:translate(${sibBox.x}px,${sibBox.y}px);height:${h}px`;
      box.innerHTML = `<div class="sib-head">Broers en zussen (${sibs.length})</div><div class="sib-list">${sibs.map((s) => `<a href="#/kaart/${s}" data-id="${s}"${trail.includes(s) ? ' class="on-trail" title="Hier ben je langsgekomen"' : ''}>${esc(D.people[s].name.replace(/\s+\S+$/, ''))} <span class="muted">${esc((lifespan(D.people[s]).match(/^[^–]*/) || [''])[0].replace('ca. ', '~'))}</span></a>`).join('')}</div>`;
      cardsEl.appendChild(box);
    }

    world.classList.toggle('animate', animate);
    svg.classList.remove('show');
    badgesEl.classList.remove('show');
    requestAnimationFrame(() => {
      if (focus !== fid) return;
      for (const [id, n] of nodes) {
        const el = cardEl.get(id);
        if (!el) continue;
        el.style.transform = `translate(${n.x}px,${n.y}px)`;
        el.classList.remove('enter');
      }
      cardsEl.querySelector('.sibbox')?.classList.remove('enter');
      drawEdges(nodes, sibBox);
      fitTo(nodes, sibBox);
      lastSib = sibBox;
      requestAnimationFrame(() => { svg.classList.add('show'); badgesEl.classList.add('show'); });
    });
    placed = nodes;
    linkBtn.href = `#/verband/${D.config.root}/${fid}`;
    placesBtn.href = `#/plaatsen/${fid}`;
    if (!panel.hidden) openPanel(fid);
    board.focus({ preventScroll: true });
  }

  const shortName = (p) => {
    const parts = p.name.replace(/\s*\([^)]*\)/g, '').split(/\s+/);
    const tussen = /^(van|de|der|den|ten|ter|te|het|'t|von|du|la|le)$/i;
    let i = parts.length - 1;
    while (i > 1 && tussen.test(parts[i - 1])) i--;
    return parts.length > 2 ? `${parts[0]} ${parts.slice(i).join(' ')}` : parts.join(' ');
  };
  const relation = (from, to) => {
    const sex = D.people[to].sex;
    const pf = F.parentFam(from);
    if (pf?.fam.partners.includes(to)) return { arrow: '↑', word: sex === 'F' ? 'moeder' : sex === 'M' ? 'vader' : 'ouder' };
    if (F.parentFam(to)?.fam.partners.includes(from)) return { arrow: '↓', word: sex === 'F' ? 'dochter' : sex === 'M' ? 'zoon' : 'kind' };
    if ((IX.partnerIn[from] || []).some((f) => f.partners.includes(to))) return { arrow: '↔', word: 'partner' };
    if (pf && pf.fam.children.some((c) => c.person === to)) return { arrow: '→', word: sex === 'F' ? 'zus' : sex === 'M' ? 'broer' : 'broer/zus' };
    return { arrow: '⤳', word: 'sprong' };
  };
  function renderTrail() {
    const shown = trail.slice(-8);
    const start = trail.length - shown.length;
    trailEl.innerHTML = (start > 0 ? '<span class="muted">…</span>' : '') + shown.map((id, i) => {
      const p = D.people[id];
      const label = `${esc(shortName(p))} <span class="muted">${esc((lifespan(p).match(/\d{4}/) || [''])[0])}</span>`;
      const prev = trail[start + i - 1];
      const rel = prev ? relation(prev, id) : null;
      const sep = rel ? `<span class="sep" title="${esc(rel.word)}">${rel.arrow} <span class="rel">${esc(rel.word)}</span></span>` : '';
      const item = i === shown.length - 1 ? `<span class="here" title="${esc(p.name)}">${label}</span>` : `<a href="#/kaart/${id}" title="${esc(p.name)}">${label}</a>`;
      return sep + item;
    }).join('');
  }

  // ---------- bewijspaneel ----------
  function openPanel(id) {
    panel.innerHTML = renderEvidence(ctx, id);
    panel.hidden = false;
    panel.scrollTop = 0;
    panel.querySelector('.close').addEventListener('click', closePanel);
    panel.querySelectorAll('[data-person]').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      location.hash = `#/kaart/${a.dataset.person}`;
    }));
    fitTo(placed, lastSib);
    ctx.saveView({ ev: 1, es: '' });
  }
  function closePanel() {
    panel.hidden = true;
    ctx.saveView({ ev: '', es: '' });
    go(focus, { animate: true });
  }
  panel.addEventListener('scroll', () => ctx.saveView({ es: Math.round(panel.scrollTop) || '' }), { passive: true });

  // ---------- bediening ----------
  cardsEl.addEventListener('click', (e) => {
    const sib = e.target.closest('.sibbox a');
    if (sib) return;
    const card = e.target.closest('.pcard');
    if (!card) return;
    if (card.dataset.id === focus) (panel.hidden ? openPanel(focus) : closePanel());
    else location.hash = `#/kaart/${card.dataset.id}`;
  });
  cardsEl.addEventListener('dblclick', (e) => {
    const card = e.target.closest('.pcard');
    if (card) location.hash = `#/persoon/${card.dataset.id}`;
  });

  root.querySelector('.board-toolbar').addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'root') location.hash = `#/kaart/${D.config.root}`;
    if (act === 'evidence') (panel.hidden ? openPanel(focus) : closePanel());
  });

  const findInput = root.querySelector('.board-find input');
  const hitsEl = root.querySelector('.board-hits');
  let hits = [];
  let sel = 0;
  const renderHits = () => {
    hitsEl.hidden = !hits.length;
    hitsEl.innerHTML = hits.map((p, i) => `<a href="#/kaart/${p.id}" data-id="${p.id}" class="${i === sel ? 'sel' : ''}">${esc(p.name)} <span class="muted">${esc(lifespan(p))}</span></a>`).join('');
  };
  const clearFind = () => { findInput.value = ''; hits = []; renderHits(); };
  findInput.addEventListener('input', () => {
    const q = findInput.value.trim().toLowerCase();
    sel = 0;
    hits = q.length < 2 ? [] : Object.values(D.people).filter((p) => [p.name, ...(p.aka || [])].join(' ').toLowerCase().includes(q)).slice(0, 10);
    renderHits();
  });
  findInput.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, hits.length - 1); renderHits(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); renderHits(); e.preventDefault(); }
    if (e.key === 'Enter' && hits[sel]) { location.hash = `#/kaart/${hits[sel].id}`; clearFind(); }
    if (e.key === 'Escape') clearFind();
    e.stopPropagation();
  });
  hitsEl.addEventListener('click', () => setTimeout(clearFind));

  const step = (dir) => {
    const pf = F.parentFam(focus);
    const cameFrom = (list) => [...trail].reverse().find((id) => id !== focus && list.includes(id));
    if (dir === 'up') return pf && (cameFrom(F.ordered(pf.fam)) || F.ordered(pf.fam)[0]);
    if (dir === 'down') { const kids = F.kids(focus).sort(F.byBirth); return cameFrom(kids) || kids[0]; }
    if (!pf) return null;
    const all = pf.fam.children.map((c) => c.person).filter((c) => D.people[c]).sort(F.byBirth);
    return all[all.indexOf(focus) + (dir === 'left' ? -1 : 1)];
  };
  const onKey = (e) => {
    if (!document.body.contains(board)) return document.removeEventListener('keydown', onKey);
    if (e.target.closest('input, select, textarea')) return;
    const dir = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.key];
    if (dir) {
      const next = step(dir);
      if (next) location.hash = `#/kaart/${next}`;
      e.preventDefault();
    }
    if (e.key === ' ') { (panel.hidden ? openPanel(focus) : closePanel()); e.preventDefault(); }
    if (e.key === 'Escape' && !panel.hidden) closePanel();
  };
  document.addEventListener('keydown', onKey);
  const onResize = () => {
    if (!document.body.contains(board)) return window.removeEventListener('resize', onResize);
    world.classList.remove('animate');
    go(focus, { animate: false });
  };
  window.addEventListener('resize', onResize);

  if (ctx.view.ev) panel.hidden = false;
  go(startId || trail[trail.length - 1] || D.config.root, { animate: false });
  if (ctx.view.es) panel.scrollTop = Number(ctx.view.es);
  return { el: board, go: (id) => go(id || D.config.root) };
}
