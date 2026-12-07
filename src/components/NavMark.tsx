import { cn } from '@/lib/utils'

export type NavLit = 'v' | 'circle' | 'all'

export function NavMark({ lit, active, className }: { lit: NavLit; active: boolean; className?: string }) {
  const dim = active ? 0.22 : 0.42
  const bright = active ? 1 : 0.42
  const v = lit === 'circle' ? dim : bright
  const circle = lit === 'v' ? dim : bright
  return (
    <svg viewBox="0 0 64 64" className={cn('block shrink-0', className)} aria-hidden="true">
      <g className="motion-safe:transition-opacity motion-safe:duration-300 motion-safe:ease-out" style={{ opacity: circle }}>
        <ellipse cx="33" cy="32" rx="16.2" ry="26.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
      </g>
      <g className="motion-safe:transition-opacity motion-safe:duration-300 motion-safe:ease-out" style={{ opacity: v }}>
        <path d="M3.2 17 L59 32.4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M4.6 46.6 L59 32.4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </g>
    </svg>
  )
}
