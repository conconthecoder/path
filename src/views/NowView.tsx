import { useEffect, useId, useState, type KeyboardEvent } from 'react'
import { useGoals } from '../goals.tsx'
import { dayItems, effectiveStatus, nextStatus, todayKey, type Goal, type Step, type StepStatus, type TodoItem } from '../model.ts'
import { CURRENT_MONEY } from '../money.ts'
import { addToNow, completedToday, listFocusable, nowHierarchy, placedIds, promoteToPrimary, removeFromNow, swapNow } from '../now.ts'
import { GoalComposer } from '../components/GoalComposer.tsx'
import { StepTree } from '../components/StepTree.tsx'
import { TodayList } from '../components/TodayList.tsx'
import { StatusMark, TextButton } from '../components/bits.tsx'

export function NowView() {
  const { goals, now, days, setNow, updateStep } = useGoals()
  const [editing, setEditing] = useState<string | null>(null)
  const [swapFor, setSwapFor] = useState<string | null>(null)

  useEffect(() => {
    document.title = 'Now · Path'
  }, [])

  const primary = locate(goals, now.primary)
  const secondary = now.secondary.map((id) => locate(goals, id)).filter((item): item is Placed => item !== null)
  const taken = placedIds(now)
  const ready = listFocusable(goals).filter((item) => !taken.has(item.step.id))
  const secondaryOpen = now.secondary.length < 3

  function place(stepId: string, slot: 'primary' | 'secondary') {
    setNow(addToNow(now, stepId, slot))
    setSwapFor(null)
    setEditing(null)
  }

  function toggleEdit(id: string) {
    setSwapFor(null)
    setEditing((current) => (current === id ? null : id))
  }

  return (
    <div data-testid="now-view">
      <p className="mb-8 flex items-baseline gap-3" data-testid="now-money">
        <span className="text-[13px] text-[#9a9a9a]">Money</span>
        <span className="text-[15px] text-white">${CURRENT_MONEY}</span>
      </p>
      <section aria-label="Primary">
        <h2 className="text-[13px] text-[#9a9a9a]">Primary</h2>
        {primary ? (
          <PlacedStep
            item={primary}
            editing={editing === primary.step.id}
            swapping={swapFor === primary.step.id}
            others={secondary}
            onEdit={() => toggleEdit(primary.step.id)}
            onClose={() => {
              setEditing(null)
              setSwapFor(null)
            }}
            onStatus={(status) => updateStep(primary.goal.id, primary.step.id, { status })}
            onRemove={() => setNow(removeFromNow(now, primary.step.id))}
            onSwapToggle={() => setSwapFor((current) => (current === primary.step.id ? null : primary.step.id))}
            onSwap={(otherId) => {
              setNow(swapNow(now, primary.step.id, otherId))
              setSwapFor(null)
            }}
          />
        ) : (
          <>
            <p className="mt-2 text-[15px] text-[#6f6f6f]">Empty</p>
            <AddSlot ready={ready} onPlace={(id) => place(id, 'primary')} />
          </>
        )}
      </section>

      <section className="mt-8" aria-label="Secondary">
        <h2 className="text-[13px] text-[#9a9a9a]">Secondary</h2>
        {secondary.length === 0 ? <p className="mt-2 text-[15px] text-[#6f6f6f]">Empty</p> : null}
        <ul className="mt-1">
          {secondary.map((item) => (
            <li key={item.step.id}>
              <PlacedStep
                item={item}
                editing={editing === item.step.id}
                swapping={swapFor === item.step.id}
                others={othersFor(primary, secondary, item.step.id)}
                onEdit={() => toggleEdit(item.step.id)}
                onClose={() => {
                  setEditing(null)
                  setSwapFor(null)
                }}
                onPromote={() => setNow(promoteToPrimary(now, item.step.id))}
                onStatus={(status) => updateStep(item.goal.id, item.step.id, { status })}
                onRemove={() => setNow(removeFromNow(now, item.step.id))}
                onSwapToggle={() => setSwapFor((current) => (current === item.step.id ? null : item.step.id))}
                onSwap={(otherId) => {
                  setNow(swapNow(now, item.step.id, otherId))
                  setSwapFor(null)
                }}
              />
            </li>
          ))}
        </ul>
        {secondary.length > 0 && secondaryOpen ? (
          <p className="mt-2 text-[13px] text-[#6f6f6f]">Room for {3 - secondary.length} more</p>
        ) : null}
        {secondaryOpen ? <AddSlot ready={ready} onPlace={(id) => place(id, 'secondary')} /> : null}
      </section>
      <div className="mt-8">
        <TodayList />
      </div>
      <CompletedToday goals={goals} items={dayItems(days, todayKey())} />
      <GoalComposer label="Add goal" testId="add-goal" quiet stay className="mt-8" />
    </div>
  )
}

function CompletedToday({ goals, items }: { goals: readonly Goal[]; items: readonly TodoItem[] }) {
  const rows = completedToday(goals, items)
  return (
    <section className="mt-8" aria-label="Completed today">
      <h2 className="text-[13px] text-[#9a9a9a]">Completed today</h2>
      {rows.length === 0 ? <p className="mt-2 text-[15px] text-[#6f6f6f]">Nothing yet</p> : null}
      <ul className="mt-1">
        {rows.map((row) => (
          <li key={`${row.kind}-${row.id}`} className="flex min-h-9 items-baseline gap-3 text-[15px]">
            <span className="text-[#8f8f8f] line-through decoration-white/30">{row.title}</span>
            {row.detail ? <span className="text-[13px] text-[#6f6f6f]">{row.detail}</span> : null}
          </li>
        ))}
      </ul>
    </section>
  )
}

type Placed = { goal: Goal; step: Step }

function locate(goals: readonly Goal[], id: string | null): Placed | null {
  if (!id) return null
  for (const goal of goals) {
    const step = goal.steps.find((item) => item.id === id)
    if (step) return { goal, step }
  }
  return null
}

function othersFor(primary: Placed | null, secondary: Placed[], selfId: string): Placed[] {
  const rows: Placed[] = []
  if (primary && primary.step.id !== selfId) rows.push(primary)
  for (const item of secondary) {
    if (item.step.id !== selfId) rows.push(item)
  }
  return rows
}

function PlacedStep({
  item,
  editing,
  swapping,
  others,
  onEdit,
  onClose,
  onStatus,
  onRemove,
  onPromote,
  onSwapToggle,
  onSwap,
}: {
  item: Placed
  editing: boolean
  swapping: boolean
  others: Placed[]
  onEdit: () => void
  onClose: () => void
  onStatus: (status: StepStatus) => void
  onRemove: () => void
  onPromote?: () => void
  onSwapToggle: () => void
  onSwap: (stepId: string) => void
}) {
  const panelId = useId()
  const buttonId = `edit-${item.step.id}`
  const tree = nowHierarchy(item.goal, item.step)

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    onClose()
    document.getElementById(buttonId)?.focus()
  }

  return (
    <div className="mt-4 border-t border-white/10 pt-4" onKeyDown={editing ? onKeyDown : undefined}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start">
          <StatusMark
            status={effectiveStatus(item.step, item.goal.steps)}
            label={`Change status for ${item.step.title}`}
            onCycle={() => onStatus(nextStatus(effectiveStatus(item.step, item.goal.steps)))}
          />
          <StepTree node={tree} />
        </div>
        <button
          id={buttonId}
          type="button"
          aria-label={`Edit ${item.step.title}`}
          aria-expanded={editing}
          aria-controls={editing ? panelId : undefined}
          onClick={onEdit}
          className="grid size-11 shrink-0 place-items-center text-[#9a9a9a] hover:text-white"
        >
          <PencilIcon />
        </button>
      </div>
      {editing ? (
        <div id={panelId} className="mt-2 grid" role="group" aria-label={`Edit ${item.step.title}`}>
          <div className="flex flex-wrap gap-x-5">
            {onPromote ? (
              <TextButton type="button" onClick={onPromote}>
                Make primary
              </TextButton>
            ) : null}
            {others.length > 0 ? (
              <TextButton type="button" aria-expanded={swapping} onClick={onSwapToggle}>
                Swap
              </TextButton>
            ) : null}
            <TextButton type="button" onClick={onRemove}>
              Remove
            </TextButton>
          </div>
          {swapping ? (
            <div className="flex flex-col items-start" role="group" aria-label={`Swap ${item.step.title} with`}>
              {others.map((other) => (
                <TextButton key={other.step.id} type="button" onClick={() => onSwap(other.step.id)}>
                  {other.step.title}
                </TextButton>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function AddSlot({
  ready,
  onPlace,
}: {
  ready: { goal: Goal; step: Step }[]
  onPlace: (stepId: string) => void
}) {
  const [open, setOpen] = useState(false)
  if (ready.length === 0) {
    return <p className="mt-4 text-[15px] text-[#6f6f6f]">No in-progress or unblocked steps to add.</p>
  }
  return (
    <div className="mt-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex min-h-11 items-center text-[15px] text-[#cfcfcf] hover:text-white"
      >
        Add a step
      </button>
      {open ? (
        <ul className="mt-2 grid gap-4">
          {ready.map(({ goal, step }) => (
            <li key={step.id}>
              <button type="button" onClick={() => onPlace(step.id)} className="block py-1 text-left">
                <span className="block text-[12px] text-[#6f6f6f]">{goal.title}</span>
                <span className="mt-1 block text-[16px] leading-snug text-white">{step.title}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

function PencilIcon() {
  return (
    <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
      <path
        d="M9.4 2.9 13.1 6.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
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
