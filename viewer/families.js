// One row per surname line (father to son) in the ancestry, placed by generation. A mother starts a new line
// in the column where she married into the line below; the vertical connector shows that marriage.
const PARTICLES = new Set(['van', 'de', 'der', 'den', 'ter', 'ten', 'te', 'het', "'t", 'la', 'le', 'du', 'von', 'zu', 'vom', 'op', 'in', "d'"]);
const COL = 96, ROW = 26, CELL_H = 20, HEAD = 38, LEFT = 12, LABEL_W = 320;
const st = { singles: localStorage.getItem('families.singles') === '1', collapsed: new Set() };

const surname = (name) => {
  const words = String(name || '').replace(/\(.*?\)/g, '').trim().split(/\s+/);
  if (words.length < 2) return '';
  let i = words.length - 1;
  while (i > 1 && PARTICLES.has(words[i - 1].toLowerCase())) i--;
  return words.slice(i).join(' ');
};
const firstName = (name) => String(name || '').split(/\s+/)[0];

export function mountFamilies(root, ctx) {
  const { D, IX, esc, lifespan } = ctx;
  const yearOf = (p) => {
    const f = p.facts.find((x) => ['birth', 'baptism'].includes(x.type) && /\d{4}/.test(x.date || ''));
    return f ? Number(String(f.date).match(/\d{4}/)[0]) : null;
  };
  const placeOf = (p) => p.facts.find((x) => ['birth', 'baptism'].includes(x.type) && x.place)?.place || p.facts.find((x) => x.place)?.place || '';
  const parentsOf = (id) => {
    const pf = (IX.parentsOf[id] || [])[0];
    if (!pf) return {};
    const ps = pf.fam.partners.map((x) => D.people[x]).filter(Boolean);
    let father = ps.find((x) => x.sex === 'M');
    let mother = ps.find((x) => x !== father);
    if (!father && mother?.sex !== 'F') { father = mother; mother = undefined; }
    return { father, mother, grade: pf.link.grade };
  };

  // build lines
  const seen = new Map();
  const lines = [];
  const build = (entry, gen, parent, joinGrade) => {
    const line = { id: entry.id, gen, members: [], children: [], parent, joinGrade, size: 0 };
    lines.push(line);
    let p = entry, g = gen, grade = joinGrade;
    while (p) {
      if (seen.has(p.id)) { line.members.push({ p, g, grade, repeat: true }); break; }
      seen.set(p.id, line);
      line.members.push({ p, g, grade });
      const { father, mother, grade: pg } = parentsOf(p.id);
      if (mother) line.children.push({ person: mother, gen: g + 1, grade: pg });
      p = father;
      g += 1;
      grade = pg;
    }
    line.children = line.children.map((c) => (seen.has(c.person.id) ? { repeat: c.person, gen: c.gen } : build(c.person, c.gen, line, c.grade)));
    line.size = line.members.length + line.children.reduce((n, c) => n + (c.size || 0), 0);
    return line;
  };
  const rootP = D.people[D.config.root];
  if (!rootP) { root.innerHTML = '<h1>Families</h1><p class="muted">Geen hoofdpersoon ingesteld.</p>'; return; }
  const top = build(rootP, 1, null, null);
  const single = (l) => l.size === 1;
  const maxGen = Math.max(...lines.flatMap((l) => l.members.map((m) => m.g)));

  const names = (l) => {
    const out = [];
    for (const m of [...l.members].reverse()) { const s = surname(m.p.name); if (s && !out.includes(s)) out.push(s); }
    return out;
  };
  const span = (l) => {
    const ys = l.members.map((m) => yearOf(m.p)).filter(Boolean);
    return ys.length ? `${Math.min(...ys)}–${Math.max(...ys)}` : '';
  };
  const mainPlace = (l) => {
    const n = {};
    for (const m of l.members) { const pl = placeOf(m.p).replace(/,.*$/, ''); if (pl) n[pl] = (n[pl] || 0) + 1; }
    return Object.entries(n).sort((a, b) => b[1] - a[1]).map(([k]) => k).slice(0, 2).join(', ');
  };
  const genYears = {};
  for (const l of lines) for (const m of l.members) { const y = yearOf(m.p); if (y) (genYears[m.g] = genYears[m.g] || []).push(y); }
  const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

  const draw = () => {
    const rows = [];
    const walk = (l, depth) => {
      rows.push({ l, depth });
      if (st.collapsed.has(l.id)) return;
      const kids = l.children.filter((c) => c.members && (st.singles || !single(c))).sort((a, b) => b.gen - a.gen);
      for (const c of kids) walk(c, depth + 1);
    };
    walk(top, 0);
    const rowOf = new Map(rows.map((r, i) => [r.l, i]));
    const x = (g) => LEFT + (g - 1) * COL;
    const y = (i) => HEAD + i * ROW;
    const W = x(maxGen + 1) + LABEL_W;
    const H = y(rows.length) + 10;
    const hidden = lines.filter((l) => l !== top && single(l)).length;
    const hiddenKids = (l) => l.children.filter((c) => c.members && !st.singles && single(c)).length;
    const below = (l) => l.children.filter((c) => c.members).reduce((n, c) => n + c.size, 0);

    const head = Array.from({ length: maxGen }, (_, i) => i + 1).map((g) => `<text class="fh" x="${x(g) + 4}" y="14">${g}</text>
      <text class="fh sub" x="${x(g) + 4}" y="28">${genYears[g] ? `~${median(genYears[g])}` : ''}</text>
      <line class="fgrid" x1="${x(g)}" y1="${HEAD - 4}" x2="${x(g)}" y2="${H}"/>`).join('');

    const links = rows.filter((r) => r.l.parent && rowOf.has(r.l.parent)).map((r) => {
      const pi = rowOf.get(r.l.parent), ci = rowOf.get(r.l);
      const cx = x(r.l.gen) + 3;
      return `<path class="flink ${r.l.joinGrade || ''}" d="M${cx},${y(pi) + CELL_H} V${y(ci) + CELL_H / 2} H${cx + 6}"/>`;
    }).join('');

    const body = rows.map(({ l }, i) => {
      const cells = l.members.map((m) => `<a href="#/kaart/${m.p.id}" class="fcell ${m.p.line || ''} ${m.repeat ? 'repeat' : ''} ${m.grade === 'H' ? 'hyp' : ''}">
        <title>${esc(m.p.name)} ${esc(lifespan(m.p))}${placeOf(m.p) ? ` · ${esc(placeOf(m.p))}` : ''}${m.repeat ? ' · komt al eerder voor (kwartierverlies)' : ''}</title>
        <rect x="${x(m.g) + 10}" y="${y(i)}" width="${COL - 14}" height="${CELL_H}" rx="3"/>
        <text x="${x(m.g) + 15}" y="${y(i) + 14}">${m.repeat ? '↺ ' : ''}${esc(firstName(m.p.name).slice(0, 11))}</text></a>`).join('');
      const end = x(l.members.at(-1).g + 1) + 2;
      const nm = names(l);
      const more = l.children.filter((c) => c.members).length;
      const toggle = more ? `<a href="#" class="ftoggle" data-line="${l.id}"><title>${st.collapsed.has(l.id) ? 'Uitklappen' : 'Inklappen'}</title><text x="${end}" y="${y(i) + 14}">${st.collapsed.has(l.id) ? '▸' : '▾'}</text></a>` : '';
      const extra = st.collapsed.has(l.id) ? ` · +${below(l)} ingeklapt` : hiddenKids(l) ? ` · +${hiddenKids(l)} eenling${hiddenKids(l) === 1 ? '' : 'en'}` : '';
      return `${cells}${toggle}<text class="flabel" x="${end + (more ? 14 : 0)}" y="${y(i) + 14}"><tspan class="fname">${esc(nm.join(' / ') || firstName(l.members[0].p.name))}</tspan><tspan class="fmeta"> ${l.members.length} gen · ${esc(span(l))}${mainPlace(l) ? ` · ${esc(mainPlace(l))}` : ''}${extra}</tspan></text>`;
    }).join('');

    root.innerHTML = `
      <h1>Families</h1>
      <div class="tree-controls">
        <label><input type="checkbox" id="fam-singles" ${st.singles ? 'checked' : ''}> Toon eenlingen</label>
        <button id="fam-collapse">Alles inklappen tot generatie 4</button>
        <button id="fam-expand">Alles uitklappen</button>
        <span class="muted small">${lines.length} familielijnen${st.singles ? '' : `, waarvan ${hidden} eenlingen verborgen (één voorouder zonder ouders)`}. Elke rij is een achternaam van vader op zoon; de kolom is de generatie vanaf ${esc(rootP.name)}. Een verticale lijn is een moeder die in de rij erboven trouwde. Klik een naam voor de persoonskaart, ▾ om in te klappen.</span>
      </div>
      <div class="tree-wrap families"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${head}${links}${body}</svg></div>`;

    root.querySelector('#fam-singles').addEventListener('change', (e) => { st.singles = e.target.checked; localStorage.setItem('families.singles', st.singles ? '1' : '0'); draw(); });
    root.querySelector('#fam-expand').addEventListener('click', () => { st.collapsed.clear(); draw(); });
    root.querySelector('#fam-collapse').addEventListener('click', () => {
      st.collapsed = new Set(lines.filter((l) => l.gen >= 4 && l.children.some((c) => c.members)).map((l) => l.id));
      draw();
    });
    root.querySelectorAll('.ftoggle').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      const id = a.dataset.line;
      if (st.collapsed.has(id)) st.collapsed.delete(id); else st.collapsed.add(id);
      const sy = window.scrollY;
      draw();
      window.scrollTo(0, sy);
    }));
  };
  draw();
}
