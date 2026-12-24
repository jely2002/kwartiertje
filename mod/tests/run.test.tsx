import { expect, mock, test } from 'claude-code/testing'

const FAM = '/fam'

function engine(on: any, opts: { sources?: number[]; cooling?: any[]; generations?: any[]; warnings?: number } = {}) {
  const sources = [...(opts.sources ?? [100])]
  const submitted: string[] = []
  const files: Record<string, string> = {}
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('command.register', (_: any, e: any) => ({ value: { command: e.name } }))
  on('tool.register', (_: any, e: any) => ({ value: { tool: `mcp__kwartiertje-run__${e.name}` } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.notify', () => ({ value: { isSent: true, channel: 'test' } }))
  on('fs.stat', (_: any, e: any) => (e.path === `${FAM}/data/config.yaml` ? { value: { kind: 'file', size: 1, mtimeMs: 0, isLink: false } } : { deny: 'missing' }))
  on('fs.read', (_: any, e: any) => (files[e.path] !== undefined ? { value: files[e.path] } : { deny: 'missing' }))
  on('fs.write', (_: any, e: any) => {
    files[e.path] = String(e.text)
    return { value: undefined }
  })
  on('process.run', () => {
    const n = sources.length > 1 ? sources.shift()! : sources[0]!
    const status = { people: 10, sources: n, errors: 0, warnings: opts.warnings ?? 0, reviews: { answered: [], open: [] }, tasks: { open: 1, priority1: 0 }, cooling: opts.cooling ?? [], books: [], generations: opts.generations ?? [] }
    return { value: { exitCode: 0, stdout: JSON.stringify(status), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('prompt.submit', (_: any, e: any) => {
    submitted.push(e.text)
    return { text: e.text }
  })
  const clock = mock.clock(on, { now: Date.now() })
  return { submitted, files, clock }
}

const turnEnd = (answer = 'Gezocht.') => ({ answer, durationMs: 1000, isAborted: false, turnId: 't', reason: 'answer' as const })

test('a run starts, tracks progress and continues by itself', async ($, on) => {
  const { submitted, files, clock } = engine(on)
  on('tool.call', () => ({ result: {} }))
  on('turn.complete', () => ({ text: '' }))
  await $.session.start({ cwd: FAM, surface: 'desktop', isInteractive: true })

  await $.command.run({ command: 'onderzoek', args: 'Ouders van Jan --dead-ends 2 --sources 5' } as any)
  await clock.advance(1)
  expect(submitted[0]).toMatch(/Doel: Ouders van Jan/)
  expect(submitted[0]).toMatch(/2 doodlopers op rij, 5 nieuwe bronnen/)
  expect(submitted[0]).toMatch(/één totaal voor jou en alle agents samen/)

  const progress: any = await $.tool.call({ tool: 'mcp__kwartiertje-run__run_progress', kind: 'found', note: 'doop gevonden', where: 'B12' } as any)
  expect(String(progress.result)).toMatch(/Bijgehouden/)

  await $.turn.complete(turnEnd() as any)
  expect(submitted.at(-1)).toMatch(/Ga door met de onderzoeksrun \(beurt 2/)
  const saved = JSON.parse(files[`${FAM}/.kwartiertje/run.json`]!)
  expect(saved.found).toBe(1)
  expect(saved.state).toBe('running')
})

test('dead ends in a row finish the run and ask for the report', async ($, on) => {
  const { submitted, files, clock } = engine(on)
  on('tool.call', () => ({ result: {} }))
  on('turn.complete', () => ({ text: '' }))
  await $.session.start({ cwd: FAM, surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'onderzoek', args: 'Ouders van Piet --dead-ends 2' } as any)
  await clock.advance(1)
  await $.tool.call({ tool: 'mcp__kwartiertje-run__run_progress', kind: 'dead_end', note: 'niets in Leiden' } as any)
  const last: any = await $.tool.call({ tool: 'mcp__kwartiertje-run__run_progress', kind: 'dead_end', note: 'niets in Delft' } as any)
  expect(String(last.result)).toMatch(/Budget op/)
  await $.turn.complete(turnEnd('Twee doodlopers.') as any)
  expect(JSON.parse(files[`${FAM}/.kwartiertje/run.json`]!).state).toBe('finished')
  expect(submitted.at(-1)).toMatch(/eindrapport/)
})

test('an interrupted turn pauses the run instead of continuing', async ($, on) => {
  const { submitted, files, clock } = engine(on)
  on('turn.complete', () => ({ text: '' }))
  await $.session.start({ cwd: FAM, surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'onderzoek', args: 'Ouders van Kees' } as any)
  await clock.advance(1)
  const before = submitted.length
  await $.turn.complete({ ...turnEnd(), isAborted: true, reason: 'aborted' } as any)
  expect(submitted.length).toBe(before)
  expect(JSON.parse(files[`${FAM}/.kwartiertje/run.json`]!).state).toBe('paused')
})

test('while its own agents run, a turn neither counts nor continues', async ($, on) => {
  const { submitted, files, clock } = engine(on)
  let agents: any[] = [{ id: 'a1', description: 'tak Smal', type: 'kwartiertje:line-researcher', status: 'running' }]
  on('agent.list', () => ({ value: agents }))
  on('tool.call', () => ({ result: {} }))
  on('turn.complete', () => ({ text: '' }))
  await $.session.start({ cwd: FAM, surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'onderzoek', args: 'Ouders van Jan --sources 10' } as any)
  await clock.advance(1)
  const before = submitted.length
  await $.turn.complete(turnEnd('Ik wacht op de agents.') as any)
  await $.turn.complete(turnEnd('Nog steeds.') as any)
  expect(submitted.length).toBe(before)
  let saved = JSON.parse(files[`${FAM}/.kwartiertje/run.json`]!)
  expect(saved.state).toBe('running')
  expect(saved.turns).toBe(0)
  expect(saved.quietTurns).toBe(0)
  agents = [{ ...agents[0], status: 'completed' }]
  await $.turn.complete(turnEnd('Rapport verwerkt.') as any)
  expect(submitted.at(-1)).toMatch(/ruimte: nog 10 nieuwe bronnen/)
  saved = JSON.parse(files[`${FAM}/.kwartiertje/run.json`]!)
  expect(saved.turns).toBe(1)
})

test('an end time stops the run, also while agents are busy', async ($, on) => {
  const { submitted, files, clock } = engine(on)
  let agents: any[] = [{ id: 'a1', description: 'tak Smal', type: 'kwartiertje:line-researcher', status: 'running' }]
  on('agent.list', () => ({ value: agents }))
  on('turn.complete', () => ({ text: '' }))
  await $.session.start({ cwd: FAM, surface: 'desktop', isInteractive: true })
  const wrong: any = await $.command.run({ command: 'onderzoek', args: 'Ouders van Jan --until zes' } as any)
  expect(String(wrong.text)).toMatch(/--until 06:00/)
  const at = new Date(Date.now() + 2 * 3_600_000)
  const time = at.toTimeString().slice(0, 5)
  await $.command.run({ command: 'onderzoek', args: `Ouders van Jan --until ${time}` } as any)
  await clock.advance(1)
  expect(submitted[0]).toMatch(new RegExp(`in elk geval om ${time}`))
  expect(submitted[0]).toMatch(/Doel: Ouders van Jan\n/)
  const saved = () => JSON.parse(files[`${FAM}/.kwartiertje/run.json`]!)
  expect(saved().budget.turns).toBe(100)
  await clock.advance(61_000)
  expect(submitted.length).toBe(1)
  await clock.advance(2 * 3_600_000)
  expect(submitted.length).toBe(2)
  expect(submitted[1]).toMatch(/eindtijd .* agent\(s\) lopen/)
  agents = []
  await $.turn.complete(turnEnd('Klaar.') as any)
  expect(saved().state).toBe('finished')
  expect(submitted.at(-1)).toMatch(/eindrapport/)
})

test('done records why the run stopped', async ($, on) => {
  const { files, clock } = engine(on)
  on('tool.call', () => ({ result: {} }))
  await $.session.start({ cwd: FAM, surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'onderzoek', args: 'Ouders van Jan' } as any)
  await clock.advance(1)
  await $.tool.call({ tool: 'mcp__kwartiertje-run__run_progress', kind: 'done', note: 'ouders gevonden in Oudewater 1825' } as any)
  expect(JSON.parse(files[`${FAM}/.kwartiertje/run.json`]!).stopReason).toBe('klaar: ouders gevonden in Oudewater 1825')
})

test('browser navigation to a cooling host is refused', async ($, on) => {
  const until = new Date(Date.now() + 3_600_000).toISOString()
  engine(on, { cooling: [{ host: 'www.archion.de', until, reason: 'HTTP 429' }] })
  on('tool.call', () => ({ result: 'navigated' }))
  await $.session.start({ cwd: FAM, surface: 'desktop', isInteractive: true })
  const blocked: any = await $.tool.call({ tool: 'mcp__claude-in-chrome__navigate', url: 'https://www.archion.de/de/viewer/123' } as any)
  expect(String(blocked.deny)).toMatch(/koelt af/)
  const ok: any = await $.tool.call({ tool: 'mcp__claude-in-chrome__navigate', url: 'https://www.openarchieven.nl/' } as any)
  expect(ok.deny).toBeUndefined()
})

test('the pane shows the run and the family status, on terminal and desktop', async ($, on) => {
  const { clock } = engine(on)
  on('turn.complete', () => ({ text: '' }))
  await $.session.start({ cwd: FAM, surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'onderzoek', args: 'Ouders van Jan' } as any)
  await clock.advance(1)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({
      plugin: 'kwartiertje-run', surface, component: 'Pane', requestId: 'kwartiertje',
      props: { title: 'Kwartiertje', isFocused: false, bodyColumns: 50, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
    } as any)
    expect((await ui.find({ type: 'Text', text: /Ouders van Jan/ }))?.text).toBe('Ouders van Jan')
    expect((await ui.find({ type: 'Text', text: /personen/ }))?.text).toBe('10 personen')
    expect((await ui.find({ type: 'Text', text: /^\d+ bronnen$/ }))?.text).toBe('100 bronnen')
    expect((await ui.find({ type: 'Text', text: /check/ }))?.text).toBe('check schoon')
    await ui.unmount()
  }
})

test('the pane shows progress on the frontier generation, on every surface', async ($, on) => {
  const gens = (open7: number, known8: number) => [
    { gen: 7, known: 123, of: 128, hypothesis: 0, noParents: Array.from({ length: open7 }, (_, i) => `p${i}`), oneParent: [] },
    { gen: 8, known: known8, of: 256, hypothesis: 0, noParents: [], oneParent: [] },
  ]
  const current = gens(111, 23)
  const { clock } = engine(on, { sources: [561], warnings: 1, generations: current })
  on('tool.call', () => ({ result: {} }))
  await $.session.start({ cwd: FAM, surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'onderzoek', args: 'Ouders vinden voor generatie 7. Eerst de burgerlijke stand. --sources 120' } as any)
  await clock.advance(1)
  current.splice(0, current.length, ...gens(100, 30))
  await $.tool.call({ tool: 'mcp__kwartiertje-run__run_progress', kind: 'found', note: 'overlijden gevonden', where: 'B700' } as any)
  await clock.advance(61_000)

  for (const surface of ['terminal', 'desktop', 'mobile'] as const) {
    const ui = await $.ui.mount({ plugin: 'kwartiertje-run', component: 'Pane', requestId: 'kwartiertje', surface, props: { title: 'Kwartiertje', isFocused: false, bodyColumns: 50, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} } } as any)
    expect((await ui.find({ type: 'Text', text: /^Ouders vinden voor generatie 7\.$/ }))?.text).toBeTruthy()
    expect((await ui.find({ type: 'Text', text: /11 van 111 ouders/ }))?.text).toBeTruthy()
    expect((await ui.find({ type: 'Text', text: /30\/256 \(\+7\)/ }))?.text).toBeTruthy()
    expect((await ui.find({ type: 'Text', text: /^1 waarschuwing$/ }))?.text).toBeTruthy()
    expect((await ui.find({ type: 'Text', text: /overlijden gevonden/ }))?.text).toBeTruthy()
    await ui.unmount()
  }
})
