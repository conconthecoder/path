import { describe, expect, it } from 'vitest'
import { hrefFor, parseHash } from './routes.ts'

describe('parseHash', () => {
  it('reads the home, archive, and goal routes', () => {
    expect(parseHash('')).toEqual({ name: 'home' })
    expect(parseHash('#/')).toEqual({ name: 'home' })
    expect(parseHash('#/archive')).toEqual({ name: 'archive' })
    expect(parseHash('#/now')).toEqual({ name: 'now' })
    expect(parseHash('#/map')).toEqual({ name: 'map' })
    expect(parseHash('#/activity')).toEqual({ name: 'activity' })
    expect(parseHash('#/settings')).toEqual({ name: 'settings' })
    expect(parseHash('#/goal/abc')).toEqual({ name: 'goal', id: 'abc', graph: false })
    expect(parseHash('#/goal/abc/graph')).toEqual({ name: 'goal', id: 'abc', graph: true })
    expect(parseHash('#/goal/a%2Fb')).toEqual({ name: 'goal', id: 'a/b', graph: false })
    expect(parseHash('#/missing')).toEqual({ name: 'home' })
  })

  it('round-trips a goal href', () => {
    const href = hrefFor({ name: 'goal', id: 'a/b' })
    expect(parseHash(href)).toEqual({ name: 'goal', id: 'a/b', graph: false })
    expect(parseHash(hrefFor({ name: 'goal', id: 'a/b', graph: true }))).toEqual({
      name: 'goal',
      id: 'a/b',
      graph: true,
    })
    expect(hrefFor({ name: 'archive' })).toBe('#/archive')
    expect(hrefFor({ name: 'now' })).toBe('#/now')
    expect(hrefFor({ name: 'activity' })).toBe('#/activity')
    expect(hrefFor({ name: 'settings' })).toBe('#/settings')
  })
})
