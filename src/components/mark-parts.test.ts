import { describe, expect, it } from 'vitest'
import { markParts } from './mark-parts.ts'
import type { HeaderPlace } from '../modes.ts'

const places: HeaderPlace[] = ['now', 'goals', 'graph', 'settings']

describe('logo pieces', () => {
  it('keeps one clip of the same mark for each header mode', () => {
    expect(markParts.map((part) => part.id)).toEqual(places)
    for (const part of markParts) {
      expect(part.d.startsWith('M')).toBe(true)
      expect(part.d.endsWith('Z')).toBe(true)
      expect(part.d.length).toBeGreaterThan(80)
    }
  })
})
