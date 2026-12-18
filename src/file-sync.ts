import { mergeHub, parseHubState, sameHubContent, type HubState } from './hub.ts'

/** Shown when a linked file cannot be parsed. The file is left as it is. */
export const FILE_UNREADABLE = 'The linked file could not be read. Path left it unchanged.'

export function formatHubFile(state: HubState): string {
  const body = {
    app: state.app,
    version: state.version,
    revision: state.revision,
    updatedAt: state.updatedAt,
    goals: state.goals,
    now: state.now,
    days: state.days,
    ...(state.money ? { money: state.money } : {}),
    ...(state.usage ? { usage: state.usage } : {}),
    ...(state.channels ? { channels: state.channels } : {}),
    tombstones: state.tombstones,
    activity: state.activity,
  }
  return `${JSON.stringify(body, null, 2)}\n`
}

export function parseHubFile(text: string): { ok: true; state: HubState } | { ok: false; message: string } {
  let data: unknown
  try {
    data = JSON.parse(text) as unknown
  } catch {
    return { ok: false, message: 'Not valid JSON.' }
  }
  try {
    return { ok: true, state: parseHubState(data) }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Could not be read.' }
  }
}

export type FileRead = { kind: 'empty' } | { kind: 'invalid'; message: string } | { kind: 'state'; state: HubState }

export function interpretFile(text: string): FileRead {
  if (!text.trim()) return { kind: 'empty' }
  const parsed = parseHubFile(text)
  if (!parsed.ok) return { kind: 'invalid', message: parsed.message }
  return { kind: 'state', state: parsed.state }
}

/** A file is newer when its revision is higher, or the revision matches and updatedAt is later. */
export function fileIsNewer(
  file: { revision: number; updatedAt: string },
  local: { revision: number; updatedAt: string },
): boolean {
  if (file.revision !== local.revision) return file.revision > local.revision
  return file.updatedAt > local.updatedAt
}

export function planFileOnFocus(
  file: FileRead,
  local: { revision: number; updatedAt: string },
): { action: 'none' } | { action: 'apply'; state: HubState } | { action: 'notice'; message: string } {
  if (file.kind === 'empty' || file.kind === 'invalid') {
    if (file.kind === 'invalid') return { action: 'notice', message: FILE_UNREADABLE }
    return { action: 'none' }
  }
  if (!fileIsNewer(file.state, local)) return { action: 'none' }
  return { action: 'apply', state: file.state }
}

/**
 * Document to write after a newer file has been adopted.
 * Keeps the file's revision (and updatedAt, when it is later) so the write is not
 * treated as older than the file. A later local edit moves updatedAt forward.
 */
export function documentForWrite(local: HubState, adopted: HubState | null): HubState {
  if (!adopted) return local
  let revision = local.revision
  let updatedAt = local.updatedAt
  if (fileIsNewer(adopted, local)) {
    revision = adopted.revision
    updatedAt = adopted.updatedAt
  }
  if (!sameHubContent(local, adopted)) {
    const editedAt = local.activity.at(-1)?.at
    if (editedAt && editedAt > updatedAt) updatedAt = editedAt
  }
  if (revision === local.revision && updatedAt === local.updatedAt) return local
  return { ...local, revision, updatedAt }
}

export function planFileWrite(
  file: FileRead,
  next: HubState,
): { action: 'write'; body: string } | { action: 'skip'; notice: string | null } {
  if (file.kind === 'invalid') return { action: 'skip', notice: FILE_UNREADABLE }
  if (file.kind === 'state' && fileIsNewer(file.state, next)) return { action: 'skip', notice: null }
  const body = formatHubFile(next)
  if (file.kind === 'state' && formatHubFile(file.state) === body) return { action: 'skip', notice: null }
  return { action: 'write', body }
}

/**
 * Upload a file to the hub.
 * The same revision is a replace, so a hand edit is kept even when updatedAt did not move.
 * A different revision is merged with base when that base is the file's revision.
 */
export function planFilePush(
  file: HubState,
  remote: HubState,
  base: HubState | null,
): { state: HubState; push: boolean } {
  if (sameHubContent(file, remote)) return { state: remote, push: false }
  if (file.revision === remote.revision) return { state: file, push: true }
  const ancestor = base && base.revision === file.revision ? base : null
  const merged = mergeHub(file, remote, ancestor)
  if (sameHubContent(merged, remote)) return { state: remote, push: false }
  return { state: merged, push: true }
}

/** True when replacing `existing` would drop unreadable or different contents. */
export function shouldBackup(existing: string | null, next: HubState): boolean {
  if (existing === null || !existing.trim()) return false
  const parsed = parseHubFile(existing)
  if (!parsed.ok) return true
  return !sameHubContent(parsed.state, next)
}
