import { cn } from '@/lib/utils'
import type { HeaderPlace } from '../modes.ts'

export function ModeGlyph({ place, className }: { place: HeaderPlace; className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={cn('block shrink-0', className)} aria-hidden="true">
      {place === 'now' ? (
        <>
          <circle cx="8" cy="8" r="5.15" fill="none" stroke="currentColor" strokeWidth="1.2" />
          <circle cx="8" cy="8" r="1.15" fill="currentColor" />
        </>
      ) : place === 'goals' ? (
        <path
          d="M3 4.25h10M3 8h7.25M3 11.75h4.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      ) : place === 'graph' ? (
        <>
          <circle cx="4.15" cy="11.15" r="1.7" fill="none" stroke="currentColor" strokeWidth="1.2" />
          <circle cx="11.7" cy="4.55" r="1.7" fill="none" stroke="currentColor" strokeWidth="1.2" />
          <path d="M5.55 9.95 L10.25 5.7" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="8" cy="8" r="2.15" fill="none" stroke="currentColor" strokeWidth="1.2" />
          <path
            d="M8 1.7v1.85M8 12.45v1.85M1.7 8h1.85M12.45 8h1.85"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </>
      )}
    </svg>
  )
}
