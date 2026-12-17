import { effectiveStatus, type Goal, type Priority, type StepStatus } from './model.ts'

export const FEATURED_WHY_LIMIT = 120
export const FEATURED_STEP_LIMIT = 4

const PRIORITY_RANK: Record<Priority, number> = {
  high: 0,
  medium: 1,
  low: 2,
  none: 3,
}

/** One line from a goal's why, cut on a word when it runs past the limit. */
export function summarizeWhy(why: string, max = FEATURED_WHY_LIMIT): string {
  const line = why.replace(/\s+/g, ' ').trim()
  if (line.length <= max) return line
  const slice = line.slice(0, max)
  const space = slice.lastIndexOf(' ')
  const shortened = space > max * 0.6 ? slice.slice(0, space) : slice
  return `${shortened.trimEnd()}…`
}

function inProgress(goal: Goal): boolean {
  return goal.steps.some((step) => effectiveStatus(step, goal.steps) === 'in-progress')
}

/** Highest priority, then a goal that is in progress, then the most recently updated. */
export function pickFeaturedGoal(goals: readonly Goal[]): Goal | null {
  const active = goals.filter((goal) => !goal.archived)
  if (active.length === 0) return null
  return [...active].sort((left, right) => {
    const priority = PRIORITY_RANK[left.priority] - PRIORITY_RANK[right.priority]
    if (priority !== 0) return priority
    const progress = Number(inProgress(right)) - Number(inProgress(left))
    if (progress !== 0) return progress
    if (left.updatedAt !== right.updatedAt) return left.updatedAt < right.updatedAt ? 1 : -1
    if (left.id === right.id) return 0
    return left.id < right.id ? -1 : 1
  })[0]
}

export function featuredStatusLabel(status: StepStatus): string {
  if (status === 'in-progress') return 'In progress'
  if (status === 'not-started') return 'Not started'
  if (status === 'blocked') return 'Blocked'
  return 'Done'
}

/** In-progress steps first, then ones that are ready to start. */
export function featuredStepPreview(
  goal: Goal,
  limit = FEATURED_STEP_LIMIT,
): { steps: { id: string; title: string; status: StepStatus }[]; more: number } {
  const ready = goal.steps
    .map((step) => ({ id: step.id, title: step.title, status: effectiveStatus(step, goal.steps) }))
    .filter((step) => step.status === 'in-progress' || step.status === 'not-started')
    .sort((left, right) => {
      if (left.status === right.status) return 0
      return left.status === 'in-progress' ? -1 : 1
    })
  const steps = ready.slice(0, limit)
  return { steps, more: Math.max(0, goal.steps.length - steps.length) }
}
