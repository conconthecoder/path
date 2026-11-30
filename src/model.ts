export const LIMITS = {
  title: 120,
  why: 180,
  step: 160,
  goals: 200,
  steps: 300,
} as const

export const BACKUP_APP = 'path'
export const BACKUP_VERSION = 1

export type Step = {
  id: string
  title: string
  done: boolean
}

export type Goal = {
  id: string
  title: string
  why: string
  targetDate: string | null
  steps: Step[]
  archived: boolean
  createdAt: string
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

export function createStep(title: string): Step {
  const cleaned = oneLine(title, LIMITS.step)
  if (!cleaned) throw new Error('A step needs a name.')
  return { id: createId(), title: cleaned, done: false }
}

export function createGoal(input: {
  title: string
  why: string
  targetDate: string | null
}): Goal {
  const title = oneLine(input.title, LIMITS.title)
  if (!title) throw new Error('A goal needs a name.')
  return {
    id: createId(),
    title,
    why: oneLine(input.why, LIMITS.why),
    targetDate: input.targetDate && isIsoDate(input.targetDate) ? input.targetDate : null,
    steps: [],
    archived: false,
    createdAt: new Date().toISOString(),
  }
}

export function progressOf(goal: Goal): { done: number; total: number; ratio: number } {
  const total = goal.steps.length
  const done = goal.steps.reduce((count, step) => count + (step.done ? 1 : 0), 0)
  return { done, total, ratio: total === 0 ? 0 : done / total }
}

export function nextStep(goal: Goal): Step | undefined {
  return goal.steps.find((step) => !step.done)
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
  if (record.version !== BACKUP_VERSION) {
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
  return {
    id: requiredString(record.id, `${label} is missing an id.`),
    title,
    why: typeof record.why === 'string' ? oneLine(record.why, LIMITS.why) : '',
    targetDate,
    steps: stepsValue.map((step, stepIndex) => parseStep(step, label, stepIndex)),
    archived: record.archived === undefined ? false : requiredBoolean(record.archived, label),
    createdAt:
      typeof record.createdAt === 'string' && record.createdAt.trim()
        ? record.createdAt
        : new Date(0).toISOString(),
  }
}

function parseStep(value: unknown, goalLabel: string, index: number): Step {
  const label = `${goalLabel}, step ${index + 1}`
  const record = objectRecord(value, label)
  const title = oneLine(requiredString(record.title, `${label} is missing a name.`), LIMITS.step)
  if (!title) throw new Error(`${label} is missing a name.`)
  if (typeof record.done !== 'boolean') throw new Error(`${label} is missing its done state.`)
  return {
    id: requiredString(record.id, `${label} is missing an id.`),
    title,
    done: record.done,
  }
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

function parseLocalDate(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number)
  return new Date(year ?? 0, (month ?? 1) - 1, day ?? 1)
}
