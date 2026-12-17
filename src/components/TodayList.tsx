import { useState, type FormEvent } from 'react'
import { useGoals } from '../goals.tsx'
import { LIMITS, dayItems, todayKey, todoChildren, type TodoItem } from '../model.ts'
import { TODAY_PREVIEW, openTodoRoots } from '../now.ts'
import { Check, QuietInput, TextButton } from './bits.tsx'

export function TodayList() {
  const { days, addTodo, toggleTodo, removeTodo } = useGoals()
  const items = dayItems(days, todayKey())
  const roots = openTodoRoots(items)
  const [showAll, setShowAll] = useState(false)
  const shown = showAll ? roots : roots.slice(0, TODAY_PREVIEW)
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const [draft, setDraft] = useState('')
  const [childDrafts, setChildDrafts] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)

  function add(title: string, parentId: string | null) {
    const name = title.trim()
    if (!name) return
    try {
      addTodo(name, parentId)
      setError(null)
      if (parentId) setChildDrafts((current) => ({ ...current, [parentId]: '' }))
      else setDraft('')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not add that.')
    }
  }

  return (
    <section aria-label="Today">
      <h2 className="text-[13px] text-[#9a9a9a]">Today</h2>
      {roots.length === 0 ? <p className="mt-2 text-[15px] text-[#6f6f6f]">Nothing yet</p> : null}
      <ul className="mt-1">
        {shown.map((item) => (
          <TodoRow
            key={item.id}
            item={item}
            items={items}
            open={open}
            childDrafts={childDrafts}
            onOpen={(id) => {
              setOpen((current) => {
                const next = new Set(current)
                if (next.has(id)) next.delete(id)
                else next.add(id)
                return next
              })
            }}
            onDraft={(id, value) => setChildDrafts((current) => ({ ...current, [id]: value }))}
            onAdd={add}
            onToggle={toggleTodo}
            onRemove={removeTodo}
          />
        ))}
      </ul>
      {roots.length > TODAY_PREVIEW ? (
        <button
          type="button"
          data-testid="today-expand"
          aria-expanded={showAll}
          className="mt-1 text-[14px] text-[#9a9a9a] hover:text-white"
          onClick={() => setShowAll((value) => !value)}
        >
          {showAll ? 'Collapse' : 'Expand'}
        </button>
      ) : null}
      <form
        className="mt-3 flex items-center gap-6"
        onSubmit={(event: FormEvent) => {
          event.preventDefault()
          add(draft, null)
        }}
      >
        <QuietInput
          value={draft}
          aria-label="Add a to-do"
          placeholder="Add a to-do"
          maxLength={LIMITS.step}
          onChange={(event) => setDraft(event.target.value)}
        />
        <TextButton type="submit" disabled={!draft.trim()} className="disabled:opacity-30">
          Add
        </TextButton>
      </form>
      {error ? <p className="mt-2 text-[14px] text-[#9a9a9a]">{error}</p> : null}
    </section>
  )
}

function TodoRow({
  item,
  items,
  open,
  childDrafts,
  onOpen,
  onDraft,
  onAdd,
  onToggle,
  onRemove,
}: {
  item: TodoItem
  items: readonly TodoItem[]
  open: ReadonlySet<string>
  childDrafts: Record<string, string>
  onOpen: (id: string) => void
  onDraft: (id: string, value: string) => void
  onAdd: (title: string, parentId: string | null) => void
  onToggle: (id: string, done: boolean) => void
  onRemove: (id: string) => void
}) {
  const children = todoChildren(items, item.id)
  const expanded = open.has(item.id)
  const childDraft = childDrafts[item.id] ?? ''
  return (
    <li className="mt-1">
      <div className="flex items-center">
        <Check
          checked={item.done}
          tone={item.done ? 'done' : 'idle'}
          label={item.done ? `Mark not done: ${item.title}` : `Mark done: ${item.title}`}
          onToggle={() => onToggle(item.id, !item.done)}
        />
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => onOpen(item.id)}
          className={
            item.done
              ? 'min-h-11 flex-1 text-left text-[16px] text-[#8f8f8f] line-through decoration-white/30'
              : 'min-h-11 flex-1 text-left text-[16px] text-white'
          }
        >
          {item.title}
        </button>
      </div>
      {expanded ? (
        <div className="pb-2 pl-11">
          <ul>
            {children.map((child) => (
              <TodoRow
                key={child.id}
                item={child}
                items={items}
                open={open}
                childDrafts={childDrafts}
                onOpen={onOpen}
                onDraft={onDraft}
                onAdd={onAdd}
                onToggle={onToggle}
                onRemove={onRemove}
              />
            ))}
          </ul>
          <form
            className="mt-1 flex items-center gap-6"
            onSubmit={(event: FormEvent) => {
              event.preventDefault()
              onAdd(childDraft, item.id)
            }}
          >
            <QuietInput
              value={childDraft}
              aria-label={`Sub-item of ${item.title}`}
              placeholder="Sub-item"
              maxLength={LIMITS.step}
              onChange={(event) => onDraft(item.id, event.target.value)}
            />
            <TextButton type="submit" disabled={!childDraft.trim()} className="disabled:opacity-30">
              Add
            </TextButton>
          </form>
          <TextButton type="button" onClick={() => onRemove(item.id)}>
            Remove
          </TextButton>
        </div>
      ) : children.length > 0 ? (
        <p className="pb-1 pl-11 text-[13px] text-[#6f6f6f]">
          {children.filter((child) => child.done).length}/{children.length}
        </p>
      ) : null}
    </li>
  )
}
