#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}');
const event = input.hook_event_name;

function findProject(start) {
  if (process.env.KWARTIERTJE_DIR) return path.resolve(process.env.KWARTIERTJE_DIR);
  for (let dir = path.resolve(start || '.'); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, 'data', 'config.yaml'))) return dir;
    if (path.dirname(dir) === dir) return null;
  }
}

const project = findProject(input.cwd);
if (!project) process.exit(0);
const bin = path.join(project, 'node_modules', '.bin', 'kwartiertje');

function run(args) {
  try {
    return { ok: true, out: execFileSync(bin, args, { cwd: project, encoding: 'utf8', timeout: 20_000, stdio: ['ignore', 'pipe', 'pipe'] }) };
  } catch (e) {
    return { ok: false, out: `${e.stdout || ''}${e.stderr || ''}` || e.message };
  }
}

const reply = (obj) => {
  process.stdout.write(JSON.stringify(obj));
  process.exit(0);
};
const deny = (reason) => reply({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } });

function coolingHost(urls) {
  let state;
  try {
    state = JSON.parse(fs.readFileSync(path.join(project, '.kwartiertje', 'hosts.json'), 'utf8'));
  } catch {
    return null;
  }
  for (const url of urls) {
    let host;
    try {
      host = new URL(url).host;
    } catch {
      continue;
    }
    const e = state[host];
    if (e?.until && Date.parse(e.until) > Date.now()) return { host, ...e };
  }
  return null;
}

const DATA_YAML = /data\/(people|families|sources|research|reviews|books)\/[^\s'"`]*\.yaml|data\/research\/todo\.yaml/;
const SHELL_WRITE = /(^|[^<])>>?\s*["']?[^\s"'|;&]*data\/|\btee\b[^|;&]*data\/|sed\s+-i|perl\s+-[a-z]*i|writeFileSync|write_text|open\([^)]*['"][wa]\+?['"]|yaml\.(safe_)?dump|\bmv\b[^|;&]*data\/|\bcp\b[^|;&]*data\//;

if (event === 'PreToolUse') {
  const tool = input.tool_name;
  const ti = input.tool_input || {};
  if (tool === 'Bash') {
    const cmd = String(ti.command || '');
    const usesEngine = /\bkwartiertje\b/.test(cmd) && !SHELL_WRITE.test(cmd.replace(/[^|;&]*\bkwartiertje\b[^|;&]*/g, ''));
    if (!usesEngine && DATA_YAML.test(cmd) && SHELL_WRITE.test(cmd)) {
      if (/data\/reviews\//.test(cmd)) deny('Review questions are written only by `kwartiertje ask` and answered only by a person in the viewer. Use `kwartiertje reviews close Vxx "…"` to close one.');
      deny('Do not write family data with shell redirects or scripts: that is where the YAML indentation errors came from. Use `npx kwartiertje add <source|person|fact|family|child|cite|task>` (run it without arguments for the options; long text via --stdin), or the Edit tool for bio, notes and summary.');
    }
    if (/_history\b|\.zsh_history|\.bash_history/.test(cmd)) deny('Do not read shell history; it can hold credentials. Ask the person for what you need.');
    if (/\b(curl|wget|http)\b/.test(cmd)) {
      const hit = coolingHost(cmd.match(/https?:\/\/[^\s'"`)]+/g) || []);
      if (hit) deny(`${hit.host} is cooling down until ${new Date(hit.until).toTimeString().slice(0, 5)} (${hit.reason}). Work on another open end or archive; do not retry it. \`npx kwartiertje hosts\` shows all cooldowns.`);
    }
  }
  if (tool === 'WebFetch') {
    const hit = coolingHost([String(ti.url || '')]);
    if (hit) deny(`${hit.host} is cooling down until ${new Date(hit.until).toTimeString().slice(0, 5)} (${hit.reason}). Work on something else.`);
  }
  process.exit(0);
}

if (event === 'PostToolUse') {
  const file = input.tool_input?.file_path;
  if (!file || !/\.yaml$/.test(file)) process.exit(0);
  const rel = path.relative(project, path.resolve(input.cwd || project, file));
  if (!rel.startsWith('data/')) process.exit(0);
  const res = run(['check', '--only', rel]);
  const lines = res.out.split('\n').filter((l) => /^(error|warning)/.test(l));
  if (!res.ok && lines.some((l) => l.startsWith('error'))) reply({ decision: 'block', reason: `kwartiertje check on ${rel}:\n${lines.join('\n')}\nFix this before going on.` });
  if (lines.length) reply({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: `kwartiertje check on ${rel}:\n${lines.join('\n')}` } });
  process.exit(0);
}

if (event === 'SessionStart') {
  const res = run(['status']);
  const text = [
    'This is a Kwartiertje family folder (genealogy). Skills: kwartiertje:research (a research session with a budget, no "shall I continue?"), kwartiertje:read-scan, kwartiertje:page-book, kwartiertje:process-reviews. Agents: kwartiertje:line-researcher (one per branch, in parallel), kwartiertje:scan-reader (keeps scan images out of the main context).',
    res.ok ? res.out.trim() : `kwartiertje status failed: ${res.out.trim().split('\n')[0]}`,
  ].join('\n');
  reply({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: text } });
}

process.exit(0);
