#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { analyse } from './shellwrite.mjs';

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

const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
};
const sharedDir = process.env.KWARTIERTJE_HOME || path.join(os.homedir(), '.kwartiertje');
const hostState = () => ({ ...readJson(path.join(project, '.kwartiertje', 'hosts.json')), ...readJson(path.join(sharedDir, 'hosts.json')) });
const knownBrowserOnly = () => readJson(path.join(project, 'node_modules', 'kwartiertje', 'lib', 'browser-only.json'));
const hostsOf = (urls) => urls.map((u) => { try { return new URL(u).host; } catch { return null; } }).filter(Boolean);

function blockedHost(urls) {
  const state = hostState();
  const known = knownBrowserOnly();
  for (const host of hostsOf(urls)) {
    const e = state[host] || {};
    if (e.browser) return { host, browser: e.browser.reason };
    const k = Object.keys(known).find((d) => host === d || host.endsWith(`.${d}`));
    if (k) return { host, browser: known[k] };
    if (e.until && Date.parse(e.until) > Date.now()) return { host, ...e };
  }
  return null;
}

const BROWSER_HINT = 'Get the scan in the browser instead: Claude in Chrome in its own tab, or hand it to the kwartiertje:scan-fetcher agent. Then `npx kwartiertje capture <Bxx> --download --origin <url>`.';
const explain = (hit, rest) => (hit.browser ? `${hit.host} does not work for scripts (${hit.browser}). ${BROWSER_HINT}` : `${hit.host} is cooling down until ${new Date(hit.until).toTimeString().slice(0, 5)} (${hit.reason}). ${rest}`);

if (event === 'PreToolUse') {
  const tool = input.tool_name;
  const ti = input.tool_input || {};
  if (tool === 'Bash') {
    const cmd = String(ti.command || '');
    const cwdRel = path.relative(project, path.resolve(input.cwd || project));
    const { writes, engineAlias } = analyse(cmd, { cwdInData: cwdRel === 'data' || cwdRel.startsWith('data/') });
    if (writes.length) {
      const w = writes[0];
      if (writes.some((x) => /reviews\//.test(x.target))) deny('Review questions are written only by `kwartiertje ask` and answered only by a person in the viewer. Use `kwartiertje reviews close Vxx "…"` to close one.');
      if (/scans\.tsv$/.test(w.target)) deny(`Do not edit data/scans.tsv from the shell (${w.how}). A mistyped origin: \`npx kwartiertje provenance --origin <Bxx/bestand> <url>\`. New rows come from \`kwartiertje add file\`/\`capture\`; missing rows from \`kwartiertje provenance\`.`);
      if (w.how === 'rm' && /(people|families)\//.test(w.target)) deny(`Do not delete family data from the shell (rm → ${w.target}). For a duplicate person or family, point everything at the right record first, then \`npx kwartiertje remove <id> --reason "…"\`: it refuses while anything still names the id and moves the file to archive/removed/. A wrong id: \`npx kwartiertje rename <id> <new-id>\`.`);
      deny(`Do not write family data from the shell (${w.how} → ${w.target}): that is where the YAML errors and silent grade changes came from. Use \`npx kwartiertje add …\` (source, person, fact, family, child, cite, task, file, branch), \`npx kwartiertje set <id> <field> <value>\` for one field (grade, read, branch, name, aka), \`npx kwartiertje set <id> bio|notes|summary --stdin\` for a long text, \`npx kwartiertje rename <id> <new-id>\` for a wrong id, or the Edit tool for a small correction inside a text, config.yaml and places.yaml.`);
    }
    if (engineAlias && new RegExp(`\\$\\{?${engineAlias}\\b`).test(cmd.replace(/^\w+=.*$/m, ''))) deny(`zsh does not split \`$${engineAlias}\` into words, so it runs nothing useful. Write \`npx kwartiertje …\` in full each time.`);
    if (/(^|[\s'"/~])\.(zsh|bash|sh|python|node_repl|psql|mysql)_history\b|(^|[;&|]\s*)(history|fc\s+-l)\b/m.test(cmd)) deny('Do not read shell history; it can hold credentials. Ask the person for what you need.');
    const fetching = cmd.split(/\n|;|&&|\|\|/).filter((seg) => !/\bkwartiertje\b/.test(seg)).filter((seg) => /(^|[\s|(])(curl|wget|aria2c|https?|xh)\s/.test(seg) || /urlopen|requests\.get|fetch\(|urlretrieve/.test(seg));
    if (fetching.length) {
      const hit = blockedHost(fetching.join(' ').match(/https?:\/\/[^\s'"`)]+/g) || []);
      if (hit) deny(explain(hit, 'Work on another open end or archive; do not retry it. `npx kwartiertje hosts` shows all cooldowns.'));
    }
  }
  if (tool === 'WebFetch') {
    const hit = blockedHost([String(ti.url || '')]);
    if (hit) deny(explain(hit, 'Work on something else.'));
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
  const state = hostState();
  const browserHosts = [...Object.keys(knownBrowserOnly()), ...Object.entries(state).filter(([, e]) => e.browser).map(([h]) => h)];
  const lines = [
    'This is a Kwartiertje family folder (genealogy). Skills: kwartiertje:research (index pass, then scan pass; budget, no "shall I continue?"), kwartiertje:read-scan, kwartiertje:page-book, kwartiertje:process-reviews, kwartiertje:compare (overlap between two ancestries). Agents: kwartiertje:line-researcher (one per branch, in parallel, indexes only), kwartiertje:scan-fetcher (gets scans in the browser, one archive at a time), kwartiertje:scan-reader (keeps scan images out of the main context), kwartiertje:recorder (writes the readings into the data; use it instead of forking yourself).',
    res.ok ? res.out.trim() : `kwartiertje status failed: ${res.out.trim().split('\n')[0]}`,
  ];
  if (browserHosts.length) lines.push(`Scans from these hosts only via the browser (blocks are expected, do not probe them with curl or WebFetch): ${browserHosts.join(', ')}.`);
  const runState = readJson(path.join(project, '.kwartiertje', 'run.json'));
  if (['compact', 'resume'].includes(input.source) && ['running', 'paused'].includes(runState.state)) {
    const used = (runState.sourcesNow ?? runState.startSources ?? 0) - (runState.startSources ?? 0);
    const recent = (runState.events || []).slice(-8).map((ev) => `- ${ev.kind}: ${ev.note}${ev.where ? ` (${ev.where})` : ''}`).join('\n');
    lines.push(`Active research run (${runState.state}): ${runState.goal}\nBudget: ${runState.budget?.deadEnds} dead ends in a row, ${runState.budget?.sources} new sources, ${runState.budget?.turns} turns${runState.budget?.until ? `, end time ${new Date(runState.budget.until).toTimeString().slice(0, 5)}` : ''}. Used: ${used} new sources, ${runState.deadEndsInRow ?? 0} dead ends in a row, turn ${runState.turns ?? 0}.\nRecent:\n${recent || '- nothing yet'}\nReport progress with the run_progress tool.`);
  }
  const budget = run(['budget']);
  if (budget.ok && /^Budget: /.test(budget.out)) lines.push(budget.out.trim());
  const text = lines.join('\n');
  reply({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: text } });
}

process.exit(0);
