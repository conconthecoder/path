import { describe, expect, it } from 'vitest'
import {
  accountNetCents,
  detectRecurring,
  flowCents,
  projectBalances,
  type Flow,
} from './finance.ts'
import { emptyHub, upsertPayout } from './hub.ts'

const flow = (partial: Partial<Flow> & Pick<Flow, 'merchant' | 'date' | 'cents'>): Flow => ({
  accountType: 'depository',
  ...partial,
})

describe('teller signs', () => {
  it('treats credit purchases as money out and card balances as owed', () => {
    expect(flowCents('depository', '42.00')).toBe(4200)
    expect(flowCents('depository', '-15.50')).toBe(-1550)
    expect(flowCents('credit', '42.00')).toBe(-4200)
    expect(flowCents('credit', '-20.00')).toBe(2000)
    expect(accountNetCents('depository', '100.00', '90.50')).toBe(9050)
    expect(accountNetCents('credit', '80.00', '920.00')).toBe(-8000)
  })
})

describe('recurring bills', () => {
  const today = '2026-12-07'

  it('detects a monthly merchant with a similar amount and ignores a one-off', () => {
    const flows = [
      flow({ merchant: 'netflix', date: '2026-09-15', cents: -1599 }),
      flow({ merchant: 'netflix', date: '2026-10-15', cents: -1600 }),
      flow({ merchant: 'netflix', date: '2026-11-14', cents: -1599 }),
      flow({ merchant: 'coffee', date: '2026-11-02', cents: -450 }),
      flow({ merchant: 'payroll', date: '2026-11-07', cents: 200_000 }),
      flow({ merchant: 'payroll', date: '2026-11-21', cents: 200_000 }),
      flow({ merchant: 'payroll', date: '2026-12-05', cents: 210_000 }),
    ]
    const found = detectRecurring(flows, today)
    const bill = found.find((item) => item.merchant === 'netflix')
    expect(bill).toMatchObject({ kind: 'bill', intervalDays: 30, nextDate: '2026-12-14', occurrences: 3 })
    expect(bill?.amountCents).toBe(1599)
    expect(found.find((item) => item.merchant === 'coffee')).toBeUndefined()
    expect(found.find((item) => item.merchant === 'payroll')).toMatchObject({
      kind: 'income',
      intervalDays: 14,
      nextDate: '2026-12-19',
    })
  })

  it('skips credit-card payments so they are not income', () => {
    const flows = [
      flow({ merchant: 'card payment', date: '2026-10-05', cents: 50_000, accountType: 'credit' }),
      flow({ merchant: 'card payment', date: '2026-11-05', cents: 50_000, accountType: 'credit' }),
      flow({ merchant: 'card payment', date: '2026-12-05', cents: 50_000, accountType: 'credit' }),
    ]
    expect(detectRecurring(flows, today)).toEqual([])
  })
})

describe('projection', () => {
  it('starts at today’s balance, then applies bills, income, and brand payouts', () => {
    let state = upsertPayout(
      emptyHub(),
      { id: 'brand', title: 'Nike', amountCents: 75_000, date: '2026-12-20', kind: 'brand', status: 'expected' },
      'app',
      new Date('2026-12-01T00:00:00.000Z'),
    )
    state = upsertPayout(
      state,
      { id: 'skip', title: 'Payday', amountCents: 10_000, date: '2026-12-19', kind: 'payday', status: 'expected' },
      'app',
      new Date('2026-12-01T00:00:00.000Z'),
    )
    const points = projectBalances({
      startCents: 100_000,
      today: '2026-12-07',
      days: 30,
      recurring: [
        { merchant: 'rent', kind: 'bill', amountCents: 10_000, intervalDays: 30, nextDate: '2026-12-10', occurrences: 3 },
        { merchant: 'payroll', kind: 'income', amountCents: 50_000, intervalDays: 14, nextDate: '2026-12-19', occurrences: 4 },
      ],
      payouts: state.payouts,
    })
    expect(points).toHaveLength(30)
    expect(points[0]).toEqual({ date: '2026-12-07', balanceCents: 100_000 })
    const on = (date: string) => points.find((point) => point.date === date)?.balanceCents
    expect(on('2026-12-10')).toBe(90_000)
    expect(on('2026-12-19')).toBe(140_000)
    expect(on('2026-12-20')).toBe(215_000)
    expect(points.at(-1)?.date).toBe('2027-01-05')
  })
})
