import { dnaLine, DNA_TITLE } from '/viewer/kin.js';
import { kin } from '/viewer/related.js';

const W = 208;
const H = 92;
const GAPX = 44;
const ROW = 150;
const RANK = { A: 0, I: 1, F: 2, S: 3, H: 4 };
const GRADE_NL = { A: 'origineel gelezen', I: 'archiefindex', S: 'secundair', F: 'familiekennis', H: 'hypothese' };

// ---------- graaf ----------
function buildGraph(D) {
  const adj = {};
  const add = (from, e) => (adj[from] = adj[from] || []).push(e);
  for (const fam of Object.values(D.families)) {
    const ps = fam.partners.filter((p) => D.people[p]);
    for (const c of fam.children) {
      if (!D.people[c.person]) continue;
      for (const p of ps) {
        add(c.person, { to: p, dir: 'up', fam, ev: c });
        add(p, { to: c.person, dir: 'down', fam, ev: c });
      }
    }
    if (ps.length === 2) {
      add(ps[0], { to: ps[1], dir: 'partner', fam, ev: fam.union });
      add(ps[1], { to: ps[0], dir: 'partner', fam, ev: fam.union });
    }
  }
  return adj;
}

function shortestPaths(adj, a, b, cap = 80) {
  const dist = { [a]: 0 };
  const preds = {};
  const queue = [a];
  while (queue.length) {
    const u = queue.shift();
    if (u === b) continue;
    for (const e of adj[u] || []) {
      if (dist[e.to] === undefined) { dist[e.to] = dist[u] + 1; queue.push(e.to); }
      if (dist[e.to] === dist[u] + 1) (preds[e.to] = preds[e.to] || []).push({ from: u, e });
    }
  }
  if (dist[b] === undefined) return [];
  const out = [];
  const walk = (node, tail) => {
    if (out.length >= cap) return;
    if (node === a) { out.push(tail); return; }
    for (const { from, e } of preds[node] || []) walk(from, [{ from, ...e }, ...tail]);
  };
  walk(b, []);
  return out;
}

function parentLinks(D) {
  const m = {};
  for (const fam of Object.values(D.families)) {
    for (const c of fam.children) {
      if (!D.people[c.person]) continue;
      for (const p of fam.partners) if (D.people[p]) (m[c.person] = m[c.person] || []).push({ p, fam, ev: c });
    }
  }
  for (const list of Object.values(m)) list.sort((x, y) => (RANK[x.ev.grade] ?? 4) - (RANK[y.ev.grade] ?? 4));
  return m;
}
function ancestry(PL, a) {
  const seen = { [a]: { d: 0, prev: null } };
  const q = [a];
  while (q.length) {
    const u = q.shift();
    for (const l of PL[u] || []) if (!seen[l.p]) { seen[l.p] = { d: seen[u].d + 1, prev: { from: u, l } }; q.push(l.p); }
  }
  return seen;
}
// Alle wegen omhoog, per bereikte voorouder.
function upPaths(PL, a) {
  const out = { [a]: [[]] };
  const walk = (u, steps, seen) => {
    for (const l of PL[u] || []) {
      if (seen.has(l.p)) continue;
      const next = [...steps, { from: u, to: l.p, dir: 'up', fam: l.fam, ev: l.ev }];
      (out[l.p] = out[l.p] || []).push(next);
      walk(l.p, next, new Set([...seen, l.p]));
    }
  };
  walk(a, [], new Set([a]));
  return out;
}
// Elke bloedlijn tussen a en b, ook langere en ook meerdere naar dezelfde voorouder (kwartierverlies).
// De twee helften mogen alleen de top delen; anders is het een omweg langs een nadere voorouder.
function bloodRoutes(PL, a, b) {
  const upA = upPaths(PL, a);
  const upB = upPaths(PL, b);
  const routes = [];
  for (const x of Object.keys(upA)) {
    for (const pa of upA[x]) {
      const below = new Set(pa.map((s) => s.from));
      for (const pb of upB[x] || []) {
        if (pb.some((s) => below.has(s.from))) continue;
        routes.push([...pa, ...[...pb].reverse().map((s) => ({ from: s.to, to: s.from, dir: 'down', fam: s.fam, ev: s.ev }))]);
      }
    }
  }
  return routes;
}
function allRoutes(D, adj, PL, a, b) {
  const partnersOf = (id) => (adj[id] || []).filter((e) => e.dir === 'partner');
  const routes = [...bloodRoutes(PL, a, b)];
  // Een huwelijksroute is alleen nieuws als de een niet van de ander afstamt.
  const lineal = ancestry(PL, a)[b] || ancestry(PL, b)[a];
  if (lineal) return routes;
  for (const e of partnersOf(b)) if (e.to !== a) for (const r of bloodRoutes(PL, a, e.to)) if (r.length) routes.push([...r, { from: e.to, to: b, dir: 'partner', fam: e.fam, ev: e.ev }]);
  for (const e of partnersOf(a)) if (e.to !== b) for (const r of bloodRoutes(PL, e.to, b)) if (r.length) routes.push([{ from: a, to: e.to, dir: 'partner', fam: e.fam, ev: e.ev }, ...r]);
  return routes.filter((r) => r.length);
}

// Paden die alleen verschillen in welke ouder de top is, horen bij hetzelfde verband.
function groupPaths(paths) {
  const groups = new Map();
  for (const steps of paths) {
    const key = steps.map((s, i) => {
      const next = steps[i + 1];
      if (s.dir === 'up' && next?.dir === 'down' && next.fam === s.fam) return `fam:${s.fam.id}`;
      return s.to;
    }).join('>');
    const g = groups.get(key);
    if (g) {
      steps.forEach((s, i) => { if (s.dir === 'up' && steps[i + 1]?.dir === 'down') g.peaks[i].add(s.to); });
    } else {
      const peaks = {};
      steps.forEach((s, i) => { if (s.dir === 'up' && steps[i + 1]?.dir === 'down' && steps[i + 1].fam === s.fam) peaks[i] = new Set([s.to]); });
      groups.set(key, { steps, peaks });
    }
  }
  const weakest = (g) => Math.max(...g.steps.map((s) => RANK[s.ev?.grade] ?? 4));
  const marriages = (g) => g.steps.filter((s) => s.dir === 'partner').length;
  return [...groups.values()].sort((x, y) => marriages(x) - marriages(y) || x.steps.length - y.steps.length || weakest(x) - weakest(y));
}

// Per route een naam die hem van de andere onderscheidt: het paar aan de top, of wie alleen op deze route voorkomt.
function routeLabels(D, groups) {
  const first = (id) => D.people[id].name.split(' ')[0];
  const inner = groups.map((g) => g.steps.slice(0, -1).map((s) => s.to));
  const couples = groups.map((g) => {
    const i = Object.keys(g.peaks).find((k) => g.peaks[k].size === 2);
    return i === undefined ? '' : g.steps[i].fam.partners.filter((p) => D.people[p]).map(first).join(' × ');
  });
  return groups.map((g, gi) => {
    const own = inner[gi];
    const middle = (id) => Math.abs(own.indexOf(id) - (own.length - 1) / 2);
    let rivals = inner.filter((_, i) => i !== gi && couples[i] === couples[gi]);
    const picked = [];
    while (rivals.length) {
      const shared = (id) => rivals.filter((r) => r.includes(id)).length;
      const best = [...own].sort((x, y) => shared(x) - shared(y) || middle(x) - middle(y))[0];
      if (!best || shared(best) === rivals.length) break;
      picked.push(best);
      rivals = rivals.filter((r) => r.includes(best));
    }
    if (!picked.length && !couples[gi] && own.length) picked.push([...own].sort((x, y) => middle(x) - middle(y))[0]);
    return [couples[gi], ...picked.map((id) => D.people[id].name)].filter(Boolean).join(', ');
  });
}

// ---------- benaming ----------
const pick = (sex, m, f) => (sex === 'M' ? m : sex === 'F' ? f : `${m}/${f}`);
function bloodTerm(a, b, sex, half) {
  const h = half ? 'half' : '';
  if (b === 0) {
    const t = [null, ['vader', 'moeder'], ['grootvader', 'grootmoeder'], ['overgrootvader', 'overgrootmoeder'], ['betovergrootvader', 'betovergrootmoeder'], ['oudovergrootvader', 'oudovergrootmoeder']][a];
    return t ? pick(sex, ...t) : `voorouder in de ${a}e generatie`;
  }
  if (a === 0) {
    const t = [null, ['zoon', 'dochter'], ['kleinzoon', 'kleindochter'], ['achterkleinzoon', 'achterkleindochter'], ['achter-achterkleinzoon', 'achter-achterkleindochter']][b];
    return t ? pick(sex, ...t) : `nakomeling in de ${b}e generatie`;
  }
  if (a === 1 && b === 1) return h + pick(sex, 'broer', 'zus');
  if (a === 1 && b === 2) return `${pick(sex, 'neef', 'nicht')} (kind van een ${h}broer of -zus)`;
  if (a === 1 && b === 3) return `${pick(sex, 'achterneef', 'achternicht')} (kleinkind van een ${h}broer of -zus)`;
  if (a === 2 && b === 1) return h + pick(sex, 'oom', 'tante');
  if (a === 3 && b === 1) return h + pick(sex, 'oudoom', 'oudtante');
  if (a === 4 && b === 1) return h + pick(sex, 'overoudoom', 'overoudtante');
  if (a === 2 && b === 2) return `${h ? 'half' : 'volle '}${pick(sex, 'neef', 'nicht')} (ouders zijn ${h}broers of -zussen)`;
  if (a === 3 && b === 3) return `${pick(sex, 'achterneef', 'achternicht')} (grootouders zijn ${h}broers of -zussen)`;
  if (b === 1 && a > 4) return `${pick(sex, 'broer', 'zus')} van een voorouder ${a - 1} generaties terug`;
  return `verre ${pick(sex, 'neef', 'nicht')} (${kin(a, b)}; gemeenschappelijke voorouders ${a} generaties terug aan de ene kant, ${b} aan de andere)`;
}
function inLawTerm(a, b, sex, spouseFirst) {
  if (spouseFirst) {
    if (a === 1 && b === 0) return pick(sex, 'schoonvader', 'schoonmoeder');
    if (a === 1 && b === 1) return pick(sex, 'zwager', 'schoonzus');
    if (a === 0 && b === 1) return pick(sex, 'stiefzoon', 'stiefdochter');
  } else {
    if (a === 0 && b === 1) return pick(sex, 'schoonzoon', 'schoondochter');
    if (a === 1 && b === 1) return pick(sex, 'zwager', 'schoonzus');
    if (a === 1 && b === 0) return pick(sex, 'stiefvader', 'stiefmoeder');
  }
  return null;
}
function describe(D, g) {
  const dirs = g.steps.map((s) => s.dir);
  const B = D.people[g.steps[g.steps.length - 1].to];
  const sex = B.sex;
  const shape = (list) => {
    const s = list.join(',');
    const m = s.match(/^((?:up,?)*)((?:down,?)*)$/);
    return m ? { a: list.filter((d) => d === 'up').length, b: list.filter((d) => d === 'down').length } : null;
  };
  const halfAt = (offset) => Object.entries(g.peaks).some(([i, set]) => {
    const fam = g.steps[i].fam;
    return Number(i) >= offset && fam.partners.filter((p) => D.people[p]).length === 2 && set.size === 1;
  });
  if (dirs.length === 1 && dirs[0] === 'partner') return { term: pick(sex, 'echtgenoot', 'echtgenote'), kind: 'partner' };
  const blood = shape(dirs);
  if (blood) {
    const half = blood.a > 0 && blood.b > 0 && halfAt(0);
    return { term: bloodTerm(blood.a, blood.b, sex, half), kind: 'blood', degree: blood.a + blood.b, a: blood.a, b: blood.b, half };
  }
  if (dirs[0] === 'partner') {
    const s = shape(dirs.slice(1));
    if (s) {
      const t = inLawTerm(s.a, s.b, sex, true);
      const via = g.steps[0].to;
      return t ? { term: t, kind: 'inlaw', degree: s.a + s.b } : { term: bloodTerm(s.a, s.b, sex, false), kind: 'inlaw', degree: s.a + s.b, spouseOfA: via };
    }
  }
  if (dirs[dirs.length - 1] === 'partner') {
    const s = shape(dirs.slice(0, -1));
    if (s) {
      const t = inLawTerm(s.a, s.b, sex, false);
      const via = g.steps[g.steps.length - 1].from;
      const viaSex = D.people[via].sex;
      return t ? { term: t, kind: 'inlaw', degree: s.a + s.b } : { term: pick(sex, 'echtgenoot', 'echtgenote'), kind: 'inlaw', degree: s.a + s.b, partnerOf: via, viaTerm: bloodTerm(s.a, s.b, viaSex, false) };
    }
  }
  const marriages = dirs.filter((d) => d === 'partner').length;
  return { term: `verbonden via ${marriages} huwelijk${marriages === 1 ? '' : 'en'}`, kind: 'other' };
}

// ---------- andere stamboommappen (kwartiertje start --with) ----------
// The other folder's people get the prefix "with:<n>:", except people both folders hold (a confirmed match from
// compare): those become one person, so the family lines of both folders meet there. Every link from the other
// folder carries _with, so its sources are shown as that folder's.
function mergeWith(D, others) {
  const people = { ...D.people };
  const families = { ...D.families };
  const coupleKey = (ps) => [...ps].sort().join('|');
  const byCouple = new Map(Object.values(families).filter((f) => f.partners.length === 2).map((f) => [coupleKey(f.partners), f.id]));
  for (const o of others) {
    const same = new Map(o.bridges.map(([a, b]) => [b, a]));
    const pid = (id) => same.get(id) || `${o.id}:${id}`;
    const mark = (ev) => (ev ? { ...ev, _with: o.label } : ev);
    for (const p of Object.values(o.people)) if (!same.has(p.id)) people[pid(p.id)] = { ...p, id: pid(p.id), _with: o.label };
    for (const f of Object.values(o.families)) {
      const partners = f.partners.map(pid);
      const children = (f.children || []).map((c) => ({ ...mark(c), person: pid(c.person) }));
      const own = partners.length === 2 && byCouple.get(coupleKey(partners));
      if (own) {
        const fam = families[own];
        families[own] = { ...fam, children: [...fam.children, ...children.filter((c) => !fam.children.some((x) => x.person === c.person))] };
      } else {
        families[`${o.id}:${f.id}`] = { ...f, id: `${o.id}:${f.id}`, partners, children, union: mark(f.union), events: (f.events || []).map(mark), _with: o.label };
      }
    }
  }
  return { ...D, people, families, _with: others };
}

let merged = null;
export async function mountLink(root, ctx, aId, bId) {
  if (merged?.base !== ctx.D) {
    root.innerHTML = '<h1>Verband</h1><p class="muted">Bezig…</p>';
    const sides = await (await fetch('/api/compare/sides')).json();
    const others = await Promise.all(sides.map((s) => fetch(`/api/with/${s.id.split(':')[1]}`).then((r) => r.json())));
    merged = { base: ctx.D, D: others.length ? mergeWith(ctx.D, others.filter((o) => !o.error)) : ctx.D };
  }
  render(root, { ...ctx, D: merged.D }, aId, bId);
}

// ---------- weergave ----------
function render(root, ctx, aId, bId) {
  const { D, esc, badge, lifespan, sLink: ownLink, inline } = ctx;
  const sLink = (s, ev) => (ev?._with ? `<span title="bron in ${esc(ev._with)}">${esc(s)}</span>` : ownLink(s));
  const folder = (p) => (p?._with ? ` <span class="lwith">${esc(p._with)}</span>` : '');
  const adj = buildGraph(D);
  const A = D.people[aId] ? aId : D.config.root;
  const B = D.people[bId] ? bId : '';
  const name = (id) => esc(D.people[id]?.name || id);
  const picker = (side, id) => `
    <div class="lpick" data-side="${side}">
      <label>${side === 'a' ? 'Van' : 'Naar'}</label>
      <div class="board-find">
        <input type="search" placeholder="Kies een persoon…" value="${id ? esc(D.people[id].name) : ''}" autocomplete="off">
        <div class="board-hits" hidden></div>
      </div>
      <span class="muted small lsub">${id ? esc(lifespan(D.people[id])) : ''}${id ? folder(D.people[id]) : ''}</span>
    </div>`;

  let body = '';
  let groups = [];
  if (!B) body = '<p class="muted">Kies een tweede persoon om het verband te zien.</p>';
  else if (A === B) body = '<p class="muted">Dat is dezelfde persoon.</p>';
  else {
    groups = groupPaths([...shortestPaths(adj, A, B), ...allRoutes(D, adj, parentLinks(D), A, B)]);
    body = groups.length ? '<div class="lresult"></div>' : '<p class="muted">Geen verband gevonden in de gegevens. Misschien ontbreekt er een gezin of kindkoppeling.</p>';
  }

  root.innerHTML = `
    <h1>Verband</h1>
    <div class="lpickers">${picker('a', A)}<button class="lswap" title="Omdraaien">⇄</button>${picker('b', B)}</div>
    ${body}`;

  const choose = (side, id) => {
    const a = side === 'a' ? id : A;
    const b = side === 'b' ? id : B;
    location.hash = `#/verband/${a}/${b || ''}`;
  };
  root.querySelector('.lswap').addEventListener('click', () => { if (B) location.hash = `#/verband/${B}/${A}`; });
  root.querySelectorAll('.lpick').forEach((box) => {
    const input = box.querySelector('input');
    const hitsEl = box.querySelector('.board-hits');
    let hits = [];
    let sel = 0;
    const render = () => {
      hitsEl.hidden = !hits.length;
      hitsEl.innerHTML = hits.map((p, i) => `<a href="#" data-id="${p.id}" class="${i === sel ? 'sel' : ''}">${esc(p.name)} <span class="muted">${esc(lifespan(p))}</span>${folder(p)}</a>`).join('');
    };
    input.addEventListener('focus', () => input.select());
    input.addEventListener('input', () => {
      const q = input.value.trim().toLowerCase();
      sel = 0;
      hits = q.length < 2 ? [] : Object.values(D.people).filter((p) => [p.name, ...(p.aka || [])].join(' ').toLowerCase().includes(q)).slice(0, 10);
      render();
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, hits.length - 1); render(); e.preventDefault(); }
      if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); render(); e.preventDefault(); }
      if (e.key === 'Enter' && hits[sel]) choose(box.dataset.side, hits[sel].id);
    });
    hitsEl.addEventListener('click', (e) => {
      const a = e.target.closest('[data-id]');
      if (a) { e.preventDefault(); choose(box.dataset.side, a.dataset.id); }
    });
  });
  if (!B) root.querySelector('[data-side=b] input').focus();
  if (!groups.length) return;

  const result = root.querySelector('.lresult');
  const dna = dnaLine(D, A, B);
  const bloodGroups = groups.filter((g) => describe(D, g).kind === 'blood');
  const lineal = bloodGroups.length > 1 && bloodGroups.every((g) => g.steps.every((s) => s.dir === g.steps[0].dir));
  const labels = routeLabels(D, groups);
  const show = (gi) => {
    const g = groups[gi];
    const d = describe(D, g);
    const weakest = g.steps.reduce((w, s) => ((RANK[s.ev?.grade] ?? 4) > (RANK[w.ev?.grade] ?? -1) ? s : w), g.steps[0]);
    const law = d.kind === 'blood' ? `Bloedverwant in de ${d.degree}e graad` : d.kind === 'inlaw' ? `Aanverwant in de ${d.degree}e graad` : '';

    // knooppunten: personen, of een paar waar beide ouders de top vormen
    const items = [{ ids: [A] }];
    g.steps.forEach((s, i) => {
      const peak = g.peaks[i];
      items.push({ ids: peak && peak.size === 2 ? s.fam.partners.filter((p) => D.people[p]) : [s.to], in: s });
    });
    let level = 0;
    let col = 0;
    const turn = (i) => i > 0 && i < items.length - 1 && items[i].in.dir !== items[i + 1].in.dir;
    items.forEach((it, i) => {
      if (i > 0) {
        level += { up: 1, down: -1, partner: 0 }[it.in.dir];
        if (turn(i - 1) || turn(i) || it.in.dir === 'partner') col += 1;
      }
      it.level = level;
      it.col = col;
    });
    const maxL = Math.max(...items.map((it) => it.level));
    items.forEach((it) => { it.x = it.col * (W + GAPX); it.y = (maxL - it.level) * ROW; it.h = it.ids.length === 2 ? H + 28 : H; });
    const cw = Math.max(...items.map((it) => it.x)) + W;
    const ch = Math.max(...items.map((it) => it.y + it.h));

    const lines = [];
    const tags = [];
    for (let i = 1; i < items.length; i++) {
      const [p, q] = [items[i - 1], items[i]];
      const s = q.in;
      if (s.dir === 'partner') {
        const [l, r] = p.x < q.x ? [p, q] : [q, p];
        const y = l.y + H / 2;
        lines.push(`<path class="e-${s.ev?.grade || 'H'}" d="M${l.x + W},${y} H${r.x}"/>`);
        tags.push({ x: (l.x + W + r.x) / 2, y, s });
      } else {
        const [up, low] = s.dir === 'up' ? [q, p] : [p, q];
        const x1 = low.x + W / 2;
        const x2 = up.x + W / 2;
        const yTop = up.y + up.h;
        const mid = (yTop + low.y) / 2;
        lines.push(`<path class="e-${s.ev?.grade || 'H'}" d="M${x1},${low.y} V${mid} H${x2} V${yTop}"/>`);
        tags.push({ x: x1, y: (low.y + mid) / 2, s });
      }
    }
    const card = (it, i) => {
      const cls = ['pcard', 'lcard', i === 0 || i === items.length - 1 ? 'end' : '', it.ids.length === 2 ? 'couple' : '', D.people[it.ids[0]].line || ''].join(' ');
      const inner = it.ids.map((id) => {
        const p = D.people[id];
        const body = `<span class="pc-name">${name(id)}</span><span class="pc-years">${esc(lifespan(p))}${p._with ? ` · ${esc(p._with)}` : ''}</span>`;
        return p._with ? `<span class="lc-person">${body}</span>` : `<a class="lc-person" href="#/kaart/${id}">${body}</a>`;
      }).join('<span class="lc-x">×</span>');
      return `<div class="${cls}" style="transform:translate(${it.x}px,${it.y}px);height:${it.h}px">${inner}</div>`;
    };

    const couple = (fam) => fam.partners.filter((p) => D.people[p]).map(name).join(' en ');
    const rows = g.steps.map((s, i) => {
      const fromCouple = g.peaks[i - 1]?.size === 2;
      const toCouple = g.peaks[i]?.size === 2;
      const from = fromCouple ? couple(s.fam) : name(s.from);
      const to = toCouple ? couple(s.fam) : name(s.to);
      const what = { up: 'is kind van', down: fromCouple ? 'zijn ouders van' : 'is ouder van', partner: 'is getrouwd met' }[s.dir];
      const ev = s.ev;
      return `<tr class="${s === weakest && (RANK[s.ev?.grade] ?? 4) > 0 ? 'weak' : ''}"><td>${from} ${what} ${to}</td>
        <td>${ev ? `${badge(ev.grade)} ${(ev.sources || []).map((x) => sLink(x, ev)).join(', ')}${ev._with ? ` <span class="muted small">(${esc(ev._with)})</span>` : ''}` : '<span class="muted">geen bewijs</span>'}${ev?.note ? `<div class="note">${inline(ev.note)}</div>` : ''}</td></tr>`;
    });

    result.innerHTML = `
      <div class="lsummary">
        <p class="lterm">${d.partnerOf
          ? `<strong>${name(B)}</strong> is de ${esc(d.term)} van ${name(d.partnerOf)}, de <strong>${esc(d.viaTerm)}</strong> van ${name(A)}.`
          : d.spouseOfA
            ? `<strong>${name(B)}</strong> is de <strong>${esc(d.term)}</strong> van ${name(d.spouseOfA)}, de partner van ${name(A)}.`
            : `<strong>${name(B)}</strong> is de <strong>${esc(d.term)}</strong> van ${name(A)}.`}</p>
        ${bloodGroups.length > 1 ? `<p class="ldouble">${lineal ? `Kwartierverlies: ${bloodGroups.length} afstammingslijnen` : `Meervoudig verwant: ${bloodGroups.length} bloedlijnen`}. Kies hieronder welke je wilt zien.</p>`
          : bloodGroups.length && groups.length > bloodGroups.length ? '<p class="ldouble">Bloedverwant en ook aangetrouwd verwant. Kies hieronder welke route je wilt zien.</p>' : ''}
        ${dna ? `<p class="ldna" title="${esc(DNA_TITLE)}">Verwacht gedeeld DNA: <strong>${esc(dna.text)}</strong></p>` : ''}
        <p class="muted">${law ? `${law} (art. 1:3 BW) · ` : ''}${g.steps.length} stap${g.steps.length === 1 ? '' : 'pen'} · zwakste schakel ${badge(weakest.ev?.grade || 'H')} ${esc(GRADE_NL[weakest.ev?.grade] || 'geen bewijs')}</p>
      </div>
      ${groups.length > 1 ? `<div class="lalts"><span class="muted">Verbonden via:</span>${groups.map((og, i) => {
        const od = describe(D, og);
        const ow = Math.max(...og.steps.map((s) => RANK[s.ev?.grade] ?? 4));
        const viaMarriage = og.steps.some((s) => s.dir === 'partner') && od.kind !== 'partner';
        return `<button class="${i === gi ? 'on' : ''}" data-g="${i}">${viaMarriage ? 'aangetrouwd: ' : ''}${esc(od.term.replace(/ \(.*\)$/, ''))} ${labels[i] ? `· via ${esc(labels[i])} ` : ''}${badge(Object.keys(RANK).find((k) => RANK[k] === ow))}</button>`;
      }).join('')}</div>` : ''}
      <div class="lchart-wrap"><div class="lchart" style="width:${cw}px;height:${ch}px">
        <svg class="edges" width="${cw}" height="${ch}">${lines.join('')}</svg>
        ${items.map(card).join('')}
        ${tags.map((t) => `<span class="edge-grade" style="transform:translate(${t.x}px,${t.y}px)" title="${esc((t.s.ev?.sources || []).join(', '))}">${badge(t.s.ev?.grade || 'H')}</span>`).join('')}
      </div></div>
      <h2>Bewijs per stap</h2>
      <table class="lsteps">${rows.join('')}</table>`;

    const wrap = result.querySelector('.lchart-wrap');
    const chart = result.querySelector('.lchart');
    const k = Math.min(1, (wrap.clientWidth - 4) / cw);
    chart.style.transform = `scale(${k})`;
    wrap.style.height = `${ch * k + 8}px`;
    result.querySelectorAll('.lalts button').forEach((btn) => btn.addEventListener('click', () => show(Number(btn.dataset.g))));
  };
  show(0);
}
