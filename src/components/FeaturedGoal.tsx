import { featuredStepPreview, summarizeWhy } from '../featured.ts'
import { progressOf, type Goal } from '../model.ts'
import { hrefFor } from '../routes.ts'
import { Link } from '../router.tsx'
import { Progress, statusMarkClass } from './bits.tsx'
import { cn } from '@/lib/utils'

export function FeaturedGoal({ goal, reason }: { goal: Goal; reason: string }) {
  const summary = summarizeWhy(goal.why)
  const progress = progressOf(goal)
  const preview = featuredStepPreview(goal)

  return (
    <Link
      href={hrefFor({ name: 'goal', id: goal.id })}
      data-testid="featured-goal"
      className="mt-5 block border border-white/15 px-5 py-6 sm:px-6 sm:py-7"
    >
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
      {preview.steps.length > 0 ? (
        <ul className="mt-6 grid gap-3">
          {preview.steps.map((step) => (
            <li key={step.id} data-testid="featured-step" className="flex items-center gap-3 text-[15px] leading-snug">
              <span aria-hidden="true" className={cn('size-[10px] shrink-0 rounded-full border', statusMarkClass(step.status))} />
              <span className="min-w-0 break-words text-white">{step.title}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {preview.more > 0 ? <p className="mt-4 text-[13px] text-[#6f6f6f]">+{preview.more} more</p> : null}
    </Link>
  )
}
