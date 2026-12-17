import { useEffect, useRef, useState } from 'react'
import {
  canLink,
  displayPositions,
  effectiveStatus,
  GRAPH,
  nestedRelatives,
  nextStatus,
  type Goal,
  type Step,
  type StepStatus,
} from '../model.ts'
import { useGoals } from '../goals.tsx'
import { TextButton } from './bits.tsx'

type Point = { x: number; y: number }
type Selection = { kind: 'node'; id: string } | { kind: 'edge'; from: string; to: string }

type Drag =
  | { kind: 'pan'; pointerId: number; x: number; y: number; panX: number; panY: number }
  | { kind: 'node'; pointerId: number; id: string; grabX: number; grabY: number; x: number; y: number; moved: boolean }
  | { kind: 'link'; pointerId: number; fromId: string }

export function GoalGraph({ goal }: { goal: Goal }) {
  const { linkSteps, unlinkSteps, placeSteps, arrangeSteps, updateStep } = useGoals()
  const svgRef = useRef<SVGSVGElement>(null)
  const dragRef = useRef<Drag | null>(null)
  const viewRef = useRef({ panX: 40, panY: 40, zoom: 1 })
  const arrangePending = useRef(false)
  const [pan, setPan] = useState({ x: 40, y: 40 })
  const [zoom, setZoom] = useState(1)
  const [draft, setDraft] = useState<{ id: string; x: number; y: number } | null>(null)
  const [link, setLink] = useState<{ fromId: string; x: number; y: number } | null>(null)
  const [selected, setSelected] = useState<Selection | null>(null)
  const [note, setNote] = useState('')

  useEffect(() => {
    viewRef.current = { panX: pan.x, panY: pan.y, zoom }
  }, [pan.x, pan.y, zoom])

  const positions = displayPositions(goal.steps)
  if (draft) positions.set(draft.id, { x: draft.x, y: draft.y })

  function toWorld(clientX: number, clientY: number): Point {
    const rect = svgRef.current?.getBoundingClientRect()
    const view = viewRef.current
    if (!rect) return { x: 0, y: 0 }
    return {
      x: (clientX - rect.left - view.panX) / view.zoom,
      y: (clientY - rect.top - view.panY) / view.zoom,
    }
  }

  function fit() {
    const svg = svgRef.current
    if (!svg || goal.steps.length === 0) return
    const shown = displayPositions(goal.steps)
    const bounds = boundsOf([...shown.values()])
    const rect = svg.getBoundingClientRect()
    if (rect.width < 10 || rect.height < 10) return
    const pad = 36
    const nextZoom = clamp(
      Math.min((rect.width - pad * 2) / bounds.width, (rect.height - pad * 2) / bounds.height),
      rect.width < 700 ? 0.9 : 0.55,
      1.35,
    )
    const spareY = rect.height - bounds.height * nextZoom
    setZoom(nextZoom)
    setPan({
      x: (rect.width - bounds.width * nextZoom) / 2 - bounds.minX * nextZoom,
      y: (spareY > 96 ? 48 : Math.max(20, spareY / 2)) - bounds.minY * nextZoom,
    })
  }

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => fit())
    return () => window.cancelAnimationFrame(frame)
    // Fit when this goal's graph opens. Later moves stay where the user left them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goal.id])

  useEffect(() => {
    if (!arrangePending.current) return
    arrangePending.current = false
    const frame = window.requestAnimationFrame(() => fit())
    return () => window.cancelAnimationFrame(frame)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goal.steps])

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const rect = svg.getBoundingClientRect()
      const pointX = event.clientX - rect.left
      const pointY = event.clientY - rect.top
      const current = viewRef.current.zoom
      const next = clamp(current * (event.deltaY < 0 ? 1.08 : 1 / 1.08), 0.35, 2.2)
      setZoom(next)
      setPan({
        x: pointX - ((pointX - viewRef.current.panX) / current) * next,
        y: pointY - ((pointY - viewRef.current.panY) / current) * next,
      })
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }, [])

  useEffect(() => {
    if (!note) return
    const timeout = window.setTimeout(() => setNote(''), 2400)
    return () => window.clearTimeout(timeout)
  }, [note])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return
      if (event.key === 'Escape' && selected?.kind === 'node') {
        setSelected(null)
        return
      }
      if (selected?.kind !== 'edge') return
      if (event.key !== 'Delete' && event.key !== 'Backspace') return
      event.preventDefault()
      unlinkSteps(goal.id, selected.to, selected.from)
      setSelected(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [goal.id, selected, unlinkSteps])

  function zoomBy(factor: number) {
    const svg = svgRef.current
    if (!svg) return
    const rect = svg.getBoundingClientRect()
    const pointX = rect.width / 2
    const pointY = rect.height / 2
    const current = viewRef.current.zoom
    const next = clamp(current * factor, 0.35, 2.2)
    setZoom(next)
    setPan({
      x: pointX - ((pointX - viewRef.current.panX) / current) * next,
      y: pointY - ((pointY - viewRef.current.panY) / current) * next,
    })
  }

  function onPointerDown(event: React.PointerEvent<SVGSVGElement>) {
    if (event.button !== 0) return
    const target = event.target as Element
    if (target.closest('[data-port], [data-node], [data-edge]')) return
    dragRef.current = {
      kind: 'pan',
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      panX: viewRef.current.panX,
      panY: viewRef.current.panY,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    setSelected(null)
  }

  function onPointerMove(event: React.PointerEvent<SVGSVGElement>) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    if (drag.kind === 'pan') {
      setPan({ x: drag.panX + event.clientX - drag.x, y: drag.panY + event.clientY - drag.y })
      return
    }
    const world = toWorld(event.clientX, event.clientY)
    if (drag.kind === 'node') {
      const x = world.x - drag.grabX
      const y = world.y - drag.grabY
      if (Math.hypot(x - drag.x, y - drag.y) > 3) drag.moved = true
      setDraft({ id: drag.id, x, y })
      return
    }
    setLink({ fromId: drag.fromId, x: world.x, y: world.y })
  }

  function onPointerUp(event: React.PointerEvent<SVGSVGElement>) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    if (drag.kind === 'node') {
      if (drag.moved) {
        const world = toWorld(event.clientX, event.clientY)
        placeSteps(goal.id, new Map([[drag.id, { x: world.x - drag.grabX, y: world.y - drag.grabY }]]))
      } else if (selected?.kind === 'node' && selected.id !== drag.id) {
        const target = goal.steps.find((step) => step.id === drag.id)
        const already = target?.dependsOn.includes(selected.id) ?? false
        if (already) unlinkSteps(goal.id, drag.id, selected.id)
        else if (canLink(goal.steps, drag.id, selected.id)) linkSteps(goal.id, drag.id, selected.id)
        else if (nestedRelatives(goal.steps, drag.id, selected.id)) setNote('A step can’t block one inside its own branch.')
        else setNote('Those steps would loop.')
      } else {
        setSelected({ kind: 'node', id: drag.id })
      }
      setDraft(null)
      return
    }
    if (drag.kind === 'link') {
      const world = toWorld(event.clientX, event.clientY)
      const target = hitNode(world, positions, drag.fromId)
      setLink(null)
      if (!target) return
      if (!canLink(goal.steps, target, drag.fromId)) {
        setNote(nestedRelatives(goal.steps, target, drag.fromId) ? 'A step can’t block one inside its own branch.' : 'Those steps would loop.')
        return
      }
      linkSteps(goal.id, target, drag.fromId)
      return
    }
  }

  const selectedStep = selected?.kind === 'node' ? goal.steps.find((step) => step.id === selected.id) : undefined

  return (
    <div className="mt-10">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        <TextButton type="button" className="h-10" onClick={() => zoomBy(1 / 1.15)} aria-label="Zoom out">
          −
        </TextButton>
        <TextButton type="button" className="h-10" onClick={() => zoomBy(1.15)} aria-label="Zoom in">
          +
        </TextButton>
        <TextButton type="button" className="h-10" onClick={fit}>
          Fit
        </TextButton>
        <TextButton
          type="button"
          className="h-10"
          onClick={() => {
            arrangePending.current = true
            arrangeSteps(goal.id)
          }}
        >
          Arrange
        </TextButton>
        {selected?.kind === 'edge' ? (
          <TextButton
            type="button"
            className="h-10 text-white"
            onClick={() => {
              unlinkSteps(goal.id, selected.to, selected.from)
              setSelected(null)
            }}
          >
            Remove link
          </TextButton>
        ) : null}
      </div>
      <p className="mt-1 text-[13px] text-[#9a9a9a]">
        {selected?.kind === 'node'
          ? `“${selectedStep?.title ?? 'This step'}” is selected. Click the steps it blocks.`
          : 'Click a step, then click the steps it blocks.'}
      </p>
      <p className="sr-only" aria-live="polite">
        {note}
      </p>
      {note ? <p className="mt-2 text-[13px] text-[#9a9a9a]">{note}</p> : null}
      <svg
        ref={svgRef}
        data-testid="goal-graph"
        className="relative left-1/2 mt-4 h-[68vh] min-h-[360px] w-screen max-w-[100vw] -translate-x-1/2 touch-none border-y border-white/10 sm:h-[min(70vh,640px)]"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <g transform={`translate(${pan.x} ${pan.y}) scale(${zoom})`}>
          {goal.steps.flatMap((step) =>
            step.dependsOn.flatMap((fromId) => {
              const from = positions.get(fromId)
              const to = positions.get(step.id)
              if (!from || !to) return []
              const active = selected?.kind === 'edge' && selected.from === fromId && selected.to === step.id
              const blocked = effectiveStatus(step, goal.steps) === 'blocked'
              const start = { x: from.x + GRAPH.width, y: from.y + GRAPH.height / 2 }
              const end = { x: to.x, y: to.y + GRAPH.height / 2 }
              const d = curve(start.x, start.y, end.x, end.y)
              return [
                <g key={`${fromId}-${step.id}`} data-edge="true">
                  <path
                    d={d}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={14}
                    onPointerDown={(event) => {
                      event.stopPropagation()
                      setSelected({ kind: 'edge', from: fromId, to: step.id })
                    }}
                  />
                  <path
                    d={d}
                    fill="none"
                    stroke={active ? '#ffffff' : blocked ? '#8a8a8a' : '#6a6a6a'}
                    strokeWidth={1}
                    strokeDasharray={blocked ? '3 3' : undefined}
                    pointerEvents="none"
                  />
                </g>,
              ]
            }),
          )}
          {link
            ? (() => {
                const from = positions.get(link.fromId)
                if (!from) return null
                return (
                  <path
                    d={curve(from.x + GRAPH.width, from.y + GRAPH.height / 2, link.x, link.y)}
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth={1}
                    pointerEvents="none"
                  />
                )
              })()
            : null}
          {goal.steps.map((step) => {
            const point = positions.get(step.id)
            if (!point) return null
            return (
              <GraphNode
                key={step.id}
                step={step}
                steps={goal.steps}
                point={point}
                selected={selected?.kind === 'node' && selected.id === step.id}
                onDragStart={(event) => {
                  const world = toWorld(event.clientX, event.clientY)
                  dragRef.current = {
                    kind: 'node',
                    pointerId: event.pointerId,
                    id: step.id,
                    grabX: world.x - point.x,
                    grabY: world.y - point.y,
                    x: point.x,
                    y: point.y,
                    moved: false,
                  }
                  svgRef.current?.setPointerCapture(event.pointerId)
                }}
                onCycle={() => updateStep(goal.id, step.id, { status: nextStatus(effectiveStatus(step, goal.steps)) })}
                onLinkStart={(event) => {
                  const world = toWorld(event.clientX, event.clientY)
                  dragRef.current = { kind: 'link', pointerId: event.pointerId, fromId: step.id }
                  setLink({ fromId: step.id, x: world.x, y: world.y })
                  svgRef.current?.setPointerCapture(event.pointerId)
                }}
              />
            )
          })}
        </g>
      </svg>
    </div>
  )
}

export function StepSketch({ steps }: { steps: readonly Step[] }) {
  if (steps.length === 0) return <p className="text-[15px] text-[#9a9a9a]">No steps yet</p>
  const positions = displayPositions(steps)
  const bounds = boundsOf([...positions.values()])
  const pad = 20
  return (
    <svg
      viewBox={`${bounds.minX - pad} ${bounds.minY - pad} ${bounds.width + pad * 2} ${bounds.height + pad * 2}`}
      className="h-48 w-full"
      role="img"
      aria-hidden="true"
    >
      {steps.flatMap((step) =>
        step.dependsOn.flatMap((fromId) => {
          const from = positions.get(fromId)
          const to = positions.get(step.id)
          if (!from || !to) return []
          const blocked = effectiveStatus(step, steps) === 'blocked'
          return [
            <path
              key={`${fromId}-${step.id}`}
              d={curve(from.x + GRAPH.width, from.y + GRAPH.height / 2, to.x, to.y + GRAPH.height / 2)}
              fill="none"
              stroke={blocked ? '#8a8a8a' : '#6a6a6a'}
              strokeDasharray={blocked ? '3 3' : undefined}
              strokeWidth={1}
            />,
          ]
        }),
      )}
      {steps.map((step) => {
        const point = positions.get(step.id)
        if (!point) return null
        return <GraphNode key={step.id} step={step} steps={steps} point={point} selected={false} />
      })}
    </svg>
  )
}

function nodeChrome(status: StepStatus): { stroke: string; opacity: number; filter?: string } {
  if (status === 'done') return { stroke: '#ffffff', opacity: 1, filter: 'drop-shadow(0 0 3px rgba(255,255,255,0.95))' }
  if (status === 'in-progress') return { stroke: '#f4f4f4', opacity: 1, filter: 'drop-shadow(0 0 6px rgba(255,255,255,0.8))' }
  if (status === 'blocked') return { stroke: '#ff3b30', opacity: 1 }
  return { stroke: '#ffffff', opacity: 0.22 }
}

function GraphNode({
  step,
  steps,
  point,
  selected,
  onDragStart,
  onLinkStart,
  onCycle,
}: {
  step: Step
  steps: readonly Step[]
  point: Point
  selected: boolean
  onDragStart?: (event: React.PointerEvent<SVGElement>) => void
  onLinkStart?: (event: React.PointerEvent<SVGCircleElement>) => void
  onCycle?: () => void
}) {
  const status = effectiveStatus(step, steps)
  const chrome = nodeChrome(status)
  return (
    <g data-node="true" data-testid="graph-node" data-selected={selected ? 'true' : undefined} transform={`translate(${point.x} ${point.y})`}>
      {selected ? (
        <rect x={-5} y={-5} width={GRAPH.width + 10} height={GRAPH.height + 10} rx={10} fill="none" stroke="#ffffff" strokeWidth={1} pointerEvents="none" />
      ) : null}
      <rect
        width={GRAPH.width}
        height={GRAPH.height}
        rx={8}
        fill="#000"
        stroke={chrome.stroke}
        strokeOpacity={chrome.opacity}
        strokeWidth={status === 'done' ? 1.6 : 1}
        style={chrome.filter ? { filter: chrome.filter } : undefined}
        onPointerDown={(event) => {
          event.stopPropagation()
          onDragStart?.(event)
        }}
      />
      <circle
        data-status="true"
        cx={16}
        cy={GRAPH.height / 2}
        r={11}
        fill="transparent"
        onPointerDown={(event) => {
          event.stopPropagation()
          onCycle?.()
        }}
      />
      <circle
        cx={16}
        cy={GRAPH.height / 2}
        r={3.5}
        fill={status === 'done' ? '#ffffff' : 'none'}
        stroke={status === 'blocked' ? '#ff3b30' : '#ffffff'}
        strokeOpacity={status === 'not-started' ? 0.3 : 1}
        pointerEvents="none"
      />
      <foreignObject x={28} y={8} width={GRAPH.width - 48} height={GRAPH.height - 16} pointerEvents="none">
        <div
          className="truncate text-[13px] leading-8"
          style={{
            color: status === 'done' ? '#8f8f8f' : '#ffffff',
            textDecoration: status === 'done' ? 'line-through' : undefined,
          }}
        >
          {step.title}
        </div>
      </foreignObject>
      {onLinkStart ? (
        <>
          <circle
            data-port="true"
            cx={GRAPH.width}
            cy={GRAPH.height / 2}
            r={12}
            fill="transparent"
            className="cursor-crosshair"
            onPointerDown={(event) => {
              event.stopPropagation()
              onLinkStart(event)
            }}
          />
          <circle
            cx={GRAPH.width}
            cy={GRAPH.height / 2}
            r={3}
            fill="#000"
            stroke="#9a9a9a"
            pointerEvents="none"
          />
        </>
      ) : null}
    </g>
  )
}

function curve(x1: number, y1: number, x2: number, y2: number): string {
  const bend = Math.max(36, Math.abs(x2 - x1) * 0.45)
  const direction = x2 >= x1 ? 1 : -1
  return `M ${x1} ${y1} C ${x1 + bend * direction} ${y1}, ${x2 - bend * direction} ${y2}, ${x2} ${y2}`
}

function boundsOf(points: Point[]): { minX: number; minY: number; width: number; height: number } {
  const minX = Math.min(...points.map((point) => point.x))
  const minY = Math.min(...points.map((point) => point.y))
  const maxX = Math.max(...points.map((point) => point.x + GRAPH.width))
  const maxY = Math.max(...points.map((point) => point.y + GRAPH.height))
  return { minX, minY, width: Math.max(GRAPH.width, maxX - minX), height: Math.max(GRAPH.height, maxY - minY) }
}

function hitNode(point: Point, positions: Map<string, Point>, ignoreId: string): string | null {
  for (const [id, node] of positions) {
    if (id === ignoreId) continue
    if (point.x >= node.x && point.x <= node.x + GRAPH.width && point.y >= node.y && point.y <= node.y + GRAPH.height) {
      return id
    }
  }
  return null
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
