import { describe, expect, it } from 'vitest'
import { GOAL_ORDER_KEY, featuredReason, goalOrderLabel, loadGoalOrder, orderGoals, saveGoalOrder } from './goal-order.ts'
import type { Goal } from './model.ts'

function goal(partial: Partial<Goal> & Pick<Goal, 'id' | 'title'>): Goal {
  return {
    why: '',
    targetDate: null,
    category: '',
    priority: 'none',
    nature: null,
    steps: [],
    archived: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    source: 'app',
    updatedAt: '2026-12-01T00:00:00.000Z',
    updatedBy: 'app',
    ...partial,
  }
}

describe('orderGoals', () => {
  const goals = [
    goal({ id: 'b', title: 'Low', priority: 'low', updatedAt: '2026-12-09T00:00:00.000Z' }),
    goal({ id: 'a', title: 'Old high', priority: 'high', updatedAt: '2026-12-02T00:00:00.000Z' }),
    goal({ id: 'c', title: 'New high', priority: 'high', updatedAt: '2026-12-08T00:00:00.000Z' }),
    goal({ id: 'd', title: 'Medium', priority: 'medium', updatedAt: '2026-12-11T00:00:00.000Z' }),
    goal({ id: 'e', title: 'None', priority: 'none', updatedAt: '2026-12-12T00:00:00.000Z' }),
    goal({ id: 'f', title: 'Newer none', priority: 'none', updatedAt: '2026-12-13T00:00:00.000Z' }),
  ]

  it('defaults the list to most recently updated', () => {
    expect(orderGoals(goals, 'recent').map((item) => item.id)).toEqual(['f', 'e', 'd', 'b', 'c', 'a'])
    expect(goalOrderLabel('recent')).toBe('Most recent')
    expect(featuredReason('recent')).toBe('Most recent')
  })

  it('breaks most-recent ties by id', () => {
    const tied = [
      goal({ id: 'b', title: 'B', updatedAt: '2026-12-04T00:00:00.000Z' }),
      goal({ id: 'a', title: 'A', updatedAt: '2026-12-04T00:00:00.000Z' }),
    ]
    expect(orderGoals(tied, 'recent').map((item) => item.id)).toEqual(['a', 'b'])
  })

  it('takes the first five by priority, with recent updates winning ties', () => {
    expect(orderGoals(goals, 'priority').map((item) => item.id)).toEqual(['c', 'a', 'd', 'b', 'f'])
    expect(goalOrderLabel('priority')).toBe('Top 5 by priority')
    expect(featuredReason('priority')).toBe('Highest priority')
  })

  it('keeps a short priority list when fewer than five match', () => {
    expect(orderGoals(goals.slice(0, 2), 'priority').map((item) => item.id)).toEqual(['a', 'b'])
  })
})

describe('goal order preference', () => {
  it('reads a saved choice and falls back to most recent', () => {
    const store = new Map<string, string>([[GOAL_ORDER_KEY, 'priority']])
    expect(loadGoalOrder((key) => store.get(key) ?? null)).toBe('priority')
    expect(loadGoalOrder(() => null)).toBe('recent')
    expect(loadGoalOrder(() => 'newest')).toBe('recent')
    expect(loadGoalOrder(() => { throw new Error('blocked') })).toBe('recent')
  })

  it('writes the choice locally', () => {
    const store = new Map<string, string>()
    saveGoalOrder('priority', (key, value) => store.set(key, value))
    expect(store.get(GOAL_ORDER_KEY)).toBe('priority')
    saveGoalOrder('recent', (key, value) => store.set(key, value))
    expect(store.get(GOAL_ORDER_KEY)).toBe('recent')
  })
})
