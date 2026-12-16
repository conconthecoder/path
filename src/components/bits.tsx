import type { ComponentProps, ReactNode } from 'react'
import { sourceTag } from '../sources.ts'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

const quietInput =
  'h-11 rounded-none border-0 border-b border-white/20 bg-transparent px-0 text-base text-white shadow-none placeholder:text-[#8f8f8f] focus-visible:border-white focus-visible:ring-0 md:text-base dark:bg-transparent'

export function QuietInput({ className, ...props }: ComponentProps<typeof Input>) {
  return <Input className={cn(quietInput, className)} {...props} />
}

export function TextButton({ className, ...props }: ComponentProps<typeof Button>) {
  return (
    <Button
      variant="ghost"
      className={cn(
        'h-11 rounded-none px-0 text-[15px] font-normal text-[#cfcfcf] hover:bg-transparent hover:text-white focus-visible:ring-0 aria-expanded:bg-transparent aria-expanded:text-white',
        className,
      )}
      {...props}
    />
  )
}

export function SolidButton({ className, ...props }: ComponentProps<typeof Button>) {
  return (
    <Button
      className={cn(
        'h-11 rounded-none bg-white px-4 text-[15px] font-medium text-black hover:bg-white/85 focus-visible:ring-white/40',
        className,
      )}
      {...props}
    />
  )
}

export function Field({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: string
  hint?: string
  htmlFor: string
  children: ReactNode
}) {
  return (
    <div className="grid gap-2">
      <label htmlFor={htmlFor} className="text-[13px] text-[#9a9a9a]">
        {label}
        {hint ? <span className="ml-2 text-[#8f8f8f]">{hint}</span> : null}
      </label>
      {children}
    </div>
  )
}

export function Check({
  checked,
  tone = checked ? 'done' : 'idle',
  label,
  onToggle,
}: {
  checked: boolean
  tone?: 'idle' | 'active' | 'blocked' | 'done'
  label: string
  onToggle: () => void
}) {
  const filled = tone === 'done'
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className="grid size-11 shrink-0 place-items-center"
    >
      <span
        className={cn(
          'grid size-[18px] place-items-center rounded-full border bg-transparent',
          filled && 'check-pop border-white bg-white',
          tone === 'idle' && 'border-white/50',
          tone === 'active' && 'border-[#c8b99a]',
          tone === 'blocked' && 'border-dashed border-white/50',
        )}
      >
        {filled ? (
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <path
              d="M1.6 5.2 L3.9 7.4 L8.4 2.6"
              fill="none"
              stroke="#000"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ) : tone === 'active' ? (
          <span className="size-1.5 rounded-full bg-[#c8b99a]" />
        ) : null}
      </span>
    </button>
  )
}

export function Progress({ done, total }: { done: number; total: number }) {
  const ratio = total === 0 ? 0 : done / total
  return (
    <div className="flex items-center gap-4">
      <div
        className="h-0.5 flex-1 bg-white/15"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        aria-label={total === 0 ? 'No steps yet' : `${done} of ${total} steps`}
        data-testid="progress"
      >
        <div
          className="h-0.5 bg-white motion-safe:transition-[width] motion-safe:duration-500 motion-safe:ease-out"
          style={{ width: `${ratio * 100}%` }}
        />
      </div>
      <p className="shrink-0 text-[13px] text-[#9a9a9a] tabular-nums">
        {total === 0 ? 'No steps' : `${done}/${total}`}
      </p>
    </div>
  )
}

export function GripIcon() {
  return (
    <svg width="10" height="16" viewBox="0 0 10 16" aria-hidden="true">
      {[2, 8].map((x) =>
        [2.5, 8, 13.5].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.15" fill="currentColor" />),
      )}
    </svg>
  )
}

export function SourceTag({ source }: { source: string }) {
  const label = sourceTag(source)
  if (!label) return null
  return <span className="text-[12px] text-[#6f6f6f]">{label}</span>
}

export function MoreIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="3.25" cy="8" r="1.15" fill="currentColor" />
      <circle cx="8" cy="8" r="1.15" fill="currentColor" />
      <circle cx="12.75" cy="8" r="1.15" fill="currentColor" />
    </svg>
  )
}
