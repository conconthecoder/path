import { useEffect, useState, type FormEvent } from 'react'
import { useGoals } from '../goals.tsx'
import { addToNow, listFocusable, placedIds, promoteToPrimary, removeFromNow, swapNow } from '../now.ts'
import { todoVisible, type Goal, type Step, type Todo } from '../model.ts'
import { Check, QuietInput, TextButton } from '../components/bits.tsx'

export function NowView() {
  const { goals, now, setNow, updateStep } = useGoals()
  const [swapFor, setSwapFor] = useState<string | null>(null)

  useEffect(() => {
    document.title = 'Now · Path'
  }, [])

  const primary = locate(goals, now.primary)
  const secondary = now.secondary.map((id) => locate(goals, id)).filter((item): item is Placed => item !== null)
  const taken = placedIds(now)
  const ready = listFocusable(goals).filter((item) => !taken.has(item.step.id))
  const primaryOpen = now.primary === null
  const secondaryOpen = now.secondary.length < 3

  function place(stepId: string, slot: 'primary' | 'secondary') {
    setNow(addToNow(now, stepId, slot))
    setSwapFor(null)
  }

  return (
    <div data-testid="now-view">
      <h1 className="text-[1.75rem] font-medium tracking-[-0.03em]">Now</h1>
      <p className="mt-3 text-[15px] text-[#9a9a9a]">One primary step, and up to three beside it.</p>

      <section className="mt-12" aria-label="Primary">
        <h2 className="text-[13px] text-[#9a9a9a]">Primary</h2>
        {primary ? (
          <SlotCard
            item={primary}
            swapping={swapFor === primary.step.id}
            others={secondary}
            onDone={() => updateStep(primary.goal.id, primary.step.id, { status: 'done' })}
            onRemove={() => setNow(removeFromNow(now, primary.step.id))}
            onSwapToggle={() => setSwapFor((current) => (current === primary.step.id ? null : primary.step.id))}
            onSwap={(otherId) => {
              setNow(swapNow(now, primary.step.id, otherId))
              setSwapFor(null)
            }}
          />
        ) : (
          <p className="mt-4 text-[15px] text-[#6f6f6f]">Empty</p>
        )}
      </section>

      <section className="mt-14" aria-label="Secondary">
        <h2 className="text-[13px] text-[#9a9a9a]">Secondary</h2>
        {secondary.length === 0 ? <p className="mt-4 text-[15px] text-[#6f6f6f]">Empty · room for 3</p> : null}
        <ul className="mt-2">
          {secondary.map((item) => (
            <li key={item.step.id}>
              <SlotCard
                item={item}
                swapping={swapFor === item.step.id}
                others={othersFor(primary, secondary, item.step.id)}
                onPromote={() => setNow(promoteToPrimary(now, item.step.id))}
                onDone={() => updateStep(item.goal.id, item.step.id, { status: 'done' })}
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
          <p className="mt-3 text-[13px] text-[#6f6f6f]">Room for {3 - secondary.length} more</p>
        ) : null}
      </section>

      <TodoList />

      <section className="mt-16" aria-label="Add a step">
        <h2 className="text-[13px] text-[#9a9a9a]">Add</h2>
        {ready.length === 0 ? (
          <p className="mt-4 text-[15px] text-[#6f6f6f]">No in-progress or unblocked steps to add.</p>
        ) : (
          <ul className="mt-4 grid gap-6">
            {ready.map(({ goal, step }) => (
              <li key={step.id} className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
                <div className="min-w-0">
                  <p className="text-[12px] text-[#6f6f6f]">{goal.title}</p>
                  <p className="mt-1 text-[16px] leading-snug text-white">{step.title}</p>
                </div>
                <div className="flex gap-5">
                  <TextButton type="button" disabled={!primaryOpen} className="disabled:opacity-30" onClick={() => place(step.id, 'primary')}>
                    Primary
                  </TextButton>
                  <TextButton type="button" disabled={!secondaryOpen} className="disabled:opacity-30" onClick={() => place(step.id, 'secondary')}>
                    Secondary
                  </TextButton>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

function TodoList() {
  const { todos, goals, addTodo, setTodoDone, deleteTodo, promoteTodo } = useGoals()
  const [title, setTitle] = useState('')
  const [promoting, setPromoting] = useState<string | null>(null)
  const shown = todos.filter((todo) => todoVisible(todo))
  const open = shown.filter((todo) => !todo.done)
  const done = shown.filter((todo) => todo.done)
  const choices = goals.filter((goal) => !goal.archived)

  function submit(event: FormEvent) {
    event.preventDefault()
    const next = title.trim()
    if (!next) return
    addTodo(next)
    setTitle('')
  }

  return (
    <section className="mt-16" aria-label="To-dos" data-testid="now-todos">
      <h2 className="text-[13px] text-[#9a9a9a]">To-dos</h2>
      <p className="mt-3 text-[15px] text-[#6f6f6f]">Quick notes. Not tied to a goal. Done items leave this list after a day.</p>
      <form onSubmit={submit} className="mt-6">
        <QuietInput
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Add a to-do"
          aria-label="New to-do"
          maxLength={160}
        />
      </form>
      {shown.length === 0 ? <p className="mt-6 text-[15px] text-[#6f6f6f]">Nothing here.</p> : null}
      <ul className="mt-2">
        {[...open, ...done].map((todo) => (
          <TodoRow
            key={todo.id}
            todo={todo}
            promoting={promoting === todo.id}
            choices={choices}
            onToggle={() => setTodoDone(todo.id, !todo.done)}
            onDelete={() => {
              deleteTodo(todo.id)
              setPromoting((current) => (current === todo.id ? null : current))
            }}
            onPromoteToggle={() => setPromoting((current) => (current === todo.id ? null : todo.id))}
            onPromote={(goalId) => {
              promoteTodo(todo.id, goalId)
              setPromoting(null)
            }}
          />
        ))}
      </ul>
    </section>
  )
}

function TodoRow({
  todo,
  promoting,
  choices,
  onToggle,
  onDelete,
  onPromoteToggle,
  onPromote,
}: {
  todo: Todo
  promoting: boolean
  choices: Goal[]
  onToggle: () => void
  onDelete: () => void
  onPromoteToggle: () => void
  onPromote: (goalId: string) => void
}) {
  return (
    <li className="border-t border-white/10 py-2">
      <div className="flex items-start gap-1">
        <Check checked={todo.done} label={todo.done ? `Reopen ${todo.title}` : `Done ${todo.title}`} onToggle={onToggle} />
        <div className="min-w-0 flex-1 pt-2.5">
          <p className={todo.done ? 'text-[16px] leading-snug text-[#6f6f6f] line-through' : 'text-[16px] leading-snug'}>
            {todo.title}
          </p>
          <div className="flex gap-5">
            <TextButton type="button" aria-expanded={promoting} onClick={onPromoteToggle}>
              Promote
            </TextButton>
            <TextButton type="button" onClick={onDelete}>
              Delete
            </TextButton>
          </div>
          {promoting ? (
            <div className="flex flex-col items-start" role="group" aria-label={`Promote ${todo.title} onto`}>
              {choices.length === 0 ? <p className="py-2 text-[14px] text-[#6f6f6f]">Add a goal first.</p> : null}
              {choices.map((goal) => (
                <TextButton key={goal.id} type="button" onClick={() => onPromote(goal.id)}>
                  {goal.title}
                </TextButton>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </li>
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

function SlotCard({
  item,
  swapping,
  others,
  onDone,
  onRemove,
  onPromote,
  onSwapToggle,
  onSwap,
}: {
  item: Placed
  swapping: boolean
  others: Placed[]
  onDone: () => void
  onRemove: () => void
  onPromote?: () => void
  onSwapToggle: () => void
  onSwap: (stepId: string) => void
}) {
  return (
    <div className="mt-4 border-t border-white/10 pt-4">
      <p className="text-[12px] text-[#6f6f6f]">{item.goal.title}</p>
      <p className="mt-1 text-[1.35rem] leading-snug font-medium tracking-[-0.03em] text-balance">{item.step.title}</p>
      <div className="mt-2 flex flex-wrap gap-x-5">
        <TextButton type="button" onClick={onDone}>
          Done
        </TextButton>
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
        <div className="mt-1 flex flex-col items-start" role="group" aria-label={`Swap ${item.step.title} with`}>
          {others.map((other) => (
            <TextButton key={other.step.id} type="button" onClick={() => onSwap(other.step.id)}>
              {other.step.title}
            </TextButton>
          ))}
        </div>
      ) : null}
    </div>
  )
}
