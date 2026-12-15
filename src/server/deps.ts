import { createBlobStore } from './blob-store.ts'
import { createEnrollmentStore } from './enrollments.ts'
import type { HandlerDeps } from './handle.ts'
import { createRateLimiter } from './rate-limit.ts'
import { createTellerClient, readTellerConfig } from './teller.ts'

const rateLimit = createRateLimiter()

function readEnv(name: string): string | undefined {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
  return proc?.env?.[name]
}

function envRecord(): Record<string, string | undefined> {
  return (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {}
}

export function hubDeps(): HandlerDeps {
  const blobToken = readEnv('BLOB_READ_WRITE_TOKEN') ?? ''
  const teller = readTellerConfig(envRecord())
  const tellerClient = teller ? createTellerClient(teller) : undefined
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
      teller,
      tellerClient,
    }
  }
  return {
    store: createBlobStore(blobToken),
    token: readEnv('PATH_API_TOKEN'),
    rateLimit,
    teller,
    tellerClient,
    enrollments: createEnrollmentStore(blobToken),
  }
}
