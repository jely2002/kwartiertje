import { renderEvidence } from '/viewer/evidence.js';
import { familyHelpers, latestOccupation } from '/viewer/focus.js';
import { kin } from '/viewer/related.js';

const W = 190;
const H = 78;
const GX = 18;
const GAP = 34;
const ROW = H + 74;
const U = W + GX;
const SETTINGS_KEY = 'desc.settings';
const PARTICLES = /^(van|de|der|den|ten|ter|te|het|'t|von|du|la|le|op|in)$/i;

const surnameOf = (name) => {
  const parts = String(name || '').replace(/\s*\([^)]*\)/g, '').trim().split(/\s+/);
  if (parts.length < 2) return '';
  let i = parts.length - 1;
  while (i > 1 && PARTICLES.test(parts[i - 1])) i--;
  return parts.slice(i).join(' ');
};

const UP = ['', 'ouder', 'grootouder', 'overgrootouder', 'betovergrootouder'];
const DOWN = ['', 'kind', 'kleinkind', 'achterkleinkind'];
const shortKin = (a, b) => {
  if (a == null) return '';
  if (b === 0) return a === 0 ? 'jij' : 'directe lijn';
  if (a === 0) return 'nakomeling';
  if (a === 1 && b === 1) return 'broer/zus';
  if (b === 1) return a === 2 ? 'oom/tante' : `broer/zus van ${UP[a - 1] || 'voorouder'}`;
  if (a === 1) return `${DOWN[b - 1] || 'nakomeling'} van broer/zus`;
  const n = Math.min(a, b) - 1;
  const base = `${n}e neef/nicht`;
  if (a > b) return `${base} van ${UP[a - b] || 'voorouder'}`;
  if (b > a) return `${DOWN[b - a] || 'nakomeling'} van ${base}`;
  return base;
};

export function mountDescendants(root, ctx, startId) {
  const { D, IX, esc, badge, lifespan } = ctx;
  const F = familyHelpers(D, IX);
  const rootId = D.config.root;

  const ancGen = new Map([[rootId, 0]]);
  for (let wave = [rootId], g = 1; wave.length; g++) {
    const next = [];
    for (const id of wave) for (const { fam } of IX.parentsOf[id] || []) for (const p of fam.partners) {
      if (D.people[p] && !ancGen.has(p)) { ancGen.set(p, g); next.push(p); }
    }
    wave = next;
  }

  const countDesc = (id) => {
    const seen = new Set();
    const walk = (x) => F.kids(x).forEach((c) => { if (!seen.has(c)) { seen.add(c); walk(c); } });
    walk(id);
    return seen.size;
  };
  const fatherOf = (id) => {
    const pf = F.parentFam(id);
    return pf && pf.fam.partners.find((x) => D.people[x]?.sex === 'M');
  };
  const founders = [...ancGen.keys()]
    .filter((id) => id !== rootId && D.people[id].sex !== 'F' && !fatherOf(id))
    .map((id) => ({ id, sn: surnameOf(D.people[id].name) || D.people[id].name, n: countDesc(id) }))
    .filter((f) => f.n > 1)
    .sort((a, b) => b.n - a.n);
  const defaultStart = () => {
    let id = rootId;
    for (let f = fatherOf(id); f; f = fatherOf(id)) id = f;
    return id;
  };

  root.innerHTML = `
    <div class="board descview" tabindex="0">
      <div class="world"><svg class="edges" width="1" height="1"></svg><div class="badges"></div><div class="cards"></div></div>
      <div class="board-toolbar">
        <label class="tb-set" title="Bovenste vader van elke mannelijke lijn in je kwartierstaat, met het aantal bekende nakomelingen">Stamvader
          <select data-act="founder"><option value="">…</option>${founders.map((f) => `<option value="${f.id}">${esc(f.sn)}: ${esc(D.people[f.id].name.split(' ')[0])} ${esc((lifespan(D.people[f.id]).match(/\d{4}/) || [''])[0])} (${f.n})</option>`).join('')}</select></label>
        <div class="board-find">
          <input type="search" placeholder="Zoek in de boom…" autocomplete="off">
          <div class="board-hits" hidden></div>
        </div>
        <button data-act="up" title="Begin één generatie hoger, bij de vader of moeder van de stamvader">▲ Hoger</button>
        <button data-act="me" title="Naar ${esc(D.people[rootId]?.name || 'de hoofdpersoon')} of de dichtstbijzijnde voorouder in deze boom">Waar ben ik</button>
        <button data-act="fit" title="Hele boom in beeld">Passend</button>
        <span class="tb-sep"></span>
        <label class="tb-set" title="Hoeveel generaties onder de stamvader">Generaties
          <select data-set="gens">${[2, 3, 4, 5, 6, 8, 10, 99].map((n) => `<option value="${n}">${n === 99 ? 'alle' : n}</option>`).join('')}</select></label>
        <label class="tb-set" title="Aangetrouwde partners naast de nakomelingen tonen"><input type="checkbox" data-set="partners"> Partners</label>
        <a class="tb-link" data-act="list" href="#/nakomelingenlijst">Als lijst</a>
        <button data-act="png" title="De hele boom als één PNG downloaden">PNG</button>
      </div>
      <div class="desc-title"></div>
      <div class="board-legend">
        <span><svg width="34" height="8"><line class="e-A" x1="0" y1="4" x2="34" y2="4"/></svg>A origineel</span>
        <span><svg width="34" height="8"><line class="e-I" x1="0" y1="4" x2="34" y2="4"/></svg>I index</span>
        <span><svg width="34" height="8"><line class="e-S" x1="0" y1="4" x2="34" y2="4"/></svg>S secundair</span>
        <span><svg width="34" height="8"><line class="e-F" x1="0" y1="4" x2="34" y2="4"/></svg>F familie</span>
        <span><svg width="34" height="8"><line class="e-H" x1="0" y1="4" x2="34" y2="4"/></svg>H hypothese</span>
      </div>
      <div class="board-hint">Sleep om te verschuiven · ctrl/knijpen of + − om te zoomen · klik voor het bewijs · dubbelklik voor de persoonskaart · ▼ klapt een tak in</div>
      <div class="zoom-btns"><button data-zoom="1.25" title="Inzoomen">+</button><button data-zoom="0.8" title="Uitzoomen">−</button></div>
      <aside class="evidence" hidden></aside>
    </div>`;

  const board = root.querySelector('.board');
  const world = root.querySelector('.world');
  const svg = root.querySelector('.edges');
  const cardsEl = root.querySelector('.cards');
  const badgesEl = root.querySelector('.badges');
  const panel = root.querySelector('.evidence');
  const titleEl = root.querySelector('.desc-title');
  const founderSel = root.querySelector('[data-act=founder]');
  const listLink = root.querySelector('[data-act=list]');

  const settings = { gens: 99, partners: true, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') };
  root.querySelector('[data-set=gens]').value = String(settings.gens);
  root.querySelector('[data-set=partners]').checked = settings.partners;

  let start = null;
  let collapsed = new Set();
  let selected = null;
  let pos = new Map();
  let bounds = { x0: 0, x1: 1, y0: 0, y1: 1 };
  const view = { tx: 0, ty: 0, k: 1 };
  const save = () => ctx.saveView({
    x: Math.round(view.tx), y: Math.round(view.ty), k: view.k.toFixed(3),
    c: [...collapsed].join(','), sel: selected || '', es: panel.hidden ? '' : Math.round(panel.scrollTop) || '',
  });
  const apply = () => { world.style.transform = `translate(${view.tx}px,${view.ty}px) scale(${view.k})`; save(); };

  // ---------- boom ----------
  const famKey = (fam) => {
    const m = fam.events.find((e) => e.type === 'marriage' && /\d{4}/.test(String(e.date ?? '')));
    if (m) return Number(String(m.date).match(/\d{4}/)[0]);
    const ys = fam.children.map((c) => F.year(c.person));
    return ys.length ? Math.min(...ys) : 9999;
  };
  function build() {
    const seen = new Set();
    const make = (id, depth, lca) => {
      const node = { id, depth, fams: [], hidden: 0 };
      if (seen.has(id)) { node.dup = true; return node; }
      seen.add(id);
      if (ancGen.has(id)) lca = { gen: ancGen.get(id), depth };
      node.kin = lca ? [lca.gen, depth - lca.depth] : null;
      const fams = [...(IX.partnerIn[id] || [])].sort((a, b) => famKey(a) - famKey(b));
      const open = depth < settings.gens && !collapsed.has(id);
      for (const fam of fams) {
        const partner = settings.partners ? fam.partners.find((p) => p !== id && D.people[p]) : null;
        const kids = fam.children.map((c) => c).filter((c) => D.people[c.person]).sort((a, b) => F.year(a.person) - F.year(b.person));
        if (!open) { node.hidden += kids.length; if (partner) node.fams.push({ fam, partner, kids: [] }); continue; }
        node.fams.push({ fam, partner, kids: kids.map((c) => ({ link: c, node: make(c.person, depth + 1, lca) })) });
      }
      node.total = fams.reduce((n, f) => n + f.children.filter((c) => D.people[c.person]).length, 0);
      return node;
    };
    return make(start, 0, null);
  }

  function measure(node) {
    const slots = 1 + node.fams.filter((f) => f.partner).length;
    node.blockW = slots * U - GX;
    const kids = node.fams.flatMap((f) => f.kids.map((k) => k.node));
    const merged = [];
    kids.forEach((k) => {
      measure(k);
      let off = merged.length ? -Infinity : 0;
      k.contour.forEach(([l], d) => { if (merged[d]) off = Math.max(off, merged[d][1] + GAP - l); });
      if (off === -Infinity) off = merged.length ? merged[0][1] + GAP : 0;
      k.off = off;
      k.contour.forEach(([l, r], d) => {
        merged[d] = merged[d] ? [Math.min(merged[d][0], l + off), Math.max(merged[d][1], r + off)] : [l + off, r + off];
      });
    });
    let shift = 0;
    if (kids.length) shift = (kids[0].off + kids.at(-1).off + W) / 2 - W / 2;
    kids.forEach((k) => { k.off -= shift; });
    node.contour = [[0, node.blockW], ...merged.map(([l, r]) => [l - shift, r - shift])];
  }

  const out = { cards: [], edges: [], tags: [] };
  function place(node, bx) {
    const y = node.depth * ROW;
    node.cx = bx + W / 2;
    node.fams.forEach((f) => f.kids.forEach((k) => place(k.node, bx + k.node.off)));
    out.cards.push({ id: node.id, x: bx, y, node, role: 'desc' });
    let slot = 1;
    for (const f of node.fams) {
      let knot;
      if (f.partner) {
        const px = bx + slot * U;
        out.cards.push({ id: f.partner, x: px, y, role: 'partner', partnerOf: node.id });
        out.edges.push(`<path class="union e-${f.fam.union?.grade || 'H'}" d="M${bx + W},${y + H / 2} H${px}"/>`);
        knot = { x: px - GX / 2, y: y + H / 2 };
        out.edges.push(`<circle class="knot" cx="${knot.x}" cy="${knot.y}" r="3.5"/>`);
        slot++;
      } else knot = { x: node.cx, y: y + H };
      const mid = y + ROW - 30;
      for (const k of f.kids) {
        const cx = k.node.cx;
        out.edges.push(`<path class="child e-${k.link.grade}" d="M${knot.x},${knot.y} V${mid} H${cx} V${y + ROW}"/>`);
        out.tags.push({ x: cx, y: y + ROW - 14, grade: k.link.grade });
      }
    }
  }

  // ---------- kaarten ----------
  const subline = (p) => {
    const b = p.facts.filter((f) => ['birth', 'baptism'].includes(f.type) && f.place && f.grade !== 'H').sort((a, b) => 'AIFSH'.indexOf(a.grade) - 'AIFSH'.indexOf(b.grade))[0];
    const occ = latestOccupation(p, D.config.occupations || {});
    return [b?.place, occ?.value].filter(Boolean).join(' · ');
  };
  const cardHtml = (c) => {
    const p = D.people[c.id];
    const n = c.node;
    let foot = '<span></span>';
    let toggle = '<span></span>';
    if (c.role === 'desc' && !n.dup) {
      const k = n.kin ? shortKin(n.kin[0], n.kin[1]) : '';
      foot = `<span class="dc-kin" title="${esc(n.kin && n.kin[1] ? kin(n.kin[0], n.kin[1]) : '')}">${esc(k)}</span>`;
      if (n.total) toggle = `<span class="dc-toggle" data-toggle="${c.id}" title="${n.hidden ? 'Tak uitklappen' : 'Tak inklappen'}">${n.hidden ? '▶' : '▼'} ${n.total}</span>`;
    }
    if (n?.dup) foot = '<span class="dc-kin">staat al elders in de boom</span>';
    if (c.role === 'partner') foot = `<span class="dc-kin">partner${F.parentFam(c.id) ? ' · ▲ ouders' : ''}</span>`;
    return `<div class="pc-name">${esc(p.name)}</div>
      <div class="pc-years">${esc(lifespan(p)) || '&nbsp;'}</div>
      <div class="pc-sub">${esc(subline(p)) || '&nbsp;'}</div>
      <div class="pc-foot">${foot}${toggle}</div>`;
  };
  const cardClass = (c) => {
    const p = D.people[c.id];
    return ['pcard', 'dcard', `r-${c.role}`, p.line || '', c.id === rootId ? 'root' : '', p._possiblyLiving ? 'living' : '', c.node?.dup ? 'dup' : '', c.id === selected ? 'selected' : ''].join(' ');
  };

  function render() {
    out.cards = [];
    out.edges = [];
    out.tags = [];
    const tree = build();
    measure(tree);
    place(tree, 0);
    pos = new Map();
    out.cards.forEach((c) => { if (c.role === 'desc' && !pos.has(c.id)) pos.set(c.id, c); });
    out.cards.forEach((c) => { if (!pos.has(c.id)) pos.set(c.id, c); });
    const xs = out.cards.flatMap((c) => [c.x, c.x + W]);
    const ys = out.cards.flatMap((c) => [c.y, c.y + H]);
    bounds = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    cardsEl.innerHTML = out.cards.map((c) => `<div class="${cardClass(c)}" data-id="${c.id}" style="transform:translate(${c.x}px,${c.y}px)">${cardHtml(c)}</div>`).join('');
    svg.innerHTML = out.edges.join('');
    badgesEl.innerHTML = out.tags.map((t) => `<span class="edge-grade" style="transform:translate(${t.x}px,${t.y}px)">${badge(t.grade)}</span>`).join('');
    const descCount = out.cards.filter((c) => c.role === 'desc' && !c.node.dup).length - 1;
    const hiddenAll = out.cards.reduce((n, c) => n + (c.node?.hidden || 0), 0);
    titleEl.innerHTML = `Nakomelingen van <a href="#/persoon/${start}">${esc(D.people[start].name)}</a> <span class="muted">${esc(lifespan(D.people[start]))} · ${descCount} in beeld${hiddenAll ? `, ${hiddenAll} kinderen ingeklapt` : ''}</span>`;
    return tree;
  }

  // ---------- beeld ----------
  const area = () => {
    const r = board.getBoundingClientRect();
    return { w: r.width - (panel.hidden ? 0 : panel.offsetWidth), h: r.height, top: 120, bottom: 90 };
  };
  function fit() {
    const a = area();
    const bw = bounds.x1 - bounds.x0 + 80;
    const bh = bounds.y1 - bounds.y0;
    view.k = Math.max(0.15, Math.min(1, a.w / bw, (a.h - a.top - a.bottom) / bh));
    view.tx = (a.w - (bounds.x1 - bounds.x0) * view.k) / 2 - bounds.x0 * view.k;
    view.ty = a.top - bounds.y0 * view.k;
    apply();
  }
  function centerOn(id, { k } = {}) {
    const c = pos.get(id);
    if (!c) return;
    const a = area();
    if (k) view.k = k;
    view.tx = a.w / 2 - (c.x + W / 2) * view.k;
    view.ty = a.h / 2 - (c.y + H / 2) * view.k;
    world.classList.add('animate');
    apply();
    setTimeout(() => world.classList.remove('animate'), 460);
  }
  function startView() {
    const a = area();
    const bw = bounds.x1 - bounds.x0 + 80;
    if (bw * 0.45 <= a.w) return fit();
    view.k = 0.6;
    const c = pos.get(start);
    view.tx = a.w / 2 - (c.x + W / 2) * view.k;
    view.ty = a.top - bounds.y0 * view.k;
    apply();
  }

  function go(id) {
    if (!D.people[id]) id = defaultStart();
    if (id !== start) { collapsed = new Set(); selected = null; panel.hidden = true; }
    start = id;
    founderSel.value = founders.some((f) => f.id === id) ? id : '';
    listLink.href = `#/nakomelingenlijst/${id}`;
    render();
    startView();
    board.focus({ preventScroll: true });
  }

  function rerenderKeeping(id) {
    const before = pos.get(id);
    render();
    const after = pos.get(id);
    if (before && after) {
      view.tx += (before.x - after.x) * view.k;
      view.ty += (before.y - after.y) * view.k;
      apply();
    }
  }

  // ---------- bewijs ----------
  function select(id) {
    selected = id;
    cardsEl.querySelectorAll('.pcard.selected').forEach((el) => el.classList.remove('selected'));
    cardsEl.querySelectorAll(`.pcard[data-id="${CSS.escape(id)}"]`).forEach((el) => el.classList.add('selected'));
    panel.innerHTML = renderEvidence(ctx, id);
    panel.hidden = false;
    panel.scrollTop = 0;
    const links = panel.querySelector('.ev-links');
    links?.insertAdjacentHTML('afterbegin', `<a href="#/kaart/${id}">Persoonskaart</a>${id !== start && (IX.partnerIn[id] || []).some((f) => f.children.length) ? `<a href="#/nakomelingen/${id}">Hier beginnen</a>` : ''}`);
    panel.querySelector('.close').addEventListener('click', closePanel);
    panel.querySelectorAll('[data-person]').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      if (pos.has(a.dataset.person)) { select(a.dataset.person); centerOn(a.dataset.person); } else location.hash = `#/kaart/${a.dataset.person}`;
    }));
    save();
  }
  function closePanel() {
    panel.hidden = true;
    selected = null;
    cardsEl.querySelectorAll('.pcard.selected').forEach((el) => el.classList.remove('selected'));
    save();
  }
  panel.addEventListener('scroll', save, { passive: true });

  // ---------- export ----------
  async function exportPng(btn) {
    const pad = 60;
    const head = 70;
    const w = bounds.x1 - bounds.x0 + 2 * pad;
    const h = bounds.y1 - bounds.y0 + 2 * pad + head;
    const s = Math.min(2, 32000 / w, 32000 / h, Math.sqrt(2.5e8 / (w * h)));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * s);
    canvas.height = Math.round(h * s);
    const g = canvas.getContext('2d');
    const css = getComputedStyle(board);
    g.scale(s, s);
    g.fillStyle = css.getPropertyValue('--bg').trim() || '#f5f1e8';
    g.fillRect(0, 0, w, h);
    g.fillStyle = css.getPropertyValue('--ink').trim() || '#24211d';
    g.textBaseline = 'middle';
    g.font = `600 28px ${css.getPropertyValue('--serif')}`;
    g.fillText(`Nakomelingen van ${D.people[start].name}  ${lifespan(D.people[start])}`, pad, pad + 10);
    g.translate(pad - bounds.x0, pad + head - bounds.y0);

    const dash = (v, width) => (v && v !== 'none' ? v.split(/[\s,]+/).map((x) => parseFloat(x) || 0) : width);
    const ellipsis = (text, max) => {
      if (g.measureText(text).width <= max) return text;
      while (text && g.measureText(`${text}…`).width > max) text = text.slice(0, -1);
      return `${text}…`;
    };
    const fontOf = (cs) => `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const at = (el) => { const m = new DOMMatrix(el.style.transform); return [m.m41, m.m42]; };

    for (const el of svg.children) {
      const cs = getComputedStyle(el);
      if (el.tagName === 'circle') {
        g.fillStyle = cs.fill;
        g.beginPath();
        g.arc(+el.getAttribute('cx'), +el.getAttribute('cy'), +el.getAttribute('r'), 0, Math.PI * 2);
        g.fill();
        continue;
      }
      g.strokeStyle = cs.stroke;
      g.lineWidth = parseFloat(cs.strokeWidth) || 1;
      g.lineJoin = 'round';
      g.setLineDash(dash(cs.strokeDasharray, []));
      g.stroke(new Path2D(el.getAttribute('d')));
    }
    g.setLineDash([]);

    for (const el of badgesEl.querySelectorAll('.edge-grade')) {
      const b = el.querySelector('.g');
      if (!b) continue;
      const [x, y] = at(el);
      const cs = getComputedStyle(b);
      const bw = b.offsetWidth;
      const bh = b.offsetHeight;
      g.fillStyle = css.getPropertyValue('--bg').trim();
      g.beginPath(); g.roundRect(x - bw / 2 - 3, y - bh / 2 - 3, bw + 6, bh + 6, 5); g.fill();
      g.fillStyle = cs.backgroundColor;
      g.strokeStyle = cs.borderTopColor;
      g.lineWidth = parseFloat(cs.borderTopWidth) || 1;
      g.setLineDash(cs.borderTopStyle === 'dashed' ? [2, 2] : []);
      g.beginPath(); g.roundRect(x - bw / 2, y - bh / 2, bw, bh, 3); g.fill(); g.stroke();
      g.setLineDash([]);
      g.fillStyle = cs.color;
      g.font = fontOf(cs);
      g.textAlign = 'center';
      g.fillText(b.textContent, x, y + 0.5);
      g.textAlign = 'left';
    }

    for (const el of cardsEl.querySelectorAll('.pcard')) {
      const [x, y] = at(el);
      const cs = getComputedStyle(el);
      g.globalAlpha = parseFloat(cs.opacity) || 1;
      const bw = parseFloat(cs.borderTopWidth) || 1;
      g.fillStyle = cs.backgroundColor;
      g.strokeStyle = cs.borderTopColor;
      g.lineWidth = bw;
      g.setLineDash(cs.borderTopStyle === 'dashed' ? [6, 4] : cs.borderTopStyle === 'dotted' ? [2, 3] : []);
      g.beginPath(); g.roundRect(x + bw / 2, y + bw / 2, el.offsetWidth - bw, el.offsetHeight - bw, 10); g.fill(); g.stroke();
      g.setLineDash([]);
      if (el.classList.contains('direct')) { g.fillStyle = css.getPropertyValue('--ink').trim(); g.fillRect(x - 1, y + 10, 4, el.offsetHeight - 20); }
      for (const t of el.querySelectorAll('.pc-name, .pc-years, .pc-sub, .pc-foot > span')) {
        const text = t.textContent.trim();
        if (!text) continue;
        const ts = getComputedStyle(t);
        g.font = fontOf(ts);
        g.fillStyle = ts.color;
        g.fillText(ellipsis(text, t.offsetWidth + 1), x + t.offsetLeft, y + t.offsetTop + t.offsetHeight / 2);
      }
      g.globalAlpha = 1;
    }

    const label = btn.textContent;
    btn.textContent = 'Bezig…';
    btn.disabled = true;
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
    btn.textContent = label;
    btn.disabled = false;
    if (!blob) return alert('De boom is te groot voor één afbeelding. Klap wat takken in of kies minder generaties.');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `nakomelingen-${start}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ---------- bediening ----------
  let drag = null;
  let moved = false;
  board.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('.board-toolbar, .evidence, .zoom-btns, .board-legend, .desc-title')) return;
    drag = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty };
    moved = false;
  });
  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!moved && Math.hypot(dx, dy) < 4) return;
    if (!moved) { moved = true; board.classList.add('dragging'); board.setPointerCapture?.(e.pointerId); }
    view.tx = drag.tx + dx;
    view.ty = drag.ty + dy;
    apply();
  });
  const endDrag = () => { drag = null; board.classList.remove('dragging'); };
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  const zoomAt = (factor, cx, cy) => {
    const k = Math.max(0.12, Math.min(2, view.k * factor));
    view.tx = cx - (cx - view.tx) * (k / view.k);
    view.ty = cy - (cy - view.ty) * (k / view.k);
    view.k = k;
    apply();
  };
  board.addEventListener('wheel', (e) => {
    if (e.target.closest('.evidence, .board-hits')) return;
    e.preventDefault();
    const r = board.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
    else { view.tx -= e.deltaX; view.ty -= e.deltaY; apply(); }
  }, { passive: false });
  root.querySelector('.zoom-btns').addEventListener('click', (e) => {
    const f = Number(e.target.closest('[data-zoom]')?.dataset.zoom);
    if (!f) return;
    const a = area();
    zoomAt(f, a.w / 2, a.h / 2);
  });

  cardsEl.addEventListener('click', (e) => {
    if (moved) return;
    const t = e.target.closest('[data-toggle]');
    if (t) {
      const id = t.dataset.toggle;
      collapsed.has(id) ? collapsed.delete(id) : collapsed.add(id);
      rerenderKeeping(id);
      save();
      return;
    }
    const card = e.target.closest('.pcard');
    if (!card) return;
    if (card.dataset.id === selected) closePanel();
    else select(card.dataset.id);
  });
  cardsEl.addEventListener('dblclick', (e) => {
    const card = e.target.closest('.pcard');
    if (card && !e.target.closest('[data-toggle]')) location.hash = `#/kaart/${card.dataset.id}`;
  });

  const toolbar = root.querySelector('.board-toolbar');
  toolbar.addEventListener('change', (e) => {
    if (e.target === founderSel) { if (founderSel.value) location.hash = `#/nakomelingen/${founderSel.value}`; return; }
    const key = e.target.dataset.set;
    if (!key) return;
    settings[key] = e.target.type === 'checkbox' ? e.target.checked : Number(e.target.value);
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    render();
    startView();
  });
  toolbar.addEventListener('click', (e) => {
    const act = e.target.closest('button[data-act]')?.dataset.act;
    if (act === 'png') exportPng(e.target.closest('button'));
    if (act === 'fit') { world.classList.add('animate'); fit(); setTimeout(() => world.classList.remove('animate'), 460); }
    if (act === 'up') {
      const pf = F.parentFam(start);
      const up = pf && F.ordered(pf.fam)[0];
      if (up) location.hash = `#/nakomelingen/${up}`;
    }
    if (act === 'me') {
      let target = pos.has(rootId) ? rootId : null;
      if (!target) {
        const own = [...pos.keys()].filter((id) => ancGen.has(id) && pos.get(id).role === 'desc');
        target = own.sort((a, b) => ancGen.get(a) - ancGen.get(b))[0];
      }
      if (target) { select(target); centerOn(target, { k: Math.max(view.k, 0.7) }); }
    }
  });

  const findInput = root.querySelector('.board-find input');
  const hitsEl = root.querySelector('.board-hits');
  let hits = [];
  let sel = 0;
  const renderHits = () => {
    hitsEl.hidden = !hits.length;
    hitsEl.innerHTML = hits.map((p, i) => `<a href="#" data-id="${p.id}" class="${i === sel ? 'sel' : ''}">${esc(p.name)} <span class="muted">${esc(lifespan(p))}${pos.has(p.id) ? '' : ' · nieuwe stamvader'}</span></a>`).join('');
  };
  const clearFind = () => { findInput.value = ''; hits = []; renderHits(); };
  const pick = (id) => {
    clearFind();
    if (pos.has(id)) { select(id); centerOn(id, { k: Math.max(view.k, 0.7) }); } else location.hash = `#/nakomelingen/${id}`;
  };
  findInput.addEventListener('input', () => {
    const q = findInput.value.trim().toLowerCase();
    sel = 0;
    const match = (p) => [p.name, ...(p.aka || [])].join(' ').toLowerCase().includes(q);
    hits = q.length < 2 ? [] : [...[...pos.keys()].map((id) => D.people[id]).filter(match), ...Object.values(D.people).filter((p) => !pos.has(p.id) && match(p))].slice(0, 12);
    renderHits();
  });
  findInput.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, hits.length - 1); renderHits(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); renderHits(); e.preventDefault(); }
    if (e.key === 'Enter' && hits[sel]) pick(hits[sel].id);
    if (e.key === 'Escape') clearFind();
    e.stopPropagation();
  });
  hitsEl.addEventListener('click', (e) => {
    const a = e.target.closest('[data-id]');
    if (!a) return;
    e.preventDefault();
    pick(a.dataset.id);
  });

  const onKey = (e) => {
    if (!document.body.contains(board)) return document.removeEventListener('keydown', onKey);
    if (e.target.closest('input, select, textarea')) return;
    if (e.key === 'Escape' && !panel.hidden) closePanel();
    if (e.key === '+' || e.key === '=') { const a = area(); zoomAt(1.25, a.w / 2, a.h / 2); }
    if (e.key === '-') { const a = area(); zoomAt(0.8, a.w / 2, a.h / 2); }
    if (e.key === '0') fit();
  };
  document.addEventListener('keydown', onKey);

  go(startId);
  const v = ctx.view;
  if (v.c) {
    collapsed = new Set(v.c.split(',').filter((id) => D.people[id]));
    render();
  }
  if (v.k) {
    Object.assign(view, { tx: Number(v.x) || 0, ty: Number(v.y) || 0, k: Number(v.k) });
    apply();
  }
  if (v.sel && pos.has(v.sel)) {
    select(v.sel);
    panel.scrollTop = Number(v.es) || 0;
  }
  return { el: board, go };
}
