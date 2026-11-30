import type { Ref } from 'react'
import { LIMITS } from '../model.ts'
import { useDraft } from '../use-draft.ts'
import { QuietInput } from './bits.tsx'

export function LineField({
  value,
  label,
  onCommit,
  allowEmpty = false,
  placeholder,
  maxLength = LIMITS.title,
  className,
  inputRef,
}: {
  value: string
  label: string
  onCommit: (next: string) => void
  allowEmpty?: boolean
  placeholder?: string
  maxLength?: number
  className?: string
  inputRef?: Ref<HTMLInputElement>
}) {
  const draft = useDraft(value)
  return (
    <QuietInput
      ref={inputRef}
      aria-label={label}
      value={draft.draft}
      placeholder={placeholder}
      maxLength={maxLength}
      autoComplete="off"
      enterKeyHint="done"
      onChange={(event) => draft.setDraft(event.target.value)}
      onFocus={draft.onFocus}
      onBlur={() => draft.onBlur(allowEmpty, onCommit)}
      onKeyDown={draft.onKeyDown}
      className={className}
    />
  )
}
