import { describe, expect, it } from 'vitest'
import { emptyHub, upsertGoal, upsertStep, type BlobStore, type HubState } from '../hub.ts'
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

  it('accepts a sub-step and blocksChildren', async () => {
    let state = upsertGoal(emptyHub(), { id: 'g', title: 'Thesis' }, 'app', new Date('2026-12-01T00:00:00.000Z'))
    state = upsertStep(state, { goalId: 'g', id: 'p', title: 'Draft' }, 'app', new Date('2026-12-01T00:00:00.000Z'))
    const store = memoryStore(state)
    const created = await handleApi(
      request({
        method: 'POST',
        path: '/api/steps',
        body: { goalId: 'g', id: 'c', title: 'Opening', parentId: 'p', blocksChildren: true, dependsOn: [] },
      }),
      { store, token: 'secret' },
    )
    expect(created.status).toBe(200)
    expect(created.body).toMatchObject({ step: { parentId: 'p', blocksChildren: true } })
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
})
