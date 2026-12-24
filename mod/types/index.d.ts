export type RunEventKind = 'found' | 'dead_end' | 'progress' | 'needs_person' | 'done'

export type RunEvent = {
  at: string
  kind: RunEventKind
  note: string
  where?: string
}

export type Budget = { deadEnds: number; sources: number; turns: number; until?: string }

export type Run = {
  goal: string
  budget: Budget
  startedAt: string
  startSources: number
  sourcesNow: number
  deadEndsInRow: number
  deadEndsTotal: number
  found: number
  turns: number
  quietTurns: number
  events: RunEvent[]
  where?: string
  state: 'running' | 'paused' | 'finished'
  stopReason?: string
  waitingOn?: number
  budgetNoticeSent?: boolean
  startGenerations?: { gen: number; known: number; open: number }[]
}

export type Status = {
  people: number
  sources: number
  errors: number
  warnings: number
  reviews: { answered: string[]; open: string[] }
  tasks: { open: number; priority1: number }
  cooling: { host: string; until: string; reason: string }[]
  books: { id: string; title: string; ranges: number }[]
  scans?: { waiting: number; person: number }
  generations?: Generation[]
}

export type Generation = { gen: number; known: number; of: number; hypothesis: number; noParents: string[]; oneParent: string[] }

declare module 'claude-code' {
  interface PluginState {
    'kwartiertje-run': {
      run: Shaped<Run | null>
      status: Shaped<Status | null>
      project: string | null
    }
  }
}
