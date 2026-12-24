import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { ENGINE, PROJECT, DATA } from './paths.js';

const STATE = path.join(PROJECT, '.kwartiertje');
const BLOCK_KEYS = new Set(['summary', 'notes', 'bio', 'text']);
const QUOTED_KEYS = new Set(['date']);
const BLOCK_LISTS = new Set(['files', 'people']);
const RESERVED = /^(true|false|yes|no|on|off|null|y|n|~)$/i;

function scalar(value, key) {
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  const s = String(value);
  if (QUOTED_KEYS.has(key)) return JSON.stringify(s);
  const plain = /^[\p{L}\p{N}][\p{L}\p{N} .,'()/_+–-]*$/u.test(s) && !RESERVED.test(s) && !/^\d[\d.:-]*$/.test(s) && !/\s$/.test(s);
  return plain ? s : JSON.stringify(s);
}

// Inside [ … ] a comma ends the item, so such values are quoted.
const flowScalar = (v) => {
  const s = scalar(v);
  return typeof v === 'string' && /[,[\]{}]/.test(v) && !s.startsWith('"') ? JSON.stringify(v) : s;
};

const isScalar = (v) => v === null || typeof v !== 'object';
const present = (v) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0);

export function emit(obj, indent = 0) {
  const pad = ' '.repeat(indent);
  const out = [];
  for (const [key, value] of Object.entries(obj)) {
    if (!present(value) || key.startsWith('_')) continue;
    if (Array.isArray(value) && value.every(isScalar) && BLOCK_LISTS.has(key)) {
      out.push(`${pad}${key}:`, ...value.map((v) => `${pad}  - ${scalar(v)}`));
    } else if (Array.isArray(value) && value.every(isScalar)) {
      out.push(`${pad}${key}: [${value.map(flowScalar).join(', ')}]`);
    } else if (Array.isArray(value)) {
      out.push(`${pad}${key}:`);
      for (const item of value) out.push(emitItem(item, indent + 2));
    } else if (typeof value === 'object') {
      out.push(`${pad}${key}:`, emit(value, indent + 2));
    } else if (BLOCK_KEYS.has(key) && typeof value === 'string' && (value.includes('\n') || value.length > 100)) {
      out.push(`${pad}${key}: |-`, ...value.trim().split('\n').map((l) => (l.trim() ? `${pad}  ${l.trimEnd()}` : '')));
    } else {
      out.push(`${pad}${key}: ${scalar(value, key)}`);
    }
  }
  return out.filter((l) => l !== undefined).join('\n');
}

export function emitItem(item, indent) {
  const body = emit(item, indent + 2).split('\n');
  body[0] = `${' '.repeat(indent)}- ${body[0].trimStart()}`;
  return body.join('\n');
}

export function schemaHeader(file, schema) {
  const local = path.join(PROJECT, 'node_modules', 'kwartiertje');
  const root = fs.existsSync(local) ? local : ENGINE;
  const rel = path.relative(path.dirname(file), path.join(root, 'schema', `${schema}.schema.json`));
  return `# yaml-language-server: $schema=${rel}\n`;
}

const lineStart = (text, pos) => text.lastIndexOf('\n', pos - 1) + 1;

function insertAfterLine(text, pos, block) {
  const end = text.indexOf('\n', pos);
  if (end === -1) return `${text}\n${block}\n`;
  return `${text.slice(0, end + 1)}${block}\n${text.slice(end + 1)}`;
}

// Appends one item to the block list under a top-level key, leaving every other byte of the file as it was.
export function appendToList(text, key, item, { before = [] } = {}) {
  const doc = YAML.parseDocument(text);
  const seq = doc.get(key, true);
  if (seq && YAML.isSeq(seq) && !seq.flow && seq.items.length) {
    const col = seq.range[0] - lineStart(text, seq.range[0]);
    const last = seq.items.at(-1);
    return insertAfterLine(text, Math.max(seq.range[1], (last.range?.[1] ?? seq.range[1])) - 1, emitItem(item, col));
  }
  const block = `${key}:\n${emitItem(item, 2)}`;
  if (seq) {
    const pair = doc.contents.items.find((p) => p.key.value === key);
    const start = lineStart(text, pair.key.range[0]);
    const end = text.indexOf('\n', seq.range[1] - 1);
    return `${text.slice(0, start)}${block}\n${end === -1 ? '' : text.slice(end + 1)}`;
  }
  return insertKey(text, doc, block, before);
}

// Sets a small top-level block map (portrait: {source, file, position}), replacing the old one if there is one.
export function setBlockMap(text, key, map, before = []) {
  const doc = YAML.parseDocument(text);
  const lines = Object.entries(map).filter(([, v]) => v !== undefined).map(([k, v]) => `  ${k}: ${scalar(v, k)}`);
  const block = `${key}:\n${lines.join('\n')}`;
  const pair = doc.contents.items.find((p) => p.key.value === key);
  if (!pair) return insertKey(text, doc, block, before);
  const start = lineStart(text, pair.key.range[0]);
  const end = text.indexOf('\n', (pair.value?.range[1] ?? pair.key.range[1]) - 1);
  return `${text.slice(0, start)}${block}\n${end === -1 ? '' : text.slice(end + 1)}`;
}

function insertKey(text, doc, block, before) {
  for (const name of before) {
    const pair = doc.contents.items.find((p) => p.key.value === name);
    if (pair) {
      const start = lineStart(text, pair.key.range[0]);
      return `${text.slice(0, start)}${block}\n${text.slice(start)}`;
    }
  }
  return `${text.replace(/\n*$/, '\n')}${block}\n`;
}

// Replaces a flow list such as `sources: [B12]` found at a path, e.g. ['facts', 2, 'sources'].
export function setFlowList(text, at, values) {
  const doc = YAML.parseDocument(text);
  const node = doc.getIn(at, true);
  const flow = `[${values.map(flowScalar).join(', ')}]`;
  if (node && YAML.isSeq(node)) {
    if (node.flow) return text.slice(0, node.range[0]) + flow + text.slice(node.range[1]);
    const parent = doc.getIn(at.slice(0, -1), true);
    const pair = parent.items.find((p) => p.key.value === at.at(-1));
    const keyEnd = pair.key.range[1];
    const colon = text.indexOf(':', keyEnd);
    const end = text.indexOf('\n', node.range[1] - 1);
    return `${text.slice(0, colon + 1)} ${flow}\n${end === -1 ? '' : text.slice(end + 1)}`;
  }
  throw new Error(`Geen lijst op ${at.join('.')}.`);
}

// Adds plain values to a list under a top-level key, flow (`files: [a]`) or block (`files:\n  - a`).
export function appendScalars(text, key, values, { before = [] } = {}) {
  const doc = YAML.parseDocument(text);
  const seq = doc.get(key, true);
  if (seq && YAML.isSeq(seq) && seq.flow) return setFlowList(text, [key], [...seq.items.map((i) => i.value), ...values]);
  if (seq && YAML.isSeq(seq) && seq.items.length) {
    const col = seq.range[0] - lineStart(text, seq.range[0]);
    const pad = ' '.repeat(col);
    return insertAfterLine(text, seq.range[1] - 1, values.map((v) => `${pad}- ${scalar(v)}`).join('\n'));
  }
  return insertKey(text, doc, `${key}:\n${values.map((v) => `  - ${scalar(v)}`).join('\n')}`, before);
}

export function nextFreeId(dir, prefix, pad = 2) {
  const full = path.join(DATA, dir);
  fs.mkdirSync(full, { recursive: true });
  const re = new RegExp(`^${prefix}(\\d+)\\.yaml$`);
  let n = Math.max(0, ...fs.readdirSync(full).map((f) => Number((f.match(re) || [])[1] || 0))) + 1;
  for (;; n++) {
    const id = `${prefix}${String(n).padStart(pad, '0')}`;
    const file = path.join(full, `${id}.yaml`);
    try {
      fs.closeSync(fs.openSync(file, 'wx'));
      return { id, file };
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
  }
}

export async function withLock(fn, name = 'lock', dir = STATE) {
  const lock = path.join(dir, name);
  fs.mkdirSync(dir, { recursive: true });
  const started = Date.now();
  for (;;) {
    try {
      fs.mkdirSync(lock);
      break;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      const age = Date.now() - fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs;
      if (age > 120_000) fs.rmSync(lock, { recursive: true, force: true });
      if (Date.now() - started > 90_000) throw new Error(`Map ${dir === STATE ? path.relative(PROJECT, lock) : lock} blijft bezet; een ander proces schrijft, of verwijder hem als dat niet zo is.`);
      await new Promise((r) => setTimeout(r, 50));
    }
  }
  const release = () => fs.rmSync(lock, { recursive: true, force: true });
  process.on('exit', release);
  try {
    return await fn();
  } finally {
    release();
    process.off('exit', release);
  }
}

export { STATE };

// Sets one scalar (or a flow list) at a path, keeping every other byte; adds the key when it is missing.
export function setValue(text, at, value) {
  const doc = YAML.parseDocument(text);
  const key = at.at(-1);
  if (Array.isArray(value)) {
    const node = doc.getIn(at, true);
    if (node && YAML.isSeq(node)) return setFlowList(text, at, value);
  }
  const rendered = Array.isArray(value) ? `[${value.map(flowScalar).join(', ')}]` : scalar(value, key);
  const node = doc.getIn(at, true);
  if (node && YAML.isScalar(node)) {
    let end = node.range[1];
    if (node.type === 'BLOCK_FOLDED' || node.type === 'BLOCK_LITERAL') while (/\s/.test(text[end - 1])) end--;
    return text.slice(0, node.range[0]) + rendered + text.slice(end);
  }
  if (node) throw new Error(`${at.join('.')} is geen enkele waarde.`);
  const parent = at.length === 1 ? doc.contents : doc.getIn(at.slice(0, -1), true);
  if (!parent || !YAML.isMap(parent)) throw new Error(`Geen plek voor ${at.join('.')}.`);
  if (at.length === 1) return insertKey(text, doc, `${key}: ${rendered}`, ['facts', 'events', 'union', 'children', 'files', 'summary', 'notes', 'bio']);
  const first = parent.items[0].key;
  const pad = ' '.repeat(first.range[0] - lineStart(text, first.range[0]));
  const last = parent.items.at(-1);
  return insertAfterLine(text, (last.value ?? last.key).range[1] - 1, `${pad}${key}: ${rendered}`);
}

// Adds key: value to a block map under a top-level key (config branches).
export function addMapEntry(text, mapKey, key, value) {
  const doc = YAML.parseDocument(text);
  const map = doc.get(mapKey, true);
  if (!map || !YAML.isMap(map) || !map.items.length) return insertKey(text, doc, `${mapKey}:\n  ${key}: ${scalar(value)}`, []);
  const first = map.items[0].key;
  const pad = ' '.repeat(first.range[0] - lineStart(text, first.range[0]));
  const last = map.items.at(-1);
  return insertAfterLine(text, last.value.range[1] - 1, `${pad}${key}: ${scalar(value)}`);
}

// Removes one scalar from a list (block or flow).
export function removeScalar(text, key, value) {
  const doc = YAML.parseDocument(text);
  const seq = doc.get(key, true);
  if (!seq || !YAML.isSeq(seq)) throw new Error(`Geen lijst ${key}.`);
  const item = seq.items.find((i) => String(i.value) === value);
  if (!item) throw new Error(`${value} staat niet in ${key}.`);
  const rest = seq.items.filter((i) => i !== item).map((i) => i.value);
  if (seq.flow || !rest.length) return setFlowList(text, [key], rest);
  const start = lineStart(text, item.range[0]);
  const end = text.indexOf('\n', item.range[1] - 1);
  return text.slice(0, start) + (end === -1 ? '' : text.slice(end + 1));
}

// Removes one item from a block list at a path (['facts', 3]), keeping every other byte.
export function removeListItem(text, at) {
  const doc = YAML.parseDocument(text);
  const seq = doc.getIn(at.slice(0, -1), true);
  if (!seq || !YAML.isSeq(seq) || seq.flow) throw new Error(`Geen lijst op ${at.slice(0, -1).join('.')}.`);
  const item = seq.items[at.at(-1)];
  if (!item) throw new Error(`Geen item ${at.join('.')}.`);
  if (seq.items.length === 1) {
    const pair = doc.contents.items.find((p) => p.value === seq);
    const start = lineStart(text, pair.key.range[0]);
    const end = text.indexOf('\n', seq.range[1] - 1);
    return text.slice(0, start) + (end === -1 ? '' : text.slice(end + 1));
  }
  const start = lineStart(text, item.range[0]);
  const next = seq.items[at.at(-1) + 1];
  const stop = next ? lineStart(text, next.range[0]) : text.indexOf('\n', item.range[1] - 1) + 1 || text.length;
  return text.slice(0, start) + text.slice(stop);
}

// Replaces (or adds) a long text under a top-level key: bio, notes, summary.
export function setText(text, key, value, before = []) {
  const doc = YAML.parseDocument(text);
  const block = emit({ [key]: value });
  const pair = doc.contents.items.find((p) => p.key.value === key);
  if (!pair) return insertKey(text, doc, block, before);
  const start = lineStart(text, pair.key.range[0]);
  const next = doc.contents.items[doc.contents.items.indexOf(pair) + 1];
  const tail = next ? text.slice(lineStart(text, next.key.range[0])) : '';
  return `${text.slice(0, start)}${block}\n${tail}`;
}
