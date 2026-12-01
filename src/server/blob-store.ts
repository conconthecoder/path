import { BlobPreconditionFailedError, get, put } from '@vercel/blob'
import { HubError, PreconditionError, emptyHub, parseHubState, type BlobStore, type HubState } from '../hub.ts'

const PATHNAME = 'path/hub.json'

export function createBlobStore(token: string): BlobStore {
  return {
    async read() {
      if (!token) throw new Error('BLOB_READ_WRITE_TOKEN is not configured.')
      const file = await get(PATHNAME, { access: 'private', token, useCache: false })
      if (!file || file.statusCode !== 200 || !file.stream) return { state: emptyHub(), etag: null }
      const text = await new Response(file.stream).text()
      let parsed: unknown
      try {
        parsed = JSON.parse(text) as unknown
      } catch {
        throw new Error('Stored Path hub is not valid JSON.')
      }
      try {
        return { state: parseHubState(parsed), etag: file.blob.etag }
      } catch (error) {
        if (error instanceof HubError) throw new Error(error.message)
        throw error
      }
    },
    async write(state: HubState, etag: string | null) {
      if (!token) throw new Error('BLOB_READ_WRITE_TOKEN is not configured.')
      try {
        const blob = await put(PATHNAME, JSON.stringify(state), {
          access: 'private',
          token,
          addRandomSuffix: false,
          allowOverwrite: etag !== null,
          contentType: 'application/json',
          cacheControlMaxAge: 60,
          ...(etag ? { ifMatch: etag } : {}),
        })
        return { etag: blob.etag }
      } catch (error) {
        if (isConflict(error)) throw new PreconditionError()
        throw error
      }
    },
  }
}

function isConflict(error: unknown): boolean {
  if (error instanceof BlobPreconditionFailedError) return true
  return error instanceof Error && /already exists|precondition|overwrite/i.test(error.message)
}
