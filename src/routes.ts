export type Route =
  | { name: 'home' }
  | { name: 'archive' }
  | { name: 'now' }
  | { name: 'map' }
  | { name: 'activity' }
  | { name: 'settings' }
  | { name: 'goal'; id: string; graph?: boolean }

export function parseHash(hash: string): Route {
  const path = (hash.startsWith('#') ? hash.slice(1) : hash) || '/'
  if (path === '/' || path === '') return { name: 'home' }
  if (path === '/archive') return { name: 'archive' }
  if (path === '/now') return { name: 'now' }
  if (path === '/map') return { name: 'map' }
  if (path === '/activity') return { name: 'activity' }
  if (path === '/settings') return { name: 'settings' }
  const match = /^\/goal\/([^/]+)(?:\/(graph))?$/.exec(path)
  if (match?.[1]) return { name: 'goal', id: decodeURIComponent(match[1]), graph: match[2] === 'graph' }
  return { name: 'home' }
}

export function hrefFor(route: Route): string {
  if (route.name === 'home') return '#/'
  if (route.name === 'archive') return '#/archive'
  if (route.name === 'now') return '#/now'
  if (route.name === 'map') return '#/map'
  if (route.name === 'activity') return '#/activity'
  if (route.name === 'settings') return '#/settings'
  const id = encodeURIComponent(route.id)
  return route.graph ? `#/goal/${id}/graph` : `#/goal/${id}`
}
