import type { Payout } from './model.ts'
import { shiftUtcDay } from './snapshots.ts'

export type Flow = {
  merchant: string
  date: string
  cents: number
  accountType: string
}

export type Recurring = {
  merchant: string
  kind: 'bill' | 'income'
  amountCents: number
  intervalDays: number
  nextDate: string
  occurrences: number
}

export type ProjectionPoint = {
  date: string
  balanceCents: number
}

const LOOKBACK_DAYS = 120

/** Depository: Teller’s sign (positive in, negative out). Credit: purchases are positive, so flip them. */
export function flowCents(accountType: string, amount: string): number | null {
  const cents = parseTellerCents(amount)
  if (cents === null || cents === 0) return null
  return accountType === 'credit' ? -cents : cents
}

/** Cash on hand minus card balances. Credit ledger is treated as the amount owed when positive. */
export function accountNetCents(type: string, ledger: string | null, available: string | null): number {
  const ledgerCents = ledger === null ? null : parseTellerCents(ledger)
  const availableCents = available === null ? null : parseTellerCents(available)
  if (type === 'credit') return -(ledgerCents ?? 0)
  return availableCents ?? ledgerCents ?? 0
}

export function dollarsToCents(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return parseTellerCents(value.toFixed(2))
  if (typeof value === 'string' && value.trim()) return parseTellerCents(value.trim())
  return null
}

export function parseTellerCents(amount: string): number | null {
  const match = /^(-)?(\d+)(?:\.(\d+))?$/.exec(amount.trim())
  if (!match) return null
  const sign = match[1] ? -1 : 1
  const whole = Number(match[2])
  const frac = match[3] ?? ''
  if (frac.length > 4) return null
  const padded = (frac + '0000').slice(0, 4)
  const millis = Number(padded)
  const cents = whole * 100 + Math.round(millis / 100)
  return sign * cents
}

export function normalizeMerchant(description: string): string {
  return description
    .toLowerCase()
    .replace(/\d{2,}/g, ' ')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40)
}

/**
 * A merchant repeats when at least two posted amounts share a direction,
 * the gaps cluster around a week, two weeks, or a month, and the amounts
 * stay within 15% of the median (or $5, whichever is larger).
 * Credit-card inflows are skipped: those are payments, not income.
 */
export function detectRecurring(flows: readonly Flow[], today: string): Recurring[] {
  const cutoff = shiftUtcDay(today, -LOOKBACK_DAYS)
  const groups = new Map<string, Flow[]>()
  for (const flow of flows) {
    if (!flow.date || flow.date < cutoff || flow.date > today) continue
    if (flow.cents > 0 && flow.accountType === 'credit') continue
    const merchant = flow.merchant.trim()
    if (!merchant) continue
    const key = `${flow.cents < 0 ? 'out' : 'in'}:${merchant}`
    const list = groups.get(key) ?? []
    list.push(flow)
    groups.set(key, list)
  }
  const found: Recurring[] = []
  for (const list of groups.values()) {
    const item = recurringFrom(list, today)
    if (item) found.push(item)
  }
  return found.sort((left, right) => (left.nextDate < right.nextDate ? -1 : left.nextDate > right.nextDate ? 1 : left.merchant.localeCompare(right.merchant)))
}

export function projectBalances(input: {
  startCents: number
  today: string
  days: number
  recurring: readonly Recurring[]
  payouts?: readonly Payout[]
}): ProjectionPoint[] {
  const days = clampDays(input.days)
  const end = shiftUtcDay(input.today, days - 1)
  const events = new Map<string, number>()
  const incomeDates: string[] = []
  for (const item of input.recurring) {
    for (const hit of occurrences(item, input.today, end)) {
      events.set(hit.date, (events.get(hit.date) ?? 0) + hit.cents)
      if (item.kind === 'income') incomeDates.push(hit.date)
    }
  }
  for (const payout of input.payouts ?? []) {
    if (payout.status !== 'expected') continue
    if (payout.date < input.today || payout.date > end) continue
    if (payout.kind === 'payday' && incomeDates.some((date) => Math.abs(dayDistance(date, payout.date)) <= 3)) continue
    events.set(payout.date, (events.get(payout.date) ?? 0) + payout.amountCents)
  }
  const points: ProjectionPoint[] = []
  let balance = input.startCents
  for (let index = 0; index < days; index += 1) {
    const date = shiftUtcDay(input.today, index)
    balance += events.get(date) ?? 0
    points.push({ date, balanceCents: balance })
  }
  return points
}

export function clampDays(days: number): 30 | 60 | 90 {
  if (days === 60) return 60
  if (days === 90) return 90
  return 30
}

export function formatCents(cents: number): string {
  const sign = cents < 0 ? '-' : ''
  const abs = Math.abs(cents)
  const whole = Math.floor(abs / 100)
  const rem = abs % 100
  return `${sign}$${whole.toLocaleString('en-US')}.${String(rem).padStart(2, '0')}`
}

export function dayDistance(left: string, right: string): number {
  const a = Date.parse(`${left}T00:00:00.000Z`)
  const b = Date.parse(`${right}T00:00:00.000Z`)
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 9999
  return Math.round((a - b) / 86_400_000)
}

function recurringFrom(list: Flow[], today: string): Recurring | null {
  if (list.length < 2) return null
  const ordered = [...list].sort((left, right) => (left.date < right.date ? -1 : left.date > right.date ? 1 : 0))
  const gaps: number[] = []
  for (let index = 1; index < ordered.length; index += 1) {
    gaps.push(dayDistance(ordered[index]!.date, ordered[index - 1]!.date))
  }
  const intervalDays = classifyInterval(gaps)
  if (intervalDays === null) return null
  const amounts = ordered.map((flow) => Math.abs(flow.cents))
  if (!similarAmounts(amounts)) return null
  const typical = median(amounts)
  const signed = ordered[0]!.cents < 0 ? -Math.round(typical) : Math.round(typical)
  let nextDate = shiftUtcDay(ordered[ordered.length - 1]!.date, intervalDays)
  while (nextDate < today) nextDate = shiftUtcDay(nextDate, intervalDays)
  return {
    merchant: ordered[0]!.merchant,
    kind: signed < 0 ? 'bill' : 'income',
    amountCents: Math.abs(Math.round(typical)),
    intervalDays,
    nextDate,
    occurrences: ordered.length,
  }
}

function classifyInterval(gaps: number[]): number | null {
  const mid = median(gaps)
  if (mid >= 5 && mid <= 9) return 7
  if (mid >= 12 && mid <= 16) return 14
  if (mid >= 25 && mid <= 35) return Math.round(mid)
  return null
}

function similarAmounts(amounts: number[]): boolean {
  const mid = median(amounts)
  if (mid <= 0) return false
  const slack = Math.max(500, mid * 0.15)
  return amounts.every((amount) => Math.abs(amount - mid) <= slack)
}

function median(values: number[]): number {
  const sorted = [...values].sort((left, right) => left - right)
  const mid = Math.floor(sorted.length / 2)
  if (sorted.length % 2 === 1) return sorted[mid] ?? 0
  return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2
}

function occurrences(item: Recurring, today: string, end: string): { date: string; cents: number }[] {
  const cents = item.kind === 'bill' ? -item.amountCents : item.amountCents
  const hits: { date: string; cents: number }[] = []
  let date = item.nextDate
  while (date < today) date = shiftUtcDay(date, item.intervalDays)
  while (date <= end) {
    hits.push({ date, cents })
    date = shiftUtcDay(date, item.intervalDays)
  }
  return hits
}
