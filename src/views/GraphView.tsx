import { useEffect, useMemo, useRef, useState } from 'react'
import { useGoals } from '../goals.tsx'
import { placedIds } from '../now.ts'
import { hrefFor } from '../routes.ts'
import { layoutOverview, type OverviewNode } from '../overview-layout.ts'
import { TextButton } from '../components/bits.tsx'

export function GraphView() {
  const { goals, now } = useGoals()
  const svgRef = useRef<SVGSVGElement>(null)
  const viewRef = useRef({ panX: 32, panY: 32, zoom: 1 })
  const dragRef = useRef<{ pointerId: number; x: number; y: number; panX: number; panY: number } | null>(null)
  const [pan, setPan] = useState({ x: 32, y: 32 })
  const [zoom, setZoom] = useState(1)
  const layout = useMemo(() => layoutOverview(goals), [goals])
  const focus = placedIds(now)
  const signature = goals.map((goal) => `${goal.id}:${goal.archived ? 1 : 0}:${goal.steps.length}:${goal.priority}`).join('|')

  useEffect(() => {
    document.title = 'Graph · Path'
  }, [])

  useEffect(() => {
    viewRef.current = { panX: pan.x, panY: pan.y, zoom }
  }, [pan.x, pan.y, zoom])

  function fit() {
    const svg = svgRef.current
    if (!svg || layout.nodes.length === 0) return
    const rect = svg.getBoundingClientRect()
    if (rect.width < 10 || rect.height < 10) return
    const pad = 48
    const nextZoom = clamp(
      Math.min((rect.width - pad * 2) / Math.max(layout.width, 1), (rect.height - pad * 2) / Math.max(layout.height, 1)),
      0.08,
      1.25,
    )
    setZoom(nextZoom)
    setPan({
      x: (rect.width - layout.width * nextZoom) / 2,
      y: Math.max(28, (rect.height - layout.height * nextZoom) / 2),
    })
  }

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => fit())
    const svg = svgRef.current
    if (!svg || typeof ResizeObserver === 'undefined') return () => window.cancelAnimationFrame(frame)
    const observer = new ResizeObserver(() => fit())
    observer.observe(svg)
    return () => {
      window.cancelAnimationFrame(frame)
      observer.disconnect()
    }
    // Fit when the forest or the column changes. Panning stays where the user left it otherwise.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature])

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const rect = svg.getBoundingClientRect()
      const pointX = event.clientX - rect.left
      const pointY = event.clientY - rect.top
      const current = viewRef.current.zoom
      const next = clamp(current * (event.deltaY < 0 ? 1.08 : 1 / 1.08), 0.08, 2.2)
      setZoom(next)
      setPan({
        x: pointX - ((pointX - viewRef.current.panX) / current) * next,
        y: pointY - ((pointY - viewRef.current.panY) / current) * next,
      })
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }, [layout.nodes.length])

  function zoomBy(factor: number) {
    const svg = svgRef.current
    if (!svg) return
    const rect = svg.getBoundingClientRect()
    const pointX = rect.width / 2
    const pointY = rect.height / 2
    const current = viewRef.current.zoom
    const next = clamp(current * factor, 0.08, 2.2)
    setZoom(next)
    setPan({
      x: pointX - ((pointX - viewRef.current.panX) / current) * next,
      y: pointY - ((pointY - viewRef.current.panY) / current) * next,
    })
  }

  const byId = new Map(layout.nodes.map((node) => [node.id, node]))

  return (
    <div data-testid="graph-view">
      <h1 className="text-[1.75rem] font-medium tracking-[-0.03em]">Graph</h1>
      <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-[#9a9a9a]">
        Every current goal, then the steps that lead through it. Drag to move. Scroll to zoom.
      </p>
      <div className="mt-8 flex gap-5">
        <TextButton type="button" className="h-10" onClick={() => zoomBy(1 / 1.12)} aria-label="Zoom out">
          −
        </TextButton>
        <TextButton type="button" className="h-10" onClick={() => zoomBy(1.12)} aria-label="Zoom in">
          +
        </TextButton>
        <TextButton type="button" className="h-10" onClick={fit}>
          Fit
        </TextButton>
      </div>
      {layout.nodes.length === 0 ? (
        <p className="mt-12 text-[15px] text-[#9a9a9a]">No current goals.</p>
      ) : (
        <svg
          ref={svgRef}
          data-testid="overview-graph"
          className="mt-4 h-[min(46vh,22rem)] min-h-[220px] w-full cursor-grab touch-none border-y border-white/10 active:cursor-grabbing"
          onPointerDown={(event) => {
            if (event.button !== 0) return
            const target = event.target as Element
            if (target.closest('[data-node]')) return
            dragRef.current = {
              pointerId: event.pointerId,
              x: event.clientX,
              y: event.clientY,
              panX: viewRef.current.panX,
              panY: viewRef.current.panY,
            }
            event.currentTarget.setPointerCapture(event.pointerId)
          }}
          onPointerMove={(event) => {
            const drag = dragRef.current
            if (!drag || drag.pointerId !== event.pointerId) return
            setPan({ x: drag.panX + event.clientX - drag.x, y: drag.panY + event.clientY - drag.y })
          }}
          onPointerUp={() => {
            dragRef.current = null
          }}
          onPointerCancel={() => {
            dragRef.current = null
          }}
        >
          <defs>
            <filter id="soft-glow" x="-60%" y="-80%" width="220%" height="260%">
              <feGaussianBlur stdDeviation="5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          <g transform={`translate(${pan.x} ${pan.y}) scale(${zoom})`}>
            {layout.edges.map((edge) => {
              const from = byId.get(edge.from)
              const to = byId.get(edge.to)
              if (!from || !to) return null
              const start = { x: from.x + from.width, y: from.y + from.height / 2 }
              const end = { x: to.x, y: to.y + to.height / 2 }
              return (
                <path
                  key={`${edge.from}-${edge.to}`}
                  d={curve(start.x, start.y, end.x, end.y)}
                  fill="none"
                  stroke="rgba(255,255,255,0.28)"
                  strokeWidth={1}
                />
              )
            })}
            {layout.nodes.map((node) => {
              const goal = goals.find((item) => item.id === node.goalId)
              const glow = node.kind === 'goal' ? goal?.priority === 'high' : focus.has(node.id)
              return <GraphNode key={node.id} node={node} glow={glow} />
            })}
          </g>
        </svg>
      )}
    </div>
  )
}

function GraphNode({ node, glow }: { node: OverviewNode; glow: boolean }) {
  const label = clip(node.title, node.width, node.kind === 'goal' ? 8.2 : 7.1)
  return (
    <a href={hrefFor({ name: 'goal', id: node.goalId })} data-node="true" aria-label={`Open ${node.title}`}>
      {glow ? (
        <rect
          x={node.x}
          y={node.y}
          width={node.width}
          height={node.height}
          fill="none"
          stroke="white"
          strokeWidth={2.5}
          opacity={0.7}
          filter="url(#soft-glow)"
        />
      ) : null}
      <rect
        x={node.x}
        y={node.y}
        width={node.width}
        height={node.height}
        fill="#000"
        stroke={glow ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.28)'}
        strokeWidth={1}
      />
      <text
        x={node.x + 14}
        y={node.y + node.height / 2 + (node.kind === 'goal' ? 5 : 4)}
        fill={glow ? '#ffffff' : '#c4c4c4'}
        fontSize={node.kind === 'goal' ? 15 : 13}
        fontFamily="Geist Variable, ui-sans-serif, system-ui, sans-serif"
      >
        {label}
      </text>
    </a>
  )
}

function clip(title: string, width: number, size: number): string {
  const max = Math.max(4, Math.floor((width - 28) / size))
  if (title.length <= max) return title
  return `${title.slice(0, max - 1)}…`
}

function curve(x1: number, y1: number, x2: number, y2: number): string {
  const mid = (x1 + x2) / 2
  return `M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
