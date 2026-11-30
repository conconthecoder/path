import { describe, expect, it } from 'vitest'
import { hrefFor, parseHash } from './routes.ts'

describe('parseHash', () => {
  it('reads the home, archive, and goal routes', () => {
    expect(parseHash('')).toEqual({ name: 'home' })
    expect(parseHash('#/')).toEqual({ name: 'home' })
    expect(parseHash('#/archive')).toEqual({ name: 'archive' })
    expect(parseHash('#/goal/abc')).toEqual({ name: 'goal', id: 'abc' })
    expect(parseHash('#/goal/a%2Fb')).toEqual({ name: 'goal', id: 'a/b' })
    expect(parseHash('#/missing')).toEqual({ name: 'home' })
  })

  it('round-trips a goal href', () => {
    const href = hrefFor({ name: 'goal', id: 'a/b' })
    expect(parseHash(href)).toEqual({ name: 'goal', id: 'a/b' })
    expect(hrefFor({ name: 'archive' })).toBe('#/archive')
  })
})
