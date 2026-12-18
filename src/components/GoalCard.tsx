import { useState } from 'react'
import { effectiveStatus, formatTarget, nextStep, progressOf, type Goal } from '../model.ts'
import { hrefFor } from '../routes.ts'
import { useGoals } from '../goals.tsx'
import { Link } from '../router.tsx'
import { MoreIcon, Progress, SourceTag } from './bits.tsx'
import { StepSlice } from './StepSlice.tsx'
import { ConfirmDialog } from './ConfirmDialog.tsx'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export function GoalCard({ goal }: { goal: Goal }) {
  const { updateGoal, deleteGoal } = useGoals()
  const [confirming, setConfirming] = useState(false)
  const progress = progressOf(goal)
  const upcoming = nextStep(goal)
  const upcomingStatus = upcoming ? effectiveStatus(upcoming, goal.steps) : null
  const waiting = !upcoming && progress.total > 0 && progress.done < progress.total
  const target = goal.targetDate ? formatTarget(goal.targetDate) : null

  return (
    <article className="group relative">
      <Link href={hrefFor({ name: 'goal', id: goal.id })} className="block pr-12" data-testid="goal-card">
        <h2 className="text-[1.375rem] font-medium tracking-[-0.03em] text-balance break-words sm:text-[1.5rem]">
          {goal.title}
        </h2>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
          <SourceTag source={goal.source} />
          {goal.category ? <span className="text-[12px] text-[#9a9a9a]">{goal.category}</span> : null}
          {goal.priority !== 'none' ? (
            <span className={goal.priority === 'high' ? 'text-[12px] text-white' : 'text-[12px] text-[#9a9a9a]'}>
              {goal.priority === 'high' ? 'High' : goal.priority === 'medium' ? 'Medium' : 'Low'}
            </span>
          ) : null}
          {goal.nature ? (
            <span className="text-[12px] text-[#9a9a9a]">{goal.nature === 'practical' ? 'Practical' : 'Abstract'}</span>
          ) : null}
        </p>
        {goal.why ? <p className="mt-2 text-[15px] leading-relaxed text-pretty text-[#9a9a9a]">{goal.why}</p> : null}
        <div className="mt-5">
          <Progress done={progress.done} total={progress.total} />
        </div>
        <p className="mt-4 text-[15px] leading-snug" data-testid="next-step">
          {progress.total === 0 ? (
            <span className="text-[#9a9a9a]">No steps yet</span>
          ) : upcoming ? (
            <span className="flex gap-4">
              <span className="shrink-0 text-[#9a9a9a]">{upcomingStatus === 'in-progress' ? 'Now' : 'Next'}</span>
              <span className="text-white">{upcoming.title}</span>
            </span>
          ) : waiting ? (
            <span className="text-[#9a9a9a]">Waiting on a step</span>
          ) : (
            <span className="text-[#9a9a9a]">All steps done</span>
          )}
        </p>
        {target ? (
          <p className="mt-2 text-[13px] text-[#9a9a9a] tabular-nums">
            {target.date} · {target.relative}
          </p>
        ) : null}
      </Link>
      {goal.steps.length > 0 ? (
        <div className="mt-4 max-w-sm" data-testid="goal-tree">
          <StepSlice steps={goal.steps} />
        </div>
      ) : null}
      <div className="absolute top-0 right-0 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              className="size-11 rounded-none text-[#c4c4c4] hover:bg-transparent hover:text-white focus-visible:ring-0 aria-expanded:bg-transparent"
              aria-label={`Actions for ${goal.title}`}
            >
              <MoreIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-36 rounded-none bg-black p-1 shadow-none ring-white/20">
            <DropdownMenuItem
              className="min-h-11 rounded-none px-3 text-[15px]"
              onSelect={() => updateGoal(goal.id, { archived: !goal.archived })}
            >
              {goal.archived ? 'Restore' : 'Archive'}
            </DropdownMenuItem>
            <DropdownMenuItem
              className="min-h-11 rounded-none px-3 text-[15px]"
              onSelect={() => setConfirming(true)}
            >
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <ConfirmDialog
        open={confirming}
        title="Delete this goal"
        description={`“${goal.title}” and its steps will be removed from this browser.`}
        confirmLabel="Delete"
        onOpenChange={setConfirming}
        onConfirm={() => deleteGoal(goal.id)}
      />
    </article>
  )
}
