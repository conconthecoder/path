import { parseHubState, type Activity, type HubState, type Tombstone } from './hub.ts'
import { parseChannels, type ChannelBoard } from './channels.ts'
import { parseMoney, parseUsage, type MoneyLedger, type UsageBoard } from './money.ts'
import { BACKUP_VERSION, emptyNow, readBackup, toBackup, type Goal, type NowBoard, type TodoDay } from './model.ts'

export const STORAGE_KEY = 'path.v1'

export type SyncMeta = {
  revision: number
  tombstones: Tombstone[]
  activity: Activity[]
  base: HubState | null
}

export type LoadState =
  | {
      kind: 'ready'
      goals: Goal[]
      now: NowBoard
      days: TodoDay[]
      money: MoneyLedger | null
      usage: UsageBoard | null
      channels: ChannelBoard | null
      meta: SyncMeta
      migrated: boolean
    }
  | {
      kind: 'memory'
      goals: Goal[]
      now: NowBoard
      days: TodoDay[]
      money: MoneyLedger | null
      usage: UsageBoard | null
      channels: ChannelBoard | null
      meta: SyncMeta
      message: string
    }
  | { kind: 'corrupt'; raw: string; message: string }

const memoryMessage = 'This browser is not storing data. Export a backup before you leave.'
const saveMessage = 'Could not save on this device. Export a backup before you leave.'

export function emptyMeta(): SyncMeta {
  return { revision: 0, tombstones: [], activity: [], base: null }
}

export function loadState(): LoadState {
  let raw: string | null
  try {
    raw = localStorage.getItem(STORAGE_KEY)
  } catch {
    return {
      kind: 'memory',
      goals: [],
      now: emptyNow(),
      days: [],
      money: null,
      usage: null,
      channels: null,
      meta: emptyMeta(),
      message: memoryMessage,
    }
  }
  if (raw === null) {
    return {
      kind: 'ready',
      goals: [],
      now: emptyNow(),
      days: [],
      money: null,
      usage: null,
      channels: null,
      meta: emptyMeta(),
      migrated: false,
    }
  }
  try {
    const document = readBackup(raw)
    const version = storedVersion(raw)
    const ledgers = readLedgers(raw)
    return {
      kind: 'ready',
      goals: document.goals,
      now: document.now,
      days: document.days,
      money: ledgers.money,
      usage: ledgers.usage,
      channels: ledgers.channels,
      meta: readMeta(raw),
      migrated: version !== null && version < BACKUP_VERSION,
    }
  } catch (error) {
    return {
      kind: 'corrupt',
      raw,
      message: error instanceof Error ? error.message : 'Saved data could not be read.',
    }
  }
}

export function persistGoals(
  goals: Goal[],
  now: NowBoard = emptyNow(),
  days: readonly TodoDay[] = [],
): { ok: true } | { ok: false; message: string } {
  return persistCache(goals, now, emptyMeta(), days)
}

export function persistCache(
  goals: Goal[],
  now: NowBoard,
  meta: SyncMeta,
  days: readonly TodoDay[] = [],
  money: MoneyLedger | null = null,
  usage: UsageBoard | null = null,
  channels: ChannelBoard | null = null,
): { ok: true } | { ok: false; message: string } {
  try {
    const stored = toBackup(goals, new Date(), now, days)
    delete stored.exportedAt
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...stored,
        ...(money ? { money } : {}),
        ...(usage ? { usage } : {}),
        ...(channels ? { channels } : {}),
        revision: meta.revision,
        tombstones: meta.tombstones,
        activity: meta.activity,
        base: meta.base,
      }),
    )
    return { ok: true }
  } catch {
    return { ok: false, message: saveMessage }
  }
}

export function readLedgers(raw: string): {
  money: MoneyLedger | null
  usage: UsageBoard | null
  channels: ChannelBoard | null
} {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    let money: MoneyLedger | null = null
    let usage: UsageBoard | null = null
    let channels: ChannelBoard | null = null
    try {
      money = parseMoney(parsed.money)
    } catch {
      money = null
    }
    try {
      usage = parseUsage(parsed.usage)
    } catch {
      usage = null
    }
    try {
      channels = parseChannels(parsed.channels)
    } catch {
      channels = null
    }
    return { money, usage, channels }
  } catch {
    return { money: null, usage: null, channels: null }
  }
}

function readMeta(raw: string): SyncMeta {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const revision =
      typeof parsed.revision === 'number' && Number.isInteger(parsed.revision) && parsed.revision >= 0
        ? parsed.revision
        : 0
    let tombstones: Tombstone[] = []
    let activity: Activity[] = []
    let base: HubState | null = null
    try {
      if (parsed.tombstones !== undefined) {
        tombstones = parseHubState({ version: 2, goals: [], tombstones: parsed.tombstones }).tombstones
      }
    } catch {
      tombstones = []
    }
    try {
      if (parsed.activity !== undefined) {
        activity = parseHubState({ version: 2, goals: [], activity: parsed.activity }).activity
      }
    } catch {
      activity = []
    }
    try {
      if (parsed.base && typeof parsed.base === 'object') base = parseHubState(parsed.base)
    } catch {
      base = null
    }
    return { revision, tombstones, activity, base }
  } catch {
    return emptyMeta()
  }
}

function storedVersion(raw: string): number | null {
  try {
    const parsed = JSON.parse(raw) as { version?: unknown }
    return typeof parsed.version === 'number' ? parsed.version : null
  } catch {
    return null
  }
}

export function clearStoredGoals(): void {
  localStorage.removeItem(STORAGE_KEY)
}

export function downloadText(filename: string, text: string, type = 'application/json'): void {
  const blob = new Blob([text], { type })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}

export function downloadBackup(goals: Goal[], now: NowBoard = emptyNow(), days: readonly TodoDay[] = []): void {
  const json = `${JSON.stringify(toBackup(goals, new Date(), now, days), null, 2)}\n`
  const day = new Date().toISOString().slice(0, 10)
  downloadText(`path-${day}.json`, json)
}
