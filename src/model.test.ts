import { describe, expect, it } from 'vitest'
import {
  createGoal,
  formatTarget,
  moveItem,
  nextStep,
  parseBackup,
  progressOf,
  readBackup,
  toBackup,
  type Goal,
  type Step,
} from './model.ts'

function step(partial: Partial<Step> & Pick<Step, 'id' | 'title'>): Step {
  return { done: false, ...partial }
}

function goal(partial: Partial<Goal> & Pick<Goal, 'id' | 'title'>): Goal {
  return {
    why: '',
    targetDate: null,
    steps: [],
    archived: false,
    createdAt: '2026-11-30T00:00:00.000Z',
    ...partial,
  }
}

describe('progressOf', () => {
  it('is empty when a goal has no steps', () => {
    expect(progressOf(goal({ id: 'g', title: 'Run' }))).toEqual({ done: 0, total: 0, ratio: 0 })
  })

  it('counts checked steps', () => {
    const result = progressOf(
      goal({
        id: 'g',
        title: 'Run',
        steps: [step({ id: 'a', title: 'Shoes', done: true }), step({ id: 'b', title: 'Route' })],
      }),
    )
    expect(result).toEqual({ done: 1, total: 2, ratio: 0.5 })
  })
})

describe('nextStep', () => {
  it('skips steps that are already done', () => {
    const found = nextStep(
      goal({
        id: 'g',
        title: 'Run',
        steps: [
          step({ id: 'a', title: 'Shoes', done: true }),
          step({ id: 'b', title: 'Route' }),
          step({ id: 'c', title: 'Race' }),
        ],
      }),
    )
    expect(found?.title).toBe('Route')
  })

  it('is empty when every step is done', () => {
    expect(
      nextStep(goal({ id: 'g', title: 'Run', steps: [step({ id: 'a', title: 'Shoes', done: true })] })),
    ).toBeUndefined()
  })
})

describe('moveItem', () => {
  it('reorders toward either end', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a'])
    expect(moveItem(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b'])
  })

  it('leaves the list alone when the move is out of range', () => {
    const items = ['a', 'b', 'c']
    expect(moveItem(items, 1, 1)).toBe(items)
    expect(moveItem(items, -1, 0)).toBe(items)
    expect(moveItem(items, 0, 4)).toBe(items)
  })
})

describe('formatTarget', () => {
  const now = new Date(2026, 10, 30)

  it('describes today, tomorrow, and a later year', () => {
    expect(formatTarget('2026-11-30', now)).toEqual({ date: 'Nov 30', relative: 'today' })
    expect(formatTarget('2026-12-01', now)).toEqual({ date: 'Dec 1', relative: 'tomorrow' })
    expect(formatTarget('2026-11-29', now)).toEqual({ date: 'Nov 29', relative: 'yesterday' })
    expect(formatTarget('2027-01-02', now)).toEqual({ date: 'Jan 2, 2027', relative: 'in 33 days' })
    expect(formatTarget('2026-11-27', now)).toEqual({ date: 'Nov 27', relative: '3 days ago' })
  })

  it('rejects a date that is not real', () => {
    expect(formatTarget('2026-02-29', now)).toBeNull()
    expect(formatTarget('2026-04-31', now)).toBeNull()
  })
})

describe('parseBackup', () => {
  it('round-trips a backup', () => {
    const goals = [
      goal({
        id: 'g1',
        title: 'Finish the thesis draft',
        why: 'so the spring is calm',
        targetDate: '2027-04-18',
        steps: [step({ id: 's1', title: 'Outline the chapters', done: true })],
      }),
    ]
    const backup = toBackup(goals, new Date('2026-11-30T12:00:00.000Z'))
    expect(parseBackup(JSON.parse(JSON.stringify(backup)))).toEqual(goals)
    expect(readBackup(`\uFEFF${JSON.stringify(backup)}`)).toEqual(goals)
  })

  it('rejects a file that is not a backup', () => {
    expect(() => parseBackup(null)).toThrow(/isn’t a Path backup/)
    expect(() => parseBackup({ app: 'path', version: 2, goals: [] })).toThrow(/different version/)
    expect(() => parseBackup({ app: 'other', version: 1, goals: [] })).toThrow(/isn’t a Path backup/)
    expect(() => readBackup('{')).toThrow(/isn’t a Path backup/)
  })

  it('rejects a goal with a bad date or an empty name', () => {
    const base = {
      app: 'path',
      version: 1,
      goals: [
        {
          id: 'g',
          title: 'Run',
          targetDate: '2025-02-29',
          steps: [],
        },
      ],
    }
    expect(() => parseBackup(base)).toThrow(/isn’t a real date/)
    expect(() =>
      parseBackup({
        app: 'path',
        version: 1,
        goals: [{ id: 'g', title: '   ', steps: [] }],
      }),
    ).toThrow(/missing a name/)
  })

  it('trims a goal when it is created', () => {
    const created = createGoal({
      title: '  Run a half marathon  ',
      why: '  to feel steady \n not just busy ',
      targetDate: '2026-13-01',
    })
    expect(created.title).toBe('Run a half marathon')
    expect(created.why).toBe('to feel steady not just busy')
    expect(created.targetDate).toBeNull()
    expect(created.steps).toEqual([])
    expect(created.archived).toBe(false)
  })
})
