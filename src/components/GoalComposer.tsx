import { useEffect, useId, useState, type FormEvent } from 'react'
import { goalCategories, LIMITS } from '../model.ts'
import { useGoals } from '../goals.tsx'
import { markFocusStep } from '../focus.ts'
import { hrefFor } from '../routes.ts'
import { useRoute } from '../router.tsx'
import { Field, QuietInput, SolidButton, TextButton } from './bits.tsx'

export function GoalComposer({ label = 'New goal', testId = 'new-goal', quiet = false }: { label?: string; testId?: string; quiet?: boolean }) {
  const { addGoal, goals } = useGoals()
  const { navigate } = useRoute()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [why, setWhy] = useState('')
  const [targetDate, setTargetDate] = useState('')
  const [categorized, setCategorized] = useState(false)
  const [category, setCategory] = useState('')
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
    setCategorized(false)
    setCategory('')
    setError(null)
    setOpen(false)
  }

  const categories = goalCategories(goals)
  const categoryName = categorized ? category.trim() : ''

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!title.trim()) return
    if (categorized && !categoryName) return
    try {
      const goal = addGoal({ title, why, targetDate: targetDate || null, category: categoryName })
      markFocusStep(goal.id)
      reset()
      navigate(hrefFor({ name: 'goal', id: goal.id }))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not add that goal.')
    }
  }

  if (!open) {
    return (
      <div className="mt-16">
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
    <form onSubmit={submit} className="mt-16 grid gap-8" data-testid="goal-form">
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
      <div>
        <p className="text-[13px] text-[#9a9a9a]">Category</p>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2" role="group" aria-label="Category choice">
          <button
            type="button"
            aria-pressed={!categorized}
            className={!categorized ? 'text-[14px] text-white' : 'text-[14px] text-[#6f6f6f] hover:text-white'}
            onClick={() => setCategorized(false)}
          >
            Uncategorized
          </button>
          <button
            type="button"
            aria-pressed={categorized}
            className={categorized ? 'text-[14px] text-white' : 'text-[14px] text-[#6f6f6f] hover:text-white'}
            onClick={() => setCategorized(true)}
          >
            Categorized
          </button>
        </div>
        {categorized ? (
          <div className="mt-4">
            <QuietInput
              value={category}
              aria-label="Category name"
              maxLength={LIMITS.category}
              placeholder="Category"
              onChange={(event) => setCategory(event.target.value)}
            />
            {categories.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
                {categories.map((name) => (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={category === name}
                    className={category === name ? 'text-[14px] text-white' : 'text-[14px] text-[#6f6f6f] hover:text-white'}
                    onClick={() => setCategory(name)}
                  >
                    {name}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      {error ? <p className="text-[14px] text-[#9a9a9a]">{error}</p> : null}
      <div className="flex items-center gap-8">
        <SolidButton type="submit" disabled={!title.trim() || (categorized && !categoryName)}>
          Add goal
        </SolidButton>
        <TextButton type="button" onClick={reset}>
          Cancel
        </TextButton>
      </div>
    </form>
  )
}
