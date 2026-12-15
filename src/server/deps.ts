import { createBlobStore } from './blob-store.ts'
import type { HandlerDeps } from './handle.ts'
import { createRateLimiter } from './rate-limit.ts'

const rateLimit = createRateLimiter()

function readEnv(name: string): string | undefined {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
  return proc?.env?.[name]
}

export function hubDeps(): HandlerDeps {
  const blobToken = readEnv('BLOB_READ_WRITE_TOKEN') ?? ''
  if (!blobToken) {
    return {
      store: {
        async read() {
          throw new Error('BLOB_READ_WRITE_TOKEN is not configured.')
        },
        async write() {
          throw new Error('BLOB_READ_WRITE_TOKEN is not configured.')
        },
      },
      token: readEnv('PATH_API_TOKEN'),
      rateLimit,
    }
  }
  return { store: createBlobStore(blobToken), token: readEnv('PATH_API_TOKEN'), rateLimit }
}
