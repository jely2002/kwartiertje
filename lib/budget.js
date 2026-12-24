import fs from 'node:fs';
import path from 'node:path';
import { STATE } from './edit.js';

export const BUDGET_FILE = path.join(STATE, 'budget.json');
const STALE_MS = 24 * 3_600_000;
const read = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

export const clockTime = (iso) => new Date(iso).toTimeString().slice(0, 5);

// The next time the clock shows HH:MM.
export function nextTime(hhmm, from = new Date()) {
  const m = String(hhmm).match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!m) return null;
  const d = new Date(from);
  d.setHours(Number(m[1]), Number(m[2]), 0, 0);
  if (d <= from) d.setDate(d.getDate() + 1);
  return d.toISOString();
}

// One total for everyone who works in this folder: a running /onderzoek run, else what `kwartiertje budget start` set.
export function activeBudget() {
  const run = read(path.join(STATE, 'run.json'));
  if (run?.state === 'running') return { sources: run.budget.sources, startSources: run.startSources, until: run.budget.until, by: 'run' };
  const own = read(BUDGET_FILE);
  if (own && Date.now() - Date.parse(own.startedAt) < STALE_MS) return { ...own, by: 'budget' };
  return null;
}

export function budgetState(budget, sourcesNow) {
  const used = Math.max(0, sourcesNow - budget.startSources);
  return { used, left: Math.max(0, budget.sources - used), late: Boolean(budget.until && Date.parse(budget.until) <= Date.now()) };
}
