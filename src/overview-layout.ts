import { GRAPH, layoutPositions, type Goal } from './model.ts'

export const OVERVIEW = {
  goalWidth: 196,
  goalHeight: 52,
  stepWidth: 168,
  stepHeight: 36,
  columnGap: 56,
  rowGap: 16,
  bandGap: 48,
} as const

export type OverviewNode = {
  id: string
  kind: 'goal' | 'step'
  goalId: string
  title: string
  x: number
  y: number
  width: number
  height: number
}

export type OverviewEdge = {
  from: string
  to: string
}

export function layoutOverview(goals: readonly Goal[]): {
  nodes: OverviewNode[]
  edges: OverviewEdge[]
  width: number
  height: number
} {
  const nodes: OverviewNode[] = []
  const edges: OverviewEdge[] = []
  let y = 0
  let width: number = OVERVIEW.goalWidth
  const active = goals.filter((goal) => !goal.archived)

  for (const goal of active) {
    const positions = layoutPositions(goal.steps)
    const columns = new Map<number, Goal['steps']>()
    for (const step of goal.steps) {
      const placed = positions.get(step.id)
      const column = placed ? Math.round((placed.x - GRAPH.origin) / GRAPH.column) : 0
      const list = columns.get(column) ?? []
      list.push(step)
      columns.set(column, list)
    }
    const columnIndexes = [...columns.keys()].sort((left, right) => left - right)
    const rowCount = Math.max(1, ...[...columns.values()].map((items) => items.length))
    const stack = (count: number) => count * OVERVIEW.stepHeight + Math.max(0, count - 1) * OVERVIEW.rowGap
    const band = Math.max(OVERVIEW.goalHeight, stack(rowCount))
    nodes.push({
      id: goal.id,
      kind: 'goal',
      goalId: goal.id,
      title: goal.title,
      x: 0,
      y: y + (band - OVERVIEW.goalHeight) / 2,
      width: OVERVIEW.goalWidth,
      height: OVERVIEW.goalHeight,
    })
    const known = new Set(goal.steps.map((step) => step.id))
    for (const step of goal.steps) {
      const roots = step.dependsOn.filter((id) => id !== step.id && known.has(id))
      const nested = step.parentId !== null && known.has(step.parentId)
      if (roots.length === 0 && !nested) edges.push({ from: goal.id, to: step.id })
      for (const from of roots) edges.push({ from, to: step.id })
    }
    for (const column of columnIndexes) {
      const items = columns.get(column) ?? []
      const height = stack(items.length)
      let rowY = y + (band - height) / 2
      const x = OVERVIEW.goalWidth + OVERVIEW.columnGap + column * (OVERVIEW.stepWidth + OVERVIEW.columnGap)
      for (const step of items) {
        nodes.push({
          id: step.id,
          kind: 'step',
          goalId: goal.id,
          title: step.title,
          x,
          y: rowY,
          width: OVERVIEW.stepWidth,
          height: OVERVIEW.stepHeight,
        })
        width = Math.max(width, x + OVERVIEW.stepWidth)
        rowY += OVERVIEW.stepHeight + OVERVIEW.rowGap
      }
    }
    y += band + OVERVIEW.bandGap
  }

  return {
    nodes,
    edges,
    width,
    height: active.length === 0 ? 0 : Math.max(OVERVIEW.goalHeight, y - OVERVIEW.bandGap),
  }
}
