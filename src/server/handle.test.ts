import { describe, expect, it } from 'vitest'
import { emptyHub, upsertGoal, type BlobStore, type HubState } from '../hub.ts'
import type { SnapshotArchive } from '../snapshots.ts'
import { memoryEnrollments } from './enrollments.ts'
import type { TellerClient } from './teller.ts'
import { PreconditionError } from '../hub.ts'
import { handleApi, type ApiRequest } from './handle.ts'
import { createRateLimiter } from './rate-limit.ts'

function memoryStore(initial?: HubState): BlobStore {
  let state = initial ?? emptyHub()
  let etag: string | null = initial ? 'e1' : null
  let version = initial ? 1 : 0
  return {
    async read() {
      return { state: structuredClone(state), etag }
    },
    async write(next, ifMatch) {
      if (ifMatch !== etag) throw new PreconditionError()
      version += 1
      etag = `e${version}`
      state = structuredClone(next)
      return { etag }
    },
  }
}

function request(partial: Partial<ApiRequest> & Pick<ApiRequest, 'method' | 'path'>): ApiRequest {
  const headers = partial.headers ?? new Headers({ authorization: 'Bearer secret' })
  return {
    method: partial.method,
    path: partial.path,
    search: partial.search ?? new URLSearchParams(),
    headers,
    body: partial.body ?? null,
  }
}

describe('handleApi', () => {
  it('refuses a missing or wrong token', async () => {
    const store = memoryStore()
    const missing = await handleApi(request({ method: 'GET', path: '/api/state', headers: new Headers() }), {
      store,
      token: 'secret',
    })
    expect(missing.status).toBe(401)
    const wrong = await handleApi(
      request({ method: 'GET', path: '/api/state', headers: new Headers({ authorization: 'Bearer no' }) }),
      { store, token: 'secret' },
    )
    expect(wrong.status).toBe(401)
    const unconfigured = await handleApi(request({ method: 'GET', path: '/api/state' }), { store, token: undefined })
    expect(unconfigured.status).toBe(500)
  })

  it('reads state, upserts a goal, and conflicts on a stale revision', async () => {
    const store = memoryStore()
    const created = await handleApi(
      request({
        method: 'POST',
        path: '/api/goals',
        body: { title: 'Clinic', why: 'call', source: 'mark' },
      }),
      { store, token: 'secret' },
    )
    expect(created.status).toBe(200)
    expect(created.etag).toBe('"1"')
    const body = created.body as { revision: number; goal: { id: string; source: string; title: string } }
    expect(body.goal).toMatchObject({ title: 'Clinic', source: 'mark' })

    const listed = await handleApi(request({ method: 'GET', path: '/api/state' }), { store, token: 'secret' })
    expect(listed.status).toBe(200)
    expect((listed.body as HubState).goals).toHaveLength(1)

    const stale = await handleApi(
      request({
        method: 'PUT',
        path: '/api/state',
        headers: new Headers({ authorization: 'Bearer secret', 'if-match': '"0"' }),
        body: emptyHub(),
      }),
      { store, token: 'secret' },
    )
    expect(stale.status).toBe(409)
    expect((stale.body as { revision: number }).revision).toBe(1)

    const open = await handleApi(request({ method: 'PUT', path: '/api/state', body: emptyHub() }), {
      store,
      token: 'secret',
    })
    expect(open.status).toBe(428)
  })

  it('sets a step status and lists activity', async () => {
    let state = upsertGoal(emptyHub(), { id: 'g', title: 'Thesis' }, 'app', new Date('2026-12-01T00:00:00.000Z'))
    const store = memoryStore(state)
    const step = await handleApi(
      request({
        method: 'POST',
        path: '/api/steps',
        body: { goalId: 'g', id: 's', title: 'Outline', source: 'agent:t3' },
      }),
      { store, token: 'secret' },
    )
    expect(step.status).toBe(200)

    const status = await handleApi(
      request({
        method: 'POST',
        path: '/api/steps/status',
        body: { goalId: 'g', stepId: 's', status: 'in-progress', source: 'agent:grokbot' },
      }),
      { store, token: 'secret' },
    )
    expect(status.status).toBe(200)
    const updated = status.body as { step: { status: string; updatedBy: string } }
    expect(updated.step).toMatchObject({ status: 'in-progress', updatedBy: 'agent:grokbot' })

    const activity = await handleApi(request({ method: 'GET', path: '/api/activity', search: new URLSearchParams('limit=1') }), {
      store,
      token: 'secret',
    })
    expect(activity.status).toBe(200)
    expect((activity.body as { activity: { action: string }[] }).activity).toEqual([
      expect.objectContaining({ action: 'set-status', actor: 'agent:grokbot' }),
    ])
  })

  it('rejects an empty goal, a missing step, and a bad status', async () => {
    const store = memoryStore()
    const empty = await handleApi(request({ method: 'POST', path: '/api/goals', body: { title: '   ' } }), {
      store,
      token: 'secret',
    })
    expect(empty.status).toBe(400)

    let state = upsertGoal(emptyHub(), { id: 'g', title: 'Run' }, 'app', new Date('2026-12-01T00:00:00.000Z'))
    const seeded = memoryStore(state)
    const bad = await handleApi(
      request({
        method: 'POST',
        path: '/api/steps/status',
        body: { goalId: 'g', stepId: 'missing', status: 'done' },
      }),
      { store: seeded, token: 'secret' },
    )
    expect(bad.status).toBe(404)

    const worse = await handleApi(
      request({
        method: 'POST',
        path: '/api/steps/status',
        body: { goalId: 'g', stepId: 's', status: 'later' },
      }),
      { store: seeded, token: 'secret' },
    )
    expect(worse.status).toBe(400)
  })

  it('returns 304 when the revision is unchanged and does not write', async () => {
    let reads = 0
    let writes = 0
    const state = upsertGoal(emptyHub(), { id: 'g', title: 'Clinic' }, 'app', new Date('2026-12-01T00:00:00.000Z'))
    const store: BlobStore = {
      async read() {
        reads += 1
        return { state, etag: 'e1' }
      },
      async write() {
        writes += 1
        return { etag: 'e2' }
      },
    }
    const same = await handleApi(
      request({
        method: 'GET',
        path: '/api/state',
        headers: new Headers({ authorization: 'Bearer secret', 'if-none-match': '"1"' }),
      }),
      { store, token: 'secret' },
    )
    expect(same.status).toBe(304)
    expect(same.body).toBeNull()
    expect(same.etag).toBe('"1"')
    expect(reads).toBe(1)
    expect(writes).toBe(0)

    const changed = await handleApi(
      request({
        method: 'GET',
        path: '/api/state',
        headers: new Headers({ authorization: 'Bearer secret', 'if-none-match': '"0"' }),
      }),
      { store, token: 'secret' },
    )
    expect(changed.status).toBe(200)
    expect(writes).toBe(0)
  })

  it('rate limits to-dos, payouts, finance, and snapshots before Blob', async () => {
    let reads = 0
    const store = memoryStore()
    store.snapshots = memorySnapshots()
    const counting = {
      ...store,
      async read() {
        reads += 1
        return store.read()
      },
    }
    const readsLimited = createRateLimiter({ read: 1, write: 5, windowMs: 60_000 })
    const readDeps = { store: counting, token: 'secret', rateLimit: readsLimited, now: () => 0 }
    expect((await handleApi(request({ method: 'GET', path: '/api/todos' }), readDeps)).status).toBe(200)
    const blockedRead = await handleApi(request({ method: 'GET', path: '/api/finance/config' }), readDeps)
    expect(blockedRead.status).toBe(429)
    expect(blockedRead.headers['retry-after']).toBe('60')
    expect(reads).toBe(1)

    const writesLimited = createRateLimiter({ read: 15, write: 1, windowMs: 60_000 })
    const writeStore = memoryStore()
    writeStore.snapshots = memorySnapshots()
    const writeDeps = { store: writeStore, token: 'secret', rateLimit: writesLimited, now: () => 1_000 }
    expect(
      (
        await handleApi(
          request({
            method: 'POST',
            path: '/api/payouts',
            body: { title: 'Nike', amountCents: 100, date: '2026-12-20' },
          }),
          writeDeps,
        )
      ).status,
    ).toBe(200)
    const blockedWrite = await handleApi(
      request({ method: 'POST', path: '/api/todos', body: { title: 'Later' } }),
      writeDeps,
    )
    expect(blockedWrite.status).toBe(429)
    const blockedSnapshot = await handleApi(request({ method: 'GET', path: '/api/snapshots' }), writeDeps)
    expect(blockedSnapshot.status).toBe(200)
  })

  it('returns 429 before touching the store', async () => {
    let reads = 0
    const store: BlobStore = {
      async read() {
        reads += 1
        return { state: emptyHub(), etag: null }
      },
      async write() {
        throw new Error('write should not run')
      },
    }
    const limit = createRateLimiter({ read: 1, write: 1, windowMs: 60_000 })
    const deps = { store, token: 'secret', rateLimit: limit, now: () => 0 }
    const first = await handleApi(request({ method: 'GET', path: '/api/state' }), deps)
    const second = await handleApi(request({ method: 'PUT', path: '/api/state', body: emptyHub() }), deps)
    const blocked = await handleApi(request({ method: 'GET', path: '/api/state' }), deps)
    expect(first.status).toBe(200)
    expect(second.status).toBe(428)
    expect(blocked.status).toBe(429)
    expect(blocked.headers['retry-after']).toBe('60')
    expect(reads).toBe(1)
  })

  it('answers a preflight without a token', async () => {
    const response = await handleApi(
      request({ method: 'OPTIONS', path: '/api/state', headers: new Headers() }),
      { store: memoryStore(), token: 'secret' },
    )
    expect(response.status).toBe(204)
    expect(response.headers['access-control-allow-origin']).toBe('*')
  })

  it('creates a to-do for an agent and restores a snapshot', async () => {
    const snapshots = memorySnapshots()
    const store = memoryStore()
    store.snapshots = snapshots
    const created = await handleApi(
      request({ method: 'POST', path: '/api/todos', body: { title: 'Email Dana', source: 'agent:t3' } }),
      { store, token: 'secret' },
    )
    expect(created.status).toBe(200)
    const todo = (created.body as { todo: { id: string; source: string } }).todo
    expect(todo.source).toBe('agent:t3')
    expect(snapshots.days()).toContain(new Date().toISOString().slice(0, 10))

    const payout = await handleApi(
      request({
        method: 'POST',
        path: '/api/payouts',
        body: { title: 'Nike', amount: '1500.00', date: '2026-12-20', kind: 'brand', source: 'agent:t3' },
      }),
      { store, token: 'secret' },
    )
    expect(payout.status).toBe(200)
    expect((payout.body as { payout: { amountCents: number } }).payout.amountCents).toBe(150_000)

    const listed = await handleApi(request({ method: 'GET', path: '/api/snapshots' }), { store, token: 'secret' })
    expect(listed.status).toBe(200)
    const day = (listed.body as { snapshots: { day: string }[] }).snapshots[0]?.day
    expect(day).toBeTruthy()

    const changed = await handleApi(
      request({ method: 'POST', path: '/api/todos', body: { title: 'Later' } }),
      { store, token: 'secret' },
    )
    expect(changed.status).toBe(200)
    const revision = (changed.body as { revision: number }).revision
    const restored = await handleApi(
      request({
        method: 'POST',
        path: '/api/snapshots/restore',
        headers: new Headers({ authorization: 'Bearer secret', 'if-match': `"${revision}"` }),
        body: { day, source: 'app' },
      }),
      { store, token: 'secret' },
    )
    expect(restored.status).toBe(200)
    const body = restored.body as HubState
    expect(body.todos.map((item) => item.title)).toEqual(['Email Dana'])
    expect(body.activity.at(-1)?.action).toBe('restore')
  })

  it('refuses finance without a token and reports Teller as not configured', async () => {
    const store = memoryStore()
    const denied = await handleApi(request({ method: 'GET', path: '/api/finance/balances', headers: new Headers() }), {
      store,
      token: 'secret',
    })
    expect(denied.status).toBe(401)
    const open = await handleApi(request({ method: 'GET', path: '/api/finance/config' }), { store, token: 'secret' })
    expect(open.status).toBe(200)
    expect(open.body).toMatchObject({ configured: false, applicationId: null })
  })

  it('serves balances from a fake Teller client without returning the access token', async () => {
    const enrollments = memoryEnrollments([
      {
        id: 'enr_test',
        accessToken: 'test_token_secret',
        institution: 'Sandbox Bank',
        environment: 'sandbox',
        enrolledAt: '2026-12-07T00:00:00.000Z',
      },
    ])
    const tellerClient: TellerClient = {
      async listAccounts() {
        return [
          {
            id: 'acc_1',
            name: 'Checking',
            type: 'depository',
            subtype: 'checking',
            institution: 'Sandbox Bank',
            lastFour: '4242',
            enrollmentId: 'enr_test',
          },
        ]
      },
      async balances() {
        return { ledger: '120.00', available: '100.50' }
      },
      async transactions() {
        return [
          { amount: '-15.99', date: '2026-10-15', description: 'NETFLIX.COM', status: 'posted', type: 'card_payment' },
          { amount: '-15.99', date: '2026-11-15', description: 'NETFLIX.COM', status: 'posted', type: 'card_payment' },
        ]
      },
    }
    const store = memoryStore()
    const deps = {
      store,
      token: 'secret',
      teller: { applicationId: 'app_test', environment: 'sandbox' as const },
      enrollments,
      tellerClient,
    }
    const balances = await handleApi(request({ method: 'GET', path: '/api/finance/balances' }), deps)
    expect(balances.status).toBe(200)
    expect(JSON.stringify(balances.body)).not.toContain('test_token_secret')
    expect(balances.body).toMatchObject({ configured: true, enrolled: true, totalCents: 10050 })
    const projection = await handleApi(
      request({ method: 'GET', path: '/api/finance/projection', search: new URLSearchParams('days=30') }),
      deps,
    )
    expect(projection.status).toBe(200)
    expect(JSON.stringify(projection.body)).not.toContain('test_token_secret')
    const recurring = (projection.body as { recurring: { merchant: string; kind: string }[] }).recurring
    expect(recurring.some((item) => item.merchant === 'netflix com' && item.kind === 'bill')).toBe(true)
  })
})

function memorySnapshots(): SnapshotArchive & { days: () => string[] } {
  const files = new Map<string, { state: HubState; takenAt: string }>()
  return {
    days: () => [...files.keys()],
    async has(day) {
      return files.has(day)
    },
    async list() {
      return [...files.entries()].map(([day, file]) => ({
        day,
        revision: file.state.revision,
        updatedAt: file.state.updatedAt,
        takenAt: file.takenAt,
      }))
    },
    async read(day) {
      return files.get(day)?.state ?? null
    },
    async put(day, state, takenAt) {
      files.set(day, { state: structuredClone(state), takenAt })
    },
    async drop(days) {
      for (const day of days) files.delete(day)
    },
  }
}
