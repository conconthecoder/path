import { describe, expect, it } from 'vitest'
import {
  EXPORT_REMINDER_AFTER_MS,
  EXPORT_SNOOZE_KEY,
  EXPORT_SNOOZE_MS,
  LAST_EXPORT_KEY,
  WEEK_MS,
  markExported,
  readStamp,
  reminderVisible,
  shouldRemindExport,
  snoozeExportReminder,
  type StampStore,
} from './backup-reminder.ts'

const start = 1_700_000_000_000

function memoryStore(seed: Record<string, string> = {}): StampStore {
  const data = new Map(Object.entries(seed))
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    },
    removeItem: (key) => {
      data.delete(key)
    },
  }
}

describe('shouldRemindExport', () => {
  it('uses a seven day gap', () => {
    expect(WEEK_MS).toBe(7 * 24 * 60 * 60 * 1000)
    expect(EXPORT_REMINDER_AFTER_MS).toBe(WEEK_MS)
    expect(EXPORT_SNOOZE_MS).toBe(WEEK_MS)
  })

  it('stays quiet when nothing is stored', () => {
    expect(
      shouldRemindExport({ now: start, goalCount: 0, lastExportAt: null, snoozeUntil: null }),
    ).toBe(false)
    expect(
      shouldRemindExport({
        now: start + EXPORT_REMINDER_AFTER_MS,
        goalCount: 0,
        lastExportAt: start,
        snoozeUntil: null,
      }),
    ).toBe(false)
  })

  it('asks once a goal exists and no export is recorded', () => {
    expect(
      shouldRemindExport({ now: start, goalCount: 1, lastExportAt: null, snoozeUntil: null }),
    ).toBe(true)
  })

  it('waits seven days after an export', () => {
    expect(
      shouldRemindExport({
        now: start + EXPORT_REMINDER_AFTER_MS - 1,
        goalCount: 2,
        lastExportAt: start,
        snoozeUntil: null,
      }),
    ).toBe(false)
    expect(
      shouldRemindExport({
        now: start + EXPORT_REMINDER_AFTER_MS,
        goalCount: 2,
        lastExportAt: start,
        snoozeUntil: null,
      }),
    ).toBe(true)
  })

  it('stays quiet while a dismiss is snoozed', () => {
    const until = start + EXPORT_SNOOZE_MS
    expect(
      shouldRemindExport({ now: until - 1, goalCount: 1, lastExportAt: null, snoozeUntil: until }),
    ).toBe(false)
    expect(
      shouldRemindExport({ now: until, goalCount: 1, lastExportAt: null, snoozeUntil: until }),
    ).toBe(true)
  })

  it('lets a snooze hold off an overdue backup', () => {
    expect(
      shouldRemindExport({
        now: start,
        goalCount: 3,
        lastExportAt: start - EXPORT_REMINDER_AFTER_MS * 4,
        snoozeUntil: start + 1,
      }),
    ).toBe(false)
  })
})

describe('reminder storage', () => {
  it('hides after a backup and returns when the interval has passed', () => {
    const store = memoryStore()
    markExported(store, start)
    expect(reminderVisible(1, start, store)).toBe(false)
    expect(reminderVisible(1, start + EXPORT_REMINDER_AFTER_MS - 1, store)).toBe(false)
    expect(reminderVisible(1, start + EXPORT_REMINDER_AFTER_MS, store)).toBe(true)
  })

  it('snoozes a dismiss and asks again afterward', () => {
    const store = memoryStore()
    snoozeExportReminder(store, start)
    expect(reminderVisible(1, start + EXPORT_SNOOZE_MS - 1, store)).toBe(false)
    expect(reminderVisible(1, start + EXPORT_SNOOZE_MS, store)).toBe(true)
  })

  it('clears a snooze when a backup is exported', () => {
    const store = memoryStore()
    snoozeExportReminder(store, start)
    markExported(store, start + 1000)
    expect(readStamp(store, EXPORT_SNOOZE_KEY)).toBeNull()
    expect(readStamp(store, LAST_EXPORT_KEY)).toBe(start + 1000)
    expect(reminderVisible(1, start + 1000, store)).toBe(false)
  })

  it('treats a missing or unreadable stamp as no export', () => {
    expect(readStamp(memoryStore(), LAST_EXPORT_KEY)).toBeNull()
    expect(readStamp(memoryStore({ [LAST_EXPORT_KEY]: 'soon' }), LAST_EXPORT_KEY)).toBeNull()
    expect(readStamp(memoryStore({ [LAST_EXPORT_KEY]: '-5' }), LAST_EXPORT_KEY)).toBeNull()
    const broken: StampStore = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {},
      removeItem: () => {},
    }
    expect(readStamp(broken, LAST_EXPORT_KEY)).toBeNull()
    expect(reminderVisible(1, start, memoryStore({ [LAST_EXPORT_KEY]: 'nope' }))).toBe(true)
  })
})
