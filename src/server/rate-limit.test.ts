import { describe, expect, it } from 'vitest'
import { createRateLimiter, hashKey } from './rate-limit.ts'

describe('createRateLimiter', () => {
  it('allows requests inside the window and then asks the client to wait', () => {
    const limit = createRateLimiter({ read: 2, write: 1, windowMs: 60_000 })
    expect(limit('client', 'read', 0)).toEqual({ ok: true })
    expect(limit('client', 'read', 1_000)).toEqual({ ok: true })
    expect(limit('client', 'read', 2_000)).toEqual({ ok: false, retryAfter: 58 })
  })

  it('counts reads and writes separately', () => {
    const limit = createRateLimiter({ read: 2, write: 1, windowMs: 60_000 })
    expect(limit('client', 'read', 0)).toEqual({ ok: true })
    expect(limit('client', 'write', 0)).toEqual({ ok: true })
    expect(limit('client', 'write', 1_000)).toEqual({ ok: false, retryAfter: 59 })
    expect(limit('other', 'write', 1_000)).toEqual({ ok: true })
  })

  it('lets a stamp expire out of the window', () => {
    const fresh = createRateLimiter({ read: 1, write: 1, windowMs: 10_000 })
    expect(fresh('client', 'read', 0)).toEqual({ ok: true })
    expect(fresh('client', 'read', 10_000)).toEqual({ ok: true })
  })

  it('hashes keys without keeping the raw secret', () => {
    const hashed = hashKey('Bearer secret-token')
    expect(hashed).not.toContain('secret')
    expect(hashKey('Bearer secret-token')).toBe(hashed)
    expect(hashKey('Bearer other')).not.toBe(hashed)
  })
})
