import { describe, expect, it } from 'vitest'
import {
  PreconditionError,
  commit,
  deleteGoal,
  deleteStep,
  deleteTodo,
  emptyHub,
  importGoals,
  mergeHub,
  parseHubState,
  promoteTodo,
  replaceHub,
  restoreHub,
  setGoalArchived,
  setNowBoard,
  setStepStatus,
  upsertGoal,
  upsertPayout,
  upsertStep,
  upsertTodo,
  type BlobStore,
  type HubState,
} from './hub.ts'
import { LIMITS, emptyNow, todoVisible, type Goal, type Step } from './model.ts'
import { pruneSnapshots, rememberSnapshot, shiftUtcDay, type SnapshotArchive, type SnapshotMeta } from './snapshots.ts'

const at = (day: string) => new Date(`2026-12-${day}T00:00:00.000Z`)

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

function hub(partial: Partial<HubState> & Pick<HubState, 'goals'>): HubState {
  return { ...emptyHub(at('01')), revision: 1, ...partial }
}

function memoryStore(initial?: HubState): BlobStore & { current(): HubState } {
  let state = initial ?? emptyHub()
  let etag: string | null = initial ? 'e1' : null
  let version = initial ? 1 : 0
  return {
    current: () => state,
    async read() {
      return { state: structuredClone(state), etag }
    },
    async write(next, ifMatch) {
      if (ifMatch !== etag) throw new PreconditionError()
      version += 1
      etag = `e${version}`
      state = structuredClone(next)
      return { etag }
    },
  }
}

describe('hub writes', () => {
  it('adds a goal and a step, then refuses past the limit', () => {
    let state = upsertGoal(emptyHub(), { id: 'g', title: '  Run  ', why: 'steady', source: 'mark' }, 'mark', at('02'))
    expect(state.goals[0]).toMatchObject({ title: 'Run', source: 'mark', updatedBy: 'mark' })
    expect(state.revision).toBe(1)
    expect(state.activity[0]).toMatchObject({ action: 'upsert-goal', actor: 'mark', summary: 'Added “Run”' })

    state = upsertStep(state, { goalId: 'g', id: 's', title: 'Shoes', source: 'agent:t3' }, 'agent:t3', at('03'))
    expect(state.goals[0]?.steps[0]).toMatchObject({ title: 'Shoes', source: 'agent:t3', updatedBy: 'agent:t3' })

    state = upsertGoal(state, { id: 'g', title: 'Run' }, 'app', at('04'))
    expect(state.revision).toBe(2)
    expect(state.activity).toHaveLength(2)

    let full = emptyHub()
    for (let index = 0; index < LIMITS.goals; index += 1) {
      full = upsertGoal(full, { id: `g${index}`, title: `Goal ${index}` }, 'app', at('01'))
    }
    expect(() => upsertGoal(full, { title: 'One more' }, 'app', at('02'))).toThrow(/more goals/)

    let crowded = upsertGoal(emptyHub(), { id: 'g', title: 'Run' }, 'app', at('01'))
    for (let index = 0; index < LIMITS.steps; index += 1) {
      crowded = upsertStep(crowded, { goalId: 'g', id: `s${index}`, title: `Step ${index}` }, 'app', at('01'))
    }
    expect(() => upsertStep(crowded, { goalId: 'g', title: 'One more' }, 'app', at('02'))).toThrow(/more steps/)
  })

  it('sets status, archives, and deletes with an activity trail', () => {
    let state = upsertGoal(emptyHub(), { id: 'g', title: 'Thesis' }, 'app', at('01'))
    state = upsertStep(state, { goalId: 'g', id: 's', title: 'Outline' }, 'app', at('01'))
    state = setStepStatus(state, 'g', 's', 'done', 'exec', at('02'))
    expect(state.goals[0]?.steps[0]?.status).toBe('done')
    expect(state.activity.at(-1)).toMatchObject({ action: 'set-status', actor: 'exec', summary: 'Set “Outline” to done' })

    state = setStepStatus(state, 'g', 's', 'done', 'exec', at('03'))
    expect(state.activity.filter((entry) => entry.action === 'set-status')).toHaveLength(1)

    state = setGoalArchived(state, 'g', true, 'app', at('04'))
    expect(state.goals[0]?.archived).toBe(true)
    expect(state.activity.at(-1)?.action).toBe('archive-goal')

    state = deleteStep(state, 'g', 's', 'app', at('05'))
    expect(state.goals[0]?.steps).toEqual([])
    expect(state.tombstones.some((item) => item.kind === 'step' && item.id === 's')).toBe(true)

    state = deleteGoal(state, 'g', 'mark', at('06'))
    expect(state.goals).toEqual([])
    expect(state.tombstones.some((item) => item.kind === 'goal' && item.id === 'g')).toBe(true)
  })

  it('rejects a dependency cycle and a missing goal', () => {
    let state = upsertGoal(emptyHub(), { id: 'g', title: 'Thesis' }, 'app', at('01'))
    state = upsertStep(state, { goalId: 'g', id: 'a', title: 'Question' }, 'app', at('01'))
    state = upsertStep(state, { goalId: 'g', id: 'b', title: 'Outline', dependsOn: ['a'] }, 'app', at('01'))
    expect(() => upsertStep(state, { goalId: 'g', id: 'a', dependsOn: ['b'] }, 'app', at('02'))).toThrow(/depend on each other/)
    expect(() => upsertStep(state, { goalId: 'missing', title: 'Nope' }, 'app', at('02'))).toThrow(/not in the hub/)
    expect(() => setStepStatus(state, 'g', 'a', 'later' as 'done', 'app', at('02'))).toThrow(/Status must be/)
  })

  it('reads a stored hub and replaces it with the next revision', () => {
    const parsed = parseHubState({
      version: 2,
      goals: [{ id: 'g', title: 'Run', steps: [] }],
    })
    expect(parsed.goals[0]).toMatchObject({ source: 'app', updatedBy: 'app', category: '', priority: 'none', nature: null })
    expect(parsed.now).toMatchObject({ primary: null, secondary: [] })
    expect(parsed.version).toBe(4)
    expect(parsed.todos).toEqual([])
    expect(parsed.payouts).toEqual([])
    const replaced = replaceHub(parsed, { ...parsed, goals: parsed.goals }, at('02'))
    expect(replaced.revision).toBe(parsed.revision)
    const changed = replaceHub(parsed, { ...parsed, goals: [{ ...parsed.goals[0]!, title: 'Walk' }] }, at('03'))
    expect(changed.revision).toBe(parsed.revision + 1)
    expect(changed.goals[0]?.title).toBe('Walk')
  })
})

describe('mergeHub', () => {
  const baseGoal = goal({
    id: 'g',
    title: 'Run',
    why: 'steady',
    steps: [step({ id: 'a', title: 'Shoes' }), step({ id: 'b', title: 'Route' })],
  })
  const base = hub({ goals: [baseGoal], revision: 4 })

  it('keeps both sides when they edit different fields', () => {
    const local = hub({
      goals: [
        goal({
          ...baseGoal,
          title: 'Run far',
          updatedAt: '2026-12-03T00:00:00.000Z',
          updatedBy: 'app',
          steps: baseGoal.steps,
        }),
      ],
    })
    const remote = hub({
      goals: [goal({ ...baseGoal, why: 'calm', updatedAt: '2026-12-02T00:00:00.000Z', updatedBy: 'mark' })],
      revision: 5,
    })
    const merged = mergeHub(local, remote, base)
    expect(merged.goals[0]).toMatchObject({ title: 'Run far', why: 'calm', source: 'app' })
    expect(merged.revision).toBe(5)
  })

  it('lets the newer title win when both sides change it', () => {
    const local = hub({
      goals: [goal({ ...baseGoal, title: 'Local', updatedAt: '2026-12-02T00:00:00.000Z' })],
    })
    const remote = hub({
      goals: [goal({ ...baseGoal, title: 'Remote', updatedAt: '2026-12-04T00:00:00.000Z', updatedBy: 'mark' })],
      revision: 6,
    })
    expect(mergeHub(local, remote, base).goals[0]?.title).toBe('Remote')
    expect(mergeHub(remote, local, base).goals[0]?.title).toBe('Remote')
  })

  it('keeps steps added on either side and drops a deleted goal', () => {
    const local = hub({
      goals: [
        goal({
          ...baseGoal,
          steps: [...baseGoal.steps, step({ id: 'c', title: 'Race', source: 'app', updatedAt: '2026-12-03T00:00:00.000Z' })],
          updatedAt: '2026-12-03T00:00:00.000Z',
        }),
      ],
    })
    const remote = hub({
      goals: [
        goal({
          ...baseGoal,
          steps: [step({ id: 'd', title: 'Stretch', source: 'mark', updatedAt: '2026-12-04T00:00:00.000Z' }), ...baseGoal.steps],
          updatedAt: '2026-12-04T00:00:00.000Z',
          updatedBy: 'mark',
        }),
      ],
      revision: 7,
    })
    const merged = mergeHub(local, remote, base)
    expect(merged.goals[0]?.steps.map((item) => item.id)).toEqual(['d', 'a', 'b', 'c'])

    const removed = deleteGoal(local, 'g', 'app', at('05'))
    expect(mergeHub(removed, remote, base).goals).toEqual([])
  })

  it('keeps a newer edit over an older delete', () => {
    const removed = deleteGoal(hub({ goals: [baseGoal] }), 'g', 'app', at('02'))
    const edited = hub({
      goals: [goal({ ...baseGoal, title: 'Still here', updatedAt: '2026-12-06T00:00:00.000Z', updatedBy: 'mark' })],
      revision: 8,
    })
    expect(mergeHub(removed, edited, base).goals[0]?.title).toBe('Still here')
    expect(mergeHub(removed, edited, base).tombstones.some((item) => item.id === 'g')).toBe(false)
  })

  it('unions the activity log', () => {
    const local = hub({
      goals: [baseGoal],
      activity: [
        {
          id: 'a1',
          at: '2026-12-02T00:00:00.000Z',
          actor: 'app',
          action: 'upsert-goal',
          goalId: 'g',
          stepId: null,
          summary: 'Local',
        },
      ],
    })
    const remote = hub({
      goals: [baseGoal],
      activity: [
        {
          id: 'a2',
          at: '2026-12-03T00:00:00.000Z',
          actor: 'mark',
          action: 'upsert-goal',
          goalId: 'g',
          stepId: null,
          summary: 'Remote',
        },
        {
          id: 'a1',
          at: '2026-12-02T00:00:00.000Z',
          actor: 'app',
          action: 'upsert-goal',
          goalId: 'g',
          stepId: null,
          summary: 'Local',
        },
      ],
      revision: 3,
    })
    expect(mergeHub(local, remote, base).activity.map((entry) => entry.id)).toEqual(['a1', 'a2'])
  })
})

describe('importGoals', () => {
  it('tombstones goals that the backup removed', () => {
    const state = upsertGoal(emptyHub(), { id: 'keep', title: 'Keep' }, 'app', at('01'))
    const withGone = upsertGoal(state, { id: 'gone', title: 'Gone' }, 'app', at('01'))
    const incoming = withGone.goals.filter((item) => item.id === 'keep')
    const next = importGoals(withGone, incoming, 'app', at('02'))
    expect(next.goals.map((item) => item.id)).toEqual(['keep'])
    expect(next.tombstones.some((item) => item.id === 'gone' && item.kind === 'goal')).toBe(true)
    expect(next.activity.at(-1)?.action).toBe('import')
  })
})

describe('commit', () => {
  it('retries a blind write when the etag loses a race', async () => {
    let state = emptyHub()
    let writes = 0
    const store: BlobStore = {
      async read() {
        return { state: structuredClone(state), etag: `e${writes}` }
      },
      async write(next, ifMatch) {
        if (writes === 0) {
          writes += 1
          state = upsertGoal(state, { id: 'remote', title: 'Remote' }, 'mark', at('02'))
          throw new PreconditionError()
        }
        if (ifMatch !== `e${writes}`) throw new PreconditionError()
        writes += 1
        state = next
        return { etag: `e${writes}` }
      },
    }
    const result = await commit(store, null, (current) =>
      upsertGoal(current, { id: 'local', title: 'Local' }, 'app', at('03')),
    )
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.state.goals.map((item) => item.id).sort()).toEqual(['local', 'remote'])
  })

  it('returns a conflict when the caller’s revision is stale', async () => {
    const store = memoryStore(hub({ goals: [], revision: 4 }))
    const result = await commit(store, 3, (current) => upsertGoal(current, { title: 'Nope' }, 'app', at('02')))
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.state.revision).toBe(4)
    expect(store.current().goals).toEqual([])
  })

  it('turns an etag miss into a conflict when a revision was required', async () => {
    const initial = hub({ goals: [], revision: 2 })
    let state = initial
    let fail = true
    const store: BlobStore = {
      async read() {
        return { state: structuredClone(state), etag: fail ? 'old' : 'new' }
      },
      async write(_next, ifMatch) {
        if (fail) {
          fail = false
          state = { ...state, revision: 9 }
          if (ifMatch !== 'new') throw new PreconditionError()
        }
        return { etag: 'new' }
      },
    }
    const result = await commit(store, 2, (current) => upsertGoal(current, { id: 'g', title: 'Run' }, 'app', at('03')))
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.conflict).toBe(true)
  })

  it('stores one primary and three secondary steps, then clears a finished one', () => {
    let state = upsertGoal(
      emptyHub(),
      { id: 'g', title: 'Run', category: ' Health ', priority: 'high', nature: 'abstract' },
      'app',
      at('01'),
    )
    expect(state.goals[0]).toMatchObject({ category: 'Health', priority: 'high', nature: 'abstract' })
    for (const id of ['a', 'b', 'c', 'd', 'e']) {
      state = upsertStep(state, { goalId: 'g', id, title: id }, 'app', at('01'))
    }
    state = setNowBoard(
      state,
      { ...emptyNow(), primary: 'a', secondary: ['b', 'c', 'd', 'e', 'b'] },
      'app',
      at('02'),
    )
    expect(state.now.primary).toBe('a')
    expect(state.now.secondary).toEqual(['b', 'c', 'd'])
    state = setStepStatus(state, 'g', 'a', 'done', 'app', at('03'))
    expect(state.now.primary).toBeNull()
    expect(state.now.secondary).toEqual(['b', 'c', 'd'])
    const older = { ...state, now: { ...state.now, primary: 'b', updatedAt: '2026-12-02T00:00:00.000Z' } }
    const newer = { ...state, now: { ...state.now, primary: 'c', updatedAt: '2026-12-06T00:00:00.000Z' } }
    expect(mergeHub(older, newer, state).now.primary).toBe('c')
    expect(mergeHub(newer, older, state).now.primary).toBe('c')
  })
})

describe('todos and payouts', () => {
  it('adds, checks, hides after a day, and keeps the activity line', () => {
    let state = upsertTodo(emptyHub(), { id: 't', title: '  Buy milk  ', source: 'agent:t3' }, 'agent:t3', at('02'))
    expect(state.todos[0]).toMatchObject({ title: 'Buy milk', done: false, source: 'agent:t3', updatedBy: 'agent:t3' })
    expect(state.activity[0]).toMatchObject({ action: 'upsert-todo', summary: 'Added “Buy milk”' })
    state = upsertTodo(state, { id: 't', done: true }, 'app', at('03'))
    expect(state.todos[0]?.done).toBe(true)
    expect(state.todos[0]?.doneAt).toBe('2026-12-03T00:00:00.000Z')
    expect(todoVisible(state.todos[0]!, at('03'))).toBe(true)
    expect(todoVisible(state.todos[0]!, new Date('2026-12-04T00:00:00.000Z'))).toBe(false)
    expect(state.activity.at(-1)?.summary).toBe('Checked “Buy milk”')
    state = upsertTodo(state, { id: 't', done: true }, 'app', at('04'))
    expect(state.activity.filter((entry) => entry.summary.startsWith('Checked'))).toHaveLength(1)
    const logged = state.activity.length
    state = deleteTodo(state, 't', 'mark', at('05'))
    expect(state.todos).toEqual([])
    expect(state.tombstones.some((item) => item.kind === 'todo' && item.id === 't')).toBe(true)
    expect(state.activity).toHaveLength(logged + 1)
  })

  it('promotes a to-do into a step and merges edits from both sides', () => {
    let state = upsertGoal(emptyHub(), { id: 'g', title: 'Health' }, 'app', at('01'))
    state = upsertTodo(state, { id: 't', title: 'Call the clinic' }, 'app', at('01'))
    state = promoteTodo(state, 't', 'g', 'agent:t3', at('02'))
    expect(state.goals[0]?.steps[0]).toMatchObject({ title: 'Call the clinic', source: 'agent:t3' })
    expect(state.todos[0]?.done).toBe(true)
    expect(state.activity.at(-1)).toMatchObject({ action: 'promote-todo', summary: 'Promoted “Call the clinic” onto “Health”' })

    const base = state
    const local = upsertTodo(base, { id: 'n', title: 'Local only' }, 'app', at('03'))
    const remote = upsertTodo(base, { id: 't', title: 'Call the clinic today' }, 'mark', at('04'))
    const merged = mergeHub(local, remote, base)
    expect(merged.todos.map((todo) => todo.title).sort()).toEqual(['Call the clinic today', 'Local only'])

    state = upsertPayout(emptyHub(), { id: 'p', title: 'Nike', amountCents: 150000, date: '2026-12-20', kind: 'brand' }, 'agent:t3', at('02'))
    expect(state.payouts[0]).toMatchObject({ title: 'Nike', amountCents: 150000, status: 'expected', kind: 'brand', source: 'agent:t3' })
    state = upsertPayout(state, { id: 'p', status: 'received' }, 'app', at('03'))
    expect(state.payouts[0]?.status).toBe('received')
    expect(state.activity.at(-1)?.action).toBe('upsert-payout')
    state = upsertPayout(state, { id: 'p', status: 'received' }, 'app', at('04'))
    expect(state.activity.filter((entry) => entry.action === 'upsert-payout')).toHaveLength(2)
  })
})

describe('snapshots', () => {
  it('keeps the first write of a day with one lookup and lists only when pruning', async () => {
    const archive = memoryArchive()
    const first = upsertGoal(emptyHub(), { id: 'g', title: 'Run' }, 'app', at('01'))
    await rememberSnapshot(archive, first, at('01'))
    await rememberSnapshot(archive, { ...first, revision: 9 }, at('01'))
    expect(archive.files.get('2026-12-01')?.state.revision).toBe(first.revision)
    expect(archive.lists).toBe(0)
    expect(archive.lookups).toBe(2)

    const today = '2026-12-07'
    for (let age = 0; age < 40; age += 1) {
      const day = shiftUtcDay(today, -age)
      archive.files.set(day, { state: first, takenAt: `${day}T00:00:00.000Z` })
    }
    await rememberSnapshot(archive, first, new Date(`${today}T12:00:00.000Z`))
    expect(archive.lists).toBe(0)
    expect([...archive.files.keys()]).toHaveLength(40)

    const kept = await pruneSnapshots(archive, new Date(`${today}T12:00:00.000Z`))
    const days = [...archive.files.keys()].sort()
    expect(archive.lists).toBe(1)
    expect(days[0]).toBe(shiftUtcDay(today, -29))
    expect(days.at(-1)).toBe(today)
    expect(days).toHaveLength(30)
    expect(kept).toHaveLength(30)
  })

  it('drops the day that aged out when it creates today’s snapshot', async () => {
    const archive = memoryArchive()
    const first = upsertGoal(emptyHub(), { id: 'g', title: 'Run' }, 'app', at('01'))
    const today = '2026-12-07'
    const aged = shiftUtcDay(today, -30)
    archive.files.set(aged, { state: first, takenAt: `${aged}T00:00:00.000Z` })
    archive.files.set(shiftUtcDay(today, -10), { state: first, takenAt: `${shiftUtcDay(today, -10)}T00:00:00.000Z` })
    await rememberSnapshot(archive, first, new Date(`${today}T12:00:00.000Z`))
    expect(archive.lists).toBe(0)
    expect(archive.files.has(today)).toBe(true)
    expect(archive.files.has(aged)).toBe(false)
    expect(archive.files.has(shiftUtcDay(today, -10))).toBe(true)
  })

  it('restores through the revision path and records it', async () => {
    const current = upsertGoal(emptyHub(), { id: 'now', title: 'Now' }, 'app', at('06'))
    const snapshot = upsertGoal(emptyHub(), { id: 'then', title: 'Then' }, 'app', at('01'))
    const restored = restoreHub(current, snapshot, 'app', '2026-12-01', at('07'))
    expect(restored.goals.map((item) => item.id)).toEqual(['then'])
    expect(restored.revision).toBe(current.revision + 1)
    expect(restored.activity.at(-1)).toMatchObject({ action: 'restore', summary: 'Restored the hub from 2026-12-01' })
    expect(restored.activity.some((entry) => entry.summary === 'Added “Now”')).toBe(true)

    const archive = memoryArchive()
    const store: BlobStore = {
      ...memoryStore(current),
      snapshots: archive,
    }
    await rememberSnapshot(archive, snapshot, at('01'))
    const result = await commit(store, current.revision, (state) => restoreHub(state, snapshot, 'mark', '2026-12-01', at('07')), at('07'))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.state.goals[0]?.title).toBe('Then')
      expect(result.state.activity.at(-1)?.actor).toBe('mark')
    }
  })
})

function memoryArchive(): SnapshotArchive & {
  files: Map<string, { state: HubState; takenAt: string }>
  lists: number
  lookups: number
} {
  const files = new Map<string, { state: HubState; takenAt: string }>()
  const archive: SnapshotArchive & {
    files: Map<string, { state: HubState; takenAt: string }>
    lists: number
    lookups: number
  } = {
    files,
    lists: 0,
    lookups: 0,
    async has(day) {
      archive.lookups += 1
      return files.has(day)
    },
    async list() {
      archive.lists += 1
      const metas: SnapshotMeta[] = []
      for (const [day, file] of files) {
        metas.push({ day, revision: file.state.revision, updatedAt: file.state.updatedAt, takenAt: file.takenAt })
      }
      return metas
    },
    async read(day) {
      return files.get(day)?.state ?? null
    },
    async put(day, state, takenAt) {
      files.set(day, { state: structuredClone(state), takenAt })
    },
    async drop(days) {
      for (const day of days) files.delete(day)
    },
  }
  return archive
}
