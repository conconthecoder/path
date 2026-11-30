import { useEffect, useRef, useState } from 'react'
import { formatTarget, LIMITS, nextStep, progressOf } from '../model.ts'
import { useGoals } from '../goals.tsx'
import { clearFocusStep, peekFocusStep } from '../focus.ts'
import { hrefFor } from '../routes.ts'
import { Link, useRoute } from '../router.tsx'
import { Check, Field, Progress, QuietInput, TextButton } from '../components/bits.tsx'
import { ConfirmDialog } from '../components/ConfirmDialog.tsx'
import { LineField } from '../components/LineField.tsx'
import { StepList } from '../components/StepList.tsx'

export function GoalView({ id }: { id: string }) {
  const { goals, updateGoal, updateStep, deleteGoal } = useGoals()
  const { navigate } = useRoute()
  const goal = goals.find((item) => item.id === id)
  const addRef = useRef<HTMLInputElement>(null)
  const [confirming, setConfirming] = useState(false)

  useEffect(() => {
    document.title = goal ? `${goal.title} · Path` : 'Path'
  }, [goal])

  useEffect(() => {
    if (!peekFocusStep(id)) return
    addRef.current?.focus()
    const timeout = window.setTimeout(() => clearFocusStep(id), 600)
    return () => window.clearTimeout(timeout)
  }, [id])

  if (!goal) {
    return (
      <div>
        <h1 className="text-[1.75rem] font-medium tracking-[-0.03em]">This goal is gone</h1>
        <p className="mt-4 text-[15px] text-[#9a9a9a]">It isn’t on this device anymore.</p>
        <Link href={hrefFor({ name: 'home' })} className="mt-8 inline-block text-[15px] text-white">
          All goals
        </Link>
      </div>
    )
  }

  const progress = progressOf(goal)
  const upcoming = nextStep(goal)
  const target = goal.targetDate ? formatTarget(goal.targetDate) : null

  return (
    <div>
      <Link href={hrefFor({ name: 'home' })} className="text-[14px] text-[#9a9a9a] hover:text-white">
        All goals
      </Link>
      {goal.archived ? <p className="mt-8 text-[13px] text-[#9a9a9a]">Archived</p> : null}
      <h1 className={goal.archived ? 'mt-3' : 'mt-8'}>
        <LineField
          value={goal.title}
          label="Goal name"
          maxLength={LIMITS.title}
          onCommit={(title) => updateGoal(goal.id, { title })}
          className="h-auto border-transparent py-1 text-[1.75rem] font-medium tracking-[-0.03em] focus-visible:border-white sm:text-[2rem] md:text-[2rem]"
        />
      </h1>
      <div className="mt-3">
        <LineField
          value={goal.why}
          label="Why this matters"
          allowEmpty
          placeholder="Why this matters"
          maxLength={LIMITS.why}
          onCommit={(why) => updateGoal(goal.id, { why })}
          className="border-transparent text-[16px] text-[#9a9a9a] focus-visible:border-white/40 md:text-[16px]"
        />
      </div>
      <div className="mt-6">
        <Field label="Target date" hint={goal.targetDate ? undefined : 'optional'} htmlFor="target-date">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <QuietInput
              id="target-date"
              type="date"
              value={goal.targetDate ?? ''}
              onChange={(event) => updateGoal(goal.id, { targetDate: event.target.value || null })}
              className="w-fit"
            />
            {target ? <p className="text-[13px] text-[#9a9a9a] tabular-nums">{target.relative}</p> : null}
            {goal.targetDate ? (
              <TextButton type="button" onClick={() => updateGoal(goal.id, { targetDate: null })}>
                Clear
              </TextButton>
            ) : null}
          </div>
        </Field>
      </div>
      <div className="mt-12">
        <Progress done={progress.done} total={progress.total} />
      </div>
      <section className="mt-12" aria-live="polite">
        <h2 className="text-[13px] text-[#9a9a9a]">Next</h2>
        {upcoming ? (
          <div className="mt-2 grid grid-cols-[2.75rem_2.75rem_minmax(0,1fr)] items-center">
            <span />
            <Check
              checked={false}
              label={`Mark done: ${upcoming.title}`}
              onToggle={() => updateStep(goal.id, upcoming.id, { done: true })}
            />
            <p
              className="text-[1.65rem] leading-tight font-medium tracking-[-0.03em] text-balance break-words sm:text-[1.85rem]"
              data-testid="goal-next"
            >
              {upcoming.title}
            </p>
          </div>
        ) : progress.total === 0 ? (
          <p className="mt-4 text-[1.25rem] text-[#9a9a9a]">Add the first step.</p>
        ) : (
          <div className="mt-4">
            <p className="text-[1.25rem] text-white">All steps are done.</p>
            {goal.archived ? null : (
              <TextButton
                type="button"
                className="mt-2 text-white"
                onClick={() => updateGoal(goal.id, { archived: true })}
              >
                Archive this goal
              </TextButton>
            )}
          </div>
        )}
      </section>
      <StepList goal={goal} addRef={addRef} />
      <div className="mt-20 flex items-center gap-8">
        <TextButton
          type="button"
          onClick={() => updateGoal(goal.id, { archived: !goal.archived })}
        >
          {goal.archived ? 'Restore' : 'Archive'}
        </TextButton>
        <TextButton type="button" onClick={() => setConfirming(true)}>
          Delete
        </TextButton>
      </div>
      <ConfirmDialog
        open={confirming}
        title="Delete this goal"
        description={`“${goal.title}” and its steps will be removed from this browser.`}
        confirmLabel="Delete"
        onOpenChange={setConfirming}
        onConfirm={() => {
          deleteGoal(goal.id)
          navigate(hrefFor({ name: 'home' }))
        }}
      />
    </div>
  )
}
