import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Budget, Run, RunEvent, RunEventKind, Status } from '../types'

const PLUGIN = 'kwartiertje-run'
const PANE = 'kwartiertje'
const TOOL = 'run_progress'
const DEFAULT_BUDGET: Budget = { deadEnds: 3, sources: 40, turns: 25 }
const KINDS: RunEventKind[] = ['found', 'dead_end', 'progress', 'needs_person', 'done']
const NAVIGATE = /^mcp__(claude-in-chrome|Claude_Browser)__navigate$/

const runAtom = atom({ plugin: 'kwartiertje-run', key: 'run' } as const, null, { shape: 'run-1' })
const statusAtom = atom({ plugin: 'kwartiertje-run', key: 'status' } as const, null, { shape: 'status-1' })
const projectAtom = atom({ plugin: 'kwartiertje-run', key: 'project' } as const, null)

type $T = EngineInterface

const now = () => new Date().toISOString()
const hhmm = (iso: string) => new Date(iso).toTimeString().slice(0, 5)

async function exists($: $T, p: string) {
  try {
    await $.fs.stat(p)
    return true
  } catch {
    return false
  }
}

async function findProject($: $T, cwd: string) {
  for (let dir = cwd; dir && dir !== '/'; dir = dir.slice(0, dir.lastIndexOf('/')) || '/') {
    if (await exists($, `${dir}/data/config.yaml`)) return dir
  }
  return null
}

async function refreshStatus($: $T): Promise<Status | null> {
  const project = await read($, projectAtom)
  if (!project) return null
  try {
    const ran = await $.process.run([`${project}/node_modules/.bin/kwartiertje`, 'status', '--json'], { cwd: project })
    if (ran.exitCode !== 0) return read($, statusAtom)
    const status = JSON.parse(ran.stdout) as Status
    await update($, statusAtom, () => status)
    return status
  } catch {
    return read($, statusAtom)
  }
}

async function saveRun($: $T, run: Run | null) {
  await update($, runAtom, () => run)
  const project = await read($, projectAtom)
  if (project) await $.fs.write(`${project}/.kwartiertje/run.json`, `${JSON.stringify(run, null, 2)}\n`)
}

function parseBudget(text: string): { goal: string; budget: Budget } {
  const budget = { ...DEFAULT_BUDGET }
  const flag = (name: string, key: keyof Budget) => {
    const m = text.match(new RegExp(`--${name}\\s+(\\d+)`))
    if (m) budget[key] = Number(m[1])
    text = text.replace(new RegExp(`--${name}\\s+\\d+`), '')
  }
  flag('dead-ends', 'deadEnds')
  flag('sources', 'sources')
  flag('turns', 'turns')
  return { goal: text.trim(), budget }
}

async function busyAgents($: EngineInterface) {
  try {
    const agents = await $.agent.list()
    return agents.filter((a) => !a.parentId && ['pending', 'running', 'waiting'].includes(a.status)).length
  } catch {
    return 0
  }
}

function budgetLeft(run: Run) {
  const added = run.sourcesNow - run.startSources
  if (run.deadEndsInRow >= run.budget.deadEnds) return `${run.deadEndsInRow} doodlopers op rij`
  if (added >= run.budget.sources) return `${added} nieuwe bronnen`
  if (run.turns >= run.budget.turns) return `${run.turns} beurten`
  return null
}

function summary(run: Run) {
  const added = run.sourcesNow - run.startSources
  const left = `nog ${Math.max(0, run.budget.sources - added)} nieuwe bronnen, ${Math.max(0, run.budget.turns - run.turns)} beurten, ${Math.max(0, run.budget.deadEnds - run.deadEndsInRow)} doodlopers op rij`
  return `doel: ${run.goal}\nbudget: ${run.budget.deadEnds} doodlopers op rij, ${run.budget.sources} nieuwe bronnen (bovenop de ${run.startSources} bij de start), ${run.budget.turns} beurten\nstand: ${added} nieuwe bronnen, ${run.found} vondsten, ${run.deadEndsInRow} doodlopers op rij (${run.deadEndsTotal} totaal), beurt ${run.turns}\nruimte: ${left}${run.where ? `\nlaatste plek: ${run.where}` : ''}`
}

function runBlock(run: Run) {
  const recent = run.events.slice(-12).map((ev) => `- ${hhmm(ev.at)} ${ev.kind}: ${ev.note}${ev.where ? ` (${ev.where})` : ''}`).join('\n')
  return `# Kwartiertje research run (${run.state})\n${summary(run)}\n\nRecent:\n${recent || '- nog niets'}\n\nReport progress with mcp__${PLUGIN}__${TOOL}. ${run.state === 'paused' ? `Paused: ${run.stopReason ?? ''}. Wait for the person.` : 'Keep going until the budget says stop.'}`
}

function startPrompt(run: Run) {
  return [
    `Start een onderzoeksrun met de kwartiertje:research skill.`,
    `Doel: ${run.goal}`,
    `Budget: stop na ${run.budget.deadEnds} doodlopers op rij, ${run.budget.sources} nieuwe bronnen of ${run.budget.turns} beurten.`,
    `Meld elke vondst, doodloper en elke nieuwe plek (boek en opname, archief, URL) met het tool mcp__${PLUGIN}__${TOOL}; de run houdt de stand bij en gaat na elke beurt vanzelf door tot het budget op is.`,
    `Stop niet om te vragen of je door moet gaan. Heb je iets van mij nodig (captcha, login, download met toestemming, keuze tussen hypotheses), meld dat met kind needs_person; ben je klaar, met kind done en dan je eindrapport.`,
  ].join('\n')
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const project = await findProject($, e.cwd)
    await update($, projectAtom, () => project)
    if (!project) return next(e)

    await $.command.register({ name: 'onderzoek', description: 'Kwartiertje research run: /onderzoek <doel> [--dead-ends 3 --sources 40 --turns 25]; /onderzoek stop | pauze | verder' })
    await $.command.register({ name: 'kwartiertje', description: 'Open the Kwartiertje pane: run, review questions, tasks, archive cooldowns' })
    await $.tool.register({
      name: TOOL,
      isDeferred: false,
      title: 'Research progress',
      description:
        'Report progress of the active Kwartiertje research run. kind: found (a new finding was recorded), dead_end (an open end where every reasonable search came up empty), progress (moved on; give where), needs_person (only the person can go on: captcha, login, a download that needs a yes, a choice), done (goal reached; then write the final report). note: one line. where: where you are now (book id and image, archive, URL). Returns the budget left.',
      inputSchema: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: KINDS },
          note: { type: 'string' },
          where: { type: 'string' },
        },
        required: ['kind', 'note'],
      },
    })

    try {
      const saved = JSON.parse(await $.fs.read(`${project}/.kwartiertje/run.json`)) as Run | null
      if (saved && saved.state === 'running') saved.state = 'paused'
      await update($, runAtom, (cur) => cur ?? saved)
    } catch {
      // no saved run
    }
    await refreshStatus($)
    $.clock.every(60_000, () => void refreshStatus($))
    return next(e)
  })

  on('command.run', { command: 'kwartiertje' }, async ($) => {
    await $.ui.open({ id: PANE, title: 'Kwartiertje' })
    return { text: 'Kwartiertje-paneel geopend.' }
  })

  on('command.run', { command: 'onderzoek' }, async ($, e) => {
    const arg = e.args.trim()
    const run = await read($, runAtom)
    if (!arg) return { text: run ? `Run (${run.state}):\n${summary(run)}` : 'Geen run. Start er een met /onderzoek <doel>.' }
    if (arg === 'stop') {
      if (!run) return { text: 'Geen run.' }
      await saveRun($, { ...run, state: 'finished', stopReason: 'gestopt door jou' })
      return { text: 'Run gestopt. Het lopende werk gaat niet vanzelf verder.' }
    }
    if (arg === 'pauze') {
      if (!run) return { text: 'Geen run.' }
      await saveRun($, { ...run, state: 'paused' })
      return { text: 'Run gepauzeerd; /onderzoek verder om door te gaan.' }
    }
    if (arg === 'verder') {
      if (!run || run.state === 'finished') return { text: 'Geen run om te hervatten.' }
      await saveRun($, { ...run, state: 'running', quietTurns: 0 })
      $.clock.after(0, () => void $.prompt.submit({ text: `Ga verder met de onderzoeksrun.\n${summary(run)}` }))
      return { text: 'Run hervat.' }
    }
    const status = await refreshStatus($)
    const { goal, budget } = parseBudget(arg)
    if (!goal) return { text: 'Geef een doel: /onderzoek <doel> [--dead-ends 3 --sources 40 --turns 25]' }
    const fresh: Run = {
      goal, budget, startedAt: now(), startSources: status?.sources ?? 0, sourcesNow: status?.sources ?? 0,
      deadEndsInRow: 0, deadEndsTotal: 0, found: 0, turns: 0, quietTurns: 0, events: [], state: 'running',
    }
    await saveRun($, fresh)
    void $.ui.open({ id: PANE, title: 'Kwartiertje' })
    $.clock.after(0, () => void $.prompt.submit({ text: startPrompt(fresh) }))
    return { text: `Run gestart: ${goal}` }
  })

  on('tool.call', { tool: 'mcp__kwartiertje-run__run_progress' }, async ($, e) => {
    const input = e as unknown as { kind: RunEventKind; note: string; where?: string }
    const run = await read($, runAtom)
    if (!run || run.state === 'finished') return { result: 'Er loopt geen onderzoeksrun; niets bijgehouden.' }
    if (!KINDS.includes(input.kind)) return { deny: `kind moet een van ${KINDS.join(', ')} zijn.` }
    const event: RunEvent = { at: now(), kind: input.kind, note: String(input.note).slice(0, 300), where: input.where }
    const nextRun: Run = {
      ...run,
      events: [...run.events, event].slice(-60),
      where: input.where || run.where,
      found: run.found + (input.kind === 'found' ? 1 : 0),
      deadEndsInRow: input.kind === 'dead_end' ? run.deadEndsInRow + 1 : input.kind === 'found' ? 0 : run.deadEndsInRow,
      deadEndsTotal: run.deadEndsTotal + (input.kind === 'dead_end' ? 1 : 0),
      quietTurns: 0,
    }
    if (input.kind === 'done') Object.assign(nextRun, { state: 'finished', stopReason: `klaar: ${event.note}` })
    if (input.kind === 'needs_person') Object.assign(nextRun, { state: 'paused', stopReason: `wacht op jou: ${event.note}` })
    const status = await refreshStatus($)
    if (status) nextRun.sourcesNow = status.sources
    await saveRun($, nextRun)
    if (input.kind === 'needs_person') $.ui.notify(event.note, { title: 'Kwartiertje: actie nodig' }).catch(() => {})
    const over = budgetLeft(nextRun)
    const added = nextRun.sourcesNow - nextRun.startSources
    const left = `Nog ${Math.max(0, nextRun.budget.deadEnds - nextRun.deadEndsInRow)} doodlopers op rij, ${Math.max(0, nextRun.budget.sources - added)} bronnen, ${Math.max(0, nextRun.budget.turns - nextRun.turns)} beurten.`
    return { result: over ? `Budget op (${over}): rond af, draai kwartiertje check en schrijf het eindrapport.` : `Bijgehouden. ${left}` }
  }).catch(() => ({ deny: 'Voortgang kon niet worden bijgehouden; ga door met het onderzoek.' }))

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    if (e.agentId !== undefined) return done
    const run = await read($, runAtom)
    if (!run || run.state !== 'running') return done
    if (e.isAborted || e.reason !== 'answer') {
      await saveRun($, { ...run, state: 'paused', stopReason: e.isAborted ? 'onderbroken' : `beurt eindigde met ${e.reason}` })
      return done
    }
    const status = await refreshStatus($)
    const before = run.sourcesNow
    const after = status?.sources ?? before
    const busy = await busyAgents($)
    const lastEventAt = run.events.at(-1)?.at ?? run.startedAt
    const turnStart = Date.now() - e.durationMs
    const active = after !== before || Date.parse(lastEventAt) >= turnStart
    if (busy) {
      // The main loop is waiting on its own agents; it is woken when they report, so this turn neither counts nor continues.
      const waiting: Run = { ...run, sourcesNow: after, waitingOn: busy }
      const over = budgetLeft(waiting)
      if (over && !run.budgetNoticeSent) {
        await saveRun($, { ...waiting, budgetNoticeSent: true })
        void $.prompt.submit({ text: `Het budget van de onderzoeksrun is op (${over}) terwijl er nog ${busy} agent(s) lopen. Vraag ze af te ronden met wat ze hebben, wacht op hun rapporten en schrijf dan het eindrapport.` })
      } else {
        await saveRun($, waiting)
      }
      return done
    }
    const nextRun: Run = { ...run, turns: run.turns + 1, sourcesNow: after, quietTurns: active ? 0 : run.quietTurns + 1, waitingOn: 0 }
    const over = budgetLeft(nextRun)
    if (over) {
      await saveRun($, { ...nextRun, state: 'finished', stopReason: `budget op: ${over}` })
      if (!/eindrapport|samenvatting|rapport/i.test(e.answer)) {
        void $.prompt.submit({ text: `Het budget van de onderzoeksrun is op (${over}). Draai kwartiertje check en schrijf het eindrapport volgens de kwartiertje:research skill: met de lijst "alleen in de browser", de volgende stappen en de open waarschuwingen.` })
      }
      return done
    }
    if (nextRun.quietTurns >= 2) {
      await saveRun($, { ...nextRun, state: 'paused', stopReason: 'twee beurten zonder voortgang; kijk wat er nodig is' })
      $.ui.notify('Twee beurten zonder voortgang; de run staat op pauze.', { title: 'Kwartiertje' }).catch(() => {})
      return done
    }
    await saveRun($, nextRun)
    void $.prompt.submit({ text: `Ga door met de onderzoeksrun (beurt ${nextRun.turns + 1} van ${nextRun.budget.turns}).\n${summary(nextRun)}` })
    return done
  })

  on('session.compact', async ($, e, next) => {
    const run = await read($, runAtom)
    if (e.agentId !== undefined || !run || run.state === 'finished') return next(e)
    const block = runBlock(run)
    const keep = `Keep the active Kwartiertje research run in the summary, word for word:\n${block}`
    const done = await next({ ...e, instructions: e.instructions ? `${e.instructions}\n\n${keep}` : keep })
    if (!done.messages || e.trigger === 'precompute') return done
    return { ...done, messages: [...done.messages, { role: 'user', text: block, toolUses: [] }] } as typeof done
  })

  on('tool.call', { tool: NAVIGATE }, async ($, e, next) => {
    const project = await read($, projectAtom)
    const url = (e as unknown as { url?: string }).url
    if (!project || !url) return next(e)
    let host = ''
    try {
      host = new URL(/^https?:/.test(url) ? url : `https://${url}`).host
    } catch {
      return next(e)
    }
    try {
      const state = JSON.parse(await $.fs.read(`${project}/.kwartiertje/hosts.json`)) as Record<string, { until?: string; reason?: string }>
      const c = state[host]
      if (c?.until && Date.parse(c.until) > Date.now()) {
        return { deny: `${host} koelt af tot ${hhmm(c.until)} (${c.reason}). Werk aan iets anders; \`npx kwartiertje hosts clear ${host}\` heft het op als de persoon dat wil.` }
      }
    } catch {
      // no cooldowns recorded
    }
    return next(e)
  }).catch(($, e, next) => (next.called ? next(e) : next(e)))

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const run = await read($, runAtom)
    const status = await read($, statusAtom)
    const project = await read($, projectAtom)
    if (!project) return <Text dimColor>Geen Kwartiertje-map in deze sessie.</Text>
    const added = run ? run.sourcesNow - run.startSources : 0
    const bar = (n: number, max: number) => `${'█'.repeat(Math.min(10, Math.round((n / Math.max(1, max)) * 10)))}${'░'.repeat(Math.max(0, 10 - Math.round((n / Math.max(1, max)) * 10)))} ${n}/${max}`
    const room = Math.max(3, (e.viewport?.rows ?? 30) - 22)
    return (
      <Box flexDirection="column">
        <Text bold>Onderzoeksrun</Text>
        {!run && <Text dimColor>Geen run. Start met /onderzoek &lt;doel&gt;.</Text>}
        {run && (
          <Box flexDirection="column">
            <Text>{run.goal}</Text>
            <Text dimColor>
              {run.state === 'running' ? (run.waitingOn ? `wacht op ${run.waitingOn} agent(s)` : 'loopt') : run.state === 'paused' ? 'gepauzeerd' : 'klaar'}
              {run.stopReason ? `: ${run.stopReason}` : ''}
            </Text>
            <Text>bronnen     {bar(added, run.budget.sources)}</Text>
            <Text>doodlopers  {bar(run.deadEndsInRow, run.budget.deadEnds)} op rij ({run.deadEndsTotal} totaal)</Text>
            <Text>beurten     {bar(run.turns, run.budget.turns)}</Text>
            <Text>vondsten    {run.found}</Text>
            {run.where && <Text dimColor>bij: {run.where}</Text>}
            <Box>
              {run.state === 'running' && <Button key="pause" label="Pauze" onPress={async () => { const r = await read($, runAtom); if (r) await saveRun($, { ...r, state: 'paused', stopReason: 'gepauzeerd door jou' }) }} />}
              {run.state !== 'finished' && <Button key="stop" label="Stop" onPress={async () => { const r = await read($, runAtom); if (r) await saveRun($, { ...r, state: 'finished', stopReason: 'gestopt door jou' }) }} />}
            </Box>
            {run.events.slice(-room).map((ev) => (
              <Text dimColor={ev.kind === 'progress'}>
                {hhmm(ev.at)} {ev.kind === 'found' ? '+' : ev.kind === 'dead_end' ? '×' : ev.kind === 'needs_person' ? '!' : ev.kind === 'done' ? '✓' : '·'} {ev.note}
              </Text>
            ))}
          </Box>
        )}
        <Text> </Text>
        <Text bold>Stamboom</Text>
        {!status && <Text dimColor>Status niet beschikbaar (kwartiertje status).</Text>}
        {status && (
          <Box flexDirection="column">
            <Text>
              {status.people} personen, {status.sources} bronnen, {status.errors ? `${status.errors} fouten` : 'check schoon'}
              {status.warnings ? `, ${status.warnings} waarschuwingen` : ''}
            </Text>
            <Text>
              controle: {status.reviews.answered.length ? `${status.reviews.answered.join(', ')} beantwoord, ` : ''}
              {status.reviews.open.length} open
            </Text>
            <Text>taken: {status.tasks.open} open ({status.tasks.priority1} prio 1)</Text>
            {status.scans && (status.scans.waiting > 0 || status.scans.person > 0) && (
              <Text>
                scans: {status.scans.waiting} te halen{status.scans.person ? `, ${status.scans.person} wachten op jou` : ''}
              </Text>
            )}
            {status.cooling.length === 0 && <Text dimColor>geen archief koelt af</Text>}
            {status.cooling.map((c) => (
              <Text>
                koelt af: {c.host} tot {hhmm(c.until)} ({c.reason})
              </Text>
            ))}
          </Box>
        )}
      </Box>
    )
  })
}
