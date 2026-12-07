import { BlobPreconditionFailedError, del, put } from '@vercel/blob'
import { describe, expect, it } from 'vitest'
import { PreconditionError, emptyHub, upsertGoal } from '../hub.ts'
import { createBlobStore, HUB_PATHNAME } from './blob-store.ts'
import { handleApi, type ApiRequest } from './handle.ts'

const token = process.env.BLOB_READ_WRITE_TOKEN ?? ''

function call(partial: Partial<ApiRequest> & Pick<ApiRequest, 'method' | 'path'>): ApiRequest {
  return {
    method: partial.method,
    path: partial.path,
    search: partial.search ?? new URLSearchParams(),
    headers: partial.headers ?? new Headers({ authorization: 'Bearer secret' }),
    body: partial.body ?? null,
  }
}

describe.skipIf(!token)('real Vercel Blob', () => {
  it('reads, conditionally puts, and turns a stale conditional put into 409', async () => {
    const pathname = `path-it-82db/${crypto.randomUUID()}.json`
    expect(pathname).not.toBe(HUB_PATHNAME)
    const store = createBlobStore(token, pathname)
    const deps = { store, token: 'secret' }
    try {
      const created = upsertGoal(
        emptyHub(new Date('2026-12-07T00:00:00.000Z')),
        { id: 'g', title: 'One' },
        'app',
        new Date('2026-12-07T00:00:01.000Z'),
      )
      const first = await handleApi(
        call({
          method: 'PUT',
          path: '/api/state',
          headers: new Headers({ authorization: 'Bearer secret', 'if-match': '"0"' }),
          body: created,
        }),
        deps,
      )
      expect(first.status).toBe(200)

      const loaded = await store.read()
      expect(loaded.state.revision).toBe(1)
      expect(loaded.etag).toBeTruthy()
      const current = loaded.etag ?? ''
      const weak = current.startsWith('W/') ? current : `W/${current}`
      await expect(
        put(pathname, JSON.stringify({ probe: true }), {
          access: 'private',
          token,
          addRandomSuffix: false,
          allowOverwrite: true,
          contentType: 'application/json',
          ifMatch: weak,
        }),
      ).rejects.toBeInstanceOf(BlobPreconditionFailedError)

      const next = upsertGoal(loaded.state, { id: 'g2', title: 'Two' }, 'app', new Date('2026-12-07T00:00:02.000Z'))
      const written = await store.write(next, weak)
      expect(written.etag).toBeTruthy()
      expect(written.etag?.startsWith('W/')).toBe(false)
      await expect(store.write(next, weak)).rejects.toBeInstanceOf(PreconditionError)

      const stale = await handleApi(
        call({
          method: 'PUT',
          path: '/api/state',
          headers: new Headers({ authorization: 'Bearer secret', 'if-match': '"1"' }),
          body: emptyHub(),
        }),
        deps,
      )
      expect(stale.status).toBe(409)

      const fresh = await handleApi(call({ method: 'GET', path: '/api/state' }), deps)
      expect(fresh.status).toBe(200)
      const body = fresh.body as { revision: number; goals: { id: string }[] }
      expect(body.revision).toBeGreaterThan(1)
      expect(body.goals.map((goal) => goal.id).sort()).toEqual(['g', 'g2'])

      const cached = await handleApi(
        call({
          method: 'GET',
          path: '/api/state',
          headers: new Headers({
            authorization: 'Bearer secret',
            'if-none-match': `"${body.revision}"`,
          }),
        }),
        deps,
      )
      expect(cached.status).toBe(304)
      expect(cached.body).toBeNull()
    } finally {
      await del(pathname, { token }).catch(() => undefined)
    }
  }, 30_000)
})
