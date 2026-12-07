import { describe, expect, it } from 'vitest'
import { emptyHub, upsertGoal, type HubState } from './hub.ts'
import { SYNC_POLL_MS, formatSyncTime, pollDelay, syncHaltMessage, syncOnce } from './sync-once.ts'

const at = '2026-12-07T14:09:00.000Z'

function hub(title: string, revision: number): HubState {
  let state = emptyHub(new Date('2026-12-07T00:00:00.000Z'))
  state = upsertGoal(state, { id: 'g', title }, 'app', new Date('2026-12-07T00:00:01.000Z'))
  return { ...state, revision }
}

describe('syncOnce', () => {
  it('stops after one conflicting push and leaves the decision to try again', async () => {
    const remote = hub('Cloud', 2)
    const local = hub('Local', 2)
    let pushes = 0
    let sentRevision = -1
    const result = await syncOnce({
      local,
      base: remote,
      heldFile: null,
      at,
      pull: async () => ({ ok: true, notModified: false, state: remote }),
      push: async (state, revision) => {
        pushes += 1
        sentRevision = revision
        expect(state.goals[0]?.title).toBe('Local')
        return { ok: false, status: 409, message: 'The hub changed.' }
      },
    })
    expect(pushes).toBe(1)
    expect(sentRevision).toBe(2)
    expect(result).toEqual({ ok: false, problem: { status: 409, at, reason: 'The hub changed.' } })
  })

  it('does not push again after a server error, a refusal, or a rate limit', async () => {
    for (const status of [500, 403, 429, null]) {
      let pulls = 0
      let pushes = 0
      const result = await syncOnce({
        local: hub('Local', 1),
        base: null,
        heldFile: null,
        at,
        pull: async () => {
          pulls += 1
          return { ok: false, status, message: status === null ? 'Couldn’t reach Path.' : 'Stopped.' }
        },
        push: async () => {
          pushes += 1
          return { ok: true, state: hub('Local', 2) }
        },
      })
      expect(pulls).toBe(1)
      expect(pushes).toBe(0)
      expect(result.ok).toBe(false)
      if (!result.ok) expect(result.problem.status).toBe(status)
    }
  })

  it('pushes a local change once when the hub has not changed', async () => {
    const remote = hub('Cloud', 4)
    const local = hub('Edited', 4)
    let pushes = 0
    const result = await syncOnce({
      local,
      base: remote,
      heldFile: null,
      at,
      pull: async () => ({ ok: true, notModified: true }),
      push: async (_state, revision) => {
        pushes += 1
        expect(revision).toBe(4)
        return { ok: true, state: { ...local, revision: 5 } }
      },
    })
    expect(pushes).toBe(1)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.state.revision).toBe(5)
  })

  it('does not push when a conditional read says nothing changed', async () => {
    const remote = hub('Cloud', 4)
    let pushes = 0
    const result = await syncOnce({
      local: remote,
      base: remote,
      heldFile: null,
      at,
      pull: async () => ({ ok: true, notModified: true }),
      push: async () => {
        pushes += 1
        return { ok: true, state: remote }
      },
    })
    expect(pushes).toBe(0)
    expect(result).toEqual({ ok: true, state: remote, pushed: false })
  })

  it('stops a linked-file push on the first failure', async () => {
    const remote = hub('Cloud', 3)
    const file = hub('From file', 3)
    let pushes = 0
    const result = await syncOnce({
      local: file,
      base: remote,
      heldFile: file,
      at,
      pull: async () => ({ ok: true, notModified: false, state: remote }),
      push: async () => {
        pushes += 1
        return { ok: false, status: 503, message: 'Path couldn’t save that.' }
      },
    })
    expect(pushes).toBe(1)
    expect(result.ok).toBe(false)
  })
})

describe('poll and halt copy', () => {
  it('polls only while visible, connected, and not halted', () => {
    expect(pollDelay({ visible: true, halted: false, hasToken: true })).toBe(SYNC_POLL_MS)
    expect(SYNC_POLL_MS).toBeGreaterThanOrEqual(60_000)
    expect(SYNC_POLL_MS).toBeLessThanOrEqual(120_000)
    expect(pollDelay({ visible: false, halted: false, hasToken: true })).toBeNull()
    expect(pollDelay({ visible: true, halted: true, hasToken: true })).toBeNull()
    expect(pollDelay({ visible: true, halted: false, hasToken: false })).toBeNull()
  })

  it('formats the notice a person can read later', () => {
    expect(formatSyncTime(at)).toBe('2026-12-07 14:09 UTC')
    expect(
      syncHaltMessage({ status: 409, at, reason: 'The hub changed.' }),
    ).toBe('Sync error — look at later\n409 2026-12-07T14:09:00.000Z\nThe hub changed.')
    expect(syncHaltMessage({ status: null, at, reason: 'Couldn’t reach Path.' })).toContain('network')
  })
})
