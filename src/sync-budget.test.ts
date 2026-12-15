import { describe, expect, it } from 'vitest'
import { CLIENT_REQUEST_LIMIT, CLIENT_REQUEST_WINDOW_MS, createRequestBudget } from './sync-budget.ts'

describe('createRequestBudget', () => {
  it('caps requests in the window and then refuses until a slot frees', () => {
    const budget = createRequestBudget(3, 60_000)
    expect(budget.take(0)).toEqual({ ok: true })
    expect(budget.take(1)).toEqual({ ok: true })
    expect(budget.take(2)).toEqual({ ok: true })
    expect(budget.take(3)).toEqual({ ok: false, retryAfter: 60 })
    expect(budget.snapshot()).toEqual([0, 1, 2])
    expect(budget.take(60_000)).toEqual({ ok: true })
  })

  it('keeps the client under the per-minute hard cap', () => {
    const budget = createRequestBudget()
    for (let index = 0; index < CLIENT_REQUEST_LIMIT; index += 1) {
      expect(budget.take(index)).toEqual({ ok: true })
    }
    expect(budget.take(CLIENT_REQUEST_LIMIT)).toEqual({ ok: false, retryAfter: expect.any(Number) })
    expect(CLIENT_REQUEST_WINDOW_MS).toBe(60_000)
  })

  it('restores stamps from a previous process', () => {
    const budget = createRequestBudget(1, 60_000)
    budget.restore([50_000])
    expect(budget.take(60_000)).toEqual({ ok: false, retryAfter: 50 })
  })
})
