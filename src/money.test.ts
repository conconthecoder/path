import { describe, expect, it } from 'vitest'
import { emptyHub, mergeHub, parseHubState, replaceHub, setMoney, setUsageMeter } from './hub.ts'
import {
  DEFAULT_GROK_PERCENT,
  DEFAULT_ONLINE,
  emptyMoney,
  emptyUsage,
  parseMoney,
  parseUsage,
  shownMoney,
  shownUsage,
} from './money.ts'

const at = (minute: string) => new Date(`2026-12-16T00:${minute}:00.000Z`)

describe('money and usage', () => {
  it('shows Online $74, Cash $0, Tentative $0, and Grok at 50% when a payload omits them', () => {
    const parsed = parseHubState({ version: 3, goals: [] })
    expect(parsed.money).toBeNull()
    expect(parsed.usage).toBeNull()
    expect(shownMoney(parsed.money)).toMatchObject({ cash: 0, online: DEFAULT_ONLINE, tentative: 0 })
    expect(shownUsage(parsed.usage).meters).toEqual([{ id: 'grok', label: 'Grok', percent: DEFAULT_GROK_PERCENT }])
    expect(DEFAULT_ONLINE).toBe(74)
    expect(DEFAULT_GROK_PERCENT).toBe(50)
  })

  it('keeps an edited ledger across replace and merge, and does not let an old payload wipe it', () => {
    const started = setMoney(emptyHub(at('01')), { cash: 12, tentative: 3 }, 'app', at('02'))
    const edited = setUsageMeter(started, { id: 'grok', percent: 40 }, 'app', at('03'))
    expect(edited.money).toMatchObject({ cash: 12, online: 74, tentative: 3 })
    expect(edited.usage?.meters[0]).toMatchObject({ id: 'grok', percent: 40 })

    const legacy = parseHubState({ version: 3, goals: [] })
    const kept = replaceHub(edited, legacy, at('04'))
    expect(kept.money).toEqual(edited.money)
    expect(kept.usage).toEqual(edited.usage)

    const remote = setMoney(emptyHub(at('01')), { online: 20 }, 'mark', at('05'))
    const merged = mergeHub(edited, remote, emptyHub(at('01')))
    expect(merged.money).toMatchObject({ online: 20, cash: 0 })
    expect(merged.usage?.meters[0]?.percent).toBe(40)
  })

  it('reads a stored ledger and leaves a missing field at its default', () => {
    expect(parseMoney({ cash: 5, tentative: 1, updatedAt: '2026-12-16T00:00:00.000Z', updatedBy: 'app' })).toMatchObject({
      cash: 5,
      online: 74,
      tentative: 1,
    })
    expect(parseUsage({ meters: [{ id: 'grok', label: 'Grok', percent: 12 }] })?.meters[0]?.percent).toBe(12)
    expect(parseMoney(undefined)).toBeNull()
    expect(emptyMoney().online).toBe(74)
    expect(emptyUsage().meters[0]?.percent).toBe(50)
  })

  it('rejects a money value that is not a number and ignores a no-op edit', () => {
    const hub = emptyHub(at('01'))
    expect(() => setMoney(hub, { cash: Number.NaN }, 'app', at('02'))).toThrow(/Cash/)
    expect(setMoney(hub, { online: 74, cash: 0, tentative: 0 }, 'app', at('02'))).toBe(hub)
  })

  it('can add another usage meter beside Grok', () => {
    const next = setUsageMeter(emptyHub(at('01')), { id: 'claude', label: 'Claude', percent: 10 }, 'app', at('02'))
    expect(next.usage?.meters.map((meter) => meter.id)).toEqual(['grok', 'claude'])
  })
})
