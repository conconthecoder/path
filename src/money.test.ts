import { describe, expect, it } from 'vitest'
import { CURRENT_MONEY } from './money.ts'

describe('CURRENT_MONEY', () => {
  it('is the placeholder balance shown on Now', () => {
    expect(CURRENT_MONEY).toBe(74)
  })
})
