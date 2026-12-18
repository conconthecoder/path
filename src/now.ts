import {
  childrenOf,
  effectiveStatus,
  NOW_SECONDARY_LIMIT,
  todayKey,
  todoChildren,
  type Goal,
  type NowBoard,
  type Step,
  type TodoItem,
} from './model.ts'

export type NowTreeNode = {
  id: string
  title: string
  kind: 'goal' | 'step'
  current: boolean
  children: NowTreeNode[]
}

function directDeps(steps: readonly Step[], id: string, seen: Set<string>): string[] {
  const step = steps.find((item) => item.id === id)
  if (!step) return []
  const deps: string[] = []
  for (const dep of step.dependsOn) {
    if (dep === id || seen.has(dep) || deps.includes(dep)) continue
    if (!steps.some((item) => item.id === dep)) continue
    deps.push(dep)
  }
  return deps
}

function findNode(nodes: readonly NowTreeNode[], id: string): NowTreeNode | null {
  for (const node of nodes) {
    if (node.id === id) return node
    const child = findNode(node.children, id)
    if (child) return child
  }
  return null
}

/** Prerequisites sit above the step. A single chain nests; several sit side by side. */
function precede(steps: readonly Step[], id: string, seen: Set<string>): NowTreeNode[] {
  if (seen.has(id)) return []
  const step = steps.find((item) => item.id === id)
  if (!step) return []
  seen.add(id)
  const self: NowTreeNode = { id: step.id, title: step.title, kind: 'step', current: false, children: [] }
  const deps = directDeps(steps, id, seen)
  if (deps.length === 0) return [self]
  if (deps.length === 1) {
    const above = precede(steps, deps[0]!, seen)
    const host = findNode(above, deps[0]!)
    if (host) host.children.push(self)
    else above.push(self)
    return above
  }
  return [...deps.flatMap((dep) => precede(steps, dep, seen)), self]
}

function collectIds(nodes: readonly NowTreeNode[], seen: Set<string>) {
  for (const node of nodes) {
    seen.add(node.id)
    collectIds(node.children, seen)
  }
}

function attachSubsteps(node: NowTreeNode, steps: readonly Step[], seen: Set<string>) {
  if (node.kind === 'step') {
    const extras: NowTreeNode[] = []
    for (const child of childrenOf(steps, node.id)) {
      if (seen.has(child.id)) continue
      seen.add(child.id)
      extras.push({ id: child.id, title: child.title, kind: 'step', current: false, children: [] })
    }
    node.children.push(...extras)
  }
  for (const child of [...node.children]) attachSubsteps(child, steps, seen)
}

export function nowHierarchy(goal: Goal, step: Step): NowTreeNode {
  const children = precede(goal.steps, step.id, new Set())
  const current = findNode(children, step.id)
  if (current) current.current = true
  else children.push({ id: step.id, title: step.title, kind: 'step', current: true, children: [] })
  const seen = new Set<string>()
  collectIds(children, seen)
  for (const node of children) attachSubsteps(node, goal.steps, seen)
  return { id: goal.id, title: goal.title, kind: 'goal', current: false, children }
}

export function isFocusable(goal: Goal, step: Step): boolean {
  if (goal.archived || step.status === 'done') return false
  const status = effectiveStatus(step, goal.steps)
  return status === 'in-progress' || status === 'not-started'
}

export function listFocusable(goals: readonly Goal[]): { goal: Goal; step: Step }[] {
  const rows: { goal: Goal; step: Step }[] = []
  for (const goal of goals) {
    if (goal.archived) continue
    for (const step of goal.steps) {
      if (isFocusable(goal, step)) rows.push({ goal, step })
    }
  }
  return rows
}

/** Incomplete orphan tasks that are not already on Now. */
export function pickableOrphans(items: readonly TodoItem[], taken: ReadonlySet<string>): TodoItem[] {
  return openTodoRoots(items).filter((item) => !taken.has(item.id))
}

export function placedIds(board: NowBoard): Set<string> {
  const ids = new Set<string>()
  if (board.primary) ids.add(board.primary)
  for (const id of board.secondary) ids.add(id)
  return ids
}

export function addToNow(board: NowBoard, stepId: string, slot: 'primary' | 'secondary'): NowBoard {
  const id = stepId.trim()
  if (!id) return board
  if (slot === 'primary') {
    if (board.primary === id) return board
    if (board.primary) return board
    return { ...board, primary: id, secondary: board.secondary.filter((item) => item !== id) }
  }
  if (board.primary === id || board.secondary.includes(id)) return board
  if (board.secondary.length >= NOW_SECONDARY_LIMIT) return board
  return { ...board, secondary: [...board.secondary, id] }
}

export function promoteToPrimary(board: NowBoard, stepId: string): NowBoard {
  const index = board.secondary.indexOf(stepId)
  if (index === -1) return board
  const secondary = board.secondary.slice()
  if (board.primary) secondary[index] = board.primary
  else secondary.splice(index, 1)
  return { ...board, primary: stepId, secondary }
}

export function swapNow(board: NowBoard, leftId: string, rightId: string): NowBoard {
  if (leftId === rightId) return board
  const left = slotOf(board, leftId)
  const right = slotOf(board, rightId)
  if (!left || !right) return board
  const secondary = board.secondary.slice()
  let primary = board.primary
  const place = (slot: Slot, id: string) => {
    if (slot.kind === 'primary') primary = id
    else secondary[slot.index] = id
  }
  place(left, rightId)
  place(right, leftId)
  return { ...board, primary, secondary }
}

export function removeFromNow(board: NowBoard, stepId: string): NowBoard {
  if (board.primary !== stepId && !board.secondary.includes(stepId)) return board
  return {
    ...board,
    primary: board.primary === stepId ? null : board.primary,
    secondary: board.secondary.filter((id) => id !== stepId),
  }
}

type Slot = { kind: 'primary' } | { kind: 'secondary'; index: number }

export const TODAY_PREVIEW = 3

/** Open to-dos, with unfinished children of a finished parent lifted into the list. */
export function openTodoRoots(items: readonly TodoItem[]): TodoItem[] {
  const present = new Set(items.map((item) => item.id))
  const roots = items.filter((item) => !item.parentId || !present.has(item.parentId))
  const open: TodoItem[] = []
  function collect(item: TodoItem) {
    if (!item.done) {
      open.push(item)
      return
    }
    for (const child of todoChildren(items, item.id)) collect(child)
  }
  for (const root of roots) collect(root)
  return open
}

export type FinishedItem = {
  id: string
  title: string
  kind: 'todo' | 'step'
  detail: string | null
  goalId: string | null
}

export function finishedOn(iso: string, day: string): boolean {
  const time = Date.parse(iso)
  if (!Number.isFinite(time)) return false
  return todayKey(new Date(time)) === day
}

/** To-dos and steps marked done on the local calendar day of `now`. */
export function completedToday(goals: readonly Goal[], items: readonly TodoItem[], now = new Date()): FinishedItem[] {
  const day = todayKey(now)
  const rows: FinishedItem[] = []
  for (const item of items) {
    if (item.done && finishedOn(item.updatedAt, day)) {
      rows.push({ id: item.id, title: item.title, kind: 'todo', detail: null, goalId: null })
    }
  }
  for (const goal of goals) {
    if (goal.archived) continue
    for (const step of goal.steps) {
      if (step.status === 'done' && finishedOn(step.updatedAt, day)) {
        rows.push({ id: step.id, title: step.title, kind: 'step', detail: goal.title, goalId: goal.id })
      }
    }
  }
  return rows
}

function slotOf(board: NowBoard, id: string): Slot | null {
  if (board.primary === id) return { kind: 'primary' }
  const index = board.secondary.indexOf(id)
  return index === -1 ? null : { kind: 'secondary', index }
}
