import { describe, expect, it } from 'vitest'
import { emptyHub, mergeHub, parseHubState, replaceHub, setMoney, setUsageMeter } from './hub.ts'
import {
  DEFAULT_CHAT_PERCENT,
  DEFAULT_CLAUDE_PERCENT,
  DEFAULT_GROK_PERCENT,
  DEFAULT_ONLINE,
  availableMoney,
  emptyMoney,
  emptyUsage,
  parseMoney,
  parseUsage,
  shownMoney,
  shownUsage,
} from './money.ts'

const at = (minute: string) => new Date(`2026-12-16T00:${minute}:00.000Z`)

describe('money and usage', () => {
  it('shows Online $74, Cash $0, Tentative $0, Used $0, and the three meters when a payload omits them', () => {
    const parsed = parseHubState({ version: 3, goals: [] })
    expect(parsed.money).toBeNull()
    expect(parsed.usage).toBeNull()
    expect(parsed.channels).toBeNull()
    const money = shownMoney(parsed.money)
    expect(money).toMatchObject({ cash: 0, online: DEFAULT_ONLINE, tentative: 0, used: 0 })
    expect(availableMoney(money)).toBe(74)
    expect(shownUsage(parsed.usage).meters).toEqual([
      { id: 'grok', label: 'Grok', percent: DEFAULT_GROK_PERCENT },
      { id: 'claude', label: 'Claude', percent: DEFAULT_CLAUDE_PERCENT },
      { id: 'chat', label: 'Chat', percent: DEFAULT_CHAT_PERCENT },
    ])
    expect(DEFAULT_ONLINE).toBe(74)
    expect(DEFAULT_GROK_PERCENT).toBe(50)
    expect(DEFAULT_CLAUDE_PERCENT).toBe(20)
    expect(DEFAULT_CHAT_PERCENT).toBe(20)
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
      used: 0,
    })
    const grokOnly = parseUsage({ meters: [{ id: 'grok', label: 'Grok', percent: 12 }] })
    expect(grokOnly?.meters).toEqual([{ id: 'grok', label: 'Grok', percent: 12 }])
    expect(shownUsage(grokOnly).meters.map((meter) => [meter.id, meter.percent])).toEqual([
      ['grok', 12],
      ['claude', 20],
      ['chat', 20],
    ])
    expect(parseMoney(undefined)).toBeNull()
    expect(emptyMoney()).toMatchObject({ online: 74, used: 0 })
    expect(emptyUsage().meters.map((meter) => meter.percent)).toEqual([50, 20, 20])
    expect(availableMoney({ cash: 12.1, online: 0.2 })).toBe(12.3)
  })

  it('rejects a money value that is not a number and ignores a no-op edit', () => {
    const hub = emptyHub(at('01'))
    expect(() => setMoney(hub, { cash: Number.NaN }, 'app', at('02'))).toThrow(/Cash/)
    expect(setMoney(hub, { online: 74, cash: 0, tentative: 0 }, 'app', at('02'))).toBe(hub)
  })

  it('keeps Claude and Chat when one of them is edited', () => {
    const next = setUsageMeter(emptyHub(at('01')), { id: 'claude', percent: 10 }, 'app', at('02'))
    expect(next.usage?.meters.map((meter) => [meter.id, meter.percent])).toEqual([
      ['grok', 50],
      ['claude', 10],
      ['chat', 20],
    ])
  })

  it('edits every money field and keeps the collapsed total as cash plus online', () => {
    let hub = emptyHub(at('01'))
    hub = setMoney(hub, { cash: 15 }, 'app', at('02'))
    hub = setMoney(hub, { online: 25.5 }, 'app', at('03'))
    hub = setMoney(hub, { tentative: 8 }, 'app', at('04'))
    hub = setMoney(hub, { used: 4 }, 'app', at('05'))
    expect(hub.money).toMatchObject({ cash: 15, online: 25.5, tentative: 8, used: 4 })
    expect(availableMoney(hub.money!)).toBe(40.5)
    hub = setMoney(hub, { tentative: 99, used: 70 }, 'app', at('06'))
    expect(availableMoney(hub.money!)).toBe(40.5)
  })

  it('clamps each usage meter to a percent from 0 to 100', () => {
    let hub = emptyHub(at('01'))
    hub = setUsageMeter(hub, { id: 'grok', percent: 150 }, 'app', at('02'))
    hub = setUsageMeter(hub, { id: 'claude', percent: -4 }, 'app', at('03'))
    hub = setUsageMeter(hub, { id: 'chat', percent: 20.6 }, 'app', at('04'))
    expect(hub.usage?.meters.map((meter) => [meter.id, meter.percent])).toEqual([
      ['grok', 100],
      ['claude', 0],
      ['chat', 21],
    ])
  })

  it('stores Used and does not let an older payload erase it', () => {
    const edited = setMoney(emptyHub(at('01')), { cash: 40, online: 10, used: 6 }, 'app', at('02'))
    expect(edited.money).toMatchObject({ cash: 40, online: 10, used: 6 })
    expect(availableMoney(edited.money!)).toBe(50)
    const kept = replaceHub(edited, parseHubState({ version: 3, goals: [] }), at('03'))
    expect(kept.money?.used).toBe(6)
  })
})
