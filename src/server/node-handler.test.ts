import { describe, expect, it } from 'vitest'
import { PreconditionError, emptyHub, type BlobStore, type HubState } from '../hub.ts'
import { nodeHandler, type NodeRequest, type NodeResponse } from './node-handler.ts'

function memoryStore(): BlobStore {
  let state: HubState = emptyHub()
  let etag: string | null = null
  let version = 0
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

function capture(): { res: NodeResponse; statusCode: () => number; payload: () => string } {
  let statusCode = 0
  let payload = ''
  const res: NodeResponse = {
    status(code) {
      statusCode = code
      return res
    },
    setHeader() {},
    end(body) {
      payload = body ?? ''
    },
  }
  return { res, statusCode: () => statusCode, payload: () => payload }
}

describe('nodeHandler', () => {
  it('reads a streamed JSON body and the fallback path', async () => {
    const store = memoryStore()
    const handler = nodeHandler('/api/goals', () => ({ store, token: 'secret' }))
    const captured = capture()
    const req: NodeRequest = {
      method: 'POST',
      url: '/',
      headers: { authorization: 'Bearer secret' },
      async *[Symbol.asyncIterator]() {
        yield new TextEncoder().encode('{"title":"Clinic","source":"mark"}')
      },
    }
    await handler(req, captured.res)
    expect(captured.statusCode()).toBe(200)
    expect(JSON.parse(captured.payload())).toMatchObject({ goal: { title: 'Clinic', source: 'mark' } })
  })

  it('reads a nested route rewritten onto the single hub function', async () => {
    const handler = nodeHandler('/api/state', () => ({ store: memoryStore(), token: 'secret' }))
    const captured = capture()
    await handler(
      {
        method: 'GET',
        url: '/api/hub?__path=finance/config',
        headers: { authorization: 'Bearer secret' },
      },
      captured.res,
    )
    expect(captured.statusCode()).toBe(200)
    expect(JSON.parse(captured.payload())).toEqual({ configured: false, environment: null, applicationId: null })
  })

  it('reads the route from a Vercel catch-all query', async () => {
    const handler = nodeHandler('/api/state', () => ({ store: memoryStore(), token: 'secret' }))
    const captured = capture()
    await handler(
      {
        method: 'GET',
        url: '/api',
        headers: { authorization: 'Bearer secret' },
        query: { path: ['todos'] },
      },
      captured.res,
    )
    expect(captured.statusCode()).toBe(200)
    expect(JSON.parse(captured.payload())).toMatchObject({ todos: [] })
  })

  it('rejects a body that is not JSON', async () => {
    const handler = nodeHandler('/api/goals', () => ({ store: memoryStore(), token: 'secret' }))
    const captured = capture()
    await handler(
      {
        method: 'POST',
        url: '/api/goals',
        headers: { authorization: 'Bearer secret' },
        body: '{',
      },
      captured.res,
    )
    expect(captured.statusCode()).toBe(400)
    expect(JSON.parse(captured.payload())).toEqual({ error: 'Body must be JSON.' })
  })
})
