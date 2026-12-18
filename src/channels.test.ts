import { describe, expect, it } from 'vitest'
import { channelOpensInNewTab, emptyChannels, parseChannels, shownChannels } from './channels.ts'
import { emptyHub, mergeHub, parseHubState, replaceHub, setChannelCount } from './hub.ts'

const at = (minute: string) => new Date(`2026-12-16T00:${minute}:00.000Z`)

describe('information channels', () => {
  it('shows the four channels at zero when a payload omits them', () => {
    const parsed = parseHubState({ version: 3, goals: [] })
    expect(parsed.channels).toBeNull()
    expect(shownChannels(parsed.channels).channels).toEqual([
      { id: 'syngency', label: 'Syngency', count: 0 },
      { id: 'messages', label: 'iMessage', count: 0, href: 'messages://' },
      { id: 'instagram', label: 'Instagram DMs', count: 0, href: 'https://www.instagram.com/direct/inbox/' },
      { id: 'email', label: 'Emails', count: 0 },
    ])
    expect(channelOpensInNewTab('messages://')).toBe(false)
    expect(channelOpensInNewTab('https://www.instagram.com/direct/inbox/')).toBe(true)
    expect(emptyChannels().channels.every((channel) => channel.count === 0)).toBe(true)
  })

  it('keeps an edited count across replace and fills channels an older board never stored', () => {
    const edited = setChannelCount(emptyHub(at('01')), { id: 'email', count: 4 }, 'app', at('02'))
    expect(edited.channels?.channels.find((channel) => channel.id === 'email')?.count).toBe(4)
    expect(edited.channels?.channels.find((channel) => channel.id === 'syngency')?.count).toBe(0)

    const kept = replaceHub(edited, parseHubState({ version: 3, goals: [] }), at('03'))
    expect(kept.channels).toEqual(edited.channels)

    const partial = parseChannels({ channels: [{ id: 'messages', label: 'Messages', count: 2 }] })
    expect(shownChannels(partial).channels.map((channel) => [channel.id, channel.label, channel.count])).toEqual([
      ['syngency', 'Syngency', 0],
      ['messages', 'iMessage', 2],
      ['instagram', 'Instagram DMs', 0],
      ['email', 'Emails', 0],
    ])
    expect(shownChannels(partial).channels.find((channel) => channel.id === 'messages')?.href).toBe('messages://')
    const linked = parseChannels({
      channels: [{ id: 'syngency', label: 'Syngency', count: 1, href: 'https://syngency.example/inbox' }],
    })
    expect(shownChannels(linked).channels.find((channel) => channel.id === 'syngency')?.href).toBe(
      'https://syngency.example/inbox',
    )
    expect(parseChannels({ channels: [{ id: 'email', count: 1, href: 'javascript:alert(1)' }] })?.channels[0]?.href).toBeUndefined()
  })

  it('rejects a count that is not a whole number and ignores a reset that is already zero', () => {
    const hub = emptyHub(at('01'))
    expect(() => setChannelCount(hub, { id: 'syngency', count: 1.5 }, 'app', at('02'))).toThrow(/whole number/)
    expect(() => setChannelCount(hub, { id: 'syngency', count: -1 }, 'app', at('02'))).toThrow(/whole number/)
    expect(setChannelCount(hub, { id: 'syngency', count: 0 }, 'app', at('02'))).toBe(hub)
  })

  it('lets a later remote count win without dropping a local edit on another channel when that board is newer', () => {
    const local = setChannelCount(emptyHub(at('01')), { id: 'email', count: 3 }, 'app', at('04'))
    const remote = setChannelCount(emptyHub(at('01')), { id: 'messages', count: 8 }, 'mark', at('02'))
    const merged = mergeHub(local, remote, emptyHub(at('01')))
    expect(merged.channels?.channels.find((channel) => channel.id === 'email')?.count).toBe(3)
    expect(merged.channels?.channels.find((channel) => channel.id === 'messages')?.count).toBe(0)
  })
})
