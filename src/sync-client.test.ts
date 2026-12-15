import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLIENT_REQUEST_LIMIT } from './sync-budget.ts'
import { authedJson, restoreClientBudget, setSyncProblemListener } from './sync-client.ts'
import type { SyncProblem } from './sync-once.ts'

const settings = { token: 'secret', apiUrl: 'https://example.test' }

beforeEach(() => {
  restoreClientBudget([])
})

afterEach(() => {
  setSyncProblemListener(null)
  vi.unstubAllGlobals()
})

describe('authedJson', () => {
  it('flags a refused to-do read and does not send it again', async () => {
    const problems: SyncProblem[] = []
    setSyncProblemListener((problem) => problems.push(problem))
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ error: 'Too many requests.' }), { status: 429, headers: { 'retry-after': '12' } }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const result = await authedJson(settings, '/api/todos')
    expect(result.status).toBe(429)
    expect(problems).toHaveLength(1)
    expect(problems[0]).toMatchObject({ status: 429 })
    expect(problems[0]?.reason).toContain('Retry after 12s')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('stops at the client cap before another finance or snapshot request', async () => {
    const problems: SyncProblem[] = []
    setSyncProblemListener((problem) => problems.push(problem))
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    for (let index = 0; index < CLIENT_REQUEST_LIMIT; index += 1) {
      const result = await authedJson(settings, index % 2 === 0 ? '/api/finance/config' : '/api/snapshots')
      expect(result.status).toBe(200)
    }
    const blocked = await authedJson(settings, '/api/payouts', { method: 'POST', body: { title: 'Nike' } })
    expect(blocked.status).toBe(429)
    expect(blocked.body).toEqual({ error: 'Too many sync requests.' })
    expect(fetchMock).toHaveBeenCalledTimes(CLIENT_REQUEST_LIMIT)
    expect(problems).toHaveLength(1)
    expect(problems[0]?.status).toBe(429)
  })
})
