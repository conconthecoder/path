export type Route =
  | { name: 'now' }
  | { name: 'goals' }
  | { name: 'home' }
  | { name: 'graph' }
  | { name: 'archive' }
  | { name: 'activity' }
  | { name: 'history' }
  | { name: 'modeling' }
  | { name: 'cs' }
  | { name: 'money' }
  | { name: 'settings' }
  | { name: 'goal'; id: string; graph?: boolean }

export function parseHash(hash: string): Route {
  const raw = (hash.startsWith('#') ? hash.slice(1) : hash) || '/'
  const path = raw.split('?')[0] || '/'
  if (path === '/' || path === '' || path === '/now') return { name: 'now' }
  if (path === '/goals' || path === '/home') return { name: 'goals' }
  if (path === '/graph' || path === '/map') return { name: 'graph' }
  if (path === '/archive') return { name: 'archive' }
  if (path === '/activity') return { name: 'activity' }
  if (path === '/history') return { name: 'history' }
  if (path === '/modeling') return { name: 'modeling' }
  if (path === '/cs') return { name: 'cs' }
  if (path === '/money') return { name: 'money' }
  if (path === '/settings') return { name: 'settings' }
  const match = /^\/goal\/([^/]+)(?:\/(graph))?$/.exec(path)
  if (match?.[1]) return { name: 'goal', id: decodeURIComponent(match[1]), graph: match[2] === 'graph' }
  return { name: 'now' }
}

export function hrefFor(route: Route): string {
  if (route.name === 'now') return '#/now'
  if (route.name === 'home' || route.name === 'goals') return '#/goals'
  if (route.name === 'graph') return '#/graph'
  if (route.name === 'archive') return '#/archive'
  if (route.name === 'activity') return '#/activity'
  if (route.name === 'history') return '#/history'
  if (route.name === 'modeling') return '#/modeling'
  if (route.name === 'cs') return '#/cs'
  if (route.name === 'money') return '#/money'
  if (route.name === 'settings') return '#/settings'
  const id = encodeURIComponent(route.id)
  return route.graph ? `#/goal/${id}/graph` : `#/goal/${id}`
}

export function redirectHash(hash: string): string | null {
  const path = (hash.startsWith('#') ? hash.slice(1) : hash) || '/'
  if (path === '/map') return '#/graph'
  if (path === '/home') return '#/goals'
  return null
}
