export const LIMITS = {
  title: 120,
  why: 180,
  step: 160,
  goals: 200,
  steps: 300,
  source: 40,
} as const

export const APP_SOURCE = 'app'

export const BACKUP_APP = 'path'
export const BACKUP_VERSION = 2
const READABLE_VERSIONS = new Set([1, 2])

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
  steps: Step[]
  archived: boolean
  createdAt: string
  source: string
  updatedAt: string
  updatedBy: string
}

export type Backup = {
  app: typeof BACKUP_APP
  version: typeof BACKUP_VERSION
  exportedAt?: string
  goals: Goal[]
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
    steps: [],
    archived: false,
    createdAt: at,
    source,
    updatedAt: at,
    updatedBy: source,
  }
}

export function progressOf(goal: Goal): { done: number; total: number; ratio: number } {
  const total = goal.steps.length
  const done = goal.steps.reduce((count, step) => count + (step.status === 'done' ? 1 : 0), 0)
  return { done, total, ratio: total === 0 ? 0 : done / total }
}

export function isAutoBlocked(step: Step, steps: readonly Step[]): boolean {
  if (step.status === 'done') return false
  return step.dependsOn.some((id) => {
    const dependency = steps.find((item) => item.id === id)
    return dependency !== undefined && dependency.status !== 'done'
  })
}

export function effectiveStatus(step: Step, steps: readonly Step[]): StepStatus {
  if (step.status === 'done') return 'done'
  if (isAutoBlocked(step, steps)) return 'blocked'
  if (step.status === 'in-progress' || step.status === 'blocked') return step.status
  return 'not-started'
}

export function unfinishedDependencies(step: Step, steps: readonly Step[]): Step[] {
  return step.dependsOn.flatMap((id) => {
    const dependency = steps.find((item) => item.id === id)
    return dependency && dependency.status !== 'done' ? [dependency] : []
  })
}

export function nextStep(goal: Goal): Step | undefined {
  let ready: Step | undefined
  for (const step of goal.steps) {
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
  const columns = new Map<number, string[]>()
  for (const step of steps) {
    const column = depth.get(step.id) ?? 0
    const ids = columns.get(column) ?? []
    ids.push(step.id)
    columns.set(column, ids)
  }
  const positions = new Map<string, { x: number; y: number }>()
  for (const [column, ids] of columns) {
    ids.forEach((id, index) => {
      positions.set(id, {
        x: GRAPH.origin + column * GRAPH.column,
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

export function toBackup(goals: Goal[], now = new Date()): Backup {
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    goals,
  }
}

export function readBackup(text: string): Goal[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, '').trim())
  } catch {
    throw new Error("This file isn’t a Path backup.")
  }
  return parseBackup(parsed)
}

export function parseBackup(data: unknown): Goal[] {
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
  return goals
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
  const known = new Set(parsedSteps.map((step) => step.id))
  const steps = parsedSteps.map((step) => ({
    ...step,
    dependsOn: unique(step.dependsOn.filter((id) => id !== step.id && known.has(id))),
  }))
  const source = parseSourceField(record.source)
  return {
    id: requiredString(record.id, `${label} is missing an id.`),
    title,
    why: typeof record.why === 'string' ? oneLine(record.why, LIMITS.why) : '',
    targetDate,
    steps,
    archived: record.archived === undefined ? false : requiredBoolean(record.archived, label),
    createdAt,
    source,
    updatedAt: parseTimestamp(record.updatedAt, createdAt),
    updatedBy: parseActor(record.updatedBy, source),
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
