import { describe, expect, it } from 'vitest'
import {
  assertGoalCapacity,
  assertStepCapacity,
  blockingSteps,
  canLink,
  countStatuses,
  emptyNow,
  createGoal,
  effectiveStatus,
  formatTarget,
  GRAPH,
  LIMITS,
  layoutPositions,
  moveItem,
  nextStatus,
  nextStep,
  parseBackup,
  parseDocument,
  progressOf,
  readBackup,
  toBackup,
  withDependency,
  withoutDependency,
  type Goal,
  type Step,
} from './model.ts'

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
    updatedAt: '2026-11-30T00:00:00.000Z',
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
    createdAt: '2026-11-30T00:00:00.000Z',
    source: 'app',
    updatedAt: '2026-11-30T00:00:00.000Z',
    updatedBy: 'app',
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
        steps: [step({ id: 'a', title: 'Shoes', status: 'done' }), step({ id: 'b', title: 'Route' })],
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
          step({ id: 'a', title: 'Shoes', status: 'done' }),
          step({ id: 'b', title: 'Route' }),
          step({ id: 'c', title: 'Race' }),
        ],
      }),
    )
    expect(found?.title).toBe('Route')
  })

  it('is empty when every step is done', () => {
    expect(
      nextStep(goal({ id: 'g', title: 'Run', steps: [step({ id: 'a', title: 'Shoes', status: 'done' })] })),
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
        steps: [step({ id: 's1', title: 'Outline the chapters', status: 'done' })],
      }),
    ]
    const backup = toBackup(goals, new Date('2026-11-30T12:00:00.000Z'))
    expect(parseBackup(JSON.parse(JSON.stringify(backup)))).toEqual(goals)
    expect(readBackup(`\uFEFF${JSON.stringify(backup)}`).goals).toEqual(goals)
  })

  it('rejects a file that is not a backup', () => {
    expect(() => parseBackup(null)).toThrow(/isn’t a Path backup/)
    expect(() => parseBackup({ app: 'path', version: 4, goals: [] })).toThrow(/different version/)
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
    expect(created.source).toBe('app')
    expect(created.updatedBy).toBe('app')
    expect(created.updatedAt).toBe(created.createdAt)
  })

  it('keeps a source and fills one in when a backup has none', () => {
    const kept = parseBackup({
      app: 'path',
      version: 2,
      goals: [
        {
          id: 'g',
          title: 'Run',
          source: 'Mark',
          updatedBy: 'agent:grokbot',
          steps: [{ id: 's', title: 'Go', status: 'not-started', source: 'agent:t3' }],
        },
      ],
    })
    expect(kept[0]).toMatchObject({ source: 'mark', updatedBy: 'agent:grokbot' })
    expect(kept[0]?.steps[0]).toMatchObject({ source: 'agent:t3', updatedBy: 'agent:t3' })

    const filled = parseBackup({
      app: 'path',
      version: 2,
      goals: [{ id: 'g', title: 'Run', createdAt: '2026-11-30T00:00:00.000Z', steps: [] }],
    })
    expect(filled[0]).toMatchObject({
      source: 'app',
      updatedBy: 'app',
      updatedAt: '2026-11-30T00:00:00.000Z',
    })
  })

  it('refuses another goal or step once the limit is reached', () => {
    expect(() => assertGoalCapacity(LIMITS.goals)).toThrow(/more goals/)
    expect(() => assertGoalCapacity(LIMITS.goals - 1)).not.toThrow()
    expect(() => assertStepCapacity(LIMITS.steps)).toThrow(/more steps/)
  })

  it('migrates a version 1 backup that only knows done', () => {
    const goals = parseBackup({
      app: 'path',
      version: 1,
      goals: [
        {
          id: 'g',
          title: 'Thesis',
          steps: [
            { id: 'a', title: 'Outline', done: true },
            { id: 'b', title: 'Draft', done: false, dependsOn: ['missing', 'a', 'a'] },
          ],
        },
      ],
    })
    expect(goals[0]?.steps[0]).toMatchObject({
      status: 'done',
      dependsOn: [],
      x: null,
      y: null,
      hours: null,
      source: 'app',
      updatedBy: 'app',
    })
    expect(goals[0]?.steps[1]).toMatchObject({ status: 'not-started', dependsOn: ['a'], source: 'app' })
    expect(goals[0]).toMatchObject({ source: 'app', updatedBy: 'app', category: '', priority: 'none', nature: null })
    expect(toBackup(goals).version).toBe(3)
  })

  it('migrates older backups with empty tags and an empty Now board', () => {
    const migrated = parseDocument({
      app: 'path',
      version: 2,
      goals: [
        {
          id: 'g',
          title: 'Run',
          steps: [{ id: 's', title: 'Go', status: 'done' }],
        },
      ],
    })
    expect(migrated.goals[0]).toMatchObject({ category: '', priority: 'none', nature: null })
    expect(migrated.now).toMatchObject({ primary: null, secondary: [] })

    const current = parseDocument({
      app: 'path',
      version: 3,
      goals: [
        {
          id: 'g',
          title: 'Run',
          category: '  Health  ',
          priority: 'high',
          nature: 'practical',
          steps: [
            { id: 's', title: 'Go', status: 'in-progress' },
            { id: 't', title: 'Rest', status: 'not-started' },
          ],
        },
      ],
      now: { primary: 's', secondary: ['t', 's', 'missing', 't', 'extra', 'another'], priority: 'nope' },
    })
    expect(current.goals[0]).toMatchObject({ category: 'Health', priority: 'high', nature: 'practical' })
    expect(current.now.primary).toBe('s')
    expect(current.now.secondary).toEqual(['t'])

    const unknown = parseDocument({
      app: 'path',
      version: 1,
      goals: [{ id: 'g', title: 'Run', priority: 'urgent', nature: 'poetic', steps: [] }],
    })
    expect(unknown.goals[0]?.priority).toBe('none')
    expect(unknown.goals[0]?.nature).toBeNull()
  })
})

describe('dependencies', () => {
  const steps = [
    step({ id: 'a', title: 'Question' }),
    step({ id: 'b', title: 'Outline', dependsOn: ['a'] }),
    step({ id: 'c', title: 'Methods', status: 'in-progress', dependsOn: ['b'] }),
    step({ id: 'd', title: 'Send', dependsOn: ['c'] }),
  ]

  it('blocks a step while any dependency is unfinished', () => {
    expect(effectiveStatus(steps[1]!, steps)).toBe('blocked')
    expect(effectiveStatus(steps[2]!, steps)).toBe('blocked')
    const unblocked = steps.map((item) => (item.id === 'a' ? { ...item, status: 'done' as const } : item))
    expect(effectiveStatus(unblocked[1]!, unblocked)).toBe('not-started')
    const writing = unblocked.map((item) => (item.id === 'b' ? { ...item, status: 'done' as const } : item))
    expect(effectiveStatus(writing[2]!, writing)).toBe('in-progress')
  })

  it('keeps a manual block after the dependencies are done', () => {
    const parked = [
      step({ id: 'a', title: 'Question', status: 'done' }),
      step({ id: 'b', title: 'Outline', status: 'blocked', dependsOn: ['a'] }),
    ]
    expect(effectiveStatus(parked[1]!, parked)).toBe('blocked')
    expect(countStatuses(goal({ id: 'g', title: 'Thesis', steps: parked })).blocked).toBe(1)
  })

  it('lets the next step skip blocked work and prefer what is in progress', () => {
    const waiting = steps.map((item) => (item.id === 'a' ? { ...item, status: 'blocked' as const } : item))
    expect(nextStep(goal({ id: 'g', title: 'Thesis', steps: waiting }))).toBeUndefined()
    const started = steps.map((item) =>
      item.id === 'a' || item.id === 'b' ? { ...item, status: 'done' as const } : item,
    )
    expect(nextStep(goal({ id: 'g', title: 'Thesis', steps: started }))?.id).toBe('c')
    const mixed = [
      step({ id: 'later', title: 'Later' }),
      step({ id: 'now', title: 'Now', status: 'in-progress' }),
    ]
    expect(nextStep(goal({ id: 'g', title: 'Thesis', steps: mixed }))?.id).toBe('now')
  })

  it('refuses a dependency that would loop', () => {
    expect(canLink(steps, 'a', 'c')).toBe(false)
    expect(canLink(steps, 'c', 'c')).toBe(false)
    expect(withDependency(steps, 'a', 'd')).toBe(steps)
    expect(canLink(steps, 'c', 'a')).toBe(true)
    const linked = withDependency(steps, 'c', 'a')
    expect(linked.find((item) => item.id === 'c')?.dependsOn).toEqual(['b', 'a'])
    expect(withoutDependency(linked, 'c', 'b').find((item) => item.id === 'c')?.dependsOn).toEqual(['a'])
  })

  it('lays steps out so a dependency sits before the step that waits', () => {
    const positions = layoutPositions(steps)
    expect(positions.get('a')?.x).toBe(GRAPH.origin)
    expect(positions.get('b')!.x).toBeGreaterThan(positions.get('a')!.x)
    expect(positions.get('c')!.x).toBeGreaterThan(positions.get('b')!.x)
    expect(positions.get('a')?.y).toBe(positions.get('b')?.y)
  })
})

describe('nested steps', () => {
  const steps = [
    step({ id: 'gate', title: 'Gate' }),
    step({ id: 'parent', title: 'Draft', dependsOn: ['gate'] }),
    step({ id: 'child', title: 'Opening', parentId: 'parent' }),
    step({ id: 'leaf', title: 'Close', parentId: 'parent', status: 'done' }),
    step({ id: 'other', title: 'Notes', dependsOn: ['child'] }),
  ]

  it('loads a backup that has no parent or blocksChildren', () => {
    const goals = parseBackup({
      app: 'path',
      version: 3,
      goals: [{ id: 'g', title: 'Run', steps: [{ id: 's', title: 'Go', status: 'not-started' }] }],
    })
    expect(goals[0]?.steps[0]).toMatchObject({ parentId: null, blocksChildren: false })
  })

  it('keeps a parent and a sub-step through export and import', () => {
    const goals = [
      goal({
        id: 'g',
        title: 'Write',
        steps: [step({ id: 'p', title: 'Draft', blocksChildren: true }), step({ id: 'c', title: 'Page', parentId: 'p' })],
      }),
    ]
    const restored = parseDocument(JSON.parse(JSON.stringify(toBackup(goals))))
    expect(restored.goals[0]?.steps.map((item) => [item.id, item.parentId, item.blocksChildren])).toEqual([
      ['p', null, true],
      ['c', 'p', false],
    ])
  })

  it('counts a parent done when its sub-steps are done, and progress uses leaves', () => {
    const open = goal({ id: 'g', title: 'Write', steps })
    expect(progressOf(open)).toEqual({ done: 1, total: 4, ratio: 0.25 })
    const finished = steps.map((item) => (item.id === 'child' ? { ...item, status: 'done' as const } : item))
    expect(effectiveStatus(finished[1]!, finished)).toBe('blocked')
    const unblocked = finished.map((item) => (item.id === 'gate' ? { ...item, status: 'done' as const } : item))
    expect(effectiveStatus(unblocked.find((item) => item.id === 'parent')!, unblocked)).toBe('done')
  })

  it('lets a parent’s blockers stop only the parent until it opts in', () => {
    expect(effectiveStatus(steps[2]!, steps)).toBe('not-started')
    expect(blockingSteps(steps[2]!, steps).map((item) => item.id)).toEqual([])
    const cascading = steps.map((item) => (item.id === 'parent' ? { ...item, blocksChildren: true } : item))
    expect(effectiveStatus(cascading[2]!, cascading)).toBe('blocked')
    expect(blockingSteps(cascading[2]!, cascading).map((item) => item.id)).toEqual(['gate'])
    expect(effectiveStatus(cascading[1]!, cascading)).toBe('blocked')
  })

  it('allows a dependency across levels and refuses one inside the same branch', () => {
    expect(steps.find((item) => item.id === 'other')?.dependsOn).toEqual(['child'])
    expect(canLink(steps, 'child', 'gate')).toBe(true)
    expect(canLink(steps, 'parent', 'child')).toBe(false)
    expect(canLink(steps, 'child', 'parent')).toBe(false)
  })

  it('groups a sub-step under its parent in the layout', () => {
    const positions = layoutPositions(steps)
    expect(positions.get('child')!.x).toBeGreaterThan(positions.get('parent')!.x)
    expect(positions.get('child')!.x - positions.get('parent')!.x).toBeLessThan(GRAPH.column)
    expect(positions.get('child')!.y).toBeGreaterThan(positions.get('parent')!.y)
  })
})

describe('daily list', () => {
  it('reads a backup that has no daily list', () => {
    expect(parseDocument({ app: 'path', version: 3, goals: [] }).days).toEqual([])
  })

  it('keeps a nested to-do through export and import', () => {
    const days = [
      {
        date: '2026-12-16',
        items: [
          {
            id: 'a',
            title: 'Call',
            done: false,
            parentId: null,
            updatedAt: '2026-12-16T00:00:00.000Z',
            updatedBy: 'app',
          },
          {
            id: 'b',
            title: 'Leave a message',
            done: false,
            parentId: 'a',
            updatedAt: '2026-12-16T00:00:00.000Z',
            updatedBy: 'app',
          },
        ],
      },
    ]
    const restored = parseDocument(JSON.parse(JSON.stringify(toBackup([], new Date('2026-12-16T12:00:00.000Z'), emptyNow(), days))))
    expect(restored.days[0]?.items.map((item) => [item.id, item.parentId])).toEqual([
      ['a', null],
      ['b', 'a'],
    ])
  })

  it('cycles a status', () => {
    expect(nextStatus('not-started')).toBe('in-progress')
    expect(nextStatus('in-progress')).toBe('blocked')
    expect(nextStatus('blocked')).toBe('done')
    expect(nextStatus('done')).toBe('not-started')
  })
})
