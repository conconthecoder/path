import { describe, expect, it } from 'vitest'
import { emptyNow, orderItems, pruneNow, type Goal, type NowBoard, type Step, type TodoItem } from './model.ts'
import {
  TODAY_PREVIEW,
  addToNow,
  completedToday,
  isFocusable,
  listFocusable,
  nowHierarchy,
  openTodoRoots,
  pickableOrphans,
  placedIds,
  promoteToPrimary,
  removeFromNow,
  swapNow,
  type NowTreeNode,
} from './now.ts'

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

function todo(partial: Partial<TodoItem> & Pick<TodoItem, 'id' | 'title'>): TodoItem {
  return {
    done: false,
    parentId: null,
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

  it('keeps an open orphan on a slot, and drops it once it is done or already placed', () => {
    const items = [todo({ id: 'stamps', title: 'Buy stamps' }), todo({ id: 'maya', title: 'Email Maya', done: true })]
    const placed = addToNow(board(), 'stamps', 'primary')
    const kept = pruneNow(placed, [], items)
    expect(kept.primary).toBe('stamps')
    expect(promoteToPrimary(addToNow(kept, 'note', 'secondary'), 'note').primary).toBe('note')
    expect(swapNow(board({ primary: 'stamps', secondary: ['note'] }), 'stamps', 'note')).toMatchObject({
      primary: 'note',
      secondary: ['stamps'],
    })
    expect(removeFromNow(kept, 'stamps').primary).toBeNull()
    expect(pruneNow(board({ primary: 'maya' }), [], items).primary).toBeNull()
    expect(pickableOrphans(items, placedIds(kept)).map((item) => item.id)).toEqual([])
    expect(pickableOrphans(items, new Set()).map((item) => item.id)).toEqual(['stamps'])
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

function titles(node: NowTreeNode): unknown {
  return {
    title: node.title,
    current: node.current,
    children: node.children.map(titles),
  }
}

describe('Now hierarchy', () => {
  it('nests a goal, then prerequisites, then the step', () => {
    const steps = [
      step({ id: 'c', title: 'Read' }),
      step({ id: 'a', title: 'Outline', dependsOn: ['c'] }),
      step({ id: 's', title: 'Draft', dependsOn: ['a'] }),
    ]
    const tree = nowHierarchy(goal({ id: 'g', title: 'Thesis', steps }), steps[2]!)
    expect(titles(tree)).toEqual({
      title: 'Thesis',
      current: false,
      children: [
        {
          title: 'Read',
          current: false,
          children: [
            {
              title: 'Outline',
              current: false,
              children: [{ title: 'Draft', current: true, children: [] }],
            },
          ],
        },
      ],
    })
  })

  it('places several prerequisites beside each other, above the step', () => {
    const steps = [
      step({ id: 'b', title: 'Sources' }),
      step({ id: 'c', title: 'Notes' }),
      step({ id: 'a', title: 'Outline', dependsOn: ['b', 'c'] }),
      step({ id: 's', title: 'Draft', dependsOn: ['a'] }),
    ]
    const tree = nowHierarchy(goal({ id: 'g', title: 'Thesis', steps }), steps[3]!)
    expect(titles(tree)).toEqual({
      title: 'Thesis',
      current: false,
      children: [
        { title: 'Sources', current: false, children: [] },
        { title: 'Notes', current: false, children: [] },
        {
          title: 'Outline',
          current: false,
          children: [{ title: 'Draft', current: true, children: [] }],
        },
      ],
    })
  })

  it('indents sub-steps under the step they belong to', () => {
    const steps = [
      step({ id: 's', title: 'Draft' }),
      step({ id: 'a', title: 'Opening', parentId: 's' }),
      step({ id: 'b', title: 'Ending', parentId: 'a' }),
    ]
    const tree = nowHierarchy(goal({ id: 'g', title: 'Thesis', steps }), steps[0]!)
    expect(titles(tree)).toEqual({
      title: 'Thesis',
      current: false,
      children: [
        {
          title: 'Draft',
          current: true,
          children: [
            {
              title: 'Opening',
              current: false,
              children: [{ title: 'Ending', current: false, children: [] }],
            },
          ],
        },
      ],
    })
  })

  it('shows only the goal and the step when nothing comes first', () => {
    const only = step({ id: 's', title: 'Call' })
    const tree = nowHierarchy(goal({ id: 'g', title: 'Clinic', steps: [only] }), only)
    expect(titles(tree)).toEqual({
      title: 'Clinic',
      current: false,
      children: [{ title: 'Call', current: true, children: [] }],
    })
  })

  it('lifts unfinished children when a parent to-do is done', () => {
    const items = [
      todo({ id: 'a', title: 'A' }),
      todo({ id: 'b', title: 'B', parentId: 'a' }),
      todo({ id: 'c', title: 'C', done: true }),
      todo({ id: 'd', title: 'D', parentId: 'c' }),
    ]
    expect(openTodoRoots(items).map((item) => item.id)).toEqual(['a', 'd'])
    expect(TODAY_PREVIEW).toBe(3)
  })

  it('keeps an edited or refreshed list in place', () => {
    const items = [
      todo({ id: 'a', title: 'A' }),
      todo({ id: 'b', title: 'B' }),
      todo({ id: 'c', title: 'C' }),
    ]
    const renamed = items.map((item) => (item.id === 'b' ? { ...item, title: 'B revised', updatedAt: '2026-12-16T01:00:00.000Z' } : item))
    expect(orderItems(renamed, ['a', 'b', 'c']).map((item) => item.id)).toEqual(['a', 'b', 'c'])
    expect(orderItems(renamed, ['a', 'b', 'c'])[1]?.title).toBe('B revised')
    expect(orderItems([{ ...items[2]!, title: 'C' }, items[0]!, items[1]!], ['a', 'b', 'c']).map((item) => item.id)).toEqual(['a', 'b', 'c'])
    const undone = orderItems(
      items.map((item) => (item.id === 'a' ? { ...item, done: false } : item)),
      ['a', 'b', 'c'],
    )
    expect(undone.map((item) => item.id)).toEqual(['a', 'b', 'c'])
    expect(undone[0]?.done).toBe(false)
  })

  it('lists to-dos and steps finished on this local day', () => {
    const now = new Date(2026, 11, 16, 15, 0, 0)
    const today = now.toISOString()
    const yesterday = new Date(2026, 11, 15, 15, 0, 0).toISOString()
    const items = [
      todo({ id: 'open', title: 'Open', updatedAt: today }),
      todo({ id: 'done', title: 'Done', done: true, updatedAt: today }),
      todo({ id: 'old', title: 'Old', done: true, updatedAt: yesterday }),
    ]
    const clinic = goal({
      id: 'g',
      title: 'Clinic',
      steps: [
        step({ id: 's', title: 'Call', status: 'done', updatedAt: today }),
        step({ id: 't', title: 'Wait', status: 'done', updatedAt: yesterday }),
        step({ id: 'u', title: 'Later', updatedAt: today }),
      ],
    })
    expect(completedToday([clinic], items, now)).toEqual([
      { id: 'done', title: 'Done', kind: 'todo', detail: null, goalId: null },
      { id: 's', title: 'Call', kind: 'step', detail: 'Clinic', goalId: 'g' },
    ])
  })

  it('ignores missing prerequisites and does not loop on a cycle', () => {
    const steps = [
      step({ id: 'a', title: 'A', dependsOn: ['b', 'missing'] }),
      step({ id: 'b', title: 'B', dependsOn: ['a'] }),
    ]
    const tree = nowHierarchy(goal({ id: 'g', title: 'Loop', steps }), steps[0]!)
    expect(titles(tree)).toEqual({
      title: 'Loop',
      current: false,
      children: [
        {
          title: 'B',
          current: false,
          children: [{ title: 'A', current: true, children: [] }],
        },
      ],
    })
  })
})
