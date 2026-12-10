import { expect, test } from 'claude-code/testing'

import { cacheHit, summarize, tokens } from '../hooks/register'
import type { Row } from '../hooks/register'

const NOW = Date.parse('2026-12-11T12:00:00Z')
const row = (over: Partial<Row>): Row => ({
  at: NOW - 3_600_000,
  cwd: '/p',
  s: 1,
  model: 'claude-opus-5-5',
  input: 1000,
  output: 500,
  cacheRead: 9000,
  cacheWrite: 0,
  ms: 4000,
  reason: 'answer',
  ...over,
})

test('tokens are abbreviated', async () => {
  expect(tokens(950)).toBe('950')
  expect(tokens(12_300)).toBe('12.3k')
  expect(tokens(2_500_000)).toBe('2.5M')
})

test('cache hit is the cached share of prompt tokens', async () => {
  expect(cacheHit({ turns: 1, input: 1000, output: 0, cacheRead: 9000, cacheWrite: 0, usd: 0, ms: 0 })).toBe('90%')
  expect(cacheHit({ turns: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, usd: 0, ms: 0 })).toBe('n/a')
})

test('summary groups by model, respects the range, and rejects a bad one', async () => {
  const rows = [
    row({ usd: 0.5 }),
    row({ model: 'claude-haiku-5-5', usd: 0.01 }),
    row({ at: NOW - 3 * 86_400_000, usd: 1 }),
  ]
  const today = summarize(rows, NOW, 'today')
  expect(today).toContain('2 turns')
  expect(today).toContain('claude-haiku-5-5')
  expect(today).not.toContain('By day')
  const week = summarize(rows, NOW, 'week')
  expect(week).toContain('3 turns')
  expect(week).toContain('By day (UTC)')
  expect(summarize([], NOW, 'today')).toContain('No turns recorded')
  expect(summarize(rows, NOW, 'year')).toContain('Usage:')
})

test('/ledger session counts only the named session', async () => {
  const rows = [row({ s: 1 }), row({ s: 2 }), row({ s: 2, agent: true, model: 'claude-haiku-5-5' })]
  expect(summarize(rows, NOW, 'session', 2)).toContain('2 turns')
  expect(summarize(rows, NOW, 'session', 2)).toContain('claude-haiku-5-5')
  expect(summarize(rows, NOW, 'session', 3)).toContain('No turns recorded')
})
