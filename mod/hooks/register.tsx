import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Budget, Generation, Run, RunEvent, RunEventKind, Status } from '../types'

const PLUGIN = 'kwartiertje-run'
const PANE = 'kwartiertje'
const TOOL = 'run_progress'
const DEFAULT_BUDGET: Budget = { deadEnds: 3, sources: 40, turns: 25 }
// With an end time the clock is the limit, so the turns only guard against a loop.
const UNTIL_TURNS = 100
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

// The next time the clock shows HH:MM.
function nextTime(time: string) {
  const [h, m] = time.split(':').map(Number) as [number, number]
  const d = new Date()
  d.setHours(h, m, 0, 0)
  if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1)
  return d.toISOString()
}

function parseBudget(text: string): { goal: string; budget: Budget; error?: string } {
  const budget = { ...DEFAULT_BUDGET }
  const until = text.match(/--until(?:\s+(\S+))?/)
  if (until) {
    if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(until[1] ?? '')) return { goal: '', budget, error: 'Geef de eindtijd als --until 06:00.' }
    budget.until = nextTime(until[1]!)
    budget.turns = UNTIL_TURNS
    text = text.replace(until[0], '')
  }
  const flag = (name: string, key: 'deadEnds' | 'sources' | 'turns') => {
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

const isLate = (run: Run, at: number) => Boolean(run.budget.until && Date.parse(run.budget.until) <= at)
const untilText = (run: Run) => (run.budget.until ? `, tot ${hhmm(run.budget.until)}` : '')

function budgetLeft(run: Run, at: number) {
  const added = run.sourcesNow - run.startSources
  if (run.deadEndsInRow >= run.budget.deadEnds) return `${run.deadEndsInRow} doodlopers op rij`
  if (added >= run.budget.sources) return `${added} nieuwe bronnen`
  if (run.turns >= run.budget.turns) return `${run.turns} beurten`
  if (isLate(run, at)) return `eindtijd ${hhmm(run.budget.until!)}`
  return null
}

// Agents can be busy for hours without a turn ending, so the end time is also checked by the clock.
async function stopWhenLate($: $T) {
  const run = await read($, runAtom)
  if (!run || run.state !== 'running' || run.budgetNoticeSent || !isLate(run, await $.clock.now())) return
  const busy = await busyAgents($)
  if (!busy) return
  await saveRun($, { ...run, budgetNoticeSent: true })
  void $.prompt.submit({ text: overNotice(`eindtijd ${hhmm(run.budget.until!)}`, busy) })
}

const overNotice = (over: string, busy: number) => `Het budget van de onderzoeksrun is op (${over}) terwijl er nog ${busy} agent(s) lopen. Vraag ze af te ronden met wat ze hebben, wacht op hun rapporten en schrijf dan het eindrapport.`

function summary(run: Run) {
  const added = run.sourcesNow - run.startSources
  const left = `nog ${Math.max(0, run.budget.sources - added)} nieuwe bronnen, ${Math.max(0, run.budget.turns - run.turns)} beurten, ${Math.max(0, run.budget.deadEnds - run.deadEndsInRow)} doodlopers op rij${untilText(run)}`
  return `doel: ${run.goal}\nbudget: ${run.budget.deadEnds} doodlopers op rij, ${run.budget.sources} nieuwe bronnen (bovenop de ${run.startSources} bij de start, voor alle agents samen), ${run.budget.turns} beurten${untilText(run)}\nstand: ${added} nieuwe bronnen, ${run.found} vondsten, ${run.deadEndsInRow} doodlopers op rij (${run.deadEndsTotal} totaal), beurt ${run.turns}\nruimte: ${left}${run.where ? `\nlaatste plek: ${run.where}` : ''}`
}

function startPrompt(run: Run) {
  return [
    `Start een onderzoeksrun met de kwartiertje:research skill.`,
    `Doel: ${run.goal}`,
    `Budget: stop na ${run.budget.deadEnds} doodlopers op rij, ${run.budget.sources} nieuwe bronnen of ${run.budget.turns} beurten${run.budget.until ? `, en in elk geval om ${hhmm(run.budget.until)}` : ''}. Het aantal bronnen is één totaal voor jou en alle agents samen; add source telt mee en weigert als het op is.`,
    `Meld elke vondst, doodloper en elke nieuwe plek (boek en opname, archief, URL) met het tool mcp__${PLUGIN}__${TOOL}; de run houdt de stand bij en gaat na elke beurt vanzelf door tot het budget op is.`,
    `Stop niet om te vragen of je door moet gaan. Heb je iets van mij nodig (captcha, login, download met toestemming, keuze tussen hypotheses, iemand die mogelijk nog leeft, een akte die nog niet openbaar is), meld dat met kind needs_person; ben je klaar, met kind done en dan je eindrapport.`,
  ].join('\n')
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const project = await findProject($, e.cwd)
    await update($, projectAtom, () => project)
    if (!project) return next(e)

    await $.command.register({ name: 'onderzoek', description: 'Kwartiertje research run: /onderzoek <doel> [--dead-ends 3 --sources 40 --turns 25 --until 06:00]; /onderzoek stop | pauze | verder' })
    await $.command.register({ name: 'kwartiertje', description: 'Open the Kwartiertje pane: run, review questions, tasks, archive cooldowns' })
    await $.tool.register({
      name: TOOL,
      isDeferred: false,
      title: 'Research progress',
      description:
        'Report progress of the active Kwartiertje research run. kind: found (a new finding was recorded), dead_end (an open end where every reasonable search came up empty), progress (moved on; give where), needs_person (only the person can go on: captcha, login, a download that needs a yes, a choice, a person who may be alive, a record still closed by law), done (goal reached; then write the final report). note: one line. where: where you are now (book id and image, archive, URL). Returns the budget left.',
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
    $.clock.every(60_000, () => void refreshStatus($).then(() => stopWhenLate($)))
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
    const { goal, budget, error } = parseBudget(arg)
    if (error) return { text: error }
    if (!goal) return { text: 'Geef een doel: /onderzoek <doel> [--dead-ends 3 --sources 40 --turns 25 --until 06:00]' }
    const fresh: Run = {
      goal, budget, startedAt: now(), startSources: status?.sources ?? 0, sourcesNow: status?.sources ?? 0,
      deadEndsInRow: 0, deadEndsTotal: 0, found: 0, turns: 0, quietTurns: 0, events: [], state: 'running',
      startGenerations: (status?.generations ?? []).map((g) => ({ gen: g.gen, known: g.known, open: g.noParents.length + g.oneParent.length })),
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
    const over = budgetLeft(nextRun, await $.clock.now())
    const added = nextRun.sourcesNow - nextRun.startSources
    const left = `Nog ${Math.max(0, nextRun.budget.deadEnds - nextRun.deadEndsInRow)} doodlopers op rij, ${Math.max(0, nextRun.budget.sources - added)} bronnen, ${Math.max(0, nextRun.budget.turns - nextRun.turns)} beurten${untilText(nextRun)}.`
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
      const over = budgetLeft(waiting, await $.clock.now())
      if (over && !run.budgetNoticeSent) {
        await saveRun($, { ...waiting, budgetNoticeSent: true })
        void $.prompt.submit({ text: overNotice(over, busy) })
      } else {
        await saveRun($, waiting)
      }
      return done
    }
    const nextRun: Run = { ...run, turns: run.turns + 1, sourcesNow: after, quietTurns: active ? 0 : run.quietTurns + 1, waitingOn: 0 }
    const over = budgetLeft(nextRun, await $.clock.now())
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
      const c = (await refreshStatus($))?.cooling.find((x) => x.host === host)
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
    const terminal = e.surface === 'terminal'
    const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

    const Meter = ({ value, max, mark }: { value: number; max: number; mark?: boolean }) => {
      const f = Math.max(0, Math.min(1, value / Math.max(1, max)))
      if (terminal) return <Text>{'█'.repeat(Math.round(f * 12))}{'░'.repeat(12 - Math.round(f * 12))}</Text>
      return (
        <Box flexGrow={1} height={6} backgroundColor="promptBorder" overflow="hidden">
          <Box width={`${Math.round(f * 100)}%`} height={6} backgroundColor={mark ? 'warning' : 'claude'} />
        </Box>
      )
    }
    const Row = ({ label, value, max, text, mark }: { label: string; value: number; max: number; text: string; mark?: boolean }) => (
      <Box flexDirection="row" alignItems="center" gap="sm">
        <Box width={terminal ? 11 : 84}><Text size="footnote" dimColor>{label}</Text></Box>
        <Meter value={value} max={max} mark={mark} />
        <Box width={terminal ? 14 : 118} justifyContent="flex-end"><Text size="footnote" tabular>{text}</Text></Box>
      </Box>
    )
    const Section = ({ title, children }: { title: string; children: unknown }) => (
      <Box flexDirection="column" gap="xs" marginTop="md">
        <Text size="caption" weight="semibold" dimColor>{title.toUpperCase()}</Text>
        {children}
      </Box>
    )
    const Chip = ({ text, strong }: { text: string; strong?: boolean }) => (
      <Box paddingX="sm" borderStyle="round" borderColor={strong ? 'warning' : 'promptBorder'}>
        <Text size="footnote" weight={strong ? 'semibold' : 'regular'}>{text}</Text>
      </Box>
    )

    const stateText = !run ? '' : run.state === 'running' ? (run.waitingOn ? `wacht op ${plural(run.waitingOn, 'agent', 'agents')}` : 'loopt') : run.state === 'paused' ? 'gepauzeerd' : 'klaar'
    const [lead, ...restGoal] = (run?.goal ?? '').split(/(?<=[.!?])\s+/)
    const added = run ? run.sourcesNow - run.startSources : 0

    // The frontier: the generation with the most open ends, and the one above it.
    const gens: Generation[] = status?.generations ?? []
    const open = (g: Generation) => g.noParents.length + g.oneParent.length
    const frontier = gens.reduce<Generation | null>((best, g) => (!best || open(g) > open(best) ? g : best), null)
    const above = frontier && gens.find((g) => g.gen === frontier.gen + 1)
    const startOf = (gen: number) => run?.startGenerations?.find((g) => g.gen === gen)

    const icon: Record<RunEventKind, string> = { found: '+', dead_end: '×', progress: '·', needs_person: '!', done: '✓' }
    const room = Math.max(4, (e.viewport?.rows ?? 30) - 26)

    return (
      <Box flexDirection="column" padding={terminal ? 0 : 'sm'}>
        <Box flexDirection="row" justifyContent="space-between" alignItems="center">
          <Text size="heading" weight="semibold">Onderzoeksrun</Text>
          {run && <Chip text={stateText} strong={run.state === 'paused'} />}
        </Box>
        {!run && <Text dimColor>Geen run. Start met /onderzoek &lt;doel&gt;.</Text>}
        {run && (
          <Box flexDirection="column" gap="xs" marginTop="xs">
            <Text weight="medium">{lead}</Text>
            {restGoal.length > 0 && <Text size="footnote" dimColor>{restGoal.join(' ')}</Text>}
            <Text size="caption" dimColor>
              gestart {hhmm(run.startedAt)}{untilText(run)}{run.where ? ` · bij ${run.where}` : ''}{run.stopReason ? ` · ${run.stopReason}` : ''}
            </Text>
          </Box>
        )}

        {run && frontier && (
          <Section title="Voortgang">
            {(() => {
              const s = startOf(frontier.gen)
              if (!s) return <Row label={`gen ${frontier.gen}`} value={frontier.known - open(frontier)} max={frontier.known} text={`${open(frontier)} zonder ouders`} />
              const solved = Math.max(0, s.open - open(frontier))
              return <Row label={`gen ${frontier.gen}`} value={solved} max={s.open} text={`${solved} van ${s.open} ouders`} />
            })()}
            {above && (() => {
              const s = startOf(above.gen)
              const delta = s ? above.known - s.known : 0
              return <Row label={`gen ${above.gen}`} value={above.known} max={above.of} text={`${above.known}/${above.of}${delta ? ` (+${delta})` : ''}`} />
            })()}
            <Text size="caption" dimColor>{run.found} {run.found === 1 ? 'vondst' : 'vondsten'} gemeld{run.startGenerations ? '' : ' · vergelijking met de start volgt bij de volgende run'}</Text>
          </Section>
        )}

        {run && (
          <Section title="Budget">
            <Row label="bronnen" value={added} max={run.budget.sources} text={`${added} / ${run.budget.sources}`} />
            <Row label="beurten" value={run.turns} max={run.budget.turns} text={`${run.turns} / ${run.budget.turns}`} />
            <Row label="doodlopers" value={run.deadEndsInRow} max={run.budget.deadEnds} mark={run.deadEndsInRow >= run.budget.deadEnds - 1} text={`${run.deadEndsInRow} / ${run.budget.deadEnds} op rij`} />
            {run.state !== 'finished' && (
              <Box flexDirection="row" gap="sm" marginTop="xs">
                {run.state === 'running' && <Button key="pause" label="Pauze" onPress={async () => { const r = await read($, runAtom); if (r) await saveRun($, { ...r, state: 'paused', stopReason: 'gepauzeerd door jou' }) }} />}
                <Button key="stop" label="Stop" onPress={async () => { const r = await read($, runAtom); if (r) await saveRun($, { ...r, state: 'finished', stopReason: 'gestopt door jou' }) }} />
              </Box>
            )}
          </Section>
        )}

        {run && run.events.length > 0 && (
          <Section title="Logboek">
            {run.events.slice(-room).reverse().map((ev, i) => (
              <Box key={`${ev.at}-${i}`} flexDirection="row" gap="sm">
                <Box width={terminal ? 5 : 38}><Text size="footnote" tabular dimColor>{hhmm(ev.at)}</Text></Box>
                <Box width={terminal ? 1 : 12}><Text size="footnote" weight="semibold" color={ev.kind === 'needs_person' ? 'warning' : undefined}>{icon[ev.kind]}</Text></Box>
                <Box flexShrink={1}><Text size="footnote" dimColor={ev.kind === 'progress'} weight={ev.kind === 'found' || ev.kind === 'needs_person' ? 'medium' : 'regular'}>{ev.note}</Text></Box>
              </Box>
            ))}
          </Section>
        )}

        <Section title="Stamboom">
          {!status && <Text size="footnote" dimColor>Status niet beschikbaar (kwartiertje status).</Text>}
          {status && (
            <Box flexDirection="row" flexWrap="wrap" gap="xs">
              <Chip text={`${status.people} personen`} />
              <Chip text={`${status.sources} bronnen`} />
              <Chip text={status.errors ? plural(status.errors, 'fout', 'fouten') : 'check schoon'} strong={status.errors > 0} />
              {status.warnings > 0 && <Chip text={plural(status.warnings, 'waarschuwing', 'waarschuwingen')} />}
              {status.reviews.answered.length > 0 && <Chip strong text={`${status.reviews.answered.length} beantwoord: ${status.reviews.answered.join(', ')}`} />}
              {status.reviews.open.length > 0 && <Chip text={plural(status.reviews.open.length, 'controlevraag', 'controlevragen')} />}
              <Chip text={`${plural(status.tasks.open, 'taak', 'taken')}${status.tasks.priority1 ? ` · ${status.tasks.priority1} prio 1` : ''}`} />
              {status.scans && status.scans.waiting > 0 && <Chip text={`${status.scans.waiting} scans te halen`} />}
              {status.scans && status.scans.person > 0 && <Chip strong text={plural(status.scans.person, 'scan wacht op jou', 'scans wachten op jou')} />}
              {status.cooling.map((c) => <Chip key={c.host} strong text={`${c.host} koelt af tot ${hhmm(c.until)}`} />)}
            </Box>
          )}
        </Section>
      </Box>
    )
  })
}
