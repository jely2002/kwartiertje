const KIND_NL = { reading: 'Lezing controleren', crop: 'Betere uitsnede', identity: 'Zelfde persoon?', other: 'Vraag' };
const STATUS_NL = { open: 'Open', answered: 'Beantwoord, wacht op verwerking', closed: 'Afgerond' };
const VERDICT_NL = { yes: 'Ja, klopt', no: 'Nee, anders', unsure: 'Weet ik niet / onleesbaar', done: 'Uitsnede geleverd', answer: 'Antwoord' };

const CHOICES = {
  reading: [['yes', 'Klopt'], ['no', 'Er staat iets anders'], ['unsure', 'Onleesbaar']],
  identity: [['yes', 'Ja, dezelfde'], ['no', 'Nee'], ['unsure', 'Weet ik niet']],
  crop: [['done', 'Uitsnede insturen'], ['unsure', 'Lukt niet']],
  other: [['answer', 'Antwoord insturen'], ['unsure', 'Weet ik niet']],
};

const drafts = {};
const encPath = (p) => p.split('/').map(encodeURIComponent).join('/');
const isImage = (f) => /\.(jpe?g|png|webp|gif|pdf)$/i.test(f || '');
const imageUrl = (f) => `/scans/${encPath(f)}${/\.pdf$/i.test(f) ? '?jpeg' : ''}`;
const byPriority = (a, b) => (a.priority || 2) - (b.priority || 2) || a.id.localeCompare(b.id, 'en', { numeric: true });

export function openReviews(D) {
  return Object.values(D.reviews || {}).filter((r) => r.status === 'open').sort(byPriority);
}

export function checkedMark(s, esc) {
  if (!s?._checked?.length) return '';
  const title = s._checked.map((c) => `${c.review}: ${c.by}${c.date ? `, ${c.date}` : ''}${c.text ? ` (${c.text})` : ''}`).join('\n');
  return `<span class="chk" title="Door een mens gecontroleerd\n${esc(title)}">✓ gecontroleerd</span>`;
}

function regionView(r, esc, cls = '') {
  if (!r.file || !isImage(r.file)) return r.file ? `<p>${esc(r.file)}</p>` : '';
  const url = imageUrl(r.file);
  return `<div class="rv-crop ${cls}" data-region="${esc(JSON.stringify(r.region || null))}"><img src="${url}" alt="Uitsnede uit ${esc(r.file)}"></div>`;
}

function layoutCrops(root) {
  root.querySelectorAll('.rv-crop').forEach((box) => {
    const img = box.querySelector('img');
    const region = JSON.parse(box.dataset.region || 'null');
    const apply = () => {
      if (!img.naturalWidth) return;
      if (!region) { box.classList.add('whole'); return; }
      const [rx, ry, rw, rh] = region;
      const aspect = img.naturalHeight / img.naturalWidth;
      const padY = Math.max(rh * 0.8, 0.02);
      const padX = Math.max(rw * 0.08, 0.015);
      const x = Math.max(0, rx - padX);
      const y = Math.max(0, ry - padY);
      const w = Math.min(1, rx + rw + padX) - x;
      let h = Math.min(1, ry + rh + padY) - y;
      if (box.classList.contains('thumb')) h = Math.max(h, Math.min(1 - y, (w * 0.45) / aspect));
      const W = box.clientWidth;
      const scale = (W * (box.classList.contains('zoomed') ? 2.2 : 1)) / (w * img.naturalWidth);
      const maxH = parseFloat(getComputedStyle(box).maxHeight) || Infinity;
      box.style.height = `${Math.min(h * img.naturalHeight * scale, maxH)}px`;
      img.style.width = `${img.naturalWidth * scale}px`;
      img.style.left = `${-x * img.naturalWidth * scale}px`;
      img.style.top = `${-y * img.naturalHeight * scale}px`;
      let mark = box.querySelector('.rv-box');
      if (!mark) { mark = document.createElement('span'); mark.className = 'rv-box'; box.append(mark); }
      const px = (v) => `${v}px`;
      Object.assign(mark.style, { left: px((rx - x) * img.naturalWidth * scale), top: px((ry - y) * img.naturalHeight * scale), width: px(rw * img.naturalWidth * scale), height: px(rh * img.naturalHeight * scale) });
    };
    if (img.complete) apply(); else img.addEventListener('load', apply, { once: true });
    if (box.classList.contains('big') && region) {
      box.title = 'Klik om in of uit te zoomen';
      box.addEventListener('click', () => {
        box.classList.toggle('zoomed');
        apply();
        const mark = box.querySelector('.rv-box');
        box.scrollLeft = box.classList.contains('zoomed') ? Math.max(0, mark.offsetLeft - 40) : 0;
        box.scrollTop = box.classList.contains('zoomed') ? Math.max(0, mark.offsetTop - box.clientHeight / 3) : 0;
      });
    }
  });
}

function pageList(ctx) {
  const { D, esc } = ctx;
  const all = Object.values(D.reviews || {}).sort(byPriority);
  const card = (r) => `<a class="rv-card card ${r.status}" href="#/controle/${r.id}">
      ${regionView(r, esc, 'thumb')}
      <div class="rv-card-body">
        <div class="rv-card-meta"><strong>${r.id}</strong> · ${esc(KIND_NL[r.kind] || r.kind)} · ${esc(r.source)}${r.priority === 1 ? ' · <span class="tag direct">eerst</span>' : ''}</div>
        <div class="rv-card-q">${esc(r.question)}</div>
        ${r.answer ? `<div class="muted small">${esc(r.answer.by)}: ${esc(VERDICT_NL[r.answer.verdict] || r.answer.verdict)}${r.answer.text ? ` — ${esc(r.answer.text)}` : ''}</div>` : ''}
      </div></a>`;
  const section = (title, list, note) => `<h2>${title} <span class="muted">(${list.length})</span></h2>${note ? `<p class="muted small">${note}</p>` : ''}
    ${list.length ? `<div class="rv-grid">${list.map(card).join('')}</div>` : '<p class="muted">Geen.</p>'}`;
  return `<h1>Controle</h1>
    <p class="lead">Vragen van de agent over scans: klopt een lezing, is dit dezelfde persoon, kan er een scherpere uitsnede komen. Een bevestigd antwoord zet <span class="chk">✓ gecontroleerd</span> bij de bron.</p>
    ${section('Open', all.filter((r) => r.status === 'open'))}
    ${section('Beantwoord', all.filter((r) => r.status === 'answered'), 'De agent verwerkt deze antwoorden in de feiten en sluit de vraag dan af. Tot die tijd kun je je antwoord nog aanpassen.')}
    ${section('Afgerond', all.filter((r) => r.status === 'closed').reverse())}
    <p class="small muted">Vragen staan in <code>data/reviews/</code>. Nieuwe vraag: <code>npm run ask -- Bxx "…"</code>.</p>`;
}

function pageDetail(ctx, id) {
  const { D, esc, sLink, inline, pLink } = ctx;
  const r = D.reviews?.[id];
  if (!r) return `<h1>Onbekende vraag</h1><p>${esc(id)}</p>`;
  const s = D.sources[r.source];
  const open = openReviews(D);
  const idx = open.findIndex((x) => x.id === id);
  const next = open.filter((x) => x.id !== id)[0];
  const draft = drafts[id] || (drafts[id] = { text: r.answer?.text || '', files: [...(r.answer?.files || [])] });
  const reviewers = (D.config.reviewers || []).map(String);
  const me = localStorage.getItem('kwartiertje.reviewer') || reviewers[0] || '';
  const editable = r.status !== 'closed';
  const fullUrl = r.file ? `/scans/${encPath(r.file)}` : null;

  const answerBlock = r.answer ? `<div class="rv-answer ${r.status}">
      <div><strong>${esc(VERDICT_NL[r.answer.verdict] || r.answer.verdict)}</strong> <span class="muted small">— ${esc(r.answer.by)}, ${esc(r.answer.date || '')}</span></div>
      ${r.answer.text ? `<div>${inline(r.answer.text)}</div>` : ''}
      ${(r.answer.files || []).map((f) => `<div class="small"><a href="/scans/${encPath(f)}" target="_blank">${esc(f)}</a></div>`).join('')}
      ${r.resolution ? `<div class="rv-resolution"><span class="muted small">Verwerkt:</span> ${inline(r.resolution)}</div>` : ''}
    </div>` : '';

  const form = editable ? `<form class="rv-form" autocomplete="off">
      <label class="rv-label" for="rv-text">${r.kind === 'reading' ? 'Wat staat er volgens jou? (nodig bij "iets anders")' : 'Toelichting'}</label>
      <textarea id="rv-text" rows="3" placeholder="${r.kind === 'reading' ? 'Bijv. Jansen, met een duidelijke e' : 'Optioneel'}">${esc(draft.text)}</textarea>
      <div class="rv-drop" tabindex="0">
        <strong>Betere uitsnede of scan</strong> · sleep een bestand hierheen, plak met ⌘V, of <label class="rv-pick">kies een bestand<input type="file" accept="image/*,.pdf" hidden multiple></label>
        <div class="rv-files">${draft.files.map((f) => `<span class="rv-file">${esc(f.split('/').pop())}</span>`).join('')}</div>
      </div>
      <div class="rv-actions">
        ${CHOICES[r.kind].map(([v, label], i) => `<button type="button" class="btn ${i === 0 ? 'primary' : ''}" data-verdict="${v}">${label}<kbd>${i + 1}</kbd></button>`).join('')}
        <span class="rv-who">als ${reviewers.length > 1 ? `<select id="rv-by">${reviewers.map((n) => `<option ${n === me ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>` : reviewers.length ? `<strong>${esc(reviewers[0])}</strong>` : `<input id="rv-by" value="${esc(me)}" placeholder="Je naam" size="10">`}</span>
      </div>
      <p class="rv-error" hidden></p>
    </form>` : '';

  return `<p class="small"><a href="#/controle">← Controle</a>${idx >= 0 ? ` · open vraag ${idx + 1} van ${open.length}` : ''}${next ? ` · <a href="#/controle/${next.id}">volgende →</a>` : ''}</p>
    <div class="rv-head">
      <h1>${esc(r.question)}</h1>
      <p class="muted">${r.id} · ${esc(KIND_NL[r.kind] || r.kind)} · ${esc(STATUS_NL[r.status])} · gesteld ${esc(r.created || '')} door ${esc(r.asked_by || '?')}</p>
    </div>
    <div class="rv-layout">
      <div class="rv-main">
        ${regionView(r, esc, 'big')}
        ${r.reading ? `<div class="rv-reading"><span class="muted small">Lezing van de agent</span><div>${inline(r.reading)}</div></div>` : ''}
        ${r.checked ? `<div class="rv-reading rv-checked"><span class="muted small">Al nagekeken</span><div>${inline(r.checked)}</div></div>` : ''}
        ${answerBlock}
        ${form}
      </div>
      <aside class="rv-side">
        <h3>Bron</h3>
        <p>${sLink(r.source)} ${ctx.badge(s?.read)} ${esc(s?.title || '')} ${checkedMark(s, esc)}</p>
        ${r.people.length ? `<h3>Personen</h3><ul>${r.people.map((p) => `<li>${pLink(p)}</li>`).join('')}</ul>` : ''}
        ${fullUrl && isImage(r.file) ? `<h3>Hele scan</h3><a class="rv-full" href="${fullUrl}" target="_blank" title="Openen op ware grootte"><img src="${imageUrl(r.file)}" alt="">${r.region ? `<span class="rv-box" style="left:${r.region[0] * 100}%;top:${r.region[1] * 100}%;width:${r.region[2] * 100}%;height:${r.region[3] * 100}%"></span>` : ''}</a><p class="muted small">${esc(r.file)}</p>` : ''}
      </aside>
    </div>`;
}

export function mountReview(app, ctx, id) {
  app.innerHTML = id ? pageDetail(ctx, id) : pageList(ctx);
  layoutCrops(app);
  const form = app.querySelector('.rv-form');
  if (!form) return;
  const r = ctx.D.reviews[id];
  const draft = drafts[id];
  const err = form.querySelector('.rv-error');
  const showError = (msg) => { err.textContent = msg; err.hidden = !msg; };
  const text = form.querySelector('#rv-text');
  text.addEventListener('input', () => { draft.text = text.value; });
  const filesEl = form.querySelector('.rv-files');
  const drop = form.querySelector('.rv-drop');

  const upload = async (files) => {
    for (const f of files) {
      const name = f.name && f.name !== 'image.png' ? f.name : `uitsnede.${(f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`;
      drop.classList.add('busy');
      try {
        const res = await fetch(`/api/reviews/${id}/upload?name=${encodeURIComponent(name)}`, { method: 'POST', headers: { 'X-Kwartiertje': '1' }, body: f });
        const out = await res.json();
        if (!res.ok) throw new Error(out.error);
        draft.files.push(out.file);
        filesEl.insertAdjacentHTML('beforeend', `<span class="rv-file">${ctx.esc(out.file.split('/').pop())}</span>`);
        showError('');
      } catch (e) {
        showError(`Uploaden mislukt: ${e.message}`);
      } finally {
        drop.classList.remove('busy');
      }
    }
  };
  form.querySelector('input[type=file]').addEventListener('change', (e) => upload([...e.target.files]));
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); upload([...e.dataTransfer.files]); });
  const onPaste = (e) => {
    if (!document.body.contains(form)) return document.removeEventListener('paste', onPaste);
    const files = [...(e.clipboardData?.files || [])];
    if (files.length) { e.preventDefault(); upload(files); }
  };
  document.addEventListener('paste', onPaste);

  const send = async (verdict) => {
    const byEl = form.querySelector('#rv-by');
    const by = byEl ? byEl.value.trim() : (ctx.D.config.reviewers || [])[0];
    if (byEl) localStorage.setItem('kwartiertje.reviewer', by);
    form.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    try {
      const res = await fetch(`/api/reviews/${id}/answer`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Kwartiertje': '1' },
        body: JSON.stringify({ verdict, text: draft.text, by, files: draft.files }),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error);
      delete drafts[id];
      const next = openReviews(ctx.D).find((x) => x.id !== id);
      location.hash = next ? `#/controle/${next.id}` : '#/controle';
    } catch (e) {
      showError(e.message);
      form.querySelectorAll('button').forEach((b) => { b.disabled = false; });
    }
  };
  form.querySelectorAll('[data-verdict]').forEach((b) => b.addEventListener('click', () => send(b.dataset.verdict)));
  const onKey = (e) => {
    if (!document.body.contains(form)) return document.removeEventListener('keydown', onKey);
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
    const choice = CHOICES[r.kind][Number(e.key) - 1];
    if (choice) { e.preventDefault(); send(choice[0]); }
  };
  document.addEventListener('keydown', onKey);
}
