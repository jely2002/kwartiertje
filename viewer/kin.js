// Verwachte genetische verwantschap uit de stamboom: r = 2·φ, met φ de verwantschapscoëfficiënt.
// Dubbele lijnen (ruilhuwelijken, kwartierverlies) tellen vanzelf mee.
export function makeKinship(D, { skipH = false } = {}) {
  const par = {};
  for (const fam of Object.values(D.families)) {
    for (const c of fam.children) {
      if (!D.people[c.person] || (skipH && c.grade === 'H')) continue;
      const list = (par[c.person] = par[c.person] || []);
      for (const p of fam.partners) if (D.people[p] && !list.includes(p)) list.push(p);
    }
  }
  for (const [id, list] of Object.entries(par)) {
    const f = list.find((x) => D.people[x].sex === 'M');
    const m = list.find((x) => D.people[x].sex === 'F');
    const two = [f, m].filter(Boolean);
    for (const x of list) if (two.length < 2 && !two.includes(x) && D.people[x].sex !== 'M' && D.people[x].sex !== 'F') two.push(x);
    par[id] = two;
  }

  const ancMemo = {};
  const ancestors = (id, stack = new Set()) => {
    if (ancMemo[id]) return ancMemo[id];
    if (stack.has(id)) return new Set();
    stack.add(id);
    const out = new Set();
    for (const p of par[id] || []) { out.add(p); for (const x of ancestors(p, stack)) out.add(x); }
    stack.delete(id);
    return (ancMemo[id] = out);
  };

  const memo = new Map();
  const phi = (a, b) => {
    if (!a || !b) return 0;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (memo.has(key)) return memo.get(key);
    let v;
    if (a === b) {
      const [f, m] = par[a] || [];
      v = 0.5 * (1 + (f && m ? phi(f, m) : 0));
    } else {
      if (ancestors(b).has(a)) [a, b] = [b, a];
      v = (par[a] || []).reduce((s, p) => s + 0.5 * phi(p, b), 0);
    }
    memo.set(key, v);
    return v;
  };
  return (a, b) => (a === b ? 1 : 2 * phi(a, b));
}

export function fmtPct(r) {
  if (!r) return '0%';
  const v = r * 100;
  const s = v >= 10 ? String(Math.round(v * 10) / 10) : String(Number(v.toPrecision(3)));
  return `${s.replace('.', ',')}%`;
}

export function dnaLine(D, a, b) {
  const all = makeKinship(D)(a, b);
  const firm = makeKinship(D, { skipH: true })(a, b);
  if (!all) return null;
  return { all, firm, text: firm === all ? fmtPct(all) : `${fmtPct(firm)} (met hypothesen ${fmtPct(all)})` };
}

export const DNA_TITLE = 'Verwachting uit de stamboom (verwantschapscoëfficiënt). Het werkelijk gedeelde DNA wisselt per persoon; bij verre verwanten kan het nul zijn.';
