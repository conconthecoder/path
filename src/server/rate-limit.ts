export const HUB_READ_LIMIT = 15
export const HUB_WRITE_LIMIT = 5
export const HUB_RATE_WINDOW_MS = 60_000

export type RateDecision = { ok: true } | { ok: false; retryAfter: number }

export type RateLimiter = (key: string, kind: 'read' | 'write', now: number) => RateDecision

const KEY_CAP = 2_000

export function createRateLimiter(
  limits: { read: number; write: number; windowMs: number } = {
    read: HUB_READ_LIMIT,
    write: HUB_WRITE_LIMIT,
    windowMs: HUB_RATE_WINDOW_MS,
  },
): RateLimiter {
  const hits = new Map<string, number[]>()
  return (key, kind, now) => {
    const id = `${kind}:${key}`
    const start = now - limits.windowMs
    const recent = (hits.get(id) ?? []).filter((stamp) => stamp > start)
    const limit = kind === 'read' ? limits.read : limits.write
    if (recent.length >= limit) {
      const retryAfter = Math.max(1, Math.ceil((recent[0] + limits.windowMs - now) / 1000))
      hits.set(id, recent)
      return { ok: false, retryAfter }
    }
    recent.push(now)
    hits.set(id, recent)
    if (hits.size > KEY_CAP) {
      for (const [entry, stamps] of hits) {
        if (stamps.every((stamp) => stamp <= start)) hits.delete(entry)
      }
    }
    return { ok: true }
  }
}

export function hashKey(value: string): string {
  let hash = 5381
  for (let index = 0; index < value.length; index += 1) {
    hash = ((hash << 5) + hash) ^ value.charCodeAt(index)
  }
  return (hash >>> 0).toString(16)
}
