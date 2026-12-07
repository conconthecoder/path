import { parseHubState, type HubState } from './hub.ts'
import type { SyncSettings } from './settings.ts'
import { createRequestBudget } from './sync-budget.ts'

export type PullResult =
  | { ok: true; notModified: true }
  | { ok: true; notModified: false; state: HubState }
  | { ok: false; status: number | null; message: string }

export type PushResult = { ok: true; state: HubState } | { ok: false; status: number | null; message: string }

const budget = createRequestBudget()

export function hubUrl(apiUrl: string, path: string): string {
  const trimmed = apiUrl.trim().replace(/\/$/, '').replace(/\/api$/, '')
  if (!trimmed) return path
  return `${trimmed}${path}`
}

export async function pullHub(settings: SyncSettings, revision: number | null): Promise<PullResult> {
  const slot = budget.take(Date.now())
  if (!slot.ok) return { ok: false, status: 429, message: 'Too many sync requests.' }
  try {
    const response = await fetch(hubUrl(settings.apiUrl, '/api/state'), {
      method: 'GET',
      credentials: 'omit',
      headers: {
        ...authHeaders(settings),
        ...(revision !== null ? { 'if-none-match': `"${revision}"` } : {}),
      },
      signal: AbortSignal.timeout(20_000),
    })
    if (response.status === 304) return { ok: true, notModified: true }
    const body = await readBody(response)
    if (response.status === 401) return { ok: false, status: 401, message: 'That token was refused.' }
    if (response.status === 429) return { ok: false, status: 429, message: limited(body, response) }
    if (!response.ok) return { ok: false, status: response.status, message: messageOf(body, 'Couldn’t read Path.') }
    return { ok: true, notModified: false, state: parseHubState(body) }
  } catch {
    return { ok: false, status: null, message: 'Couldn’t reach Path.' }
  }
}

export async function pushHub(settings: SyncSettings, state: HubState, revision: number): Promise<PushResult> {
  const slot = budget.take(Date.now())
  if (!slot.ok) return { ok: false, status: 429, message: 'Too many sync requests.' }
  try {
    const response = await fetch(hubUrl(settings.apiUrl, '/api/state'), {
      method: 'PUT',
      credentials: 'omit',
      headers: { ...authHeaders(settings), 'content-type': 'application/json', 'if-match': `"${revision}"` },
      body: JSON.stringify(state),
      signal: AbortSignal.timeout(20_000),
    })
    const body = await readBody(response)
    if (!response.ok) return { ok: false, status: response.status, message: failureMessage(response, body) }
    return { ok: true, state: parseHubState(body) }
  } catch {
    return { ok: false, status: null, message: 'Couldn’t reach Path.' }
  }
}

function authHeaders(settings: SyncSettings): HeadersInit {
  return { authorization: `Bearer ${settings.token}` }
}

async function readBody(response: Response): Promise<unknown> {
  const text = await response.text()
  if (!text) return null
  try {
    return JSON.parse(text) as unknown
  } catch {
    throw new Error('Path didn’t answer with JSON.')
  }
}

function failureMessage(response: Response, body: unknown): string {
  if (response.status === 401) return 'That token was refused.'
  if (response.status === 409) return messageOf(body, 'The hub changed.')
  if (response.status === 429) return limited(body, response)
  return messageOf(body, 'Couldn’t save to Path.')
}

function limited(body: unknown, response: Response): string {
  const message = messageOf(body, 'Too many requests.')
  const retry = response.headers.get('retry-after')
  return retry ? `${message} Retry after ${retry}s.` : message
}

function messageOf(body: unknown, fallback: string): string {
  if (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string') return body.error
  return fallback
}
