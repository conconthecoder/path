import type { Route } from './routes.ts'
import { hrefFor } from './routes.ts'
import { SYNC_ATTENTION } from './sync-once.ts'

/** Header modes. Append one to show it in the menu. */
export const MODES = [
  { id: 'now', label: 'Now', href: hrefFor({ name: 'now' }) },
  { id: 'goals', label: 'Goals', href: hrefFor({ name: 'goals' }) },
  { id: 'graph', label: 'Graph', href: hrefFor({ name: 'graph' }) },
] as const

export type ModeId = (typeof MODES)[number]['id']
export type HeaderPlace = ModeId | 'settings'

export function headerPlace(route: Route): HeaderPlace {
  if (route.name === 'now') return 'now'
  if (route.name === 'goals' || route.name === 'home' || route.name === 'goal') return 'goals'
  if (route.name === 'graph') return 'graph'
  return 'settings'
}

export function headerLabel(place: HeaderPlace): string {
  if (place === 'settings') return 'Settings'
  return MODES.find((mode) => mode.id === place)?.label ?? 'Now'
}

export function syncMenuLabel(status: 'local' | 'syncing' | 'synced' | 'offline' | 'error'): string {
  if (status === 'syncing') return 'Saving'
  if (status === 'error') return SYNC_ATTENTION
  if (status === 'offline') return 'Offline'
  return 'Saved'
}

export function stepMenuIndex(current: number, count: number, key: string): number | null {
  if (count <= 0) return null
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  if (key === 'ArrowDown') return current < 0 ? 0 : (current + 1) % count
  if (key === 'ArrowUp') return current < 0 ? count - 1 : (current - 1 + count) % count
  return null
}
