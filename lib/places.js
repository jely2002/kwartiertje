export const placeKey = (s) => String(s ?? '').toLowerCase().replace(/,.*$/, '').replace(/\s+/g, ' ').trim();

export function placeIndex(places) {
  const ix = {};
  for (const [name, p] of Object.entries(places || {})) {
    for (const k of [name, ...(p.aka || [])]) ix[placeKey(k)] = { name, ...p };
  }
  return (s) => ix[placeKey(s)] || null;
}
