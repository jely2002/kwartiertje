export const placeKey = (s) => String(s ?? '').toLowerCase().replace(/,.*$/, '').replace(/\s+/g, ' ').trim();

export function placeIndex(places) {
  const ix = {};
  for (const [name, p] of Object.entries(places || {})) {
    for (const k of [name, ...(p.aka || [])]) ix[placeKey(k)] = { name, ...p };
  }
  return (s) => ix[placeKey(s)] || null;
}

const placeCanon = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/,.*$/, '').replace(/\s+(c\.?\s*a\.?|e\.?\s*o\.?|en omstreken)$/, '').replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
function nearlySame(a, b) {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 6 || Math.abs(a.length - b.length) > 1) return false;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length] <= 1;
}
export function nearDuplicatePlaces(names, sameEntry) {
  const list = [...new Set(names)];
  const out = [];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const [a, b] = [list[i], list[j]];
    if (sameEntry(a, b)) continue;
    if (nearlySame(placeCanon(a), placeCanon(b))) out.push([a, b]);
  }
  return out;
}
