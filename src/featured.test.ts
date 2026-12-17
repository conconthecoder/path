import { describe, expect, it } from 'vitest'
import { featuredStepPreview, pickFeaturedGoal, summarizeWhy } from './featured.ts'
import type { Goal, Step } from './model.ts'

function step(partial: Partial<Step> & Pick<Step, 'id' | 'title'>): Step {
  return {
    status: 'not-started',
    parentId: null,
    blocksChildren: false,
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
    steps: [],
    archived: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    source: 'app',
    updatedAt: '2026-12-01T00:00:00.000Z',
    updatedBy: 'app',
    ...partial,
  }
}

describe('featured goal', () => {
  it('picks the highest priority, then in progress, then the latest update', () => {
    const chosen = pickFeaturedGoal([
      goal({ id: 'low', title: 'Low', priority: 'low', updatedAt: '2026-12-10T00:00:00.000Z' }),
      goal({
        id: 'idle',
        title: 'Idle high',
        priority: 'high',
        updatedAt: '2026-12-09T00:00:00.000Z',
      }),
      goal({
        id: 'doing',
        title: 'Doing',
        priority: 'high',
        updatedAt: '2026-12-02T00:00:00.000Z',
        steps: [step({ id: 's', title: 'Write', status: 'in-progress' })],
      }),
      goal({ id: 'old', title: 'Old', priority: 'high', updatedAt: '2026-12-01T00:00:00.000Z' }),
      goal({ id: 'aside', title: 'Aside', priority: 'high', archived: true, updatedAt: '2026-12-12T00:00:00.000Z' }),
    ])
    expect(chosen?.id).toBe('doing')
  })

  it('uses the latest update when priority and progress match', () => {
    const chosen = pickFeaturedGoal([
      goal({ id: 'older', title: 'Older', priority: 'medium', updatedAt: '2026-12-01T00:00:00.000Z' }),
      goal({ id: 'newer', title: 'Newer', priority: 'medium', updatedAt: '2026-12-08T00:00:00.000Z' }),
    ])
    expect(chosen?.id).toBe('newer')
  })

  it('returns nothing when every goal is archived', () => {
    expect(pickFeaturedGoal([goal({ id: 'a', title: 'A', archived: true })])).toBeNull()
  })

  it('keeps a short why and cuts a long one on a word', () => {
    expect(summarizeWhy('  A quiet   reason. ')).toBe('A quiet reason.')
    expect(summarizeWhy('')).toBe('')
    const long = 'Ship the first version of the writing practice so the week has a place to land and the rest can wait'
    const summary = summarizeWhy(long, 48)
    expect(summary.endsWith('…')).toBe(true)
    expect(summary.length).toBeLessThanOrEqual(49)
    expect(summary.includes('  ')).toBe(false)
    expect(long.startsWith(summary.slice(0, -1))).toBe(true)
  })

  it('lists in-progress steps before ready ones and counts the rest', () => {
    const preview = featuredStepPreview(
      goal({
        id: 'g',
        title: 'Write',
        steps: [
          step({ id: 'done', title: 'Outline', status: 'done' }),
          step({ id: 'next', title: 'Edit', status: 'not-started' }),
          step({ id: 'wait', title: 'Publish', status: 'not-started', dependsOn: ['next'] }),
          step({ id: 'now', title: 'Draft', status: 'in-progress' }),
          step({ id: 'also', title: 'Notes', status: 'in-progress' }),
          step({ id: 'later', title: 'Share', status: 'not-started' }),
          step({ id: 'extra', title: 'Rest', status: 'not-started' }),
        ],
      }),
      4,
    )
    expect(preview.steps.map((item) => item.id)).toEqual(['now', 'also', 'next', 'later'])
    expect(preview.steps.map((item) => item.status)).toEqual(['in-progress', 'in-progress', 'not-started', 'not-started'])
    expect(preview.more).toBe(3)
  })
})
