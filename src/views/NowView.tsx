import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { useGoals } from '../goals.tsx'
import { dayItems, effectiveStatus, nextStatus, todayKey, type Goal, type Step, type StepStatus, type TodoItem } from '../model.ts'
import { channelOpensInNewTab, shownChannels } from '../channels.ts'
import { availableMoney, formatDollars, readPercent, shownMoney, shownUsage } from '../money.ts'
import { SLICE_LIMIT } from '../tree-slice.ts'
import {
  addToNow,
  completedToday,
  isFocusable,
  nowHierarchy,
  placedIds,
  promoteToPrimary,
  removeFromNow,
  swapNow,
  type FinishedItem,
} from '../now.ts'
import { GoalComposer } from '../components/GoalComposer.tsx'
import { StepSlice } from '../components/StepSlice.tsx'
import { StepTree } from '../components/StepTree.tsx'
import { TodayList } from '../components/TodayList.tsx'
import { Check, StatusMark, TextButton } from '../components/bits.tsx'

export function NowView() {
  const { goals, now, days, setNow, updateStep, toggleTodo } = useGoals()
  const [editing, setEditing] = useState<string | null>(null)
  const [swapFor, setSwapFor] = useState<string | null>(null)
  const [adding, setAdding] = useState<'primary' | 'secondary' | null>(null)

  useEffect(() => {
    document.title = 'Now · Path'
  }, [])

  const today = dayItems(days, todayKey())
  const primary = locate(goals, today, now.primary)
  const secondary = now.secondary.map((id) => locate(goals, today, id)).filter((item): item is Placed => item !== null)
  const secondaryOpen = now.secondary.length < 3

  function place(stepId: string, slot: 'primary' | 'secondary') {
    setNow(addToNow(now, stepId, slot))
    setSwapFor(null)
    setEditing(null)
    setAdding(null)
  }

  function toggleEdit(id: string) {
    setSwapFor(null)
    setEditing((current) => (current === id ? null : id))
  }

  return (
    <div data-testid="now-view">
      <LedgerBar />
      <section aria-label="Primary">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-[13px] text-[#9a9a9a]">Primary</h2>
          {primary ? null : (
            <button
              type="button"
              data-testid="add-step-primary"
              aria-expanded={adding === 'primary'}
              onClick={() => setAdding((current) => (current === 'primary' ? null : 'primary'))}
              className="text-[15px] text-[#cfcfcf] hover:text-white"
            >
              + Add step
            </button>
          )}
        </div>
        {primary ? (
          <PlacedFocus
            item={primary}
            editing={editing === placedId(primary)}
            swapping={swapFor === placedId(primary)}
            others={secondary}
            onEdit={() => toggleEdit(placedId(primary))}
            onClose={() => {
              setEditing(null)
              setSwapFor(null)
            }}
            onStatus={(status) => {
              if (primary.kind === 'step') updateStep(primary.goal.id, primary.step.id, { status })
            }}
            onComplete={() => {
              if (primary.kind === 'todo') toggleTodo(primary.todo.id, true)
            }}
            onRemove={() => setNow(removeFromNow(now, placedId(primary)))}
            onSwapToggle={() => setSwapFor((current) => (current === placedId(primary) ? null : placedId(primary)))}
            onSwap={(otherId) => {
              setNow(swapNow(now, placedId(primary), otherId))
              setSwapFor(null)
            }}
          />
        ) : null}
        {adding === 'primary' ? <AddPanel onPlace={(id) => place(id, 'primary')} /> : null}
      </section>

      <section className="mt-8" aria-label="Secondary">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-[13px] text-[#9a9a9a]">Secondary</h2>
          {secondaryOpen ? (
            <button
              type="button"
              data-testid="add-step-secondary"
              aria-expanded={adding === 'secondary'}
              onClick={() => setAdding((current) => (current === 'secondary' ? null : 'secondary'))}
              className="text-[15px] text-[#cfcfcf] hover:text-white"
            >
              + Add step
            </button>
          ) : null}
        </div>
        <ul className="mt-1">
          {secondary.map((item) => (
            <li key={placedId(item)}>
              <PlacedFocus
                item={item}
                editing={editing === placedId(item)}
                swapping={swapFor === placedId(item)}
                others={othersFor(primary, secondary, placedId(item))}
                onEdit={() => toggleEdit(placedId(item))}
                onClose={() => {
                  setEditing(null)
                  setSwapFor(null)
                }}
                onPromote={() => setNow(promoteToPrimary(now, placedId(item)))}
                onStatus={(status) => {
                  if (item.kind === 'step') updateStep(item.goal.id, item.step.id, { status })
                }}
                onComplete={() => {
                  if (item.kind === 'todo') toggleTodo(item.todo.id, true)
                }}
                onRemove={() => setNow(removeFromNow(now, placedId(item)))}
                onSwapToggle={() => setSwapFor((current) => (current === placedId(item) ? null : placedId(item)))}
                onSwap={(otherId) => {
                  setNow(swapNow(now, placedId(item), otherId))
                  setSwapFor(null)
                }}
              />
            </li>
          ))}
        </ul>
        {adding === 'secondary' ? <AddPanel onPlace={(id) => place(id, 'secondary')} /> : null}
      </section>
      {adding ? null : (
        <div className="mt-8">
          <TodayList />
        </div>
      )}
      <CompletedToday goals={goals} items={dayItems(days, todayKey())} onUndoTodo={(id) => toggleTodo(id, false)} onUndoStep={(goalId, stepId) => updateStep(goalId, stepId, { status: 'not-started' })} />
      <GoalComposer label="Add goal" testId="add-goal" quiet stay className="mt-8" />
    </div>
  )
}

function CompletedToday({
  goals,
  items,
  onUndoTodo,
  onUndoStep,
}: {
  goals: readonly Goal[]
  items: readonly TodoItem[]
  onUndoTodo: (id: string) => void
  onUndoStep: (goalId: string, stepId: string) => void
}) {
  const rows = completedToday(goals, items)
  return (
    <section className="mt-8" aria-label="Completed today">
      <h2 className="text-[13px] text-[#9a9a9a]">Completed today</h2>
      {rows.length === 0 ? <p className="mt-2 text-[15px] text-[#6f6f6f]">Nothing yet</p> : null}
      <ul className="mt-1">
        {rows.map((row) => (
          <li key={`${row.kind}-${row.id}`} className="flex min-h-9 items-baseline justify-between gap-3 text-[15px]">
            <span className="min-w-0">
              <span className="text-[#8f8f8f] line-through decoration-white/30">{row.title}</span>
              {row.detail ? <span className="ml-3 text-[13px] text-[#6f6f6f]">{row.detail}</span> : null}
            </span>
            <button
              type="button"
              onClick={() => undoFinished(row, onUndoTodo, onUndoStep)}
              className="shrink-0 text-[13px] text-[#9a9a9a] hover:text-white"
            >
              Undo
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function undoFinished(row: FinishedItem, onUndoTodo: (id: string) => void, onUndoStep: (goalId: string, stepId: string) => void) {
  if (row.kind === 'todo') onUndoTodo(row.id)
  else if (row.goalId) onUndoStep(row.goalId, row.id)
}

type Placed = { kind: 'step'; goal: Goal; step: Step } | { kind: 'todo'; todo: TodoItem }

function placedId(item: Placed): string {
  return item.kind === 'step' ? item.step.id : item.todo.id
}

function placedTitle(item: Placed): string {
  return item.kind === 'step' ? item.step.title : item.todo.title
}

function locate(goals: readonly Goal[], items: readonly TodoItem[], id: string | null): Placed | null {
  if (!id) return null
  for (const goal of goals) {
    const step = goal.steps.find((item) => item.id === id)
    if (step && step.status !== 'done' && !goal.archived) return { kind: 'step', goal, step }
  }
  const todo = items.find((item) => item.id === id && !item.done)
  return todo ? { kind: 'todo', todo } : null
}

function othersFor(primary: Placed | null, secondary: Placed[], selfId: string): Placed[] {
  const rows: Placed[] = []
  if (primary && placedId(primary) !== selfId) rows.push(primary)
  for (const item of secondary) {
    if (placedId(item) !== selfId) rows.push(item)
  }
  return rows
}

function PlacedFocus({
  item,
  editing,
  swapping,
  others,
  onEdit,
  onClose,
  onStatus,
  onComplete,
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
  onComplete: () => void
  onRemove: () => void
  onPromote?: () => void
  onSwapToggle: () => void
  onSwap: (id: string) => void
}) {
  const panelId = useId()
  const id = placedId(item)
  const title = placedTitle(item)
  const buttonId = `edit-${id}`
  const tree = item.kind === 'step' ? nowHierarchy(item.goal, item.step) : null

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
          {item.kind === 'step' ? (
            <StatusMark
              status={effectiveStatus(item.step, item.goal.steps)}
              label={`Change status for ${title}`}
              onCycle={() => onStatus(nextStatus(effectiveStatus(item.step, item.goal.steps)))}
            />
          ) : (
            <Check
              checked={false}
              label={`Mark done: ${title}`}
              onToggle={onComplete}
            />
          )}
          {tree ? <StepTree node={tree} /> : <p className="flex min-h-11 items-center text-[16px] text-white">{title}</p>}
        </div>
        <button
          id={buttonId}
          type="button"
          aria-label={`Edit ${title}`}
          aria-expanded={editing}
          aria-controls={editing ? panelId : undefined}
          onClick={onEdit}
          className="grid size-11 shrink-0 place-items-center text-[#9a9a9a] hover:text-white"
        >
          <PencilIcon />
        </button>
      </div>
      {editing ? (
        <div id={panelId} className="mt-2 grid" role="group" aria-label={`Edit ${title}`}>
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
            <div className="flex flex-col items-start" role="group" aria-label={`Swap ${title} with`}>
              {others.map((other) => (
                <TextButton key={placedId(other)} type="button" onClick={() => onSwap(placedId(other))}>
                  {placedTitle(other)}
                </TextButton>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function AddPanel({ onPlace }: { onPlace: (stepId: string) => void }) {
  const { goals, now } = useGoals()
  const taken = placedIds(now)
  const active = goals.filter(
    (goal) => !goal.archived && goal.steps.some((step) => isFocusable(goal, step) && !taken.has(step.id)),
  )
  const [limit, setLimit] = useState(SLICE_LIMIT)
  const shown = active.slice(0, limit)
  return (
    <div className="mt-4" data-testid="add-step-panel">
      {shown.length === 0 ? (
        <p className="text-[13px] text-[#6f6f6f]">No steps to add.</p>
      ) : (
        <ul className="grid gap-5">
          {shown.map((goal) => (
            <li key={goal.id}>
              <p className="text-[12px] text-[#8a8a8a]">{goal.title}</p>
              <StepSlice
                steps={goal.steps}
                onPick={onPlace}
                pickable={(step) => isFocusable(goal, step) && !taken.has(step.id)}
              />
            </li>
          ))}
        </ul>
      )}
      {active.length > shown.length ? (
        <button type="button" className="mt-3 text-[13px] text-[#6f6f6f] hover:text-white" onClick={() => setLimit(active.length)}>
          +{active.length - shown.length} more
        </button>
      ) : null}
      <div className="orphan-rise mt-8">
        <TodayList onPick={onPlace} />
      </div>
    </div>
  )
}

function LedgerBar() {
  const { money, usage, channels, setMoney, setUsage, setChannel } = useGoals()
  const shown = shownMoney(money)
  const meters = shownUsage(usage).meters
  const feed = shownChannels(channels).channels
  const [moneyOpen, setMoneyOpen] = useState(false)
  const [channelsOpen, setChannelsOpen] = useState(false)
  const [usageEdit, setUsageEdit] = useState<string | null>(null)
  const [moneyEdit, setMoneyEdit] = useState<'cash' | 'online' | 'tentative' | 'used' | null>(null)
  const amounts = [
    { key: 'cash' as const, label: 'Cash', value: shown.cash },
    { key: 'online' as const, label: 'Online', value: shown.online },
    { key: 'tentative' as const, label: 'Tentative', value: shown.tentative },
    { key: 'used' as const, label: 'Used', value: shown.used },
  ]
  return (
    <div className="mb-8">
      <div className="flex flex-wrap items-baseline gap-x-8 gap-y-2">
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1" data-testid="now-money">
          <span className="text-[13px] text-[#9a9a9a]">Money</span>
          <span className="text-[15px] text-white" data-testid="money-total">
            {formatDollars(availableMoney(shown))}
          </span>
          <button
            type="button"
            data-testid="money-see-more"
            aria-expanded={moneyOpen}
            onClick={() => setMoneyOpen((open) => !open)}
            className="text-[13px] text-[#6f6f6f] hover:text-white"
          >
            {moneyOpen ? 'See less' : 'See more'}
          </button>
          <button
            type="button"
            data-testid="money-edit"
            aria-label="Edit money"
            onClick={() => {
              setMoneyOpen(true)
              setMoneyEdit('cash')
            }}
            className="text-[13px] text-[#6f6f6f] hover:text-white"
          >
            Edit
          </button>
        </p>
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1" data-testid="now-usage">
          {meters.map((meter) => (
            <InlineValue
              key={meter.id}
              testId={`usage-${meter.id}`}
              label={meter.label}
              display={`${meter.percent}%`}
              seed={String(meter.percent)}
              suffix="%"
              inputMode="numeric"
              ariaLabel={`${meter.label} usage`}
              open={usageEdit === meter.id}
              onOpen={() => setUsageEdit(meter.id)}
              onClose={() => setUsageEdit((current) => (current === meter.id ? null : current))}
              onCommit={(raw) => {
                const next = Number(raw)
                if (raw.trim() !== '' && Number.isFinite(next)) setUsage(meter.id, readPercent(next))
              }}
            />
          ))}
          <button
            type="button"
            data-testid="usage-edit"
            aria-label="Edit usage"
            onClick={() => setUsageEdit(meters[0]?.id ?? null)}
            className="text-[13px] text-[#6f6f6f] hover:text-white"
          >
            Edit
          </button>
        </p>
      </div>
      {moneyOpen ? (
        <p className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1" data-testid="now-money-detail">
          {amounts.map((amount) => (
            <InlineValue
              key={amount.key}
              testId={`money-${amount.key}`}
              label={amount.label}
              display={formatDollars(amount.value)}
              seed={String(amount.value)}
              prefix="$"
              inputMode="decimal"
              ariaLabel={amount.label}
              open={moneyEdit === amount.key}
              onOpen={() => setMoneyEdit(amount.key)}
              onClose={() => setMoneyEdit((current) => (current === amount.key ? null : current))}
              onCommit={(raw) => {
                const next = Number(raw)
                if (raw.trim() !== '' && Number.isFinite(next)) setMoney({ [amount.key]: next })
              }}
            />
          ))}
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <ul className="flex flex-wrap items-baseline gap-x-4 gap-y-1" aria-label="Information channels" data-testid="now-channels">
          {feed.map((channel) => (
            <li
              key={channel.id}
              data-testid={`channel-${channel.id}`}
              data-muted={channel.count === 0 ? 'true' : 'false'}
              className={channel.count === 0 ? 'text-[13px] text-[#5c5c5c]' : 'text-[13px] text-white'}
            >
              {channel.label} <span className="tabular-nums">{channel.count}</span>
              {channel.href ? <ChannelSee href={channel.href} label={channel.label} /> : null}
            </li>
          ))}
        </ul>
        <button
          type="button"
          data-testid="channels-view-all"
          aria-expanded={channelsOpen}
          onClick={() => setChannelsOpen((open) => !open)}
          className="text-[13px] text-[#6f6f6f] hover:text-white"
        >
          {channelsOpen ? 'Hide' : 'View all'}
        </button>
      </div>
      {channelsOpen ? (
        <ul className="mt-3 grid gap-2" data-testid="now-channels-panel">
          {feed.map((channel) => (
            <li key={channel.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="w-32 text-[13px] text-[#9a9a9a]">{channel.label}</span>
              <CountField
                label={`${channel.label} notifications`}
                value={channel.count}
                onCommit={(count) => setChannel(channel.id, count)}
              />
              {channel.href ? <ChannelSee href={channel.href} label={channel.label} /> : null}
              <button
                type="button"
                onClick={() => setChannel(channel.id, 0)}
                className="text-[13px] text-[#6f6f6f] hover:text-white"
              >
                Reset
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

function ChannelSee({ href, label }: { href: string; label: string }) {
  const external = channelOpensInNewTab(href)
  return (
    <a
      href={href}
      aria-label={`See ${label}`}
      className="ml-2 text-[13px] text-[#6f6f6f] hover:text-white"
      {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
    >
      See
    </a>
  )
}

function InlineValue({
  testId,
  label,
  display,
  seed,
  prefix,
  suffix,
  inputMode,
  ariaLabel,
  open,
  onOpen,
  onClose,
  onCommit,
}: {
  testId: string
  label: string
  display: string
  seed: string
  prefix?: string
  suffix?: string
  inputMode: 'decimal' | 'numeric'
  ariaLabel: string
  open: boolean
  onOpen: () => void
  onClose: () => void
  onCommit: (raw: string) => void
}) {
  const [draft, setDraft] = useState(seed)
  const [wasOpen, setWasOpen] = useState(open)
  const skipCommit = useRef(false)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setDraft(seed)
  }
  function commit() {
    if (skipCommit.current) {
      skipCommit.current = false
      onClose()
      return
    }
    onCommit(draft)
    onClose()
  }
  if (open) {
    return (
      <label className="inline-flex items-baseline gap-1 text-[15px] text-white" data-testid={testId}>
        <span className="text-[13px] text-[#9a9a9a]">{label}</span>
        {prefix ? <span>{prefix}</span> : null}
        <input
          autoFocus
          inputMode={inputMode}
          aria-label={ariaLabel}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              commit()
            }
            if (event.key === 'Escape') {
              event.preventDefault()
              skipCommit.current = true
              onClose()
            }
          }}
          style={{ width: `${Math.max(draft.length, 1)}ch`, outline: 'none', boxShadow: 'none' }}
          className="border-0 border-b border-white/40 bg-transparent px-0 text-[15px] text-white caret-white outline-none ring-0"
        />
        {suffix ? <span>{suffix}</span> : null}
      </label>
    )
  }
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onOpen}
      className="group inline-flex items-baseline gap-1 text-[15px] text-white"
    >
      <span className="text-[13px] text-[#9a9a9a]">{label}</span>
      <span className="border-b border-transparent group-hover:border-white/50">{display}</span>
    </button>
  )
}

function CountField({ label, value, onCommit }: { label: string; value: number; onCommit: (value: number) => void }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  function commit() {
    const next = Number(draft)
    if (draft.trim() !== '' && Number.isInteger(next) && next >= 0) onCommit(next)
    setEditing(false)
  }
  if (editing) {
    return (
      <input
        autoFocus
        inputMode="numeric"
        aria-label={label}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            commit()
          }
          if (event.key === 'Escape') setEditing(false)
        }}
        className="w-14 border-0 border-b border-white/30 bg-transparent text-[15px] text-white outline-none"
      />
    )
  }
  return (
    <button type="button" onClick={() => { setDraft(String(value)); setEditing(true) }} className="text-[15px] text-white">
      {value}
    </button>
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
