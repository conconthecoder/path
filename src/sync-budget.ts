export const CLIENT_REQUEST_LIMIT = 8
export const CLIENT_REQUEST_WINDOW_MS = 60_000

export type BudgetDecision = { ok: true } | { ok: false; retryAfter: number }

export function createRequestBudget(limit = CLIENT_REQUEST_LIMIT, windowMs = CLIENT_REQUEST_WINDOW_MS) {
  let stamps: number[] = []
  return {
    restore(next: readonly number[]) {
      stamps = [...next]
    },
    snapshot(): number[] {
      return [...stamps]
    },
    take(now: number): BudgetDecision {
      const start = now - windowMs
      stamps = stamps.filter((stamp) => stamp > start)
      if (stamps.length >= limit) {
        const retryAfter = Math.max(1, Math.ceil((stamps[0] + windowMs - now) / 1000))
        return { ok: false, retryAfter }
      }
      stamps.push(now)
      return { ok: true }
    },
  }
}
