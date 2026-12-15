import { describe, expect, it } from 'vitest'
import { hrefFor, parseHash, redirectHash } from './routes.ts'

describe('parseHash', () => {
  it('reads Now, Goals, Graph, and the older routes', () => {
    expect(parseHash('')).toEqual({ name: 'now' })
    expect(parseHash('#/')).toEqual({ name: 'now' })
    expect(parseHash('#/now')).toEqual({ name: 'now' })
    expect(parseHash('#/goals')).toEqual({ name: 'goals' })
    expect(parseHash('#/graph')).toEqual({ name: 'graph' })
    expect(parseHash('#/map')).toEqual({ name: 'graph' })
    expect(parseHash('#/home')).toEqual({ name: 'goals' })
    expect(parseHash('#/archive')).toEqual({ name: 'settings', section: 'archive' })
    expect(parseHash('#/activity')).toEqual({ name: 'settings', section: 'activity' })
    expect(parseHash('#/settings')).toEqual({ name: 'settings', section: null })
    expect(parseHash('#/settings?key=secret')).toEqual({ name: 'settings', section: null })
    expect(parseHash('#/settings/archive')).toEqual({ name: 'settings', section: 'archive' })
    expect(parseHash('#/settings/export')).toEqual({ name: 'settings', section: 'export' })
    expect(parseHash('#/settings/import')).toEqual({ name: 'settings', section: 'import' })
    expect(parseHash('#/settings/missing')).toEqual({ name: 'now' })
    expect(parseHash('#/goal/abc')).toEqual({ name: 'goal', id: 'abc', graph: false })
    expect(parseHash('#/goal/abc/graph')).toEqual({ name: 'goal', id: 'abc', graph: true })
    expect(parseHash('#/goal/a%2Fb')).toEqual({ name: 'goal', id: 'a/b', graph: false })
    expect(parseHash('#/missing')).toEqual({ name: 'now' })
  })

  it('round-trips a goal href and redirects the old map', () => {
    const href = hrefFor({ name: 'goal', id: 'a/b' })
    expect(parseHash(href)).toEqual({ name: 'goal', id: 'a/b', graph: false })
    expect(parseHash(hrefFor({ name: 'goal', id: 'a/b', graph: true }))).toEqual({
      name: 'goal',
      id: 'a/b',
      graph: true,
    })
    expect(hrefFor({ name: 'home' })).toBe('#/goals')
    expect(hrefFor({ name: 'goals' })).toBe('#/goals')
    expect(hrefFor({ name: 'now' })).toBe('#/now')
    expect(hrefFor({ name: 'graph' })).toBe('#/graph')
    expect(hrefFor({ name: 'settings', section: null })).toBe('#/settings')
    expect(hrefFor({ name: 'settings', section: 'archive' })).toBe('#/settings/archive')
    expect(hrefFor({ name: 'settings', section: 'activity' })).toBe('#/settings/activity')
    expect(hrefFor({ name: 'settings', section: 'export' })).toBe('#/settings/export')
    expect(hrefFor({ name: 'settings', section: 'import' })).toBe('#/settings/import')
    expect(redirectHash('#/map')).toBe('#/graph')
    expect(redirectHash('#/home')).toBe('#/goals')
    expect(redirectHash('#/archive')).toBe('#/settings/archive')
    expect(redirectHash('#/activity')).toBe('#/settings/activity')
    expect(redirectHash('#/settings/archive')).toBeNull()
    expect(redirectHash('#/now')).toBeNull()
  })
})
