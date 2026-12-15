import { mergeHub, sameHubContent, type HubState } from './hub.ts'
import { documentForWrite, planFilePush } from './file-sync.ts'

export const SYNC_POLL_MS = 90_000
export const SYNC_ATTENTION = 'Sync error — look at later'

export type SyncProblem = {
  status: number | null
  at: string
  reason: string
}

export type RemoteResult =
  | { ok: true; notModified: true }
  | { ok: true; notModified: false; state: HubState }
  | { ok: false; status: number | null; message: string }

export type SendResult = { ok: true; state: HubState } | { ok: false; status: number | null; message: string }

export function pollDelay(input: { visible: boolean; halted: boolean; hasToken: boolean }): number | null {
  if (!input.visible || input.halted || !input.hasToken) return null
  return SYNC_POLL_MS
}

export function syncHaltMessage(problem: SyncProblem): string {
  const code = problem.status === null ? 'network' : String(problem.status)
  return `${SYNC_ATTENTION}\n${code} ${problem.at}\n${problem.reason}`
}

export function formatSyncTime(at: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(at)
  if (!match) return at
  return `${match[1]} ${match[2]} UTC`
}

export async function syncOnce(input: {
  local: HubState
  base: HubState | null
  heldFile: HubState | null
  at: string
  pull: () => Promise<RemoteResult>
  push: (state: HubState, revision: number) => Promise<SendResult>
}): Promise<{ ok: true; state: HubState; pushed: boolean } | { ok: false; problem: SyncProblem }> {
  const pulled = await input.pull()
  if (!pulled.ok) return { ok: false, problem: { status: pulled.status, at: input.at, reason: pulled.message } }
  const remote = pulled.notModified ? input.base : pulled.state
  if (!remote) return { ok: false, problem: { status: null, at: input.at, reason: 'Couldn’t read Path.' } }
  let merged: HubState
  let shouldPush = false
  try {
    if (input.heldFile) {
      const plan = planFilePush(documentForWrite(input.local, input.heldFile), remote, input.base)
      merged = plan.state
      shouldPush = plan.push
    } else {
      merged = mergeHub(input.local, remote, input.base)
      shouldPush = !sameHubContent(merged, remote)
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'Couldn’t merge with Path.'
    return { ok: false, problem: { status: null, at: input.at, reason } }
  }
  if (!shouldPush) return { ok: true, state: remote, pushed: false }
  const pushed = await input.push(merged, remote.revision)
  if (!pushed.ok) return { ok: false, problem: { status: pushed.status, at: input.at, reason: pushed.message } }
  return { ok: true, state: pushed.state, pushed: true }
}
