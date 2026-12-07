import type { HubState } from './hub.ts'

export const SNAPSHOT_KEEP_DAYS = 30

export type SnapshotMeta = {
  day: string
  revision: number
  updatedAt: string
  takenAt: string
}

export type SnapshotArchive = {
  list(): Promise<SnapshotMeta[]>
  read(day: string): Promise<HubState | null>
  put(day: string, state: HubState, takenAt: string): Promise<void>
  drop(days: string[]): Promise<void>
}

export function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export function shiftUtcDay(day: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  if (!match) return day
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function oldestKeptDay(today: string, keep = SNAPSHOT_KEEP_DAYS): string {
  return shiftUtcDay(today, -(keep - 1))
}

/** Save the hub once on the first write of a UTC day, then drop days older than the window. */
export async function rememberSnapshot(archive: SnapshotArchive, state: HubState, now = new Date()): Promise<void> {
  const day = utcDay(now)
  const existing = await archive.list()
  if (!existing.some((item) => item.day === day)) {
    await archive.put(day, state, now.toISOString())
  }
  const cutoff = oldestKeptDay(day)
  const stale = existing.filter((item) => item.day < cutoff).map((item) => item.day)
  if (stale.length > 0) await archive.drop(stale)
}
