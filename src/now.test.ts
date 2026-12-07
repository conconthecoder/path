import { describe, expect, it } from 'vitest'
import { emptyNow, pruneNow, type Goal, type NowBoard, type Step } from './model.ts'
import { addToNow, isFocusable, listFocusable, promoteToPrimary, removeFromNow, swapNow } from './now.ts'

function step(partial: Partial<Step> & Pick<Step, 'id' | 'title'>): Step {
  return {
    status: 'not-started',
    dependsOn: [],
    x: null,
    y: null,
    hours: null,
    source: 'app',
    updatedAt: '2026-12-01T00:00:00.000Z',
    updatedBy: 'app',
    ...partial,
  }
}

function goal(partial: Partial<Goal> & Pick<Goal, 'id' | 'title'>): Goal {
  return {
    why: '',
    targetDate: null,
    category: '',
    priority: 'none',
    nature: null,
    area: null,
    steps: [],
    archived: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    source: 'app',
    updatedAt: '2026-12-01T00:00:00.000Z',
    updatedBy: 'app',
    ...partial,
  }
}

function board(partial: Partial<NowBoard> = {}): NowBoard {
  return { ...emptyNow(), ...partial }
}

describe('Now slots', () => {
  it('fills the one primary slot and refuses a second primary', () => {
    const first = addToNow(board(), 'a', 'primary')
    expect(first.primary).toBe('a')
    expect(addToNow(first, 'b', 'primary')).toBe(first)
    expect(addToNow(first, 'a', 'primary')).toBe(first)
  })

  it('keeps at most three secondary steps and refuses duplicates', () => {
    let next = board({ primary: 'p' })
    next = addToNow(next, 'a', 'secondary')
    next = addToNow(next, 'b', 'secondary')
    next = addToNow(next, 'c', 'secondary')
    expect(next.secondary).toEqual(['a', 'b', 'c'])
    expect(addToNow(next, 'd', 'secondary')).toBe(next)
    expect(addToNow(next, 'b', 'secondary')).toBe(next)
    expect(addToNow(next, 'p', 'secondary')).toBe(next)
  })

  it('moves a secondary step into primary and parks the old primary', () => {
    const start = board({ primary: 'p', secondary: ['a', 'b'] })
    expect(promoteToPrimary(start, 'b')).toEqual({ ...start, primary: 'b', secondary: ['a', 'p'] })
    expect(promoteToPrimary(board({ secondary: ['a'] }), 'a')).toMatchObject({ primary: 'a', secondary: [] })
    expect(promoteToPrimary(start, 'missing')).toBe(start)
  })

  it('swaps any two occupied slots and removes a step', () => {
    const start = board({ primary: 'p', secondary: ['a', 'b'] })
    expect(swapNow(start, 'p', 'a')).toMatchObject({ primary: 'a', secondary: ['p', 'b'] })
    expect(swapNow(start, 'a', 'b')).toMatchObject({ primary: 'p', secondary: ['b', 'a'] })
    expect(swapNow(start, 'a', 'missing')).toBe(start)
    expect(removeFromNow(start, 'a')).toMatchObject({ primary: 'p', secondary: ['b'] })
    expect(removeFromNow(start, 'p').primary).toBeNull()
    expect(removeFromNow(start, 'missing')).toBe(start)
  })

  it('drops done, archived, and missing steps when the board is saved', () => {
    const goals = [
      goal({
        id: 'g',
        title: 'Run',
        steps: [step({ id: 'live', title: 'Go' }), step({ id: 'done', title: 'Shoes', status: 'done' })],
      }),
      goal({
        id: 'old',
        title: 'Old',
        archived: true,
        steps: [step({ id: 'archived', title: 'Pack' })],
      }),
    ]
    const pruned = pruneNow(board({ primary: 'done', secondary: ['live', 'archived', 'missing', 'live'] }), goals)
    expect(pruned.primary).toBeNull()
    expect(pruned.secondary).toEqual(['live'])
  })

  it('offers in-progress and unblocked steps, not blocked, done, or archived ones', () => {
    const steps = [
      step({ id: 'ready', title: 'Ready' }),
      step({ id: 'doing', title: 'Doing', status: 'in-progress' }),
      step({ id: 'wait', title: 'Wait', dependsOn: ['ready'] }),
      step({ id: 'done', title: 'Done', status: 'done' }),
      step({ id: 'parked', title: 'Parked', status: 'blocked' }),
    ]
    const current = goal({ id: 'g', title: 'Thesis', steps })
    const archived = goal({
      id: 'a',
      title: 'Old',
      archived: true,
      steps: [step({ id: 'aside', title: 'Aside', status: 'in-progress' })],
    })
    expect(isFocusable(current, steps[0]!)).toBe(true)
    expect(isFocusable(current, steps[1]!)).toBe(true)
    expect(isFocusable(current, steps[2]!)).toBe(false)
    expect(listFocusable([current, archived]).map((row) => row.step.id)).toEqual(['ready', 'doing'])
  })
})
