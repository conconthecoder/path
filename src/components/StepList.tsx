import { useState, type CSSProperties, type FormEvent, type Ref } from 'react'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DraggableAttributes,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { LIMITS, type Goal, type Step } from '../model.ts'
import { useGoals } from '../goals.tsx'
import { Check, GripIcon, MoreIcon, TextButton } from './bits.tsx'
import { LineField } from './LineField.tsx'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

export function StepList({ goal, addRef }: { goal: Goal; addRef?: Ref<HTMLInputElement> }) {
  const { addStep, moveStep } = useGoals()
  const [draft, setDraft] = useState('')
  const [announcement, setAnnouncement] = useState('')
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const currentId = goal.steps.find((step) => !step.done)?.id

  function commitMove(from: number, to: number, focusGrip: boolean) {
    const step = goal.steps[from]
    if (!step || to < 0 || to >= goal.steps.length || to === from) return
    moveStep(goal.id, from, to)
    setAnnouncement(`${step.title}, position ${to + 1} of ${goal.steps.length}`)
    if (focusGrip) {
      window.requestAnimationFrame(() => {
        document.getElementById(`reorder-${step.id}`)?.focus()
      })
    }
  }

  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const from = goal.steps.findIndex((step) => step.id === active.id)
    const to = goal.steps.findIndex((step) => step.id === over.id)
    commitMove(from, to, false)
  }

  function add(event: FormEvent) {
    event.preventDefault()
    const title = draft.trim()
    if (!title) return
    addStep(goal.id, title)
    setDraft('')
  }

  return (
    <section className="mt-16">
      <h2 className="text-[13px] text-[#9a9a9a]">Steps</h2>
      {goal.steps.length > 1 ? (
        <p className="mt-2 text-[13px] leading-relaxed text-[#9a9a9a]">
          Drag a handle to reorder. Alt and the arrow keys work too.
        </p>
      ) : null}
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={goal.steps.map((step) => step.id)} strategy={verticalListSortingStrategy}>
          <ol className="mt-4" aria-label="Steps">
            {goal.steps.map((step, index) => (
              <StepRow
                key={step.id}
                goalId={goal.id}
                step={step}
                index={index}
                total={goal.steps.length}
                current={step.id === currentId}
                onMove={commitMove}
              />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      <form onSubmit={add} className="mt-4 flex items-end gap-4">
        <label className="sr-only" htmlFor="add-step">
          New step
        </label>
        <input
          id="add-step"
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
    </section>
  )
}

function StepRow({
  goalId,
  step,
  index,
  total,
  current,
  onMove,
}: {
  goalId: string
  step: Step
  index: number
  total: number
  current: boolean
  onMove: (from: number, to: number, focusGrip: boolean) => void
}) {
  const { updateStep, deleteStep } = useGoals()
  const [confirming, setConfirming] = useState(false)
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: step.id,
  })
  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    position: 'relative',
    zIndex: isDragging ? 2 : undefined,
  }
  const dragKeyDown = listeners?.onKeyDown

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={cn(
        'group grid grid-cols-[2.75rem_2.75rem_minmax(0,1fr)_2.75rem] items-center',
        isDragging && 'opacity-50',
      )}
    >
      <button
        type="button"
        id={`reorder-${step.id}`}
        className="grid size-11 cursor-grab place-items-center text-[#c4c4c4] touch-none active:cursor-grabbing [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100"
        {...(attributes as DraggableAttributes)}
        {...listeners}
        aria-label={`Reorder ${step.title}`}
        aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
        onKeyDown={(event) => {
          if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
            event.preventDefault()
            event.stopPropagation()
            onMove(index, event.key === 'ArrowUp' ? index - 1 : index + 1, true)
            return
          }
          dragKeyDown?.(event)
        }}
      >
        <GripIcon />
      </button>
      <Check
        checked={step.done}
        label={step.done ? `Mark not done: ${step.title}` : `Mark done: ${step.title}`}
        onToggle={() => updateStep(goalId, step.id, { done: !step.done })}
      />
      {confirming ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pr-2">
          <span className="text-[15px] text-[#9a9a9a]">Remove this step?</span>
          <TextButton type="button" className="h-10 text-white" onClick={() => deleteStep(goalId, step.id)}>
            Remove
          </TextButton>
          <TextButton type="button" className="h-10" onClick={() => setConfirming(false)}>
            Keep
          </TextButton>
        </div>
      ) : (
        <LineField
          value={step.title}
          label={`Step: ${step.title}`}
          maxLength={LIMITS.step}
          onCommit={(title) => updateStep(goalId, step.id, { title })}
          className={cn(
            'h-11 border-transparent text-[16px] focus-visible:border-white/40',
            step.done
              ? 'text-[#8f8f8f] line-through decoration-white/30'
              : current
                ? 'font-medium text-white'
                : 'text-[#d4d4d4]',
          )}
        />
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            className="size-11 rounded-none text-[#c4c4c4] hover:bg-transparent hover:text-white focus-visible:ring-0 aria-expanded:bg-transparent [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100"
            aria-label={`Actions for ${step.title}`}
          >
            <MoreIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-40 rounded-none bg-black p-1 shadow-none ring-white/20">
          <DropdownMenuItem
            className="min-h-11 rounded-none px-3 text-[15px]"
            disabled={index === 0}
            onSelect={() => onMove(index, index - 1, false)}
          >
            Move up
          </DropdownMenuItem>
          <DropdownMenuItem
            className="min-h-11 rounded-none px-3 text-[15px]"
            disabled={index === total - 1}
            onSelect={() => onMove(index, index + 1, false)}
          >
            Move down
          </DropdownMenuItem>
          <DropdownMenuItem
            className="min-h-11 rounded-none px-3 text-[15px]"
            onSelect={() => setConfirming(true)}
          >
            Remove
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  )
}
