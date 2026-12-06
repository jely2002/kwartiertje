import fs from 'node:fs';
import path from 'node:path';
import { STATE, withLock } from './edit.js';

const FILE = path.join(STATE, 'scan-queue.json');
const STALE_MS = 30 * 60_000;
export const OPEN = ['open', 'busy'];

export function readQueue() {
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch {
    return { next: 1, items: [] };
  }
}

function save(q) {
  fs.mkdirSync(STATE, { recursive: true });
  const tmp = `${FILE}.${process.pid}`;
  fs.writeFileSync(tmp, `${JSON.stringify(q, null, 2)}\n`);
  fs.renameSync(tmp, FILE);
}

export const updateQueue = (fn) => withLock(() => {
  const q = readQueue();
  const out = fn(q);
  save(q);
  return out;
}, 'queue.lock');

export const now = () => new Date().toISOString();

// A busy item whose fetcher went away (crash, stopped session) goes back to the queue.
export function freeStale(q) {
  for (const it of q.items) if (it.state === 'busy' && Date.now() - Date.parse(it.updated) > STALE_MS) Object.assign(it, { state: 'open', updated: now() });
}

// capture/add file calls this: the scan arrived, so the item that asked for it is done.
export async function settleForSource(sourceId, files) {
  if (!fs.existsSync(FILE)) return [];
  return updateQueue((q) => {
    const open = q.items.filter((it) => it.source === sourceId && OPEN.includes(it.state));
    const target = open.filter((it) => it.state === 'busy');
    const hit = target.length ? target : open.length === 1 ? open : [];
    for (const it of hit) Object.assign(it, { state: 'done', files, updated: now() });
    return hit.map((it) => it.id);
  });
}
