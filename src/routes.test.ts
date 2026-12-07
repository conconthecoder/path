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
    expect(parseHash('#/archive')).toEqual({ name: 'archive' })
    expect(parseHash('#/activity')).toEqual({ name: 'activity' })
    expect(parseHash('#/settings')).toEqual({ name: 'settings' })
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
    expect(hrefFor({ name: 'archive' })).toBe('#/archive')
    expect(hrefFor({ name: 'activity' })).toBe('#/activity')
    expect(hrefFor({ name: 'settings' })).toBe('#/settings')
    expect(redirectHash('#/map')).toBe('#/graph')
    expect(redirectHash('#/home')).toBe('#/goals')
    expect(redirectHash('#/now')).toBeNull()
  })
})
