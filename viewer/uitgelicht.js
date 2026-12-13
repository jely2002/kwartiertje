import { latestOccupation } from '/viewer/focus.js';
import { scorePerson, scoreContext, MIN_SCORE, LIKENESS, MILITARY } from '/viewer/highlight-score.js';

const st = { branch: '', direct: false, sort: 'score', all: false };
const PAGE = 24;

const plain = (D, text) => String(text || '')
  .replace(/\[\[([a-z0-9-]+)\]\]/g, (m, id) => D.people[id]?.name || m)
  .replace(/\s*\((?:[^()]*\bB\d{2,}\b[^()]*)\)/g, '')
  .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  .replace(/[*_`]/g, '')
  .replace(/\s+/g, ' ')
  .trim();

function teaser(D, p, why = []) {
  if (!p.bio) {
    const f = p.facts.find((x) => LIKENESS.test(x.value || '')) || p.facts.find((x) => x.type === 'other' && x.value) || p.facts.find((x) => MILITARY.test(x.value || ''));
    return f ? plain(D, f.value).replace(/^./, (c) => c.toUpperCase()) : '';
  }
  const looks = why.includes('signalement');
  const served = why.includes('militair');
  const sentences = plain(D, p.bio).split(/(?<=[.!?])\s+(?=[A-ZÀ-Ý])/);
  const dull = /\b(geboren|gedoopt|ouders heetten|leeftijd(en)?|overleed in \d{4}\.?$)\b/i;
  const lively = /\b(eigenaar|bezat|kocht|verkocht|huis|land|schip|reis|zee|voer|kapitein|soldaat|regiment|tekende|handtekening|merkteken|kruisje|notaris|proces|rechtbank|gevangen|arm|bedeeld|pro deo|trouwgeld|belasting|verhuisde|vertrok|kwam uit|emigr|kadaster|perceel|herberg|molen|boerderij|winkel|weduw|failliet|brand|ziekte|cholera|pest)/i;
  const rank = (s) => (looks && LIKENESS.test(s) ? 4 : 0) + (served && MILITARY.test(s) ? 1 : 0) + (dull.test(s) ? -2 : 0) + (lively.test(s) ? 2 : 0) + Math.min(s.length / 120, 1);
  const pick = sentences.map((s, i) => ({ s, r: rank(s) - i * 0.05 })).sort((a, b) => b.r - a.r)[0].s;
  return pick.length > 220 ? `${pick.slice(0, 217).replace(/\s+\S*$/, '')}…` : pick;
}

export function highlights(D) {
  const c = scoreContext(D);
  return Object.values(D.people).filter((p) => !p.living && !p._possiblyLiving)
    .map((p) => ({ p, ...scorePerson(D, p, c) }))
    .filter((x) => x.p.highlight || x.score >= MIN_SCORE)
    .sort((a, b) => b.score - a.score);
}

function card(ctx, x) {
  const { D, esc, lifespan, inline } = ctx;
  const { p } = x;
  const occ = latestOccupation(p, D.config.occupations || {});
  const place = p.facts.find((f) => f.type === 'residence' && f.place)?.place || p.facts.find((f) => ['birth', 'baptism'].includes(f.type) && f.place)?.place;
  const sub = [occ?.value, place].filter(Boolean).map(esc).join(' · ');
  const pic = p.portrait
    ? `<img class="hl-pic" src="/scans/${p.portrait.file.split('/').map(encodeURIComponent).join('/')}" alt="" style="object-position:${esc(p.portrait.position || '50% 35%')}">`
    : `<span class="hl-pic hl-mono" aria-hidden="true">${esc(p.name.split(/\s+/).filter((w) => /^[A-ZÀ-Ý]/.test(w)).map((w) => w[0]).slice(0, 2).join(''))}</span>`;
  const auto = p.highlight ? '' : teaser(D, p, x.why);
  const hook = p.highlight ? `<p class="hl-hook">${inline(p.highlight)}</p>` : auto ? `<p class="hl-hook hl-auto">${esc(auto)}</p>` : '';
  return `<article class="hl-card${p.highlight ? ' pinned' : ''}">
    <a class="hl-head" href="#/persoon/${p.id}">${pic}<span><span class="hl-name ${p.line === 'direct' ? 'name-direct' : p.line === 'hypothesis' ? 'name-hypothesis' : ''}">${esc(p.name)}</span>
      <span class="hl-years">${esc(lifespan(p))}</span>${sub ? `<span class="hl-sub">${sub}</span>` : ''}</span></a>
    ${hook}
    <div class="hl-foot"><span class="hl-chip strong">${x.sources} ${x.sources === 1 ? 'bron' : 'bronnen'}</span>${x.why.map((c) => `<span class="hl-chip">${esc(c)}</span>`).join('')}
      <a class="hl-more small" href="#/kaart/${p.id}">kaart</a></div>
  </article>`;
}

export function highlightStrip(ctx, n = 4) {
  const list = highlights(ctx.D);
  const pinned = list.filter((x) => x.p.highlight);
  const pick = [...pinned, ...list.filter((x) => !x.p.highlight)].slice(0, n);
  if (!pick.length) return '';
  return `<div class="hl-grid">${pick.map((x) => card(ctx, x)).join('')}</div><p><a href="#/uitgelicht">Alle ${list.length} uitgelichte personen →</a></p>`;
}

export function mountUitgelicht(root, ctx) {
  const { D, esc } = ctx;
  const all = highlights(D);
  const birth = (p) => {
    const f = p.facts.find((x) => ['birth', 'baptism'].includes(x.type) && /\d{4}/.test(String(x.date ?? '')));
    return f ? Number(String(f.date).match(/\d{4}/)[0]) : 9999;
  };
  const draw = () => {
    let list = all.filter((x) => (!st.branch || x.p.branch === st.branch) && (!st.direct || x.p.line === 'direct'));
    if (st.sort === 'oud') list = [...list].sort((a, b) => birth(a.p) - birth(b.p));
    const pinned = list.filter((x) => x.p.highlight);
    const rest = list.filter((x) => !x.p.highlight);
    const shown = st.all ? rest : rest.slice(0, PAGE);
    const branches = [...new Set(all.map((x) => x.p.branch).filter(Boolean))];
    root.innerHTML = `
      <h1>Uitgelicht</h1>
      <p class="muted">Voorouders en verwanten van wie we meer weten dan doop, huwelijk en begrafenis: een foto, hoe ze eruitzagen, hun diensttijd, reizen, hun huis of land, een rechtszaak. Levende en mogelijk levende personen staan er niet in.</p>
      <div class="heat-controls">
        <select id="hl-branch"><option value="">Alle takken</option>${branches.map((b) => `<option value="${esc(b)}" ${st.branch === b ? 'selected' : ''}>${esc(D.config.branches?.[b] || b)}</option>`).join('')}</select>
        <select id="hl-sort"><option value="score" ${st.sort === 'score' ? 'selected' : ''}>Bijzonderste eerst</option><option value="oud" ${st.sort === 'oud' ? 'selected' : ''}>Oudste eerst</option></select>
        <label class="chip"><input type="checkbox" id="hl-direct" ${st.direct ? 'checked' : ''}> alleen directe lijn</label>
      </div>
      ${pinned.length ? `<h2>Bijzonder</h2><div class="hl-grid">${pinned.map((x) => card(ctx, x)).join('')}</div>` : ''}
      <h2>Verhalen <span class="muted small">${rest.length}</span></h2>
      ${shown.length ? `<div class="hl-grid">${shown.map((x) => card(ctx, x)).join('')}</div>` : '<p class="muted">Niemand in deze selectie.</p>'}
      ${rest.length > PAGE ? `<p><button type="button" class="linkbtn" id="hl-all">${st.all ? 'Minder tonen' : `Alle ${rest.length} tonen`}</button></p>` : ''}
      <p class="small muted">${pinned.length ? 'Onder "Bijzonder" staan personen met een eigen <code>highlight</code>-regel. ' : ''}Zet die met <code>kwartiertje set &lt;persoon&gt; highlight "…"</code>. De rest staat er om wat de bronnen over iemand vertellen: een foto weegt het zwaarst, dan een signalement (hoe iemand eruitzag), militaire dienst, reizen, de kadasterkaart, een rechtszaak, notariële akten en nalatenschappen. Het aantal bronnen telt nauwelijks mee. De chips op een kaart zeggen waarom iemand erin staat; de tekst is een zin uit de levensloop.</p>`;
    const on = (sel, ev, fn) => root.querySelector(sel)?.addEventListener(ev, fn);
    on('#hl-branch', 'change', (e) => { st.branch = e.target.value; draw(); });
    on('#hl-sort', 'change', (e) => { st.sort = e.target.value; draw(); });
    on('#hl-direct', 'change', (e) => { st.direct = e.target.checked; draw(); });
    on('#hl-all', 'click', () => { st.all = !st.all; draw(); });
  };
  draw();
}
