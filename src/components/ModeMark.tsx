import { useId } from 'react'
import { cn } from '@/lib/utils'
import type { HeaderPlace } from '../modes.ts'
import { markParts } from './mark-parts.ts'
import { markPath, markViewBox } from './mark-path.ts'

export function ModeMark({ place, className }: { place: HeaderPlace; className?: string }) {
  const clipPrefix = useId().replace(/:/g, '')
  return (
    <svg
      viewBox={markViewBox}
      data-lit={place}
      className={cn('mode-mark block shrink-0', className)}
      aria-hidden="true"
    >
      <defs>
        {markParts.map((part) => (
          <clipPath id={`${clipPrefix}-${part.id}`} key={part.id}>
            <path d={part.d} />
          </clipPath>
        ))}
      </defs>
      {markParts.map((part) => (
        <path
          key={part.id}
          d={markPath}
          fill="currentColor"
          fillRule="evenodd"
          clipPath={`url(#${clipPrefix}-${part.id})`}
          className={part.id === place ? 'mode-mark-part is-lit' : 'mode-mark-part'}
        />
      ))}
    </svg>
  )
}
