import { cn } from '@/lib/utils'
import { markPath, markViewBox } from './mark-path.ts'

export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox={markViewBox} className={cn('block shrink-0', className)} aria-hidden="true">
      <path fill="currentColor" fillRule="evenodd" d={markPath} />
    </svg>
  )
}
