import { useEffect, useId, useState, type FormEvent } from 'react'
import { LIMITS } from '../model.ts'
import { useGoals } from '../goals.tsx'
import { markFocusStep } from '../focus.ts'
import { hrefFor } from '../routes.ts'
import { useRoute } from '../router.tsx'
import { Field, QuietInput, SolidButton, TextButton } from './bits.tsx'

export function GoalComposer({
  label = 'New goal',
  testId = 'new-goal',
  quiet = false,
  stay = false,
  className = 'mt-16',
}: {
  label?: string
  testId?: string
  quiet?: boolean
  stay?: boolean
  className?: string
}) {
  const { addGoal } = useGoals()
  const { navigate } = useRoute()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [why, setWhy] = useState('')
  const [targetDate, setTargetDate] = useState('')
  const [error, setError] = useState<string | null>(null)
  const titleId = useId()
  const whyId = useId()
  const dateId = useId()

  useEffect(() => {
    if (!open) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'n' || event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target
      if (target instanceof HTMLElement) {
        const tag = target.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable) return
      }
      if (document.querySelector('[role="menu"], [role="alertdialog"]')) return
      event.preventDefault()
      setOpen(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  function reset() {
    setTitle('')
    setWhy('')
    setTargetDate('')
    setError(null)
    setOpen(false)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!title.trim()) return
    try {
      const goal = addGoal({ title, why, targetDate: targetDate || null })
      reset()
      if (!stay) {
        markFocusStep(goal.id)
        navigate(hrefFor({ name: 'goal', id: goal.id }))
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not add that goal.')
    }
  }

  if (!open) {
    return (
      <div className={className}>
        <TextButton
          type="button"
          onClick={() => setOpen(true)}
          data-testid={testId}
          className={quiet ? 'text-[#6f6f6f]' : 'text-white'}
        >
          {label}
        </TextButton>
      </div>
    )
  }

  return (
    <form onSubmit={submit} className={`${className} grid gap-8`} data-testid="goal-form">
      <Field label="Goal" htmlFor={titleId}>
        <QuietInput
          id={titleId}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={LIMITS.title}
          autoComplete="off"
          autoFocus
          required
          className="text-[1.25rem] md:text-[1.25rem]"
        />
      </Field>
      <Field label="Why" hint="optional" htmlFor={whyId}>
        <QuietInput
          id={whyId}
          value={why}
          onChange={(event) => setWhy(event.target.value)}
          maxLength={LIMITS.why}
          autoComplete="off"
          placeholder="Why this matters"
        />
      </Field>
      <Field label="Target date" hint="optional" htmlFor={dateId}>
        <QuietInput
          id={dateId}
          type="date"
          value={targetDate}
          onChange={(event) => setTargetDate(event.target.value)}
          className="w-fit"
        />
      </Field>
      {error ? <p className="text-[14px] text-[#9a9a9a]">{error}</p> : null}
      <div className="flex items-center gap-8">
        <SolidButton type="submit" disabled={!title.trim()}>
          Add goal
        </SolidButton>
        <TextButton type="button" onClick={reset}>
          Cancel
        </TextButton>
      </div>
    </form>
  )
}
