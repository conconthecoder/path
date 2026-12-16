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
import {
  canLink,
  effectiveStatus,
  LIMITS,
  nextStep,
  unfinishedDependencies,
  type Goal,
  type Step,
  type StepStatus,
} from '../model.ts'
import { useGoals } from '../goals.tsx'
import { sourceTag } from '../sources.ts'
import { Check, GripIcon, MoreIcon, SourceTag, TextButton } from './bits.tsx'
import { LineField } from './LineField.tsx'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

export function StepList({ goal, addRef }: { goal: Goal; addRef?: Ref<HTMLInputElement> }) {
  const { addStep, moveStep } = useGoals()
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const currentId = nextStep(goal)?.id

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
    try {
      addStep(goal.id, title)
      setDraft('')
      setError(null)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not add that step.')
    }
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
                goal={goal}
                step={step}
                index={index}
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
      {error ? <p className="mt-3 text-[14px] text-[#9a9a9a]">{error}</p> : null}
    </section>
  )
}

const STATUS_CHOICES: { id: StepStatus; label: string }[] = [
  { id: 'not-started', label: 'Not started' },
  { id: 'in-progress', label: 'In progress' },
  { id: 'blocked', label: 'Blocked' },
  { id: 'done', label: 'Done' },
]

function StepRow({
  goal,
  step,
  index,
  current,
  onMove,
}: {
  goal: Goal
  step: Step
  index: number
  current: boolean
  onMove: (from: number, to: number, focusGrip: boolean) => void
}) {
  const { updateStep, deleteStep, linkSteps, unlinkSteps } = useGoals()
  const shown = effectiveStatus(step, goal.steps)
  const waiting = unfinishedDependencies(step, goal.steps)
  const others = goal.steps.filter((item) => item.id !== step.id)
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
        'group grid grid-cols-[2.75rem_2.75rem_minmax(0,1fr)_2.75rem] items-start',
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
        checked={shown === 'done'}
        tone={shown === 'done' ? 'done' : shown === 'in-progress' ? 'active' : shown === 'blocked' ? 'blocked' : 'idle'}
        label={shown === 'done' ? `Mark not done: ${step.title}` : `Mark done: ${step.title}`}
        onToggle={() => updateStep(goal.id, step.id, { status: shown === 'done' ? 'not-started' : 'done' })}
      />
      <div className="min-w-0">
        {confirming ? (
          <div className="flex h-11 flex-wrap items-center gap-x-4 gap-y-1 pr-2">
            <span className="text-[15px] text-[#9a9a9a]">Remove this step?</span>
            <TextButton type="button" className="h-10 text-white" onClick={() => deleteStep(goal.id, step.id)}>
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
            onCommit={(title) => updateStep(goal.id, step.id, { title })}
            className={cn(
              'h-11 border-transparent text-[16px] focus-visible:border-white/40',
              shown === 'done'
                ? 'text-[#8f8f8f] line-through decoration-white/30'
                : current
                  ? 'font-medium text-white'
                  : 'text-[#d4d4d4]',
            )}
          />
        )}
        {step.source !== goal.source && sourceTag(step.source) ? (
          <p className="pb-1">
            <SourceTag source={step.source} />
          </p>
        ) : null}
        {waiting.length > 0 || (step.hours !== null && step.hours > 0) ? (
          <p className="pb-2 text-[13px] leading-snug text-[#9a9a9a]">
            {waiting.length > 0 ? `After ${waiting.map((item) => item.title).join(', ')}` : null}
            {waiting.length > 0 && step.hours ? ' · ' : null}
            {step.hours !== null && step.hours > 0 ? <span className="tabular-nums">{step.hours} h</span> : null}
          </p>
        ) : null}
      </div>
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
            disabled={index === goal.steps.length - 1}
            onSelect={() => onMove(index, index + 1, false)}
          >
            Move down
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger className="min-h-11 rounded-none px-3 text-[15px] focus:bg-white/10 focus:text-white data-[state=open]:bg-white/10">
              Status
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="min-w-40 rounded-none bg-black p-1 shadow-none ring-white/20">
              <DropdownMenuRadioGroup
                value={step.status}
                onValueChange={(value) => updateStep(goal.id, step.id, { status: value as StepStatus })}
              >
                {STATUS_CHOICES.map((choice) => (
                  <DropdownMenuRadioItem
                    key={choice.id}
                    value={choice.id}
                    className="min-h-11 rounded-none pr-3 pl-8 text-[15px] focus:bg-white/10 focus:text-white"
                  >
                    {choice.label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger
              disabled={others.length === 0}
              className="min-h-11 rounded-none px-3 text-[15px] focus:bg-white/10 focus:text-white data-[state=open]:bg-white/10"
            >
              Depends on
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="max-h-72 min-w-48 rounded-none bg-black p-1 shadow-none ring-white/20">
              {others.map((other) => {
                const linked = step.dependsOn.includes(other.id)
                return (
                  <DropdownMenuCheckboxItem
                    key={other.id}
                    checked={linked}
                    disabled={!linked && !canLink(goal.steps, step.id, other.id)}
                    className="min-h-11 rounded-none pr-3 pl-8 text-[15px] focus:bg-white/10 focus:text-white"
                    onSelect={(event) => event.preventDefault()}
                    onCheckedChange={(next) => {
                      if (next) linkSteps(goal.id, step.id, other.id)
                      else unlinkSteps(goal.id, step.id, other.id)
                    }}
                  >
                    {other.title}
                  </DropdownMenuCheckboxItem>
                )
              })}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuItem
            className="min-h-11 rounded-none px-3 text-[15px] focus:bg-white/10 focus:text-white"
            onSelect={(event) => event.preventDefault()}
          >
            <label className="flex w-full items-center justify-between gap-4">
              Hours
              <input
                inputMode="decimal"
                value={step.hours ?? ''}
                aria-label={`Hours on ${step.title}`}
                onChange={(event) => {
                  const raw = event.target.value.trim()
                  updateStep(goal.id, step.id, { hours: raw === '' ? null : Number(raw) })
                }}
                className="w-14 bg-transparent text-right text-white tabular-nums outline-none"
              />
            </label>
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
