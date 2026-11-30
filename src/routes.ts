export type Route =
  | { name: 'home' }
  | { name: 'archive' }
  | { name: 'goal'; id: string }

export function parseHash(hash: string): Route {
  const path = (hash.startsWith('#') ? hash.slice(1) : hash) || '/'
  if (path === '/' || path === '') return { name: 'home' }
  if (path === '/archive') return { name: 'archive' }
  const match = /^\/goal\/([^/]+)$/.exec(path)
  if (match?.[1]) return { name: 'goal', id: decodeURIComponent(match[1]) }
  return { name: 'home' }
}

export function hrefFor(route: Route): string {
  if (route.name === 'home') return '#/'
  if (route.name === 'archive') return '#/archive'
  return `#/goal/${encodeURIComponent(route.id)}`
}
