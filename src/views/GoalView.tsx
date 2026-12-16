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
import { StepList, StepOutline } from '../components/StepList.tsx'

export function GoalView({ id, graph = false }: { id: string; graph?: boolean }) {
  const { goals, updateGoal, updateStep, deleteGoal, addStep } = useGoals()
  const categories = goalCategories(goals)
  const { navigate } = useRoute()
  const goal = goals.find((item) => item.id === id)
  const addRef = useRef<HTMLInputElement>(null)
  const [confirming, setConfirming] = useState(false)
  const [draft, setDraft] = useState('')
  const [addError, setAddError] = useState<string | null>(null)
  const [editingDetails, setEditingDetails] = useState(false)
  const [editingSteps, setEditingSteps] = useState(false)
  const [showDeps, setShowDeps] = useState(false)
  const [detailError, setDetailError] = useState<string | null>(null)
  const [detail, setDetail] = useState<{
    title: string
    why: string
    targetDate: string
    category: string
    priority: Priority
    nature: Nature | null
  } | null>(null)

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
      {editingDetails && detail ? (
        <form
          className="mt-8 grid gap-8"
          data-testid="goal-details-edit"
          onSubmit={(event) => {
            event.preventDefault()
            const title = detail.title.trim()
            if (!title) {
              setDetailError('A goal needs a name.')
              return
            }
            updateGoal(goal.id, {
              title,
              why: detail.why,
              targetDate: detail.targetDate || null,
              category: detail.category,
              priority: detail.priority,
              nature: detail.nature,
            })
            setEditingDetails(false)
            setDetailError(null)
          }}
        >
          <Field label="Goal" htmlFor="goal-title">
            <QuietInput
              id="goal-title"
              value={detail.title}
              maxLength={LIMITS.title}
              autoFocus
              required
              onChange={(event) => setDetail({ ...detail, title: event.target.value })}
              className="text-[1.5rem] md:text-[1.5rem]"
            />
          </Field>
          <Field label="Why" hint="optional" htmlFor="goal-why">
            <QuietInput
              id="goal-why"
              value={detail.why}
              maxLength={LIMITS.why}
              placeholder="Why this matters"
              onChange={(event) => setDetail({ ...detail, why: event.target.value })}
            />
          </Field>
          <Field label="Target date" hint="optional" htmlFor="target-date">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <QuietInput
                id="target-date"
                type="date"
                value={detail.targetDate}
                onChange={(event) => setDetail({ ...detail, targetDate: event.target.value })}
                className="w-fit"
              />
              {detail.targetDate ? (
                <TextButton type="button" onClick={() => setDetail({ ...detail, targetDate: '' })}>
                  Clear
                </TextButton>
              ) : null}
            </div>
          </Field>
          <div>
            <p className="text-[13px] text-[#9a9a9a]">Category</p>
            <QuietInput
              value={detail.category}
              aria-label="Category"
              maxLength={LIMITS.category}
              placeholder="Add a category"
              onChange={(event) => setDetail({ ...detail, category: event.target.value })}
              className="mt-2"
            />
            {categories.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2" role="group" aria-label="Existing categories">
                {categories.map((name) => (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={detail.category === name}
                    className={detail.category === name ? 'text-[14px] text-white' : 'text-[14px] text-[#6f6f6f] hover:text-white'}
                    onClick={() => setDetail({ ...detail, category: detail.category === name ? '' : name })}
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
                  aria-pressed={detail.priority === priority}
                  className={detail.priority === priority ? 'text-[14px] text-white' : 'text-[14px] text-[#6f6f6f] hover:text-white'}
                  onClick={() => setDetail({ ...detail, priority })}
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
                  aria-pressed={detail.nature === nature}
                  className={detail.nature === nature ? 'text-[14px] text-white' : 'text-[14px] text-[#6f6f6f] hover:text-white'}
                  onClick={() => setDetail({ ...detail, nature: detail.nature === nature ? null : nature })}
                >
                  {natureLabel(nature)}
                </button>
              ))}
            </div>
          </div>
          {detailError ? <p className="text-[14px] text-[#9a9a9a]">{detailError}</p> : null}
          <div className="flex items-center gap-8">
            <TextButton type="submit" className="text-white">
              Save
            </TextButton>
            <TextButton
              type="button"
              onClick={() => {
                setEditingDetails(false)
                setDetailError(null)
              }}
            >
              Cancel
            </TextButton>
          </div>
        </form>
      ) : (
        <div className={goal.archived || sourceTag(goal.source) ? 'mt-3' : 'mt-8'}>
          <div className="flex items-start justify-between gap-4">
            <h1 className="text-[1.75rem] font-medium tracking-[-0.03em] text-balance sm:text-[2rem]">{goal.title}</h1>
            <button
              type="button"
              aria-label="Edit goal"
              data-testid="edit-goal"
              className="mt-2 grid size-11 shrink-0 place-items-center text-[#c4c4c4] hover:text-white"
              onClick={() => {
                setDetail({
                  title: goal.title,
                  why: goal.why,
                  targetDate: goal.targetDate ?? '',
                  category: goal.category,
                  priority: goal.priority,
                  nature: goal.nature,
                })
                setDetailError(null)
                setEditingDetails(true)
              }}
            >
              <PencilIcon />
            </button>
          </div>
          {goal.why ? <p className="mt-3 text-[16px] leading-relaxed text-[#9a9a9a]">{goal.why}</p> : null}
          <p className="mt-4 text-[13px] text-[#9a9a9a]">
            {[goal.category.trim() || 'Uncategorized', priorityLabel(goal.priority), goal.nature ? natureLabel(goal.nature) : null, target ? `${target.date} · ${target.relative}` : null]
              .filter((item): item is string => Boolean(item))
              .join(' · ')}
          </p>
        </div>
      )}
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
        <section className="mt-16">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-[13px] text-[#9a9a9a]">Steps</h2>
            <div className="flex items-center gap-5">
              <button
                type="button"
                aria-pressed={showDeps}
                data-testid="step-dependencies"
                className={showDeps ? 'text-[13px] text-white' : 'text-[13px] text-[#6f6f6f] hover:text-white'}
                onClick={() => setShowDeps((open) => !open)}
              >
                Dependencies
              </button>
              <button
                type="button"
                aria-pressed={editingSteps}
                aria-label={editingSteps ? 'Done editing steps' : 'Edit steps'}
                data-testid="edit-steps"
                className="grid size-11 place-items-center text-[#c4c4c4] hover:text-white"
                onClick={() => setEditingSteps((open) => !open)}
              >
                {editingSteps ? <span className="text-[13px] text-white">Done</span> : <PencilIcon />}
              </button>
            </div>
          </div>
          {editingSteps ? (
            <StepList goal={goal} addRef={addRef} showDeps={showDeps} embedded />
          ) : (
            <StepOutline goal={goal} showDeps={showDeps} />
          )}
        </section>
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

function PencilIcon() {
  return (
    <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
      <path d="M9.4 2.9 13.1 6.6" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      <path
        d="M2.6 13.4 3.2 10.6 10.8 3.1c.35-.35.95-.35 1.3 0l.8.8c.35.35.35.95 0 1.3L5.3 12.7 2.6 13.4z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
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
