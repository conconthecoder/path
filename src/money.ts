import { APP_SOURCE, resolveSource } from './model.ts'

/** Online balance shown until someone edits Money. */
export const DEFAULT_ONLINE = 74

/** Grok usage shown until someone edits Usage. */
export const DEFAULT_GROK_PERCENT = 50

/** Claude usage shown until someone edits Usage. */
export const DEFAULT_CLAUDE_PERCENT = 20

/** Chat usage shown until someone edits Usage. */
export const DEFAULT_CHAT_PERCENT = 20

export const USAGE_LIMIT = 8
export const METER_ID_LIMIT = 40

export type MoneyLedger = {
  cash: number
  online: number
  tentative: number
  /** Spent or set aside. Not part of the collapsed total. */
  used: number
  updatedAt: string
  updatedBy: string
}

export type UsageMeter = {
  id: string
  label: string
  percent: number
}

export type UsageBoard = {
  meters: UsageMeter[]
  updatedAt: string
  updatedBy: string
}

const EPOCH = '1970-01-01T00:00:00.000Z'

const DEFAULT_METERS: readonly UsageMeter[] = [
  { id: 'grok', label: 'Grok', percent: DEFAULT_GROK_PERCENT },
  { id: 'claude', label: 'Claude', percent: DEFAULT_CLAUDE_PERCENT },
  { id: 'chat', label: 'Chat', percent: DEFAULT_CHAT_PERCENT },
]

export function emptyMoney(at = EPOCH, by = APP_SOURCE): MoneyLedger {
  return { cash: 0, online: DEFAULT_ONLINE, tentative: 0, used: 0, updatedAt: at, updatedBy: by }
}

export function emptyUsage(at = EPOCH, by = APP_SOURCE): UsageBoard {
  return {
    meters: DEFAULT_METERS.map((meter) => ({ ...meter })),
    updatedAt: at,
    updatedBy: by,
  }
}

/** Cash plus Online. Tentative and Used stay in the breakdown. */
export function availableMoney(money: Pick<MoneyLedger, 'cash' | 'online'>): number {
  return Math.round((money.cash + money.online) * 100) / 100
}

/** What Now shows. A missing ledger is the default, so older saves still read cleanly. */
export function shownMoney(money: MoneyLedger | null | undefined): MoneyLedger {
  return money ?? emptyMoney()
}

/** Defaults fill any meter an older board never stored, without writing them back. */
export function shownUsage(usage: UsageBoard | null | undefined): UsageBoard {
  const base = usage ?? emptyUsage()
  const known = new Set(DEFAULT_METERS.map((meter) => meter.id))
  return {
    ...base,
    meters: [
      ...DEFAULT_METERS.map((meter) => ({ ...(base.meters.find((item) => item.id === meter.id) ?? meter) })),
      ...base.meters.filter((meter) => !known.has(meter.id)).map((meter) => ({ ...meter })),
    ],
  }
}

export function sameMoney(left: MoneyLedger, right: MoneyLedger): boolean {
  return (
    left.cash === right.cash &&
    left.online === right.online &&
    left.tentative === right.tentative &&
    left.used === right.used
  )
}

export function formatDollars(value: number): string {
  const rounded = Math.round(value * 100) / 100
  if (Number.isInteger(rounded)) return `$${rounded}`
  return `$${rounded.toFixed(2)}`
}

/**
 * Read Money from a hub payload.
 * `null` means the field was absent, so a sync can keep the copy this device already has.
 */
export function parseMoney(value: unknown): MoneyLedger | null {
  if (value === undefined || value === null) return null
  const record = objectRecord(value, 'Money could not be read.')
  const at = readTimestamp(record.updatedAt, EPOCH)
  const by = readActor(record.updatedBy)
  return {
    cash: readAmount(record.cash, 0, 'Cash'),
    online: readAmount(record.online, DEFAULT_ONLINE, 'Online'),
    tentative: readAmount(record.tentative, 0, 'Tentative'),
    used: readAmount(record.used, 0, 'Used'),
    updatedAt: at,
    updatedBy: by,
  }
}

/** Read Usage from a hub payload. `null` means the field was absent. */
export function parseUsage(value: unknown): UsageBoard | null {
  if (value === undefined || value === null) return null
  const record = objectRecord(value, 'Usage could not be read.')
  const meters = parseMeters(record.meters)
  return {
    meters,
    updatedAt: readTimestamp(record.updatedAt, EPOCH),
    updatedBy: readActor(record.updatedBy),
  }
}

export function readAmount(value: unknown, fallback: number, label: string): number {
  if (value === undefined || value === null || value === '') return fallback
  if (typeof value !== 'number' || !Number.isFinite(value) || value < -1_000_000_000 || value > 1_000_000_000) {
    throw new Error(`${label} must be a number.`)
  }
  return Math.round(value * 100) / 100
}

export function readPercent(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('Usage must be a percent.')
  return Math.max(0, Math.min(100, Math.round(value)))
}

function parseMeters(value: unknown): UsageMeter[] {
  if (value === undefined) return emptyUsage().meters.map((meter) => ({ ...meter }))
  if (!Array.isArray(value)) throw new Error('Usage could not be read.')
  const meters: UsageMeter[] = []
  for (const entry of value) {
    if (meters.length >= USAGE_LIMIT) break
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
    const record = entry as Record<string, unknown>
    const id = readMeterId(record.id)
    if (!id || meters.some((meter) => meter.id === id)) continue
    const label = typeof record.label === 'string' && record.label.trim() ? record.label.trim().slice(0, 40) : labelFromId(id)
    meters.push({ id, label, percent: readPercent(record.percent) })
  }
  return meters
}

function readMeterId(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const cleaned = value.trim().toLowerCase().replace(/\s+/g, '')
  if (!/^[a-z0-9][a-z0-9:_-]{0,39}$/.test(cleaned) || cleaned.length > METER_ID_LIMIT) return null
  return cleaned
}

export function labelForMeter(id: string): string {
  if (id === 'grok') return 'Grok'
  if (id === 'claude') return 'Claude'
  if (id === 'chat') return 'Chat'
  return id.slice(0, 1).toUpperCase() + id.slice(1)
}

function labelFromId(id: string): string {
  return labelForMeter(id)
}

function readActor(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return APP_SOURCE
  try {
    return resolveSource(value)
  } catch {
    return APP_SOURCE
  }
}

function readTimestamp(value: unknown, fallback: string): string {
  if (typeof value !== 'string' || !value.trim()) return fallback
  const time = Date.parse(value)
  if (!Number.isFinite(time)) return fallback
  return new Date(time).toISOString()
}

function objectRecord(value: unknown, message: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(message)
  return value as Record<string, unknown>
}
