import { useEffect, useMemo, useRef, useState } from 'react'
import { useGoals } from '../goals.tsx'
import { placedIds } from '../now.ts'
import { hrefFor } from '../routes.ts'
import { lineageOf, layoutOverview, type OverviewEdge, type OverviewNode } from '../overview-layout.ts'
import { TextButton } from '../components/bits.tsx'

export function GraphView() {
  const { goals, now } = useGoals()
  const svgRef = useRef<SVGSVGElement>(null)
  const viewRef = useRef({ panX: 32, panY: 32, zoom: 1 })
  const dragRef = useRef<{ pointerId: number; x: number; y: number; panX: number; panY: number } | null>(null)
  const [pan, setPan] = useState({ x: 32, y: 32 })
  const [zoom, setZoom] = useState(1)
  const [lit, setLit] = useState<string | null>(null)
  const focusKey = [...placedIds(now)].sort().join('\0')
  const layout = useMemo(
    () => layoutOverview(goals, new Set(focusKey ? focusKey.split('\0') : [])),
    [goals, focusKey],
  )
  const lineage = useMemo(() => (lit ? lineageOf(layout.nodes, layout.edges, lit) : null), [lit, layout])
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
    const pad = 56
    const nextZoom = clamp(
      Math.min((rect.width - pad * 2) / Math.max(layout.width, 1), (rect.height - pad * 2) / Math.max(layout.height, 1)),
      0.08,
      1.35,
    )
    setZoom(nextZoom)
    setPan({
      x: Math.max(24, (rect.width - layout.width * nextZoom) / 2),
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
    // Fit when the forest changes. Panning stays where the user left it otherwise.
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
      const next = clamp(current * (event.deltaY < 0 ? 1.08 : 1 / 1.08), 0.08, 2.4)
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
    const next = clamp(current * factor, 0.08, 2.4)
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
        A constellation of the current goals. Drag to move. Scroll to zoom.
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
          className="mt-2 h-[min(78vh,46rem)] min-h-[320px] w-full cursor-grab touch-none bg-black active:cursor-grabbing"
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
            const target = event.target as Element
            if (!target.closest('[data-node]')) setLit((current) => (current ? null : current))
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
          onPointerLeave={() => setLit(null)}
        >
          <defs>
            <filter id="aura-white" x="-120%" y="-120%" width="340%" height="340%">
              <feGaussianBlur stdDeviation="3.1" />
            </filter>
            <filter id="aura-silver" x="-120%" y="-120%" width="340%" height="340%">
              <feGaussianBlur stdDeviation="2.4" />
            </filter>
            <filter id="aura-crimson" x="-140%" y="-140%" width="380%" height="380%">
              <feGaussianBlur stdDeviation="3.4" />
            </filter>
          </defs>
          <g transform={`translate(${pan.x} ${pan.y}) scale(${zoom})`}>
            {layout.edges.map((edge) => {
              const from = byId.get(edge.from)
              const to = byId.get(edge.to)
              if (!from || !to) return null
              return <Filament key={`${edge.kind}-${edge.from}-${edge.to}`} edge={edge} from={from} to={to} lineage={lineage} />
            })}
            {layout.nodes.map((node) => (
              <ConstellationNode
                key={node.id}
                node={node}
                dim={lineage !== null && !lineage.has(node.id)}
                onLight={() => setLit(node.id)}
              />
            ))}
          </g>
        </svg>
      )}
    </div>
  )
}

function Filament({
  edge,
  from,
  to,
  lineage,
}: {
  edge: OverviewEdge
  from: OverviewNode
  to: OverviewNode
  lineage: Set<string> | null
}) {
  const hot = lineage === null || (lineage.has(edge.from) && lineage.has(edge.to))
  const depends = edge.kind === 'depends'
  return (
    <path
      d={curve(from.x, from.y, to.x, to.y)}
      fill="none"
      stroke={depends ? 'rgba(255,255,255,0.55)' : '#ffffff'}
      strokeWidth={depends ? 0.45 : 0.7}
      opacity={hot ? (depends ? 0.28 : 0.72) : 0.045}
      style={{ transition: 'opacity 180ms ease' }}
    />
  )
}

function ConstellationNode({ node, dim, onLight }: { node: OverviewNode; dim: boolean; onLight: () => void }) {
  const label = clip(node.title, node.kind === 'goal' ? 24 : 22)
  return (
    <a
      href={hrefFor({ name: 'goal', id: node.goalId })}
      data-node="true"
      data-tone={node.tone}
      aria-label={`Open ${node.title}`}
      onPointerEnter={onLight}
    >
      <g opacity={dim ? 0.14 : 1} style={{ transition: 'opacity 180ms ease' }}>
        <Orb node={node} />
        <text
          x={node.x + node.r + 14}
          y={node.y + 4}
          fill={node.tone === 'done' ? '#9a9a9a' : '#f4f4f4'}
          fontSize={node.kind === 'goal' ? 15 : Math.max(11, 13 - Math.min(node.depth, 2))}
          fontFamily="Geist Variable, ui-sans-serif, system-ui, sans-serif"
          style={{ textDecoration: node.tone === 'done' ? 'line-through' : undefined }}
        >
          {label}
        </text>
      </g>
    </a>
  )
}

function Orb({ node }: { node: OverviewNode }) {
  if (node.tone === 'blocked') {
    return (
      <g>
        <circle cx={node.x} cy={node.y} r={node.r * 2.9} fill="#ff2d2d" opacity={0.55} filter="url(#aura-crimson)" />
        <circle cx={node.x} cy={node.y} r={node.r} fill="#120000" stroke="#ff3b30" strokeWidth={0.75} />
        <circle cx={node.x} cy={node.y} r={node.r * 0.38} fill="#ff4d43" />
      </g>
    )
  }
  if (node.tone === 'idle') {
    return <circle cx={node.x} cy={node.y} r={node.r} fill="none" stroke="rgba(255,255,255,0.78)" strokeWidth={0.7} />
  }
  if (node.tone === 'progress') {
    return (
      <g>
        <circle cx={node.x} cy={node.y} r={node.r * 2.5} fill="#c8c8c8" opacity={0.42} filter="url(#aura-silver)" />
        <circle cx={node.x} cy={node.y} r={node.r} fill="#d4d4d4" />
      </g>
    )
  }
  return (
    <g>
      <circle cx={node.x} cy={node.y} r={node.r * 2.8} fill="#ffffff" opacity={0.5} filter="url(#aura-white)" />
      <circle cx={node.x} cy={node.y} r={node.r} fill="#ffffff" />
    </g>
  )
}

function clip(title: string, max: number): string {
  if (title.length <= max) return title
  return `${title.slice(0, Math.max(1, max - 1))}…`
}

function curve(x1: number, y1: number, x2: number, y2: number): string {
  const bend = Math.max(42, Math.abs(x2 - x1) * 0.48)
  const direction = x2 >= x1 ? 1 : -1
  return `M ${x1} ${y1} C ${x1 + bend * direction} ${y1}, ${x2 - bend * direction} ${y2}, ${x2} ${y2}`
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
