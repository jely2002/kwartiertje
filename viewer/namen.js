import { firstName, nameGroup, nameStem, birthYears, namingTradition, repeatedNames, TRADITION } from '/viewer/names.js';

const STEP = 25;
const RAMP = ['#cce3fd', '#9dc8f7', '#6aabf1', '#338ced', '#2370cd', '#1757ac', '#0e3d7e'];
const ROWS = { 20: '20 namen', 40: '40 namen', all: 'alle namen (2 of meer)' };
const st = { sex: localStorage.getItem('namen.sex') || 'M', est: localStorage.getItem('namen.est') !== '0', branch: '', rows: localStorage.getItem('namen.rows') || '20', cell: null };

export function mountNamen(root, ctx) {
  const { D, esc, pLink } = ctx;
  const years = birthYears(D);
  const people = Object.values(D.people).map((p) => ({ p, first: firstName(p), group: nameGroup(firstName(p), p.sex), ...(years[p.id] || {}) })).filter((x) => x.first && x.year);
  const tradition = namingTradition(D);
  const checks = tradition.flatMap((r) => r.checks);
  const known = checks.filter((c) => c.expected);
  const repeats = repeatedNames(D);
  const repeatOpen = repeats.filter((r) => r.state !== 'klopt');

  const draw = () => {
    const pool = people.filter((x) => (st.sex === 'all' || x.p.sex === st.sex) && (st.est || !x.est) && (!st.branch || x.p.branch === st.branch));
    const totals = {};
    for (const x of pool) totals[x.group] = (totals[x.group] || 0) + 1;
    let groups = Object.entries(totals).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([g]) => g);
    if (st.rows !== 'all') groups = groups.slice(0, Number(st.rows));
    const cols = [...new Set(pool.map((x) => Math.floor(x.year / STEP) * STEP))].sort((a, b) => a - b);
    const full = cols.length ? Array.from({ length: (cols.at(-1) - cols[0]) / STEP + 1 }, (_, i) => cols[0] + i * STEP) : [];
    const colN = Object.fromEntries(full.map((c) => [c, pool.filter((x) => Math.floor(x.year / STEP) * STEP === c).length]));
    const cellOf = (g, c) => pool.filter((x) => x.group === g && Math.floor(x.year / STEP) * STEP === c);
    const solid = (c) => colN[c] >= 5;
    const max = Math.max(0.0001, ...groups.flatMap((g) => full.filter(solid).map((c) => cellOf(g, c).length / colN[c])));
    const shade = (share) => RAMP[Math.min(RAMP.length - 1, Math.floor((share / max) * RAMP.length))];
    const spellings = (g) => [...new Set(pool.filter((x) => x.group === g).map((x) => x.first))].filter((s) => s !== g);

    const heat = groups.length ? `
      <div class="heat-wrap"><table class="heat">
        <tr><th class="heat-namecol"></th>${full.map((c) => `<th class="heat-col"><span>${c}</span><span class="muted small">n=${colN[c]}</span></th>`).join('')}<th class="muted small heat-totalcol">totaal</th></tr>
        ${groups.map((g) => `<tr><th class="heat-name" title="${esc(spellings(g).join(', '))}">${esc(g)}${spellings(g).length ? ` <span class="muted small">+${spellings(g).length}</span>` : ''}</th>${full.map((c) => {
          const n = cellOf(g, c).length;
          if (!n) return '<td class="heat-cell empty"></td>';
          const share = Math.min(n / colN[c], max);
          const dark = share / max > 0.55 && solid(c);
          const on = st.cell && st.cell.g === g && st.cell.c === c;
          return `<td class="heat-cell${on ? ' on' : ''}" data-g="${esc(g)}" data-c="${c}" style="background:${shade(share)};color:${dark ? '#fff' : 'var(--ink)'}${solid(c) ? '' : ';opacity:.4'}" title="${esc(g)}, ${c}–${c + STEP - 1}: ${n} van ${colN[c]} (${Math.round((n / colN[c]) * 100)}%)">${n}</td>`;
        }).join('')}<td class="muted small heat-total">${totals[g]}</td></tr>`).join('')}
      </table></div>
      <div class="heat-legend small muted">aandeel van de ${st.sex === 'M' ? 'mannen' : st.sex === 'F' ? 'vrouwen' : 'personen'} uit die ${STEP} jaar: ${RAMP.map((c) => `<i style="background:${c}"></i>`).join('')} <span>0 → ${Math.round(max * 100)}%</span> · het getal is het aantal personen · vage kolommen tellen minder dan vijf personen</div>` : '<p class="muted">Geen namen die twee keer of vaker voorkomen in deze selectie.</p>';

    const cell = st.cell ? cellOf(st.cell.g, st.cell.c) : [];
    const cellList = st.cell && cell.length ? `
      <div class="card heat-pick"><h3>${esc(st.cell.g)}, ${st.cell.c}–${st.cell.c + STEP - 1} (${cell.length})</h3>
      <ul>${cell.sort((a, b) => a.year - b.year).map((x) => `<li>${pLink(x.p.id)}${x.est ? ` <span class="muted small">geboortejaar geschat uit ${esc(x.how)} (${x.year})</span>` : ''}</li>`).join('')}</ul></div>` : '';

    const estN = pool.filter((x) => x.est).length;
    root.querySelector('#heat').innerHTML = `
      <div class="heat-controls">
        <span class="chips">${[['M', 'Mannen'], ['F', 'Vrouwen'], ['all', 'Samen']].map(([k, l]) => `<label class="chip"><input type="radio" name="hsex" value="${k}" ${st.sex === k ? 'checked' : ''}> ${l}</label>`).join('')}</span>
        <label class="chip"><input type="checkbox" id="hest" ${st.est ? 'checked' : ''}> geschatte geboortejaren meetellen</label>
        <select id="hbranch"><option value="">Alle takken</option>${Object.entries(D.config.branches || {}).map(([k, l]) => `<option value="${esc(k)}" ${st.branch === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
        <select id="hrows">${Object.entries(ROWS).map(([k, l]) => `<option value="${k}" ${st.rows === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      </div>
      <p class="small muted">${pool.length} personen${estN ? `, van wie ${estN} met een geschat geboortejaar` : ''}. Varianten tellen als één naam: Jan bij Johannes, Neeltje bij Cornelia, Grietje bij Margaretha; beweeg over een naam voor de spellingen. Klik op een vakje voor de personen.</p>
      ${heat}${cellList}`;
    root.querySelectorAll('input[name=hsex]').forEach((i) => i.addEventListener('change', () => { st.sex = i.value; st.cell = null; localStorage.setItem('namen.sex', st.sex); draw(); }));
    root.querySelector('#hest').addEventListener('change', (e) => { st.est = e.target.checked; localStorage.setItem('namen.est', st.est ? '1' : '0'); draw(); });
    root.querySelector('#hbranch').addEventListener('change', (e) => { st.branch = e.target.value; st.cell = null; draw(); });
    root.querySelector('#hrows').addEventListener('change', (e) => { st.rows = e.target.value; localStorage.setItem('namen.rows', st.rows); draw(); });
    root.querySelectorAll('.heat-cell[data-g]').forEach((td) => td.addEventListener('click', () => {
      const pick = { g: td.dataset.g, c: Number(td.dataset.c) };
      st.cell = st.cell && st.cell.g === pick.g && st.cell.c === pick.c ? null : pick;
      draw();
      root.querySelector('.heat-pick')?.scrollIntoView({ block: 'nearest' });
    }));
  };

  const ruleRows = TRADITION.map((r) => {
    const s = checks.filter((c) => c.rule === r && c.expected);
    const hit = s.filter((c) => c.match).length;
    return `<tr><td>${r.n === 1 ? 'Eerste' : 'Tweede'} ${r.sex === 'M' ? 'zoon' : 'dochter'}</td><td>naar ${r.side}</td><td>${hit} van ${s.length}</td><td>${s.length ? `${Math.round((hit / s.length) * 100)}%` : '—'}</td></tr>`;
  }).join('');

  const tag = (c) => {
    if (c.match) return `<span class="tag ok">naar ${esc(c.rule.side)}</span>`;
    if (c.expected) {
      const other = c.after.filter((a) => a.p.id !== c.expected.id);
      return other.length ? `<span class="tag">naar ${other.map((a) => esc(SIDE[a.k])).join(', ')}</span>` : `<span class="tag muted">${esc(c.rule.side)} heette ${esc(firstName(c.expected))}</span>`;
    }
    return `<span class="tag hint">${esc(c.rule.side)} onbekend: heette mogelijk ${esc(c.group)}</span>`;
  };
  const famRows = tradition.filter((r) => r.checks.some((c) => c.expected || c.after.length)).map((r) => `<tr><td>${pLink(r.father.id)} × ${pLink(r.mother.id)}</td><td>${r.checks.map((c) => `<div>${c.n}e ${c.child.sex === 'M' ? 'zoon' : 'dochter'} ${pLink(c.child.id)} ${tag(c)}</div>`).join('')}</td></tr>`).join('');

  const predictions = checks.filter((c) => !c.expected).filter((c) => {
    const parent = c.rule.side.startsWith('vaders') ? 'father' : 'mother';
    const fam = tradition.find((r) => r.checks.includes(c));
    return fam && fam[parent];
  }).map((c) => {
    const fam = tradition.find((r) => r.checks.includes(c));
    const parent = c.rule.side.startsWith('vaders') ? fam.father : fam.mother;
    const followers = fam.checks.filter((x) => x.expected);
    const conf = followers.length ? `${followers.filter((x) => x.match).length} van ${followers.length} andere regels kloppen in dit gezin` : 'geen andere grootouder bekend om mee te vergelijken';
    return { c, parent, conf, score: followers.length ? followers.filter((x) => x.match).length / followers.length : -1 };
  }).sort((a, b) => b.score - a.score);

  const strong = predictions.filter((x) => x.score > 0);
  const weak = predictions.filter((x) => x.score <= 0);
  const predTable = (list) => list.length ? `<table><tr><th>Ouder</th><th>Voorspelling</th><th>Op grond van</th><th>Gezin</th></tr>${list.map(({ c, parent, conf }) => `<tr><td>${pLink(parent.id)}</td><td>${c.rule.side.endsWith('vader') ? 'vader' : 'moeder'} heette mogelijk <strong>${esc(c.group)}</strong></td><td class="small">${c.n}e ${c.child.sex === 'M' ? 'zoon' : 'dochter'} ${pLink(c.child.id)}</td><td class="small muted">${esc(conf)}</td></tr>`).join('')}</table>` : '<p class="muted">Geen gezin dat de traditie elders aantoonbaar volgt.</p>';

  const repRow = (r) => `<tr><td>${pLink(r.older.id)}</td><td>${pLink(r.younger.id)}</td><td class="small">${r.state === 'botst' ? '<span class="tag warn">de oudste leeft nog bij de geboorte van de jongste</span> controleer of dit twee personen zijn, of een andere naam' : r.state === 'zoek' ? `<span class="tag hint">geen overlijden bekend</span> zoek een begrafenis van de oudste${r.to ? ` vóór ${String(r.to).slice(0, 4)}` : ''}` : 'de oudste overleed eerst'}</td></tr>`;

  root.innerHTML = `
    <h1>Namen</h1>
    <p class="muted">Voornamen door de tijd, vernoemingen naar grootouders en kinderen die een naam kregen die al eerder in het gezin gegeven was.</p>
    <div class="stats">
      <div class="card"><div class="big">${people.length}</div>personen met een voornaam en geboortejaar <span class="muted small">(${people.filter((x) => x.est).length} geschat)</span></div>
      <div class="card"><div class="big">${new Set(people.map((x) => x.group)).size}</div>namen, varianten samengenomen</div>
      <div class="card"><div class="big">${known.length ? `${Math.round((known.filter((c) => c.match).length / known.length) * 100)}%` : '—'}</div>vernoemd volgens de traditie, waar de grootouder bekend is (${known.filter((c) => c.match).length} van ${known.length})</div>
      <div class="card"><div class="big">${repeatOpen.length}</div>namen twee keer gegeven om na te kijken</div>
    </div>
    <h2>Voornamen door de tijd</h2>
    <div id="heat"></div>

    <h2>Vernoeming</h2>
    <p class="small muted">De gewoonte: de eerste zoon naar de vader van de vader, de tweede naar de vader van de moeder; de eerste dochter naar de moeder van de moeder, de tweede naar de moeder van de vader. Daarna vaak de ouders zelf en overleden familie. De volgorde komt uit de geboorte- of doopdatum; een kind dat niet in de stamboom staat schuift alles op. Hendrikje telt als vernoemd naar Hendrik.</p>
    <table><tr><th>Kind</th><th>Regel</th><th>Klopt</th><th></th></tr>${ruleRows}</table>

    <h3>Voorspelde namen van onbekende grootouders (${strong.length})</h3>
    <p class="small muted">Waar een grootouder onbekend is, voorspelt de traditie zijn of haar voornaam. Hier staan de gezinnen waar minstens één andere regel aantoonbaar klopt; de rest staat ingeklapt. Een hulpmiddel bij het zoeken, geen bewijs.</p>
    ${predictions.length ? `${predTable(strong)}${weak.length ? `<details><summary>Zonder steun uit de rest van het gezin (${weak.length})</summary>${predTable(weak)}</details>` : ''}` : '<p class="muted">Geen.</p>'}

    <details><summary>Per gezin (${tradition.filter((r) => r.checks.some((c) => c.expected || c.after.length)).length})</summary>
      <table><tr><th>Ouders</th><th>Kinderen in volgorde</th></tr>${famRows}</table>
    </details>

    <h2>Zelfde naam twee keer in een gezin</h2>
    <p class="small muted">Een kind kreeg meestal pas de naam van een ouder broertje of zusje als dat overleden was. Staat dat overlijden er niet in, dan is er een begrafenis te vinden; leeft het oudste kind volgens de stamboom nog, dan klopt er iets niet.</p>
    ${repeats.length ? `<table><tr><th>Oudste</th><th>Jongste</th><th></th></tr>${repeatOpen.map(repRow).join('')}</table>${repeats.length > repeatOpen.length ? `<details><summary>Klopt al (${repeats.length - repeatOpen.length})</summary><table>${repeats.filter((r) => r.state === 'klopt').map(repRow).join('')}</table></details>` : ''}` : '<p class="muted">Geen.</p>'}`;
  draw();
}

const SIDE = { ff: 'vaders vader', fm: 'vaders moeder', mf: 'moeders vader', mm: 'moeders moeder' };
