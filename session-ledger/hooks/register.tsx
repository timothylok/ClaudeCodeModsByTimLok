import type { Register } from 'claude-code'

// One row per finished turn, kept in $.store (JSON, shared across sessions,
// survives restarts). Capped so the store never nears its 4 MiB limit.
export type Row = {
  at: number // epoch ms the turn ended
  cwd: string
  s: number // session start (epoch ms), the id /ledger session filters on
  model: string
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
  ms: number
  usd?: number // session cost delta over the turn; an estimate, main loop only
  agent?: true // a subagent's turn
  reason: string
}

const KEY = 'turns'
const MAX_ROWS = 3000
const DAY = 86_400_000

export const WINDOWS: Record<string, number> = { today: DAY, week: 7 * DAY, all: Infinity, session: Infinity }

type Totals = { turns: number; input: number; output: number; cacheRead: number; cacheWrite: number; usd: number; ms: number }
const zero = (): Totals => ({ turns: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, usd: 0, ms: 0 })

const add = (t: Totals, r: Row) => {
  t.turns += 1
  t.input += r.input
  t.output += r.output
  t.cacheRead += r.cacheRead
  t.cacheWrite += r.cacheWrite
  t.usd += r.usd ?? 0
  t.ms += r.ms
}

export const tokens = (n: number): string => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n))

// Share of prompt tokens the cache served: the one figure that says whether
// context is being re-paid for.
export const cacheHit = (t: Totals): string => {
  const prompt = t.input + t.cacheRead + t.cacheWrite

  return prompt === 0 ? 'n/a' : `${Math.round((t.cacheRead / prompt) * 100)}%`
}

const line = (label: string, t: Totals): string =>
  `${label.padEnd(24)} ${String(t.turns).padStart(4)} turns  in ${tokens(t.input).padStart(6)}  out ${tokens(t.output).padStart(6)}  cache-hit ${cacheHit(t).padStart(4)}  ~$${t.usd.toFixed(2)}`

export const summarize = (rows: Row[], now: number, range: string, session?: number): string => {
  const span = WINDOWS[range]
  if (span === undefined) return `Usage: /ledger [today|week|all|session] (got "${range}")`
  const inRange = rows.filter(r => now - r.at <= span && (range !== 'session' || r.s === session))
  if (inRange.length === 0) return `No turns recorded for "${range}" yet.`

  const total = zero()
  const byModel = new Map<string, Totals>()
  const byDay = new Map<string, Totals>()
  for (const r of inRange) {
    add(total, r)
    const m = byModel.get(r.model) ?? zero()
    add(m, r)
    byModel.set(r.model, m)
    const day = new Date(r.at).toISOString().slice(0, 10)
    const d = byDay.get(day) ?? zero()
    add(d, r)
    byDay.set(day, d)
  }

  const out = [`Session ledger (${range}), ${inRange.length} turns. Cost is an estimate, not the bill.`, line('Total', total), '', 'By model']
  for (const [k, v] of [...byModel].sort((a, b) => b[1].usd - a[1].usd || b[1].output - a[1].output)) out.push(line(`  ${k}`, v))
  if (range !== 'today') {
    out.push('', 'By day (UTC)')
    for (const [k, v] of [...byDay].sort().slice(-14)) out.push(line(`  ${k}`, v))
  }

  return out.join('\n')
}

export const register: Register = on => {
  // Module variables restart on a hot reload; a turn caught mid-reload simply
  // records no cost delta. The session's cost is read from $.session.usage()
  // (the figure /cost totals, cache reads and writes included) at both ends of
  // a main-loop turn; a subagent's own cost is already inside that delta.
  const costAtStart = new Map<string, number>()

  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'ledger', description: 'Per-day, per-model token and cost summary: /ledger [today|week|all|session]' })

    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      const usd = (await $.session.usage()).cost?.usd
      if (usd !== undefined) costAtStart.set(e.turnId, usd)
    }

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    const u = e.usage
    if (u === undefined) return result // interrupted or errored before any response counted

    const start = costAtStart.get(e.turnId)
    costAtStart.delete(e.turnId)
    const usage = await $.session.usage()
    const end = e.agentId === undefined ? usage.cost?.usd : undefined
    const row: Row = {
      at: await $.clock.now(),
      cwd: await $.session.cwd(),
      s: usage.startedAt,
      model: u.model,
      input: u.input_tokens,
      output: u.output_tokens,
      cacheRead: u.cache_read_input_tokens,
      cacheWrite: u.cache_creation_input_tokens,
      ms: e.durationMs,
      reason: e.reason,
      ...(start !== undefined && end !== undefined ? { usd: Math.max(0, end - start) } : {}),
      ...(e.agentId !== undefined ? { agent: true as const } : {}),
    }

    // Sessions share the store: write only if nobody else did meanwhile, else re-read and retry.
    for (let attempt = 0; attempt < 5; attempt++) {
      const held = (await $.store.get(KEY, { isVersioned: true })) as { value?: Row[]; version: number }
      const rows = [...(held.value ?? []), row].slice(-MAX_ROWS)
      const { isSet } = await $.store.set(KEY, rows, { ifVersion: held.version })
      if (isSet) break
    }

    return result
  })

  on('command.run', { command: 'ledger' }, async ($, e) => {
    const range = e.args.trim() || 'today'
    const rows = ((await $.store.get(KEY)) as Row[] | undefined) ?? []

    return { text: summarize(rows, await $.clock.now(), range, (await $.session.usage()).startedAt) }
  })
}
