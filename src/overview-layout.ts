import { childrenOf, effectiveStatus, type Goal, type Priority, type Step } from './model.ts'

export type NodeTone = 'now' | 'done' | 'progress' | 'idle' | 'blocked'

export type OverviewNode = {
  id: string
  kind: 'goal' | 'step'
  goalId: string
  title: string
  x: number
  y: number
  r: number
  depth: number
  tone: NodeTone
  priority: Priority
}

export type OverviewEdge = {
  from: string
  to: string
  kind: 'nest' | 'depends'
}

const LABEL_GUTTER = 168
const SIBLING_GAP = 36
const DEPTH_GAP = 176
const BAND_GAP = 108
const ORIGIN_X = 40

export function layoutOverview(
  goals: readonly Goal[],
  nowIds: ReadonlySet<string> = new Set(),
): {
  nodes: OverviewNode[]
  edges: OverviewEdge[]
  width: number
  height: number
} {
  const nodes: OverviewNode[] = []
  const edges: OverviewEdge[] = []
  let cursor = 24
  const active = goals.filter((goal) => !goal.archived)

  for (const goal of active) {
    const roots = goal.steps.filter((step) => !step.parentId || !goal.steps.some((item) => item.id === step.parentId))
    const bandStart = cursor
    if (roots.length === 0) {
      nodes.push(goalNode(goal, bandStart + 18))
      cursor = bandStart + 64 + BAND_GAP
    } else {
      let y = bandStart
      for (const root of roots) {
        y += layoutStep(goal, root, 0, ORIGIN_X + DEPTH_GAP, y, nowIds, nodes, edges)
        edges.push({ from: goal.id, to: root.id, kind: 'nest' })
      }
      const placed = nodes.filter((node) => node.goalId === goal.id && node.kind === 'step')
      const mid = placed.length === 0 ? bandStart + 18 : (placed[0]!.y + placed[placed.length - 1]!.y) / 2
      nodes.push(goalNode(goal, mid))
      cursor = Math.max(y, mid + 36) + BAND_GAP
    }
    const known = new Set(goal.steps.map((step) => step.id))
    for (const step of goal.steps) {
      for (const dependency of step.dependsOn) {
        if (!known.has(dependency) || dependency === step.id) continue
        const nested = edges.some(
          (edge) =>
            edge.kind === 'nest' &&
            ((edge.from === dependency && edge.to === step.id) || (edge.from === step.id && edge.to === dependency)),
        )
        if (nested) continue
        edges.push({ from: dependency, to: step.id, kind: 'depends' })
      }
    }
  }

  let width = 280
  let height = active.length === 0 ? 0 : 48
  for (const node of nodes) {
    width = Math.max(width, node.x + node.r + LABEL_GUTTER)
    height = Math.max(height, node.y + node.r + 28)
  }
  return { nodes, edges, width, height }
}

/** The node, its ancestors, and every step under it. */
export function lineageOf(nodes: readonly OverviewNode[], edges: readonly OverviewEdge[], id: string): Set<string> {
  const nest = edges.filter((edge) => edge.kind === 'nest')
  const parent = new Map<string, string>()
  const kids = new Map<string, string[]>()
  for (const edge of nest) {
    parent.set(edge.to, edge.from)
    const list = kids.get(edge.from) ?? []
    list.push(edge.to)
    kids.set(edge.from, list)
  }
  const seen = new Set<string>()
  let cursor: string | undefined = id
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor)
    cursor = parent.get(cursor)
  }
  const stack = [id]
  while (stack.length > 0) {
    const current = stack.pop()
    if (!current) continue
    seen.add(current)
    for (const child of kids.get(current) ?? []) {
      if (!seen.has(child)) stack.push(child)
    }
  }
  if (!nodes.some((node) => node.id === id)) return new Set()
  return seen
}

function layoutStep(
  goal: Goal,
  step: Step,
  depth: number,
  x: number,
  y: number,
  nowIds: ReadonlySet<string>,
  nodes: OverviewNode[],
  edges: OverviewEdge[],
): number {
  const kids = childrenOf(goal.steps, step.id)
  const radius = stepRadius(depth, goal.priority)
  if (kids.length === 0) {
    nodes.push(stepNode(goal, step, x, y + radius, radius, depth, nowIds))
    return Math.max(52, radius * 2 + SIBLING_GAP)
  }
  let childY = y
  const centers: number[] = []
  for (const child of kids) {
    const before = nodes.length
    childY += layoutStep(goal, child, depth + 1, x + DEPTH_GAP, childY, nowIds, nodes, edges)
    const placed = nodes.slice(before).find((node) => node.id === child.id)
    if (placed) centers.push(placed.y)
    edges.push({ from: step.id, to: child.id, kind: 'nest' })
  }
  const center = centers.length > 0 ? (centers[0]! + centers[centers.length - 1]!) / 2 : y + radius
  nodes.push(stepNode(goal, step, x, center, radius, depth, nowIds))
  return Math.max(childY - y, 52)
}

function goalNode(goal: Goal, y: number): OverviewNode {
  return {
    id: goal.id,
    kind: 'goal',
    goalId: goal.id,
    title: goal.title,
    x: ORIGIN_X,
    y,
    r: goal.priority === 'high' ? 8 : goal.priority === 'medium' ? 6.5 : 5.5,
    depth: 0,
    tone: 'now',
    priority: goal.priority,
  }
}

function stepNode(
  goal: Goal,
  step: Step,
  x: number,
  y: number,
  radius: number,
  depth: number,
  nowIds: ReadonlySet<string>,
): OverviewNode {
  return {
    id: step.id,
    kind: 'step',
    goalId: goal.id,
    title: step.title,
    x,
    y,
    r: radius,
    depth,
    tone: toneOf(step, goal.steps, nowIds),
    priority: goal.priority,
  }
}

function stepRadius(depth: number, priority: Priority): number {
  const boost = priority === 'high' ? 0.45 : 0
  if (depth <= 0) return 4.6 + boost
  if (depth === 1) return 3.4 + boost * 0.6
  return 2.5
}

function toneOf(step: Step, steps: readonly Step[], nowIds: ReadonlySet<string>): NodeTone {
  const status = effectiveStatus(step, steps)
  if (status === 'blocked') return 'blocked'
  if (status === 'done') return 'done'
  if (nowIds.has(step.id)) return 'now'
  if (status === 'in-progress') return 'progress'
  return 'idle'
}
