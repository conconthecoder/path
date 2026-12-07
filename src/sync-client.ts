import { parseHubState, type HubState } from './hub.ts'
import type { SyncSettings } from './settings.ts'

export type PullResult = { ok: true; state: HubState } | { ok: false; offline: boolean; message: string }

export type PushResult =
  | { ok: true; state: HubState }
  | { ok: false; conflict: true; state: HubState }
  | { ok: false; conflict: false; message: string }

export function hubUrl(apiUrl: string, path: string): string {
  const trimmed = apiUrl.trim().replace(/\/$/, '').replace(/\/api$/, '')
  if (!trimmed) return path
  return `${trimmed}${path}`
}

export async function pullHub(settings: SyncSettings): Promise<PullResult> {
  try {
    const response = await fetch(hubUrl(settings.apiUrl, '/api/state'), {
      method: 'GET',
      credentials: 'omit',
      headers: authHeaders(settings),
      signal: AbortSignal.timeout(20_000),
    })
    const body = await readBody(response)
    if (response.status === 401) return { ok: false, offline: false, message: 'That token was refused.' }
    if (!response.ok) return { ok: false, offline: false, message: messageOf(body, 'Couldn’t read Path.') }
    return { ok: true, state: parseHubState(body) }
  } catch (error) {
    return { ok: false, offline: isOffline(error), message: 'Couldn’t reach Path.' }
  }
}

export async function pushHub(settings: SyncSettings, state: HubState, revision: number): Promise<PushResult> {
  try {
    const response = await fetch(hubUrl(settings.apiUrl, '/api/state'), {
      method: 'PUT',
      credentials: 'omit',
      headers: { ...authHeaders(settings), 'content-type': 'application/json', 'if-match': `"${revision}"` },
      body: JSON.stringify(state),
      signal: AbortSignal.timeout(20_000),
    })
    const body = await readBody(response)
    if (response.status === 409 && body && typeof body === 'object' && 'state' in body) {
      return { ok: false, conflict: true, state: parseHubState((body as { state: unknown }).state) }
    }
    if (response.status === 401) return { ok: false, conflict: false, message: 'That token was refused.' }
    if (!response.ok) return { ok: false, conflict: false, message: messageOf(body, 'Couldn’t save to Path.') }
    return { ok: true, state: parseHubState(body) }
  } catch {
    return { ok: false, conflict: false, message: 'Couldn’t reach Path.' }
  }
}

export async function authedJson(
  settings: SyncSettings,
  path: string,
  init: { method?: string; body?: unknown; match?: number } = {},
): Promise<{ status: number; body: unknown }> {
  const response = await fetch(hubUrl(settings.apiUrl, path), {
    method: init.method ?? 'GET',
    credentials: 'omit',
    headers: {
      ...authHeaders(settings),
      ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(init.match !== undefined ? { 'if-match': `"${init.match}"` } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(20_000),
  })
  const body = await readBody(response)
  return { status: response.status, body }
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

function messageOf(body: unknown, fallback: string): string {
  if (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string') return body.error
  return fallback
}

function isOffline(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true
  return error instanceof DOMException && error.name === 'AbortError'
}
