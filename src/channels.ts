import { APP_SOURCE, resolveSource } from './model.ts'

export const CHANNEL_LIMIT = 8

export type InfoChannel = {
  id: string
  label: string
  count: number
  /** Optional open link. Omitted until a channel has somewhere to go. */
  href?: string
}

export type ChannelBoard = {
  channels: InfoChannel[]
  updatedAt: string
  updatedBy: string
}

const EPOCH = '1970-01-01T00:00:00.000Z'

const DEFAULT_CHANNELS: readonly InfoChannel[] = [
  { id: 'syngency', label: 'Syngency', count: 0 },
  { id: 'messages', label: 'iMessage', count: 0, href: 'messages://' },
  { id: 'instagram', label: 'Instagram DMs', count: 0, href: 'https://www.instagram.com/direct/inbox/' },
  { id: 'email', label: 'Emails', count: 0 },
]

/** Web links open in a new tab. App links such as messages:// stay in this tab. */
export function channelOpensInNewTab(href: string): boolean {
  return href.startsWith('http://') || href.startsWith('https://')
}

export function emptyChannels(at = EPOCH, by = APP_SOURCE): ChannelBoard {
  return {
    channels: DEFAULT_CHANNELS.map((channel) => ({ ...channel })),
    updatedAt: at,
    updatedBy: by,
  }
}

/** Missing channels stay at zero, so an older board still shows the full strip. */
export function shownChannels(board: ChannelBoard | null | undefined): ChannelBoard {
  const base = board ?? emptyChannels()
  const known = new Set(DEFAULT_CHANNELS.map((channel) => channel.id))
  return {
    ...base,
    channels: [
      ...DEFAULT_CHANNELS.map((channel) => presentChannel(base.channels.find((item) => item.id === channel.id), channel)),
      ...base.channels.filter((channel) => !known.has(channel.id)).map((channel) => ({ ...channel })),
    ],
  }
}

export function parseChannels(value: unknown): ChannelBoard | null {
  if (value === undefined || value === null) return null
  const record = objectRecord(value, 'Channels could not be read.')
  return {
    channels: parseChannelList(record.channels),
    updatedAt: readTimestamp(record.updatedAt, EPOCH),
    updatedBy: readActor(record.updatedBy),
  }
}

export function readCount(value: unknown, fallback?: number): number {
  if ((value === undefined || value === null || value === '') && fallback !== undefined) return fallback
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 100_000) {
    throw new Error('A count must be a whole number.')
  }
  return value
}

export function labelForChannel(id: string): string {
  return DEFAULT_CHANNELS.find((channel) => channel.id === id)?.label ?? id.slice(0, 1).toUpperCase() + id.slice(1)
}

function presentChannel(stored: InfoChannel | undefined, fallback: InfoChannel): InfoChannel {
  if (!stored) return { ...fallback }
  const href = stored.href || fallback.href
  return {
    id: fallback.id,
    label: fallback.label,
    count: stored.count,
    ...(href ? { href } : {}),
  }
}

export function readHref(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const href = value.trim()
  if (!href || href.length > 200) return undefined
  if (href.startsWith('messages://') || href.startsWith('mailto:') || href.startsWith('http://') || href.startsWith('https://')) {
    return href
  }
  return undefined
}

function parseChannelList(value: unknown): InfoChannel[] {
  if (value === undefined) return emptyChannels().channels
  if (!Array.isArray(value)) throw new Error('Channels could not be read.')
  const channels: InfoChannel[] = []
  for (const entry of value) {
    if (channels.length >= CHANNEL_LIMIT) break
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
    const record = entry as Record<string, unknown>
    const id = readChannelId(record.id)
    if (!id || channels.some((channel) => channel.id === id)) continue
    const label =
      typeof record.label === 'string' && record.label.trim()
        ? record.label.trim().slice(0, 40)
        : labelForChannel(id)
    const href = readHref(record.href)
    channels.push({ id, label, count: readCount(record.count, 0), ...(href ? { href } : {}) })
  }
  return channels
}

function readChannelId(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const cleaned = value.trim().toLowerCase().replace(/\s+/g, '')
  if (!/^[a-z0-9][a-z0-9:_-]{0,39}$/.test(cleaned)) return null
  return cleaned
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
