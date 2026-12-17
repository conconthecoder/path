import { useState, type FormEvent } from 'react'
import {
  DndContext,
  PointerSensor,
  closestCenter,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
} from '@dnd-kit/core'
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useGoals } from '../goals.tsx'
import { LIMITS, dayItems, todayKey, todoChildren, type TodoItem } from '../model.ts'
import { TODAY_PREVIEW, openTodoRoots, pickableOrphans, placedIds } from '../now.ts'
import { cn } from '@/lib/utils'
import { Check, QuietInput, TextButton } from './bits.tsx'

export function TodayList({ onPick }: { onPick?: (id: string) => void }) {
  const { days, now, addTodo, updateTodo, toggleTodo, removeTodo, reorderTodos, refreshTodos } = useGoals()
  const items = dayItems(days, todayKey())
  const taken = placedIds(now)
  const roots = onPick ? pickableOrphans(items, taken) : openTodoRoots(items).filter((item) => !taken.has(item.id))
  const picking = Boolean(onPick)
  const [showAll, setShowAll] = useState(false)
  const [editing, setEditing] = useState(false)
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const [renaming, setRenaming] = useState<string | null>(null)
  const [addingFor, setAddingFor] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [childDrafts, setChildDrafts] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }))
  const shown = editing || showAll ? roots : roots.slice(0, TODAY_PREVIEW)
  const sortableIds = visibleIds(items, shown, open)

  function add(title: string, parentId: string | null) {
    const name = title.trim()
    if (!name) return
    try {
      addTodo(name, parentId)
      setError(null)
      if (parentId) {
        setChildDrafts((current) => ({ ...current, [parentId]: '' }))
        setAddingFor(null)
        setOpen((current) => new Set(current).add(parentId))
      } else setDraft('')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not add that.')
    }
  }

  function onDragEnd(event: DragEndEvent) {
    const overId = event.over?.id
    if (!overId || event.active.id === overId) return
    const fromItem = items.find((item) => item.id === event.active.id)
    const toItem = items.find((item) => item.id === overId)
    if (!fromItem || !toItem) return
    if ((fromItem.parentId ?? null) !== (toItem.parentId ?? null)) return
    const siblings = items.filter((item) => (item.parentId ?? null) === (fromItem.parentId ?? null) && !item.done)
    const ids = siblings.map((item) => item.id)
    const from = ids.indexOf(fromItem.id)
    const to = ids.indexOf(toItem.id)
    if (from < 0 || to < 0) return
    reorderTodos(arrayMove(ids, from, to))
  }

  function toggleOpen(id: string) {
    setOpen((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <section aria-label="Orphan tasks" data-testid="orphan-tasks">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-[13px] text-[#9a9a9a]">Orphan tasks</h2>
        {picking ? null : (
          <div className="flex items-baseline gap-4">
            <button
              type="button"
              data-testid="orphan-refresh"
              onClick={() => refreshTodos()}
              className="text-[13px] text-[#9a9a9a] hover:text-white"
            >
              Refresh
            </button>
            <button
              type="button"
              data-testid="orphan-edit"
              aria-pressed={editing}
              aria-label={editing ? 'Done editing' : 'Edit orphan tasks'}
              onClick={() => {
                setEditing((value) => !value)
                setRenaming(null)
              }}
              className={editing ? 'text-[15px] text-white' : 'text-[13px] text-[#9a9a9a] hover:text-white'}
            >
              {editing ? '←' : 'Edit'}
            </button>
          </div>
        )}
      </div>
      {editing && !picking ? <p className="mt-2 text-[13px] text-[#6f6f6f]">Press and slide to reorder.</p> : null}
      {!picking && roots.length === 0 ? <p className="mt-2 text-[15px] text-[#6f6f6f]">Nothing yet</p> : null}
      {picking && onPick ? <OrphanPickList items={roots} onPick={onPick} /> : null}
      {picking ? null : (
      <DndContext sensors={sensors} collisionDetection={orphanCollision} onDragEnd={onDragEnd}>
        <SortableContext items={sortableIds} strategy={verticalListSortingStrategy}>
          <ul className="mt-1">
            {shown.map((item) => (
              <TodoRow
                key={item.id}
                item={item}
                items={items}
                open={open}
                editing={editing}
                renaming={renaming}
                addingFor={addingFor}
                childDrafts={childDrafts}
                onOpen={toggleOpen}
                onBack={(id) => {
                  setOpen((current) => {
                    const next = new Set(current)
                    next.delete(id)
                    return next
                  })
                  if (renaming === id) setRenaming(null)
                  if (addingFor === id) setAddingFor(null)
                }}
                onRename={(id) => setRenaming((current) => (current === id ? null : id))}
                onSave={(id, title) => {
                  updateTodo(id, title)
                  setRenaming(null)
                }}
                onStartAdd={(id) => {
                  setAddingFor(id)
                  setOpen((current) => new Set(current).add(id))
                }}
                onDraft={(id, value) => setChildDrafts((current) => ({ ...current, [id]: value }))}
                onAdd={add}
                onToggle={toggleTodo}
                onRemove={removeTodo}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      )}
      {!picking && !editing && roots.length > TODAY_PREVIEW ? (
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
      {picking ? null : (
      <form
        className="mt-3 flex items-center gap-6"
        onSubmit={(event: FormEvent) => {
          event.preventDefault()
          add(draft, null)
        }}
      >
        <QuietInput
          value={draft}
          aria-label="Add an orphan task"
          placeholder="Add an orphan task"
          maxLength={LIMITS.step}
          onChange={(event) => setDraft(event.target.value)}
        />
        <TextButton type="submit" disabled={!draft.trim()} className="disabled:opacity-30">
          Add
        </TextButton>
      </form>
      )}
      {picking || !error ? null : <p className="mt-2 text-[14px] text-[#9a9a9a]">{error}</p>}
    </section>
  )
}

export function OrphanPickList({ items, onPick }: { items: readonly TodoItem[]; onPick: (id: string) => void }) {
  if (items.length === 0) return null
  return (
    <ul className="mt-1" data-testid="orphan-picks">
      {items.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            onClick={() => onPick(item.id)}
            className="flex min-h-11 w-full items-center text-left text-[16px] text-white"
          >
            {item.title}
          </button>
        </li>
      ))}
    </ul>
  )
}

const orphanCollision: CollisionDetection = (args) => {
  const hits = pointerWithin(args).filter((hit) => hit.id !== args.active.id)
  if (hits.length > 0) return hits
  return closestCenter(args).filter((hit) => hit.id !== args.active.id)
}

function visibleIds(items: readonly TodoItem[], roots: readonly TodoItem[], open: ReadonlySet<string>): string[] {
  const ids: string[] = []
  function walk(item: TodoItem) {
    ids.push(item.id)
    if (!open.has(item.id)) return
    for (const child of todoChildren(items, item.id)) walk(child)
  }
  for (const root of roots) walk(root)
  return ids
}

function TodoRow({
  item,
  items,
  open,
  editing,
  renaming,
  addingFor,
  childDrafts,
  onOpen,
  onBack,
  onRename,
  onSave,
  onStartAdd,
  onDraft,
  onAdd,
  onToggle,
  onRemove,
}: {
  item: TodoItem
  items: readonly TodoItem[]
  open: ReadonlySet<string>
  editing: boolean
  renaming: string | null
  addingFor: string | null
  childDrafts: Record<string, string>
  onOpen: (id: string) => void
  onBack: (id: string) => void
  onRename: (id: string) => void
  onSave: (id: string, title: string) => void
  onStartAdd: (id: string) => void
  onDraft: (id: string, value: string) => void
  onAdd: (title: string, parentId: string | null) => void
  onToggle: (id: string, done: boolean) => void
  onRemove: (id: string) => void
}) {
  const children = todoChildren(items, item.id)
  const expanded = open.has(item.id)
  const isRenaming = renaming === item.id
  const childDraft = childDrafts[item.id] ?? ''
  const [renameDraft, setRenameDraft] = useState(item.title)
  function beginRename() {
    setRenameDraft(item.title)
    onRename(item.id)
  }
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id, disabled: !editing })
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  return (
    <li ref={setNodeRef} style={style} className={cn('mt-1', isDragging && 'opacity-60')} data-testid="orphan-task">
      <div className="flex items-center">
        <Check
          checked={item.done}
          tone={item.done ? 'done' : 'idle'}
          label={item.done ? `Mark not done: ${item.title}` : `Mark done: ${item.title}`}
          onToggle={() => onToggle(item.id, !item.done)}
        />
        {isRenaming ? (
          <form
            className="flex min-w-0 flex-1 items-center gap-4"
            onSubmit={(event: FormEvent) => {
              event.preventDefault()
              const title = renameDraft.trim()
              if (!title) return
              onSave(item.id, title)
            }}
          >
            <QuietInput
              value={renameDraft}
              aria-label={`Edit ${item.title}`}
              maxLength={LIMITS.step}
              onChange={(event) => setRenameDraft(event.target.value)}
            />
            <TextButton type="submit" disabled={!renameDraft.trim()} className="disabled:opacity-30">
              Save
            </TextButton>
          </form>
        ) : (
          <span
            className={cn(
              'flex min-h-11 flex-1 items-center text-[16px]',
              item.done ? 'text-[#8f8f8f] line-through decoration-white/30' : 'text-white',
              editing && 'cursor-grab touch-none active:cursor-grabbing',
            )}
            {...(editing ? attributes : {})}
            {...(editing ? listeners : {})}
          >
            {item.title}
          </span>
        )}
        <button
          type="button"
          aria-expanded={expanded}
          aria-label={`Show sub-items of ${item.title}`}
          onClick={() => onOpen(item.id)}
          className="grid size-11 shrink-0 place-items-center text-[15px] text-[#9a9a9a] hover:text-white"
        >
          →
        </button>
      </div>
      {expanded || item.parentId ? (
        <div className={expanded ? 'pb-2 pl-8' : 'pb-1 pl-11'}>
          <div className="flex flex-wrap items-baseline gap-x-4">
            <TextButton
              type="button"
              aria-label={`Back from ${item.title}`}
              onClick={() => onBack(expanded ? item.id : (item.parentId ?? item.id))}
            >
              ←
            </TextButton>
            <TextButton type="button" onClick={beginRename}>
              Edit
            </TextButton>
            <TextButton type="button" onClick={() => onStartAdd(item.id)}>
              Add sub-item
            </TextButton>
            <TextButton type="button" onClick={() => onRemove(item.id)}>
              Delete
            </TextButton>
          </div>
          {addingFor === item.id ? (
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
          ) : null}
          {expanded ? (
            <ul>
              {children.map((child) => (
                <TodoRow
                  key={child.id}
                  item={child}
                  items={items}
                  open={open}
                  editing={editing}
                  renaming={renaming}
                  addingFor={addingFor}
                  childDrafts={childDrafts}
                  onOpen={onOpen}
                  onBack={onBack}
                  onRename={onRename}
                  onSave={onSave}
                  onStartAdd={onStartAdd}
                  onDraft={onDraft}
                  onAdd={onAdd}
                  onToggle={onToggle}
                  onRemove={onRemove}
                />
              ))}
            </ul>
          ) : null}
        </div>
      ) : children.length > 0 ? (
        <p className="pb-1 pl-11 text-[13px] text-[#6f6f6f]">
          {children.filter((child) => child.done).length}/{children.length}
        </p>
      ) : null}
    </li>
  )
}
