import { useState } from 'react'
import { SLICE_LIMIT, sliceSteps, type SliceNode } from '../tree-slice.ts'
import type { Step } from '../model.ts'
import { cn } from '@/lib/utils'
import { statusMarkClass } from './bits.tsx'

export function StepSlice({
  steps,
  onPick,
  pickable,
}: {
  steps: readonly Step[]
  onPick?: (id: string) => void
  pickable?: (step: Step) => boolean
}) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const [limits, setLimits] = useState<Record<string, number>>({})

  function toggle(id: string) {
    setOpen((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <SliceLevel
      steps={steps}
      parentId={null}
      open={open}
      limits={limits}
      onToggle={toggle}
      onMore={(key, limit) => setLimits((current) => ({ ...current, [key]: limit }))}
      onPick={onPick}
      pickable={pickable}
    />
  )
}

function SliceLevel({
  steps,
  parentId,
  open,
  limits,
  onToggle,
  onMore,
  onPick,
  pickable,
}: {
  steps: readonly Step[]
  parentId: string | null
  open: ReadonlySet<string>
  limits: Record<string, number>
  onToggle: (id: string) => void
  onMore: (key: string, limit: number) => void
  onPick?: (id: string) => void
  pickable?: (step: Step) => boolean
}) {
  const key = parentId ?? 'root'
  const limit = limits[key] ?? SLICE_LIMIT
  const slice = sliceSteps(steps, parentId, { limit, depth: 0 })
  if (slice.nodes.length === 0 && slice.hidden === 0) return null
  return (
    <ul className={parentId ? 'mt-1 ml-3 border-l border-white/12 pl-3' : 'mt-2'} data-testid={parentId ? undefined : 'step-slice'}>
      {slice.nodes.map((node) => (
        <SliceRow
          key={node.id}
          node={node}
          steps={steps}
          expanded={open.has(node.id)}
          open={open}
          limits={limits}
          onToggle={onToggle}
          onMore={onMore}
          onPick={onPick}
          pickable={pickable}
        />
      ))}
      {slice.hidden > 0 ? (
        <li>
          <button
            type="button"
            className="py-1 text-[12px] text-[#6f6f6f] hover:text-white"
            onClick={() => onMore(key, limit + SLICE_LIMIT)}
          >
            +{slice.hidden} more
          </button>
        </li>
      ) : null}
    </ul>
  )
}

function SliceRow({
  node,
  steps,
  expanded,
  open,
  limits,
  onToggle,
  onMore,
  onPick,
  pickable,
}: {
  node: SliceNode
  steps: readonly Step[]
  expanded: boolean
  open: ReadonlySet<string>
  limits: Record<string, number>
  onToggle: (id: string) => void
  onMore: (key: string, limit: number) => void
  onPick?: (id: string) => void
  pickable?: (step: Step) => boolean
}) {
  const step = steps.find((item) => item.id === node.id)
  const canPick = Boolean(onPick && step && (pickable ? pickable(step) : true))
  const titleClass = node.complete
    ? 'min-w-0 text-left text-[15px] leading-snug text-[#8f8f8f] line-through decoration-white/30'
    : 'min-w-0 text-left text-[15px] leading-snug text-white'
  return (
    <li className="py-0.5" data-testid="slice-step" data-complete={node.complete ? 'true' : 'false'}>
      <div className="flex items-baseline gap-2">
        <span aria-hidden="true" className={cn('mt-1 size-[8px] shrink-0 self-center rounded-full border', statusMarkClass(node.status))} />
        {canPick ? (
          <button type="button" onClick={() => onPick?.(node.id)} className={titleClass}>
            {node.title}
          </button>
        ) : (
          <span className={titleClass}>{node.title}</span>
        )}
        {node.childCount > 0 ? (
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={`${expanded ? 'Collapse' : 'Expand'} ${node.title}`}
            onClick={() => onToggle(node.id)}
            className="shrink-0 text-[12px] text-[#6f6f6f] hover:text-white"
          >
            {expanded ? '↓' : '›'}
          </button>
        ) : null}
      </div>
      {expanded ? (
        <SliceLevel
          steps={steps}
          parentId={node.id}
          open={open}
          limits={limits}
          onToggle={onToggle}
          onMore={onMore}
          onPick={onPick}
          pickable={pickable}
        />
      ) : null}
    </li>
  )
}
