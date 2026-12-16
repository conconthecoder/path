import { useEffect, useRef, useState, type FormEvent } from 'react'
import { effectiveStatus, formatTarget, goalCategories, LIMITS, NATURES, nextStep, PRIORITIES, progressOf, type Nature, type Priority } from '../model.ts'
import { useGoals } from '../goals.tsx'
import { clearFocusStep, peekFocusStep } from '../focus.ts'
import { hrefFor } from '../routes.ts'
import { Link, useRoute } from '../router.tsx'
import { Check, Field, Progress, QuietInput, SourceTag, TextButton } from '../components/bits.tsx'
import { sourceTag } from '../sources.ts'
import { ConfirmDialog } from '../components/ConfirmDialog.tsx'
import { GoalGraph } from '../components/GoalGraph.tsx'
import { LineField } from '../components/LineField.tsx'
import { StepList } from '../components/StepList.tsx'

export function GoalView({ id, graph = false }: { id: string; graph?: boolean }) {
  const { goals, updateGoal, updateStep, deleteGoal, addStep } = useGoals()
  const categories = goalCategories(goals)
  const { navigate } = useRoute()
  const goal = goals.find((item) => item.id === id)
  const addRef = useRef<HTMLInputElement>(null)
  const [confirming, setConfirming] = useState(false)
  const [draft, setDraft] = useState('')
  const [addError, setAddError] = useState<string | null>(null)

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
  const upcomingStatus = upcoming ? effectiveStatus(upcoming, goal.steps) : null
  const waiting = !upcoming && goal.steps.some((step) => step.status !== 'done')
  const target = goal.targetDate ? formatTarget(goal.targetDate) : null

  function add(event: FormEvent) {
    event.preventDefault()
    if (!goal) return
    const title = draft.trim()
    if (!title) return
    try {
      addStep(goal.id, title)
      setDraft('')
      setAddError(null)
    } catch (caught) {
      setAddError(caught instanceof Error ? caught.message : 'Could not add that step.')
    }
  }

  return (
    <div>
      <Link href={hrefFor({ name: 'home' })} className="text-[14px] text-[#9a9a9a] hover:text-white">
        All goals
      </Link>
      {goal.archived ? <p className="mt-8 text-[13px] text-[#9a9a9a]">Archived</p> : null}
      {sourceTag(goal.source) ? (
        <p className={goal.archived ? 'mt-2' : 'mt-8'}>
          <SourceTag source={goal.source} />
        </p>
      ) : null}
      <h1 className={goal.archived || sourceTag(goal.source) ? 'mt-3' : 'mt-8'}>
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
      <div className="mt-8 grid gap-6">
        <div>
          <p className="text-[13px] text-[#9a9a9a]">Category</p>
          <div className="mt-2">
            <LineField
              value={goal.category}
              label="Category"
              allowEmpty
              placeholder="Add a category"
              maxLength={LIMITS.category}
              onCommit={(category) => updateGoal(goal.id, { category })}
              className="border-transparent text-[16px] focus-visible:border-white/40 md:text-[16px]"
            />
          </div>
          {categories.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2" role="group" aria-label="Existing categories">
              {categories.map((name) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={goal.category === name}
                  className={goal.category === name ? 'text-[14px] text-white' : 'text-[14px] text-[#6f6f6f] hover:text-white'}
                  onClick={() => updateGoal(goal.id, { category: goal.category === name ? '' : name })}
                >
                  {name}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <div>
          <p className="text-[13px] text-[#9a9a9a]">Priority</p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2" role="group" aria-label="Priority">
            {PRIORITIES.map((priority) => (
              <button
                key={priority}
                type="button"
                aria-pressed={goal.priority === priority}
                className={goal.priority === priority ? 'text-[14px] text-white' : 'text-[14px] text-[#6f6f6f] hover:text-white'}
                onClick={() => updateGoal(goal.id, { priority })}
              >
                {priorityLabel(priority)}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="text-[13px] text-[#9a9a9a]">Nature</p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2" role="group" aria-label="Nature">
            {NATURES.map((nature) => (
              <button
                key={nature}
                type="button"
                aria-pressed={goal.nature === nature}
                className={goal.nature === nature ? 'text-[14px] text-white' : 'text-[14px] text-[#6f6f6f] hover:text-white'}
                onClick={() => updateGoal(goal.id, { nature: goal.nature === nature ? null : nature })}
              >
                {natureLabel(nature)}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-12">
        <Progress done={progress.done} total={progress.total} />
      </div>
      <section className="mt-12" aria-live="polite">
        <h2 className="text-[13px] text-[#9a9a9a]">{upcomingStatus === 'in-progress' ? 'Now' : 'Next'}</h2>
        {upcoming ? (
          <div className="mt-2 grid grid-cols-[2.75rem_2.75rem_minmax(0,1fr)] items-center">
            <span />
            <Check
              checked={false}
              tone={upcomingStatus === 'in-progress' ? 'active' : 'idle'}
              label={`Mark done: ${upcoming.title}`}
              onToggle={() => updateStep(goal.id, upcoming.id, { status: 'done' })}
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
        ) : waiting ? (
          <div className="mt-4">
            <p className="text-[1.25rem] text-white">Nothing is ready.</p>
            <p className="mt-2 text-[15px] text-[#9a9a9a]">A step is still waiting on another.</p>
          </div>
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
      <div className="mt-12 flex gap-5 text-[14px]">
        <Link
          href={hrefFor({ name: 'goal', id: goal.id })}
          className={graph ? 'text-[#9a9a9a] hover:text-white' : 'text-white'}
          aria-current={graph ? undefined : 'page'}
        >
          List
        </Link>
        <Link
          href={hrefFor({ name: 'goal', id: goal.id, graph: true })}
          className={graph ? 'text-white' : 'text-[#9a9a9a] hover:text-white'}
          aria-current={graph ? 'page' : undefined}
        >
          Graph
        </Link>
      </div>
      {graph ? (
        <>
          {goal.steps.length === 0 ? (
            <p className="mt-8 text-[15px] text-[#9a9a9a]">Add a step to see it here.</p>
          ) : (
            <GoalGraph goal={goal} />
          )}
          <form onSubmit={add} className="mt-6 flex items-end gap-4">
            <label className="sr-only" htmlFor="add-step-graph">
              New step
            </label>
            <input
              id="add-step-graph"
              ref={addRef}
              value={draft}
              maxLength={LIMITS.step}
              placeholder="Add a step"
              autoComplete="off"
              enterKeyHint="done"
              onChange={(event) => setDraft(event.target.value)}
              data-testid="add-step"
              className="h-11 min-w-0 flex-1 border-0 border-b border-white/20 bg-transparent text-base text-white outline-none placeholder:text-[#8f8f8f] focus:border-white"
            />
            <TextButton type="submit" disabled={!draft.trim()} className="disabled:opacity-30">
              Add
            </TextButton>
          </form>
          {addError ? <p className="mt-3 text-[14px] text-[#9a9a9a]">{addError}</p> : null}
        </>
      ) : (
        <StepList goal={goal} addRef={addRef} />
      )}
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

function priorityLabel(priority: Priority): string {
  if (priority === 'high') return 'High'
  if (priority === 'medium') return 'Medium'
  if (priority === 'low') return 'Low'
  return 'None'
}

function natureLabel(nature: Nature): string {
  return nature === 'practical' ? 'Practical' : 'Abstract'
}
