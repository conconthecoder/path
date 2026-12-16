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
  blockingSteps,
  canLink,
  childrenOf,
  effectiveStatus,
  LIMITS,
  nextStatus,
  nextStep,
  NOW_SECONDARY_LIMIT,
  parentWouldCycle,
  stepDepth,
  stepsUnlockedBy,
  treeOrder,
  unfinishedDependencies,
  type Goal,
  type Step,
  type StepStatus,
} from '../model.ts'
import { useGoals } from '../goals.tsx'
import { sourceTag } from '../sources.ts'
import { addToNow, removeFromNow } from '../now.ts'
import { Check, GripIcon, MoreIcon, SourceTag, StatusMark, TextButton } from './bits.tsx'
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

export function DependencyNotes({ step, steps }: { step: Step; steps: readonly Step[] }) {
  const blocking = blockingSteps(step, steps)
  const unlocks = stepsUnlockedBy(step, steps)
  if (blocking.length === 0 && unlocks.length === 0) return null
  return (
    <div className="pb-2 text-[13px] leading-snug text-[#6f6f6f]">
      {blocking.length > 0 ? <p>Blocked by {blocking.map((item) => item.title).join(', ')}</p> : null}
      {unlocks.length > 0 ? <p>Unlocks {unlocks.map((item) => item.title).join(', ')}</p> : null}
    </div>
  )
}

export function StepOutline({ goal, showDeps }: { goal: Goal; showDeps: boolean }) {
  const roots = goal.steps.filter((step) => !step.parentId || !goal.steps.some((item) => item.id === step.parentId))
  if (goal.steps.length === 0) return <p className="mt-4 text-[15px] text-[#9a9a9a]">No steps yet.</p>
  return (
    <ol className="mt-4" aria-label="Steps">
      {roots.map((step) => (
        <OutlineNode key={step.id} goal={goal} step={step} showDeps={showDeps} />
      ))}
    </ol>
  )
}

function OutlineNode({ goal, step, showDeps }: { goal: Goal; step: Step; showDeps: boolean }) {
  const { updateStep } = useGoals()
  const status = effectiveStatus(step, goal.steps)
  const children = childrenOf(goal.steps, step.id)
  return (
    <li className="py-1.5">
      <div className="flex items-center">
        <StatusMark
          status={status}
          label={`Change status for ${step.title}`}
          onCycle={() => updateStep(goal.id, step.id, { status: nextStatus(status) })}
        />
        <p className={status === 'done' ? 'text-[16px] leading-snug text-[#8f8f8f] line-through decoration-white/30' : 'text-[16px] leading-snug text-white'}>
          {step.title}
        </p>
      </div>
      {showDeps ? <DependencyNotes step={step} steps={goal.steps} /> : null}
      {children.length > 0 ? (
        <ol className="pl-[1.15rem]">
          {children.map((child) => (
            <OutlineNode key={child.id} goal={goal} step={child} showDeps={showDeps} />
          ))}
        </ol>
      ) : null}
    </li>
  )
}

export function StepList({
  goal,
  addRef,
  showDeps = false,
  embedded = false,
}: {
  goal: Goal
  addRef?: Ref<HTMLInputElement>
  showDeps?: boolean
  embedded?: boolean
}) {
  const { addStep, moveStep } = useGoals()
  const [draft, setDraft] = useState('')
  const [parentFor, setParentFor] = useState<string | null>(null)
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
    const fromStep = goal.steps.find((step) => step.id === active.id)
    const toStep = goal.steps.find((step) => step.id === over.id)
    if (!fromStep || !toStep || (fromStep.parentId ?? null) !== (toStep.parentId ?? null)) return
    commitMove(
      goal.steps.findIndex((step) => step.id === fromStep.id),
      goal.steps.findIndex((step) => step.id === toStep.id),
      false,
    )
  }

  function add(event: FormEvent) {
    event.preventDefault()
    const title = draft.trim()
    if (!title) return
    try {
      addStep(goal.id, title, parentFor)
      setDraft('')
      setParentFor(null)
      setError(null)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not add that step.')
    }
  }

  const ordered = treeOrder(goal.steps)
  const parentTitle = parentFor ? goal.steps.find((step) => step.id === parentFor)?.title : null

  return (
    <section className={embedded ? 'mt-4' : 'mt-16'}>
      {embedded ? null : <h2 className="text-[13px] text-[#9a9a9a]">Steps</h2>}
      {goal.steps.length > 1 ? (
        <p className="mt-2 text-[13px] leading-relaxed text-[#9a9a9a]">
          Drag a handle to reorder. Alt and the arrow keys work too.
        </p>
      ) : null}
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={ordered.map((step) => step.id)} strategy={verticalListSortingStrategy}>
          <ol className="mt-4" aria-label="Steps">
            {ordered.map((step) => (
              <StepRow
                key={step.id}
                goal={goal}
                step={step}
                index={goal.steps.findIndex((item) => item.id === step.id)}
                current={step.id === currentId}
                showDeps={showDeps}
                onMove={commitMove}
                onAddChild={() => setParentFor(step.id)}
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
          placeholder={parentTitle ? `Sub-step of ${parentTitle}` : 'Add a step'}
          autoComplete="off"
          enterKeyHint="done"
          onChange={(event) => setDraft(event.target.value)}
          data-testid="add-step"
          className="h-11 min-w-0 flex-1 border-0 border-b border-white/20 bg-transparent text-base text-white outline-none placeholder:text-[#8f8f8f] focus:border-white"
        />
        <TextButton type="submit" disabled={!draft.trim()} className="disabled:opacity-30">
          Add
        </TextButton>
        {parentFor ? (
          <TextButton type="button" onClick={() => setParentFor(null)}>
            Top level
          </TextButton>
        ) : null}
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
  showDeps,
  onMove,
  onAddChild,
}: {
  goal: Goal
  step: Step
  index: number
  current: boolean
  showDeps: boolean
  onMove: (from: number, to: number, focusGrip: boolean) => void
  onAddChild: () => void
}) {
  const { updateStep, deleteStep, linkSteps, unlinkSteps, nestStep, now, setNow } = useGoals()
  const shown = effectiveStatus(step, goal.steps)
  const waiting = unfinishedDependencies(step, goal.steps)
  const others = goal.steps.filter((item) => item.id !== step.id)
  const siblings = goal.steps.filter((item) => (item.parentId ?? null) === (step.parentId ?? null))
  const siblingIndex = siblings.findIndex((item) => item.id === step.id)
  const depth = stepDepth(goal.steps, step)
  const pinned = now.primary === step.id || now.secondary.includes(step.id)
  const full = !pinned && now.primary !== null && now.secondary.length >= NOW_SECONDARY_LIMIT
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
      className={cn(
        'group grid grid-cols-[2.75rem_2.75rem_minmax(0,1fr)_2.75rem] items-start',
        isDragging && 'opacity-50',
      )}
      style={{ ...style, paddingLeft: `${depth * 1.15}rem` }}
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
            const neighbor = siblings[siblingIndex + (event.key === 'ArrowUp' ? -1 : 1)]
            if (!neighbor) return
            onMove(index, goal.steps.findIndex((item) => item.id === neighbor.id), true)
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
        onToggle={() => updateStep(goal.id, step.id, { status: nextStatus(shown) })}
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
        {showDeps ? <DependencyNotes step={step} steps={goal.steps} /> : null}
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
            disabled={siblingIndex <= 0}
            onSelect={() => {
              const neighbor = siblings[siblingIndex - 1]
              if (!neighbor) return
              onMove(index, goal.steps.findIndex((item) => item.id === neighbor.id), false)
            }}
          >
            Move up
          </DropdownMenuItem>
          <DropdownMenuItem
            className="min-h-11 rounded-none px-3 text-[15px]"
            disabled={siblingIndex === siblings.length - 1}
            onSelect={() => {
              const neighbor = siblings[siblingIndex + 1]
              if (!neighbor) return
              onMove(index, goal.steps.findIndex((item) => item.id === neighbor.id), false)
            }}
          >
            Move down
          </DropdownMenuItem>
          <DropdownMenuItem className="min-h-11 rounded-none px-3 text-[15px]" onSelect={onAddChild}>
            Add sub-step
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger className="min-h-11 rounded-none px-3 text-[15px] focus:bg-white/10 focus:text-white data-[state=open]:bg-white/10">
              Inside
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="max-h-72 min-w-44 rounded-none bg-black p-1 shadow-none ring-white/20">
              <DropdownMenuItem
                className="min-h-11 rounded-none px-3 text-[15px]"
                disabled={!step.parentId}
                onSelect={() => nestStep(goal.id, step.id, null)}
              >
                Top level
              </DropdownMenuItem>
              {others.map((other) => (
                <DropdownMenuItem
                  key={other.id}
                  className="min-h-11 rounded-none px-3 text-[15px]"
                  disabled={other.id === step.parentId || parentWouldCycle(goal.steps, step.id, other.id)}
                  onSelect={() => nestStep(goal.id, step.id, other.id)}
                >
                  {other.title}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          {step.dependsOn.length > 0 ? (
            <DropdownMenuCheckboxItem
              checked={step.blocksChildren}
              className="min-h-11 rounded-none pr-3 pl-8 text-[15px] focus:bg-white/10 focus:text-white"
              onSelect={(event) => event.preventDefault()}
              onCheckedChange={(next) => updateStep(goal.id, step.id, { blocksChildren: next === true })}
            >
              Block sub-steps
            </DropdownMenuCheckboxItem>
          ) : null}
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
          <DropdownMenuItem
            className="min-h-11 rounded-none px-3 text-[15px]"
            disabled={step.status === 'done' || (!pinned && now.primary !== null && now.secondary.length >= NOW_SECONDARY_LIMIT)}
            onSelect={() => {
              if (pinned) {
                setNow(removeFromNow(now, step.id))
                return
              }
              const slot = now.primary ? 'secondary' : 'primary'
              setNow(addToNow(now, step.id, slot))
            }}
          >
            {pinned ? 'Unpin from Now' : full ? 'Now is full' : 'Pin to Now'}
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger
              disabled={others.length === 0}
              className="min-h-11 rounded-none px-3 text-[15px] focus:bg-white/10 focus:text-white data-[state=open]:bg-white/10"
            >
              Blocks
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="max-h-72 min-w-48 rounded-none bg-black p-1 shadow-none ring-white/20">
              {others.map((other) => {
                const linked = other.dependsOn.includes(step.id)
                const allowed = linked || canLink(goal.steps, other.id, step.id)
                return (
                  <DropdownMenuCheckboxItem
                    key={other.id}
                    checked={linked}
                    disabled={!allowed}
                    className="min-h-11 rounded-none pr-3 pl-8 text-[15px] focus:bg-white/10 focus:text-white"
                    onSelect={(event) => event.preventDefault()}
                    onCheckedChange={(next) => {
                      if (!next) unlinkSteps(goal.id, other.id, step.id)
                      else if (canLink(goal.steps, other.id, step.id)) linkSteps(goal.id, other.id, step.id)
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
