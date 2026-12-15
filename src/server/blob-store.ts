import { BlobPreconditionFailedError, del, get, list, put } from '@vercel/blob'
import { HubError, PreconditionError, emptyHub, parseHubState, type BlobStore, type HubState } from '../hub.ts'
import type { SnapshotArchive, SnapshotMeta } from '../snapshots.ts'

export const HUB_PATHNAME = 'path/hub.json'
const SNAPSHOT_PREFIX = 'path/snapshots/'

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
    snapshots: createSnapshotArchive(token),
  }
}

function createSnapshotArchive(token: string): SnapshotArchive {
  return {
    async has(day) {
      return (await readSnapshot(token, day)) !== null
    },
    async list() {
      const metas: SnapshotMeta[] = []
      let cursor: string | undefined
      do {
        const page = await list({ prefix: SNAPSHOT_PREFIX, token, limit: 1000, cursor })
        const reads = page.blobs
          .filter((blob) => /\/\d{4}-\d{2}-\d{2}\.json$/.test(blob.pathname))
          .map(async (blob) => {
            const day = blob.pathname.slice(blob.pathname.lastIndexOf('/') + 1, -'.json'.length)
            const loaded = await readSnapshot(token, day)
            if (!loaded) return
            metas.push({
              day,
              revision: loaded.state.revision,
              updatedAt: loaded.state.updatedAt,
              takenAt: loaded.takenAt,
            })
          })
        await Promise.all(reads)
        if (!page.hasMore || !page.cursor) break
        cursor = page.cursor
      } while (cursor)
      return metas.sort((left, right) => (left.day < right.day ? 1 : left.day > right.day ? -1 : 0))
    },
    async read(day) {
      const loaded = await readSnapshot(token, day)
      return loaded?.state ?? null
    },
    async put(day, state, takenAt) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Snapshot day must be YYYY-MM-DD.')
      await put(`${SNAPSHOT_PREFIX}${day}.json`, JSON.stringify({ day, takenAt, state }), {
        access: 'private',
        token,
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: 'application/json',
        cacheControlMaxAge: 60,
      })
    },
    async drop(days) {
      const paths = days
        .filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day))
        .map((day) => `${SNAPSHOT_PREFIX}${day}.json`)
      if (paths.length === 0) return
      await del(paths, { token })
    },
  }
}

async function readSnapshot(token: string, day: string): Promise<{ state: HubState; takenAt: string } | null> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null
  const file = await get(`${SNAPSHOT_PREFIX}${day}.json`, { access: 'private', token, useCache: false })
  if (!file || file.statusCode !== 200 || !file.stream) return null
  const text = await new Response(file.stream).text()
  let parsed: unknown
  try {
    parsed = JSON.parse(text) as unknown
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object') return null
  const record = parsed as Record<string, unknown>
  try {
    return {
      state: parseHubState(record.state),
      takenAt: typeof record.takenAt === 'string' ? record.takenAt : new Date(0).toISOString(),
    }
  } catch {
    return null
  }
}

function isConflict(error: unknown): boolean {
  if (error instanceof BlobPreconditionFailedError) return true
  return error instanceof Error && /already exists|precondition|overwrite/i.test(error.message)
}
