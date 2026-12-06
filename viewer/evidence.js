export function renderEvidence(ctx, id) {
  const { D, IX, esc, badge, lifespan, fmtDate, FACT_NL, EVENT_NL, sLink, inline, bioHtml } = ctx;
  const p = D.people[id];
  const branches = D.config.branches || {};
  const who = (pid) => (D.people[pid] ? `<a href="#/kaart/${pid}" data-person="${pid}">${esc(D.people[pid].name)}</a> <span class="muted">${esc(lifespan(D.people[pid]))}</span>` : esc(pid));
  const ev = (x) => (x ? `${badge(x.grade)}<span class="srcs">${(x.sources || []).map(sLink).join(', ')}</span>` : '');
  const facts = [...p.facts].sort((a, b) => String(a.date ?? '9999').replace(/^\D+/, '').localeCompare(String(b.date ?? '9999').replace(/^\D+/, '')));
  const used = new Set();
  p.facts.forEach((f) => (f.sources || []).forEach((s) => used.add(s)));
  const parents = IX.parentsOf[id] || [];
  const fams = IX.partnerIn[id] || [];
  parents.forEach(({ link }) => (link.sources || []).forEach((s) => used.add(s)));
  fams.forEach((f) => [f.union, ...f.events].filter(Boolean).forEach((x) => (x.sources || []).forEach((s) => used.add(s))));
  const tags = [
    p.line === 'direct' ? '<span class="tag direct">directe lijn</span>' : '',
    p.line === 'hypothesis' ? '<span class="tag hypothesis">hypothese</span>' : '',
    p._possiblyLiving ? `<span class="tag living">${p.living ? 'levend' : 'mogelijk levend'}</span>` : '',
    p.branch ? `<span class="tag">tak ${esc(branches[p.branch] || p.branch)}</span>` : '',
  ].join(' ');
  const root = D.config.root;

  return `
    <header>
      <div>
        <h2>${esc(p.name)}</h2>
        <div class="ev-years">${esc(lifespan(p))} ${tags}</div>
        ${p.aka?.length ? `<div class="muted small">Ook: ${p.aka.map(esc).join(', ')}</div>` : ''}
      </div>
      <button class="close" title="Sluiten (Esc)">×</button>
    </header>
    <nav class="ev-links"><a href="#/persoon/${id}">Volledige pagina</a><a href="#/stamboom/${id}">Kwartierstaat</a>${id !== root && D.people[root] ? `<a href="#/verband/${root}/${id}">Verband met ${esc(D.people[root].name.split(' ')[0])}</a>` : ''}</nav>

    ${p.bio ? `<section><h3>Levensloop</h3>${bioHtml(p)}</section>` : ''}

    <section>
      <h3>Gegevens</h3>
      ${facts.length ? `<ul class="ev-facts">${facts.map((f) => `<li>
        <div class="ev-row"><span class="ev-type">${esc(FACT_NL[f.type] || f.type)}</span><span class="ev-what">${esc([fmtDate(f.date), f.value, f.address, f.place].filter(Boolean).join(' · '))}</span><span class="ev-proof">${ev(f)}</span></div>
        ${f.note ? `<div class="ev-note">${inline(f.note)}</div>` : ''}</li>`).join('')}</ul>` : '<p class="muted">Nog geen feiten.</p>'}
    </section>

    <section>
      <h3>Ouders</h3>
      ${parents.length ? parents.map(({ fam, link }) => `<div class="ev-fam">
        <div>${fam.partners.map(who).join('<br>')}</div>
        <div class="ev-row"><span class="ev-type">kind van dit paar</span><span class="ev-proof">${ev(link)}</span></div>
        ${link.note ? `<div class="ev-note">${inline(link.note)}</div>` : ''}</div>`).join('') : '<p class="muted">Onbekend.</p>'}
    </section>

    <section>
      <h3>Partners en kinderen</h3>
      ${fams.length ? fams.map((fam) => {
        const others = fam.partners.filter((x) => x !== id);
        return `<div class="ev-fam">
          <div>${others.length ? others.map(who).join(', ') : '<span class="muted">partner onbekend</span>'} ${fam.union ? `<span class="ev-proof">${ev(fam.union)}</span>` : ''}</div>
          ${fam.events.map((e) => `<div class="ev-row"><span class="ev-type">${esc(EVENT_NL[e.type] || e.type)}</span><span class="ev-what">${esc([fmtDate(e.date), e.address, e.place].filter(Boolean).join(' · '))}</span><span class="ev-proof">${ev(e)}</span></div>`).join('')}
          ${fam.children.length ? `<ul class="ev-kids">${fam.children.map((c) => `<li>${who(c.person)} <span class="ev-proof">${ev(c)}</span></li>`).join('')}</ul>` : ''}
        </div>`;
      }).join('') : '<p class="muted">Geen.</p>'}
    </section>

    ${(() => {
      const vs = Object.values(D.voyages || {}).filter((v) => v.people.includes(id)).sort((a, b) => String(a.from).replace(/^\D+/, '').localeCompare(String(b.from).replace(/^\D+/, '')));
      vs.forEach((v) => (v.sources || []).forEach((s) => used.add(s)));
      return vs.length ? `<section><h3>Reizen</h3><ul class="ev-facts">${vs.map((v) => `<li><div class="ev-row"><span class="ev-type">${esc(String(v.from ?? '').slice(0, 4))}</span><span class="ev-what"><a href="#/plaatsen/${v.id}">${esc(v.title)}</a></span><span class="ev-proof">${ev(v)}</span></div></li>`).join('')}</ul></section>` : '';
    })()}
    ${p.notes ? `<section><h3>Notities</h3><div class="ev-note">${inline(p.notes)}</div></section>` : ''}

    <section>
      <h3>Bronnen</h3>
      ${used.size ? `<ul class="ev-sources">${[...used].sort().map((s) => `<li>${sLink(s)} ${badge(D.sources[s]?.read)} <span>${esc(D.sources[s]?.title || '')}</span>${D.sources[s]?.files?.length ? ` <span class="muted small">· ${D.sources[s].files.length} scan${D.sources[s].files.length === 1 ? '' : 's'}</span>` : ''}</li>`).join('')}</ul>` : '<p class="muted">Geen.</p>'}
    </section>`;
}
