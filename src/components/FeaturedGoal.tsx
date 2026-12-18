import { summarizeWhy } from '../featured.ts'
import { progressOf, type Goal } from '../model.ts'
import { hrefFor } from '../routes.ts'
import { Link } from '../router.tsx'
import { Progress } from './bits.tsx'
import { StepSlice } from './StepSlice.tsx'

export function FeaturedGoal({ goal, reason }: { goal: Goal; reason: string }) {
  const summary = summarizeWhy(goal.why)
  const progress = progressOf(goal)

  return (
    <div data-testid="featured-goal" className="mt-5 border border-white/15 px-5 py-6 sm:px-6 sm:py-7">
      <Link href={hrefFor({ name: 'goal', id: goal.id })} className="block">
        <p className="text-[13px] text-[#6f6f6f]" data-testid="featured-reason">
          {reason}
        </p>
        <h2 className="mt-1 text-[1.75rem] font-medium tracking-[-0.03em] text-balance break-words sm:text-[2rem]">
          {goal.title}
        </h2>
        {summary ? <p className="mt-2 truncate text-[15px] text-[#9a9a9a]">{summary}</p> : null}
        <div className="mt-6">
          <Progress done={progress.done} total={progress.total} />
        </div>
      </Link>
      {goal.steps.length > 0 ? (
        <div className="mt-5" data-testid="goal-tree">
          <StepSlice steps={goal.steps} />
        </div>
      ) : null}
    </div>
  )
}
