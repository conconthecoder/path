import { childrenOf, effectiveStatus, isComplete, type Step, type StepStatus } from './model.ts'

/** How many siblings a quiet preview shows before asking to reveal the rest. */
export const SLICE_LIMIT = 4

export type SliceNode = {
  id: string
  title: string
  status: StepStatus
  complete: boolean
  childCount: number
  children: SliceNode[]
  /** Children that exist but are not in `children`, because the slice stopped. */
  hidden: number
}

/**
 * A capped slice of a step tree.
 * `depth` is how many levels below this parent to include.
 * Depth 0 returns this level only, so a deep nest is never dumped at once.
 */
export function sliceSteps(
  steps: readonly Step[],
  parentId: string | null,
  options?: { limit?: number; depth?: number },
): { nodes: SliceNode[]; hidden: number } {
  const limit = options?.limit ?? SLICE_LIMIT
  const depth = Math.max(0, options?.depth ?? 0)
  const all =
    parentId === null
      ? steps.filter((step) => !step.parentId || !steps.some((item) => item.id === step.parentId))
      : childrenOf(steps, parentId)
  const cap = Number.isFinite(limit) ? Math.max(0, limit) : all.length
  const shown = all.slice(0, cap)
  const nodes = shown.map((step) => {
    const kids = childrenOf(steps, step.id)
    const nested =
      depth > 0 ? sliceSteps(steps, step.id, { limit: cap, depth: depth - 1 }) : { nodes: [], hidden: kids.length }
    return {
      id: step.id,
      title: step.title,
      status: effectiveStatus(step, steps),
      complete: isComplete(step, steps),
      childCount: kids.length,
      children: nested.nodes,
      hidden: depth > 0 ? nested.hidden : kids.length,
    }
  })
  return { nodes, hidden: Math.max(0, all.length - shown.length) }
}
