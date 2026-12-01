export const LAST_EXPORT_KEY = 'path.export.at'
export const EXPORT_SNOOZE_KEY = 'path.export.snoozeUntil'
export const WEEK_MS = 7 * 24 * 60 * 60 * 1000
export const EXPORT_REMINDER_AFTER_MS = WEEK_MS
export const EXPORT_SNOOZE_MS = WEEK_MS

export type StampStore = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export type ExportReminderInput = {
  now: number
  goalCount: number
  lastExportAt: number | null
  snoozeUntil: number | null
}

export function hasMeaningfulGoals(goalCount: number): boolean {
  return goalCount >= 1
}

export function shouldRemindExport(
  input: ExportReminderInput,
  intervalMs = EXPORT_REMINDER_AFTER_MS,
): boolean {
  if (!hasMeaningfulGoals(input.goalCount)) return false
  if (input.snoozeUntil !== null && input.now < input.snoozeUntil) return false
  if (input.lastExportAt === null) return true
  return input.now - input.lastExportAt >= intervalMs
}

export function readStamp(store: StampStore, key: string): number | null {
  let raw: string | null
  try {
    raw = store.getItem(key)
  } catch {
    return null
  }
  if (raw === null) return null
  const value = Number(raw)
  if (!Number.isFinite(value) || value < 0) return null
  return value
}

export function markExported(store: StampStore, now: number): void {
  store.setItem(LAST_EXPORT_KEY, String(now))
  store.removeItem(EXPORT_SNOOZE_KEY)
}

export function snoozeExportReminder(store: StampStore, now: number, snoozeMs = EXPORT_SNOOZE_MS): void {
  store.setItem(EXPORT_SNOOZE_KEY, String(now + snoozeMs))
}

export function reminderVisible(goalCount: number, now: number, store: StampStore): boolean {
  return shouldRemindExport({
    now,
    goalCount,
    lastExportAt: readStamp(store, LAST_EXPORT_KEY),
    snoozeUntil: readStamp(store, EXPORT_SNOOZE_KEY),
  })
}
