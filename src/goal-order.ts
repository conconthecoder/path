import type { Goal, Priority } from './model.ts'

export const GOAL_ORDER_KEY = 'path.goals.order'
export const TOP_PRIORITY_LIMIT = 5

export type GoalOrder = 'recent' | 'priority'

const PRIORITY_RANK: Record<Priority, number> = {
  high: 0,
  medium: 1,
  low: 2,
  none: 3,
}

export function goalOrderLabel(order: GoalOrder): string {
  return order === 'recent' ? 'Most recent' : 'Top 5 by priority'
}

/** Why the first goal in this order is the one on the featured card. */
export function featuredReason(order: GoalOrder): string {
  return order === 'recent' ? 'Most recent' : 'Highest priority'
}

export function loadGoalOrder(read: (key: string) => string | null = (key) => localStorage.getItem(key)): GoalOrder {
  try {
    const raw = read(GOAL_ORDER_KEY)
    return raw === 'priority' || raw === 'recent' ? raw : 'recent'
  } catch {
    return 'recent'
  }
}

export function saveGoalOrder(
  order: GoalOrder,
  write: (key: string, value: string) => void = (key, value) => localStorage.setItem(key, value),
): void {
  write(GOAL_ORDER_KEY, order)
}

function byRecent(left: Goal, right: Goal): number {
  if (left.updatedAt !== right.updatedAt) return left.updatedAt < right.updatedAt ? 1 : -1
  if (left.id === right.id) return 0
  return left.id < right.id ? -1 : 1
}

function byPriority(left: Goal, right: Goal): number {
  const priority = PRIORITY_RANK[left.priority] - PRIORITY_RANK[right.priority]
  if (priority !== 0) return priority
  return byRecent(left, right)
}

/** Goals in the chosen order. Priority keeps the first five. */
export function orderGoals(goals: readonly Goal[], order: GoalOrder): Goal[] {
  const sorted = [...goals].sort(order === 'priority' ? byPriority : byRecent)
  return order === 'priority' ? sorted.slice(0, TOP_PRIORITY_LIMIT) : sorted
}
