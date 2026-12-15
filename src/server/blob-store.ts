import { BlobPreconditionFailedError, get, put } from '@vercel/blob'
import { HubError, PreconditionError, emptyHub, parseHubState, type BlobStore, type HubState } from '../hub.ts'

export const HUB_PATHNAME = 'path/hub.json'

/**
 * `get()` can return a weak validator (`W/"…"`). `put({ ifMatch })` compares the strong etag
 * and rejects the weak form, so a conditional overwrite must strip the prefix.
 */
export function strongEtag(etag: string | null): string | null {
  if (!etag) return null
  const strong = etag.startsWith('W/') ? etag.slice(2) : etag
  return strong || null
}

export function createBlobStore(token: string, pathname = HUB_PATHNAME): BlobStore {
  return {
    async read() {
      if (!token) throw new Error('BLOB_READ_WRITE_TOKEN is not configured.')
      const file = await get(pathname, { access: 'private', token, useCache: false })
      if (!file || file.statusCode !== 200 || !file.stream) return { state: emptyHub(), etag: null }
      const text = await new Response(file.stream).text()
      let parsed: unknown
      try {
        parsed = JSON.parse(text) as unknown
      } catch {
        throw new Error('Stored Path hub is not valid JSON.')
      }
      try {
        return { state: parseHubState(parsed), etag: strongEtag(file.blob.etag) }
      } catch (error) {
        if (error instanceof HubError) throw new Error(error.message)
        throw error
      }
    },
    async write(state: HubState, etag: string | null) {
      if (!token) throw new Error('BLOB_READ_WRITE_TOKEN is not configured.')
      const match = strongEtag(etag)
      try {
        const blob = await put(pathname, JSON.stringify(state), {
          access: 'private',
          token,
          addRandomSuffix: false,
          allowOverwrite: match !== null,
          contentType: 'application/json',
          cacheControlMaxAge: 60,
          ...(match ? { ifMatch: match } : {}),
        })
        return { etag: strongEtag(blob.etag) ?? blob.etag }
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
