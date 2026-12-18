export const LIMITS = {
  title: 120,
  why: 180,
  step: 160,
  category: 40,
  goals: 200,
  steps: 300,
  source: 40,
} as const

export const APP_SOURCE = 'app'

export const BACKUP_APP = 'path'
export const BACKUP_VERSION = 3
const READABLE_VERSIONS = new Set([1, 2, 3])

export const PRIORITIES = ['high', 'medium', 'low', 'none'] as const
export type Priority = (typeof PRIORITIES)[number]

export const NATURES = ['practical', 'abstract'] as const
export type Nature = (typeof NATURES)[number]

export const NOW_SECONDARY_LIMIT = 3

export type NowBoard = {
  primary: string | null
  secondary: string[]
  updatedAt: string
  updatedBy: string
}

/** A quick item on a day’s list. It is not a step on a goal. */
export type TodoItem = {
  id: string
  title: string
  done: boolean
  parentId: string | null
  updatedAt: string
  updatedBy: string
}

/** One calendar day’s to-do list. The date is a local `YYYY-MM-DD`. */
export type TodoDay = {
  date: string
  items: TodoItem[]
}

export const TODO_LIMIT = 80
export const TODO_DAY_LIMIT = 90

export const STEP_STATUSES = ['not-started', 'in-progress', 'blocked', 'done'] as const
export type StepStatus = (typeof STEP_STATUSES)[number]

export const GRAPH = {
  width: 176,
  height: 48,
  column: 232,
  row: 76,
  origin: 28,
} as const

export type Step = {
  id: string
  title: string
  status: StepStatus
  /** Another step on the same goal. Null means a top-level step. Missing on old data. */
  parentId: string | null
  /** When true, this step’s unfinished dependencies also block its sub-steps. Missing means false. */
  blocksChildren: boolean
  dependsOn: string[]
  x: number | null
  y: number | null
  hours: number | null
  source: string
  updatedAt: string
  updatedBy: string
}

export type Goal = {
  id: string
  title: string
  why: string
  targetDate: string | null
  category: string
  priority: Priority
  nature: Nature | null
  steps: Step[]
  archived: boolean
  createdAt: string
  source: string
  updatedAt: string
  updatedBy: string
}

export type PathDocument = {
  goals: Goal[]
  now: NowBoard
  days: TodoDay[]
}

export type Backup = {
  app: typeof BACKUP_APP
  version: typeof BACKUP_VERSION
  exportedAt?: string
  goals: Goal[]
  now: NowBoard
  days: TodoDay[]
}

export function oneLine(value: string, max: number): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, max)
}

export function createId(): string {
  return crypto.randomUUID()
}

export class CapacityError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CapacityError'
  }
}

export function cleanSource(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, '').slice(0, LIMITS.source)
}

export function isSource(value: string): boolean {
  return /^[a-z0-9][a-z0-9:_-]{0,39}$/.test(value)
}

export function resolveSource(value: string | undefined | null): string {
  if (value === undefined || value === null || value.trim() === '') return APP_SOURCE
  const cleaned = cleanSource(value)
  if (!isSource(cleaned)) {
    throw new Error('Source must be a short token such as app, mark, exec, or agent:t3.')
  }
  return cleaned
}

export function assertGoalCapacity(count: number): void {
  if (count >= LIMITS.goals) throw new CapacityError('Path can’t hold more goals.')
}

export function assertStepCapacity(count: number): void {
  if (count >= LIMITS.steps) throw new CapacityError('This goal can’t hold more steps.')
}

export function assertWithinLimits(goals: readonly Goal[]): void {
  if (goals.length > LIMITS.goals) throw new CapacityError('Path can’t hold more goals.')
  for (const goal of goals) {
    if (goal.steps.length > LIMITS.steps) throw new CapacityError('This goal can’t hold more steps.')
  }
}

export function createStep(title: string, source?: string, now = new Date()): Step {
  const cleaned = oneLine(title, LIMITS.step)
  if (!cleaned) throw new Error('A step needs a name.')
  const actor = resolveSource(source)
  const at = now.toISOString()
  return {
    id: createId(),
    title: cleaned,
    status: 'not-started',
    parentId: null,
    blocksChildren: false,
    dependsOn: [],
    x: null,
    y: null,
    hours: null,
    source: actor,
    updatedAt: at,
    updatedBy: actor,
  }
}

export function createGoal(input: {
  title: string
  why: string
  targetDate: string | null
  source?: string
  now?: Date
  id?: string
}): Goal {
  const title = oneLine(input.title, LIMITS.title)
  if (!title) throw new Error('A goal needs a name.')
  const now = input.now ?? new Date()
  const source = resolveSource(input.source)
  const at = now.toISOString()
  return {
    id: input.id ?? createId(),
    title,
    why: oneLine(input.why, LIMITS.why),
    targetDate: input.targetDate && isIsoDate(input.targetDate) ? input.targetDate : null,
    category: '',
    priority: 'none',
    nature: null,
    steps: [],
    archived: false,
    createdAt: at,
    source,
    updatedAt: at,
    updatedBy: source,
  }
}

export function emptyNow(at = '1970-01-01T00:00:00.000Z', by = APP_SOURCE): NowBoard {
  return { primary: null, secondary: [], updatedAt: at, updatedBy: by }
}

export function sameNowSlots(left: NowBoard, right: NowBoard): boolean {
  return left.primary === right.primary && left.secondary.join('\0') === right.secondary.join('\0')
}

export function pruneNow(board: NowBoard, goals: readonly Goal[], todos: readonly TodoItem[] = []): NowBoard {
  const live = new Set<string>()
  for (const goal of goals) {
    if (goal.archived) continue
    for (const step of goal.steps) {
      if (step.status === 'done') continue
      live.add(step.id)
    }
  }
  for (const item of todos) {
    if (!item.done) live.add(item.id)
  }
  const primary = board.primary && live.has(board.primary) ? board.primary : null
  const secondary: string[] = []
  for (const id of board.secondary) {
    if (id === primary || !live.has(id) || secondary.includes(id)) continue
    secondary.push(id)
    if (secondary.length === NOW_SECONDARY_LIMIT) break
  }
  if (primary === board.primary && secondary.length === board.secondary.length && secondary.every((id, index) => id === board.secondary[index])) {
    return board
  }
  return { ...board, primary, secondary }
}

export function nextStatus(status: StepStatus): StepStatus {
  const index = STEP_STATUSES.indexOf(status)
  return STEP_STATUSES[(index + 1) % STEP_STATUSES.length] ?? 'not-started'
}

/** Local calendar day, so “today” follows the device rather than UTC. */
export function todayKey(now = new Date()): string {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function dayItems(days: readonly TodoDay[], date: string): TodoItem[] {
  return days.find((day) => day.date === date)?.items ?? []
}

export function todoChildren(items: readonly TodoItem[], parentId: string): TodoItem[] {
  return items.filter((item) => item.parentId === parentId)
}

/** Drop a missing parent and a parent cycle. Order is kept. */
export function settleTodos(items: readonly TodoItem[]): TodoItem[] {
  const ids = new Set(items.map((item) => item.id))
  const next = items.map((item) => ({
    ...item,
    parentId: item.parentId && item.parentId !== item.id && ids.has(item.parentId) ? item.parentId : null,
  }))
  const byId = new Map(next.map((item) => [item.id, item]))
  for (const item of next) {
    const seen = new Set<string>([item.id])
    let cursor = item.parentId
    while (cursor) {
      if (seen.has(cursor)) {
        item.parentId = null
        break
      }
      seen.add(cursor)
      cursor = byId.get(cursor)?.parentId ?? null
    }
  }
  return next
}

export function goalCategories(goals: readonly Goal[]): string[] {
  const seen = new Set<string>()
  const names: string[] = []
  for (const goal of goals) {
    const name = goal.category.trim()
    if (!name || seen.has(name)) continue
    seen.add(name)
    names.push(name)
  }
  return names.sort((left, right) => left.localeCompare(right))
}

export function childrenOf(steps: readonly Step[], parentId: string): Step[] {
  return steps.filter((step) => step.parentId === parentId)
}

export function isLeaf(steps: readonly Step[], step: Step): boolean {
  return !steps.some((item) => item.parentId === step.id)
}

export function leafSteps(steps: readonly Step[]): Step[] {
  return steps.filter((step) => isLeaf(steps, step))
}

/** A step with sub-steps is done when every sub-step is done. A leaf uses its own status. */
export function isComplete(step: Step, steps: readonly Step[], seen = new Set<string>()): boolean {
  if (seen.has(step.id)) return false
  const next = new Set(seen)
  next.add(step.id)
  const children = childrenOf(steps, step.id)
  if (children.length === 0) return step.status === 'done'
  return children.every((child) => isComplete(child, steps, next))
}

export function parentStep(steps: readonly Step[], step: Step): Step | undefined {
  if (!step.parentId) return undefined
  return steps.find((item) => item.id === step.parentId)
}

export function isAncestor(steps: readonly Step[], ancestorId: string, stepId: string): boolean {
  const byId = new Map(steps.map((step) => [step.id, step]))
  let cursor = byId.get(stepId)?.parentId ?? null
  const seen = new Set<string>()
  while (cursor) {
    if (cursor === ancestorId) return true
    if (seen.has(cursor)) return false
    seen.add(cursor)
    cursor = byId.get(cursor)?.parentId ?? null
  }
  return false
}

export function parentWouldCycle(steps: readonly Step[], stepId: string, parentId: string): boolean {
  return stepId === parentId || isAncestor(steps, stepId, parentId)
}

export function nestedRelatives(steps: readonly Step[], leftId: string, rightId: string): boolean {
  return leftId === rightId || isAncestor(steps, leftId, rightId) || isAncestor(steps, rightId, leftId)
}

/** Unfinished dependencies keeping this step waiting. A parent’s blockers count only when that parent blocks its sub-steps. */
export function blockingSteps(step: Step, steps: readonly Step[]): Step[] {
  const byId = new Map(steps.map((item) => [item.id, item]))
  const found: Step[] = []
  const seen = new Set<string>()
  function add(id: string) {
    if (seen.has(id)) return
    const dependency = byId.get(id)
    if (!dependency || isComplete(dependency, steps)) return
    seen.add(id)
    found.push(dependency)
  }
  for (const id of step.dependsOn) add(id)
  let parent = parentStep(steps, step)
  const walked = new Set<string>([step.id])
  while (parent && !walked.has(parent.id)) {
    walked.add(parent.id)
    if (parent.blocksChildren) {
      for (const id of parent.dependsOn) add(id)
    }
    parent = parentStep(steps, parent)
  }
  return found
}

/** Steps that list this one as a dependency, at any depth. */
export function stepsUnlockedBy(step: Step, steps: readonly Step[]): Step[] {
  return steps.filter((item) => item.dependsOn.includes(step.id))
}

export function stepDepth(steps: readonly Step[], step: Step): number {
  let depth = 0
  let parent = parentStep(steps, step)
  const seen = new Set<string>([step.id])
  while (parent && !seen.has(parent.id)) {
    seen.add(parent.id)
    depth += 1
    parent = parentStep(steps, parent)
  }
  return depth
}

/** Roots first, then each step’s sub-steps, following the stored order. */
export function treeOrder(steps: readonly Step[]): Step[] {
  const roots = steps.filter((step) => !step.parentId || !steps.some((item) => item.id === step.parentId))
  const ordered: Step[] = []
  const seen = new Set<string>()
  function visit(step: Step) {
    if (seen.has(step.id)) return
    seen.add(step.id)
    ordered.push(step)
    for (const child of childrenOf(steps, step.id)) visit(child)
  }
  for (const root of roots) visit(root)
  for (const step of steps) visit(step)
  return ordered
}

/** Drop missing parents, parent cycles, and dependencies inside the same branch. */
export function settleSteps(steps: readonly Step[]): Step[] {
  const ids = new Set(steps.map((step) => step.id))
  const next = steps.map((step) => ({
    ...step,
    parentId: step.parentId && step.parentId !== step.id && ids.has(step.parentId) ? step.parentId : null,
  }))
  const byId = new Map(next.map((step) => [step.id, step]))
  for (const step of next) {
    const seen = new Set<string>([step.id])
    let cursor = step.parentId
    while (cursor) {
      if (seen.has(cursor)) {
        step.parentId = null
        break
      }
      seen.add(cursor)
      cursor = byId.get(cursor)?.parentId ?? null
    }
  }
  return next.map((step) => ({
    ...step,
    dependsOn: unique(
      step.dependsOn.filter((id) => id !== step.id && ids.has(id) && !nestedRelatives(next, step.id, id)),
    ),
  }))
}

export function progressOf(goal: Goal): { done: number; total: number; ratio: number } {
  const leaves = leafSteps(goal.steps)
  const total = leaves.length
  const done = leaves.reduce((count, step) => count + (step.status === 'done' ? 1 : 0), 0)
  return { done, total, ratio: total === 0 ? 0 : done / total }
}

function blockedByOwnDependencies(step: Step, steps: readonly Step[]): boolean {
  return step.dependsOn.some((id) => {
    const dependency = steps.find((item) => item.id === id)
    return dependency !== undefined && !isComplete(dependency, steps)
  })
}

export function isAutoBlocked(step: Step, steps: readonly Step[]): boolean {
  if (isLeaf(steps, step) && step.status === 'done') return false
  if (blockedByOwnDependencies(step, steps)) return true
  let parent = parentStep(steps, step)
  const seen = new Set<string>([step.id])
  while (parent && !seen.has(parent.id)) {
    seen.add(parent.id)
    if (parent.blocksChildren && blockedByOwnDependencies(parent, steps)) return true
    parent = parentStep(steps, parent)
  }
  return false
}

export function effectiveStatus(step: Step, steps: readonly Step[]): StepStatus {
  if (isAutoBlocked(step, steps)) return 'blocked'
  if (isComplete(step, steps)) return 'done'
  if (step.status === 'in-progress' || step.status === 'blocked') return step.status
  if (childrenOf(steps, step.id).some((child) => effectiveStatus(child, steps) === 'in-progress')) return 'in-progress'
  return 'not-started'
}

export function unfinishedDependencies(step: Step, steps: readonly Step[]): Step[] {
  return step.dependsOn.flatMap((id) => {
    const dependency = steps.find((item) => item.id === id)
    return dependency && !isComplete(dependency, steps) ? [dependency] : []
  })
}

export function nextStep(goal: Goal): Step | undefined {
  let ready: Step | undefined
  for (const step of leafSteps(goal.steps)) {
    const status = effectiveStatus(step, goal.steps)
    if (status === 'in-progress') return step
    if (!ready && status === 'not-started') ready = step
  }
  return ready
}

export function countStatuses(goal: Goal): Record<StepStatus, number> {
  const counts: Record<StepStatus, number> = {
    'not-started': 0,
    'in-progress': 0,
    blocked: 0,
    done: 0,
  }
  for (const step of goal.steps) counts[effectiveStatus(step, goal.steps)] += 1
  return counts
}

function reaches(steps: readonly Step[], fromId: string, targetId: string, seen: Set<string>): boolean {
  if (fromId === targetId) return true
  if (seen.has(fromId)) return false
  seen.add(fromId)
  const step = steps.find((item) => item.id === fromId)
  if (!step) return false
  return step.dependsOn.some((id) => reaches(steps, id, targetId, seen))
}

export function dependencyWouldCycle(
  steps: readonly Step[],
  dependentId: string,
  prerequisiteId: string,
): boolean {
  return reaches(steps, prerequisiteId, dependentId, new Set())
}

export function canLink(steps: readonly Step[], dependentId: string, prerequisiteId: string): boolean {
  if (dependentId === prerequisiteId) return false
  if (nestedRelatives(steps, dependentId, prerequisiteId)) return false
  const dependent = steps.find((step) => step.id === dependentId)
  const prerequisite = steps.find((step) => step.id === prerequisiteId)
  if (!dependent || !prerequisite) return false
  if (dependent.dependsOn.includes(prerequisiteId)) return false
  return !dependencyWouldCycle(steps, dependentId, prerequisiteId)
}

export function withDependency(steps: readonly Step[], dependentId: string, prerequisiteId: string): readonly Step[] {
  if (!canLink(steps, dependentId, prerequisiteId)) return steps
  return steps.map((step) =>
    step.id === dependentId ? { ...step, dependsOn: [...step.dependsOn, prerequisiteId] } : step,
  )
}

export function withoutDependency(
  steps: readonly Step[],
  dependentId: string,
  prerequisiteId: string,
): readonly Step[] {
  const dependent = steps.find((step) => step.id === dependentId)
  if (!dependent?.dependsOn.includes(prerequisiteId)) return steps
  return steps.map((step) =>
    step.id === dependentId
      ? { ...step, dependsOn: step.dependsOn.filter((id) => id !== prerequisiteId) }
      : step,
  )
}

export function layoutPositions(steps: readonly Step[]): Map<string, { x: number; y: number }> {
  const depth = new Map<string, number>()
  const visiting = new Set<string>()

  function depthOf(id: string): number {
    const cached = depth.get(id)
    if (cached !== undefined) return cached
    if (visiting.has(id)) return 0
    visiting.add(id)
    const step = steps.find((item) => item.id === id)
    let value = 0
    if (step) {
      for (const dependencyId of step.dependsOn) {
        if (!steps.some((item) => item.id === dependencyId)) continue
        value = Math.max(value, depthOf(dependencyId) + 1)
      }
    }
    visiting.delete(id)
    depth.set(id, value)
    return value
  }

  for (const step of steps) depthOf(step.id)

  function columnOf(id: string, seen = new Set<string>()): number {
    if (seen.has(id)) return depth.get(id) ?? 0
    seen.add(id)
    const step = steps.find((item) => item.id === id)
    if (!step?.parentId || !steps.some((item) => item.id === step.parentId)) return depth.get(id) ?? 0
    return columnOf(step.parentId, seen)
  }

  const columns = new Map<number, string[]>()
  for (const step of treeOrder(steps)) {
    const column = columnOf(step.id)
    const ids = columns.get(column) ?? []
    ids.push(step.id)
    columns.set(column, ids)
  }
  const positions = new Map<string, { x: number; y: number }>()
  for (const [column, ids] of columns) {
    ids.forEach((id, index) => {
      const step = steps.find((item) => item.id === id)
      const nest = step ? Math.min(stepDepth(steps, step), 2) : 0
      positions.set(id, {
        x: GRAPH.origin + column * GRAPH.column + nest * 20,
        y: GRAPH.origin + index * GRAPH.row,
      })
    })
  }
  return positions
}

export function settledPositions(
  steps: readonly Step[],
  updates: ReadonlyMap<string, { x: number; y: number }>,
): Step[] {
  const shown = displayPositions(steps)
  return steps.map((step) => {
    const update = updates.get(step.id)
    if (update) return { ...step, x: update.x, y: update.y }
    if (step.x === null || step.y === null) {
      const fallback = shown.get(step.id) ?? { x: GRAPH.origin, y: GRAPH.origin }
      return { ...step, x: fallback.x, y: fallback.y }
    }
    return step
  })
}

export function arrangedSteps(steps: readonly Step[]): Step[] {
  const laidOut = layoutPositions(steps)
  return steps.map((step) => {
    const position = laidOut.get(step.id) ?? { x: GRAPH.origin, y: GRAPH.origin }
    return { ...step, x: position.x, y: position.y }
  })
}

export function displayPositions(steps: readonly Step[]): Map<string, { x: number; y: number }> {
  const laidOut = layoutPositions(steps)
  const positions = new Map<string, { x: number; y: number }>()
  for (const step of steps) {
    const fallback = laidOut.get(step.id) ?? { x: GRAPH.origin, y: GRAPH.origin }
    positions.set(step.id, {
      x: step.x ?? fallback.x,
      y: step.y ?? fallback.y,
    })
  }
  return positions
}

/**
 * Put `orderedIds` into the slots those ids already occupy.
 * Everything else stays where it is, so an edit or a refresh does not jump the list.
 */
export function orderItems<T extends { id: string }>(items: readonly T[], orderedIds: readonly string[]): T[] {
  const wanted = new Set(orderedIds)
  const queue: T[] = []
  for (const id of orderedIds) {
    const item = items.find((entry) => entry.id === id)
    if (item && !queue.includes(item)) queue.push(item)
  }
  if (queue.length === 0) return items.slice()
  let index = 0
  return items.map((item) => {
    if (!wanted.has(item.id)) return item
    const next = queue[index]
    index += 1
    return next ?? item
  })
}

export function moveItem<T>(items: readonly T[], from: number, to: number): readonly T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items
  const next = items.slice()
  const [item] = next.splice(from, 1)
  if (item === undefined) return items
  next.splice(to, 0, item)
  return next
}

export function isIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1) return false
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
}

export function formatTarget(
  iso: string,
  now = new Date(),
): { date: string; relative: string } | null {
  if (!isIsoDate(iso)) return null
  const target = parseLocalDate(iso)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const days = Math.round((target.getTime() - today.getTime()) / 86_400_000)
  const date = target.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: target.getFullYear() === today.getFullYear() ? undefined : 'numeric',
  })
  let relative = `in ${days} days`
  if (days === 0) relative = 'today'
  else if (days === 1) relative = 'tomorrow'
  else if (days === -1) relative = 'yesterday'
  else if (days < -1) relative = `${Math.abs(days)} days ago`
  return { date, relative }
}

export function toBackup(
  goals: Goal[],
  at = new Date(),
  board: NowBoard = emptyNow(),
  days: readonly TodoDay[] = [],
): Backup {
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: at.toISOString(),
    goals,
    now: pruneNow(board, goals, days.flatMap((day) => day.items)),
    days: parseDays(days),
  }
}

export function readBackup(text: string): PathDocument {
  let parsed: unknown
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, '').trim())
  } catch {
    throw new Error("This file isn’t a Path backup.")
  }
  return parseDocument(parsed)
}

export function parseBackup(data: unknown): Goal[] {
  return parseDocument(data).goals
}

export function parseDocument(data: unknown): PathDocument {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error("This file isn’t a Path backup.")
  }
  const record = data as Record<string, unknown>
  if (record.app !== undefined && record.app !== BACKUP_APP) {
    throw new Error("This file isn’t a Path backup.")
  }
  if (typeof record.version !== 'number' || !READABLE_VERSIONS.has(record.version)) {
    throw new Error('This backup is from a different version of Path.')
  }
  if (!Array.isArray(record.goals)) throw new Error("This file isn’t a Path backup.")
  if (record.goals.length > LIMITS.goals) {
    throw new Error('This backup has more goals than Path can hold.')
  }
  const goals = record.goals.map((goal, index) => parseGoal(goal, index))
  const ids = new Set<string>()
  for (const goal of goals) {
    if (ids.has(goal.id)) throw new Error('Two goals share the same id.')
    ids.add(goal.id)
    for (const step of goal.steps) {
      if (ids.has(step.id)) throw new Error('Two items share the same id.')
      ids.add(step.id)
    }
  }
  const days = parseDays(record.days)
  const taken = ids
  for (const day of days) {
    for (const item of day.items) {
      if (taken.has(item.id)) throw new Error('Two items share the same id.')
      taken.add(item.id)
    }
  }
  return { goals, now: pruneNow(parseNow(record.now), goals, days.flatMap((day) => day.items)), days }
}

function parseGoal(value: unknown, index: number): Goal {
  const label = `Goal ${index + 1}`
  const record = objectRecord(value, label)
  const title = oneLine(requiredString(record.title, `${label} is missing a name.`), LIMITS.title)
  if (!title) throw new Error(`${label} is missing a name.`)
  const stepsValue = record.steps ?? []
  if (!Array.isArray(stepsValue)) throw new Error(`${label} has steps that could not be read.`)
  if (stepsValue.length > LIMITS.steps) {
    throw new Error(`${label} has more steps than Path can hold.`)
  }
  let targetDate: string | null = null
  if (record.targetDate !== undefined && record.targetDate !== null) {
    if (typeof record.targetDate !== 'string' || !isIsoDate(record.targetDate)) {
      throw new Error(`${label} has a target date that isn’t a real date.`)
    }
    targetDate = record.targetDate
  }
  const createdAt = parseTimestamp(record.createdAt, new Date(0).toISOString())
  const parsedSteps = stepsValue.map((step, stepIndex) => parseStep(step, label, stepIndex, createdAt))
  const steps = settleSteps(parsedSteps)
  const source = parseSourceField(record.source)
  return {
    id: requiredString(record.id, `${label} is missing an id.`),
    title,
    why: typeof record.why === 'string' ? oneLine(record.why, LIMITS.why) : '',
    targetDate,
    category: typeof record.category === 'string' ? oneLine(record.category, LIMITS.category) : '',
    priority: parsePriority(record.priority),
    nature: parseNature(record.nature),
    steps,
    archived: record.archived === undefined ? false : requiredBoolean(record.archived, label),
    createdAt,
    source,
    updatedAt: parseTimestamp(record.updatedAt, createdAt),
    updatedBy: parseActor(record.updatedBy, source),
  }
}

function parsePriority(value: unknown): Priority {
  if (typeof value === 'string' && (PRIORITIES as readonly string[]).includes(value)) return value as Priority
  return 'none'
}

function parseNature(value: unknown): Nature | null {
  if (value === 'practical' || value === 'abstract') return value
  return null
}

function parseDays(value: unknown): TodoDay[] {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value)) return []
  const days: TodoDay[] = []
  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
    const record = entry as Record<string, unknown>
    if (typeof record.date !== 'string' || !isIsoDate(record.date)) continue
    if (days.some((day) => day.date === record.date)) continue
    const raw = Array.isArray(record.items) ? record.items : []
    const items: TodoItem[] = []
    for (const item of raw) {
      if (items.length >= TODO_LIMIT) break
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue
      const row = item as Record<string, unknown>
      if (typeof row.id !== 'string' || !row.id.trim()) continue
      if (typeof row.title !== 'string') continue
      const title = oneLine(row.title, LIMITS.step)
      if (!title) continue
      const id = row.id.trim()
      if (items.some((existing) => existing.id === id)) continue
      const source = parseSourceField(row.updatedBy)
      items.push({
        id,
        title,
        done: row.done === true,
        parentId: typeof row.parentId === 'string' && row.parentId.trim() ? row.parentId.trim() : null,
        updatedAt: parseTimestamp(row.updatedAt, new Date(0).toISOString()),
        updatedBy: source,
      })
    }
    const settled = settleTodos(items)
    if (settled.length === 0) continue
    days.push({ date: record.date, items: settled })
  }
  days.sort((left, right) => (left.date < right.date ? -1 : 1))
  return days.slice(-TODO_DAY_LIMIT)
}

function parseNow(value: unknown): NowBoard {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return emptyNow()
  const record = value as Record<string, unknown>
  const primary = typeof record.primary === 'string' && record.primary.trim() ? record.primary.trim() : null
  const secondary: string[] = []
  if (Array.isArray(record.secondary)) {
    for (const item of record.secondary) {
      if (typeof item !== 'string') continue
      const id = item.trim()
      if (!id || id === primary || secondary.includes(id)) continue
      secondary.push(id)
      if (secondary.length === NOW_SECONDARY_LIMIT) break
    }
  }
  return {
    primary,
    secondary,
    updatedAt: parseTimestamp(record.updatedAt, emptyNow().updatedAt),
    updatedBy: parseActor(record.updatedBy, APP_SOURCE),
  }
}

function parseStep(value: unknown, goalLabel: string, index: number, fallbackAt: string): Step {
  const label = `${goalLabel}, step ${index + 1}`
  const record = objectRecord(value, label)
  const title = oneLine(requiredString(record.title, `${label} is missing a name.`), LIMITS.step)
  if (!title) throw new Error(`${label} is missing a name.`)
  const source = parseSourceField(record.source)
  return {
    id: requiredString(record.id, `${label} is missing an id.`),
    title,
    status: parseStatus(record, label),
    parentId: typeof record.parentId === 'string' && record.parentId.trim() ? record.parentId.trim() : null,
    blocksChildren: record.blocksChildren === true,
    dependsOn: parseIdList(record.dependsOn),
    x: finiteNumber(record.x),
    y: finiteNumber(record.y),
    hours: parseHours(record.hours),
    source,
    updatedAt: parseTimestamp(record.updatedAt, fallbackAt),
    updatedBy: parseActor(record.updatedBy, source),
  }
}

function parseStatus(record: Record<string, unknown>, label: string): StepStatus {
  if (typeof record.status === 'string' && (STEP_STATUSES as readonly string[]).includes(record.status)) {
    return record.status as StepStatus
  }
  if (typeof record.done === 'boolean') return record.done ? 'done' : 'not-started'
  throw new Error(`${label} is missing its status.`)
}

function parseIdList(value: unknown): string[] {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string' && item.trim() !== '').map((item) => item.trim())
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function parseHours(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 10000) return null
  return Math.round(value * 10) / 10
}

function unique(ids: string[]): string[] {
  return [...new Set(ids)]
}

function objectRecord(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} could not be read.`)
  }
  return value as Record<string, unknown>
}

function requiredString(value: unknown, message: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(message)
  return value.trim()
}

function requiredBoolean(value: unknown, label: string): boolean {
  if (typeof value !== 'boolean') throw new Error(`${label} has an archived flag that isn’t true or false.`)
  return value
}

function parseSourceField(value: unknown): string {
  if (typeof value !== 'string') return APP_SOURCE
  const cleaned = cleanSource(value)
  return isSource(cleaned) ? cleaned : APP_SOURCE
}

function parseActor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback
  const cleaned = cleanSource(value)
  return isSource(cleaned) ? cleaned : fallback
}

function parseTimestamp(value: unknown, fallback: string): string {
  if (typeof value !== 'string' || !value.trim()) return fallback
  const time = Date.parse(value)
  if (!Number.isFinite(time)) return fallback
  return new Date(time).toISOString()
}

function parseLocalDate(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number)
  return new Date(year ?? 0, (month ?? 1) - 1, day ?? 1)
}
