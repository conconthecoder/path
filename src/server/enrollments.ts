import { get, put } from '@vercel/blob'
import { strongEtag } from './blob-store.ts'
import type { TellerEnv } from './teller.ts'

const PATHNAME = 'path/finance/enrollments.json'

export type StoredEnrollment = {
  id: string
  accessToken: string
  institution: string
  environment: TellerEnv
  enrolledAt: string
}

export type EnrollmentStore = {
  list(): Promise<StoredEnrollment[]>
  save(item: StoredEnrollment): Promise<void>
  remove(id: string): Promise<void>
}

type FileBody = { enrollments: StoredEnrollment[] }

export function publicEnrollment(item: StoredEnrollment) {
  return {
    id: item.id,
    institution: item.institution,
    environment: item.environment,
    enrolledAt: item.enrolledAt,
  }
}

export function createEnrollmentStore(token: string): EnrollmentStore {
  return {
    async list() {
      const loaded = await readFile(token)
      return loaded.enrollments
    },
    async save(item) {
      await update(token, (current) => {
        const rest = current.filter((entry) => entry.id !== item.id)
        return [...rest, item]
      })
    },
    async remove(id) {
      await update(token, (current) => current.filter((entry) => entry.id !== id))
    },
  }
}

export function memoryEnrollments(initial: StoredEnrollment[] = []): EnrollmentStore & { all(): StoredEnrollment[] } {
  let enrollments = initial.map((item) => ({ ...item }))
  return {
    all: () => enrollments.map((item) => ({ ...item })),
    async list() {
      return enrollments.map((item) => ({ ...item }))
    },
    async save(item) {
      enrollments = [...enrollments.filter((entry) => entry.id !== item.id), { ...item }]
    },
    async remove(id) {
      enrollments = enrollments.filter((entry) => entry.id !== id)
    },
  }
}

async function readFile(token: string): Promise<{ enrollments: StoredEnrollment[]; etag: string | null }> {
  const file = await get(PATHNAME, { access: 'private', token, useCache: false })
  if (!file || file.statusCode !== 200 || !file.stream) return { enrollments: [], etag: null }
  const text = await new Response(file.stream).text()
  let parsed: unknown
  try {
    parsed = JSON.parse(text) as unknown
  } catch {
    throw new Error('Stored Teller enrollments are not valid JSON.')
  }
  return { enrollments: parseFile(parsed), etag: strongEtag(file.blob.etag) }
}

async function update(token: string, change: (current: StoredEnrollment[]) => StoredEnrollment[]): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const loaded = await readFile(token)
    const next = change(loaded.enrollments)
    try {
      await put(PATHNAME, JSON.stringify({ enrollments: next } satisfies FileBody), {
        access: 'private',
        token,
        addRandomSuffix: false,
        allowOverwrite: loaded.etag !== null,
        contentType: 'application/json',
        cacheControlMaxAge: 60,
        ...(loaded.etag ? { ifMatch: loaded.etag } : {}),
      })
      return
    } catch (error) {
      if (attempt === 3 || !isConflict(error)) throw error
    }
  }
}

function parseFile(value: unknown): StoredEnrollment[] {
  if (!value || typeof value !== 'object' || !Array.isArray((value as { enrollments?: unknown }).enrollments)) return []
  return (value as { enrollments: unknown[] }).enrollments.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const record = item as Record<string, unknown>
    if (typeof record.id !== 'string' || typeof record.accessToken !== 'string') return []
    if (record.environment !== 'sandbox' && record.environment !== 'development' && record.environment !== 'production') {
      return []
    }
    return [
      {
        id: record.id,
        accessToken: record.accessToken,
        institution: typeof record.institution === 'string' ? record.institution : '',
        environment: record.environment,
        enrolledAt: typeof record.enrolledAt === 'string' ? record.enrolledAt : new Date(0).toISOString(),
      },
    ]
  })
}

function isConflict(error: unknown): boolean {
  return error instanceof Error && /already exists|precondition|overwrite|condition/i.test(error.message)
}
