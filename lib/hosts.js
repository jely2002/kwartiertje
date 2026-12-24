import fs from 'node:fs';
import path from 'node:path';
import { STATE, withLock } from './edit.js';
import { HOME } from './paths.js';

const KNOWN_BROWSER_ONLY = JSON.parse(fs.readFileSync(new URL('./browser-only.json', import.meta.url), 'utf8'));

const FILE = path.join(HOME, 'hosts.json');
const FOLDER_FILE = path.join(STATE, 'hosts.json');
const DEFAULT_GAP = 2000;
const GAPS = { 'api.openarch.nl': 1000 };
const BACKOFF = [5, 15, 60, 240];
const UA = 'kwartiertje/0.1 (genealogy research; polite client)';
const BOT_WALL = /anubis|cf-chl|challenge-platform|captcha|are you a robot|access denied/i;

export class Cooldown extends Error {
  constructor(host, entry) {
    const until = new Date(entry.until);
    super(`${host} koelt af tot ${until.toTimeString().slice(0, 5)} (${entry.reason}). Doe iets anders: een andere bron, een ander archief, of de browser voor scans.`);
    this.host = host;
    this.entry = entry;
  }
}

export class BrowserOnly extends Error {
  constructor(host, reason) {
    super(`${host} werkt niet voor scripts (${reason}). Haal de scan op in de browser (Claude in Chrome; de kwartiertje:scan-fetcher-agent) en zet hem erbij met kwartiertje capture <Bxx> --download --origin <url>.`);
    this.host = host;
    this.reason = reason;
  }
}

// A host is browser-only when it is on the shipped list (also its subdomains) or was marked after a block.
export function browserOnly(host, state = readHosts()) {
  if (state[host]?.browser) return state[host].browser;
  const known = Object.keys(KNOWN_BROWSER_ONLY).find((k) => host === k || host.endsWith(`.${k}`));
  return known ? { reason: KNOWN_BROWSER_ONLY[known], known: true } : null;
}

export const markBrowser = (host, reason) => update((state) => {
  (state[host] ||= {}).browser = { reason, since: new Date().toISOString() };
});

export const hostOf = (url) => {
  try {
    return new URL(/^https?:/.test(url) ? url : `https://${url}`).host;
  } catch {
    return url;
  }
};

const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
};

// Older versions kept a hosts.json per family folder; what it knew is taken over until the first write folds it in.
export function readHosts() {
  const state = readJson(FILE);
  for (const [host, old] of Object.entries(readJson(FOLDER_FILE))) {
    const e = (state[host] ||= {});
    if (old.browser && !e.browser) e.browser = old.browser;
    if (old.until && Date.parse(old.until) > Math.max(Date.now(), Date.parse(e.until) || 0)) Object.assign(e, { until: old.until, reason: old.reason, strikes: old.strikes });
  }
  return state;
}

function save(state) {
  fs.mkdirSync(HOME, { recursive: true });
  const tmp = `${FILE}.${process.pid}`;
  fs.writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`);
  fs.renameSync(tmp, FILE);
  fs.rmSync(FOLDER_FILE, { force: true });
}

const update = (fn) => withLock(() => {
  const state = readHosts();
  const out = fn(state);
  save(state);
  return out;
}, 'hosts.lock', HOME);

export function cooling(host, state = readHosts()) {
  const e = state[host];
  return e?.until && Date.parse(e.until) > Date.now() ? e : null;
}

export function cool(host, minutes, reason) {
  return update((state) => {
    const e = (state[host] ||= {});
    const strikes = (e.strikes || 0) + 1;
    const min = minutes ?? BACKOFF[Math.min(strikes, BACKOFF.length) - 1];
    Object.assign(e, { strikes, until: new Date(Date.now() + min * 60_000).toISOString(), reason, since: new Date().toISOString() });
    return { ...e, minutes: min };
  });
}

export const clear = (host) => update((state) => { delete state[host]; });

// Waits for the host's gap since the last request (shared by every process on this machine), then claims the slot.
async function claim(host) {
  for (;;) {
    const wait = await update((state) => {
      const e = (state[host] ||= {});
      const c = cooling(host, state);
      if (c) throw new Cooldown(host, c);
      const gap = e.gap || GAPS[host] || DEFAULT_GAP;
      const left = (e.last ? Date.parse(e.last) : 0) + gap - Date.now();
      if (left <= 0) e.last = new Date().toISOString();
      return left;
    });
    if (wait <= 0) return;
    await new Promise((r) => setTimeout(r, Math.min(wait, 30_000)));
  }
}

export async function politeFetch(url, { as = 'json', timeout = 30_000 } = {}) {
  const host = hostOf(url);
  const only = browserOnly(host);
  if (only) throw new BrowserOnly(host, only.reason);
  await claim(host);
  let res;
  try {
    res = await fetch(url, { headers: { 'User-Agent': UA, Accept: as === 'json' ? 'application/json' : '*/*' }, signal: AbortSignal.timeout(timeout) });
  } catch (e) {
    const fails = await update((state) => ((state[host] ||= {}).fails = (state[host].fails || 0) + 1));
    if (fails >= 3) await cool(host, 10, `${fails}× geen verbinding (${e.cause?.code || e.name}); mogelijk offline`);
    throw new Error(`${host} niet bereikbaar: ${e.cause?.code || e.message}`);
  }
  if (res.status === 429 || res.status === 503) {
    const retry = Number(res.headers.get('retry-after'));
    const c = await cool(host, retry > 0 ? Math.ceil(retry / 60) : undefined, `HTTP ${res.status}, te veel verzoeken`);
    throw new Cooldown(host, c);
  }
  const type = res.headers.get('content-type') || '';
  if (res.status === 403 || (type.includes('text/html') && as !== 'text')) {
    const body = await res.text();
    if (res.status === 403 || BOT_WALL.test(body)) {
      const reason = res.status === 403 ? 'HTTP 403 voor scripts' : 'botmuur of captcha';
      await markBrowser(host, reason);
      throw new BrowserOnly(host, reason);
    }
    throw new Error(`${host} gaf een webpagina in plaats van ${as === "json" ? "JSON" : "een bestand"} (HTTP ${res.status}); gebruik de browser.`);
  }
  if (!res.ok) throw new Error(`${host}: HTTP ${res.status}`);
  await update((state) => { const e = (state[host] ||= {}); e.fails = 0; e.strikes = 0; });
  if (as === 'json') return res.json();
  if (as === 'text') return res.text();
  return { bytes: Buffer.from(await res.arrayBuffer()), type, url: res.url };
}
