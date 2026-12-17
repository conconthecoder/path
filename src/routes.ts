export const SETTINGS_SECTIONS = ['archive', 'activity', 'export', 'import'] as const
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]

export type Route =
  | { name: 'now' }
  | { name: 'goals' }
  | { name: 'home' }
  | { name: 'graph' }
  | { name: 'settings'; section: SettingsSection | null }
  | { name: 'goal'; id: string; graph?: boolean }

function hashPath(hash: string): string {
  const raw = (hash.startsWith('#') ? hash.slice(1) : hash) || '/'
  return raw.split('?')[0] || '/'
}

function settingsSection(value: string): SettingsSection | null {
  return (SETTINGS_SECTIONS as readonly string[]).includes(value) ? (value as SettingsSection) : null
}

export function parseHash(hash: string): Route {
  const path = hashPath(hash)
  if (path === '/' || path === '' || path === '/now') return { name: 'now' }
  if (path === '/goals' || path === '/home') return { name: 'goals' }
  if (path === '/graph' || path === '/map') return { name: 'graph' }
  if (path === '/archive') return { name: 'settings', section: 'archive' }
  if (path === '/activity') return { name: 'settings', section: 'activity' }
  if (path === '/settings') return { name: 'settings', section: null }
  const settings = /^\/settings\/([^/]+)$/.exec(path)
  if (settings?.[1]) {
    const section = settingsSection(settings[1])
    if (section) return { name: 'settings', section }
  }
  const match = /^\/goal\/([^/]+)(?:\/(graph))?$/.exec(path)
  if (match?.[1]) return { name: 'goal', id: decodeURIComponent(match[1]), graph: match[2] === 'graph' }
  return { name: 'now' }
}

export function hrefFor(route: Route): string {
  if (route.name === 'now') return '#/now'
  if (route.name === 'home' || route.name === 'goals') return '#/goals'
  if (route.name === 'graph') return '#/graph'
  if (route.name === 'settings') return route.section ? `#/settings/${route.section}` : '#/settings'
  const id = encodeURIComponent(route.id)
  return route.graph ? `#/goal/${id}/graph` : `#/goal/${id}`
}

export function redirectHash(hash: string): string | null {
  const path = hashPath(hash)
  if (path === '/map') return '#/graph'
  if (path === '/home') return '#/goals'
  if (path === '/archive') return '#/settings/archive'
  if (path === '/activity') return '#/settings/activity'
  return null
}
