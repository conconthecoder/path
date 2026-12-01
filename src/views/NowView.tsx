import { useEffect } from 'react'
import { countStatuses, effectiveStatus } from '../model.ts'
import { SourceTag } from '../components/bits.tsx'
import { hrefFor } from '../routes.ts'
import { useGoals } from '../goals.tsx'
import { Link } from '../router.tsx'

export function NowView() {
  const { goals } = useGoals()
  const active = goals.filter((goal) => !goal.archived)
  const rows = active.flatMap((goal) =>
    goal.steps
      .filter((step) => effectiveStatus(step, goal.steps) === 'in-progress')
      .map((step) => ({ goal, step })),
  )

  useEffect(() => {
    document.title = 'Now · Path'
  }, [])

  return (
    <div data-testid="now-view">
      <Link href={hrefFor({ name: 'home' })} className="text-[14px] text-[#9a9a9a] hover:text-white">
        All goals
      </Link>
      <h1 className="mt-8 text-[1.75rem] font-medium tracking-[-0.03em]">Now</h1>
      <p className="mt-3 text-[15px] text-[#9a9a9a]">Where time is going.</p>
      <section className="mt-12">
        <h2 className="text-[13px] text-[#9a9a9a]">In progress</h2>
        {rows.length === 0 ? (
          <p className="mt-4 text-[15px] text-[#9a9a9a]">Nothing is in progress.</p>
        ) : (
          <ul className="mt-5 grid gap-8">
            {rows.map(({ goal, step }) => (
              <li key={step.id}>
                <Link
                  href={hrefFor({ name: 'goal', id: goal.id })}
                  className="text-[13px] text-[#9a9a9a] hover:text-white"
                >
                  {goal.title}
                  <span className="ml-3">
                    <SourceTag source={goal.source} />
                  </span>
                </Link>
                <p className="mt-1 text-[1.35rem] leading-snug font-medium tracking-[-0.03em] text-balance">
                  {step.title}
                </p>
                {step.hours !== null && step.hours > 0 ? (
                  <p className="mt-2 text-[13px] text-[#c8b99a] tabular-nums">{step.hours} h</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="mt-16">
        <h2 className="text-[13px] text-[#9a9a9a]">By goal</h2>
        {active.length === 0 ? (
          <p className="mt-4 text-[15px] text-[#9a9a9a]">No current goals.</p>
        ) : (
          <ul className="mt-6 grid gap-8">
            {active.map((goal) => {
              const counts = countStatuses(goal)
              return (
                <li key={goal.id}>
                  <Link
                    href={hrefFor({ name: 'goal', id: goal.id })}
                    className="text-[1.125rem] tracking-[-0.02em] hover:text-white"
                  >
                    {goal.title}
                    <span className="ml-3 align-middle">
                      <SourceTag source={goal.source} />
                    </span>
                  </Link>
                  <p className="mt-2 text-[13px] leading-relaxed text-[#9a9a9a] tabular-nums">
                    Not started {counts['not-started']}
                    <span> · </span>
                    <span className="text-[#c8b99a]">In progress {counts['in-progress']}</span>
                    <span> · </span>
                    Blocked {counts.blocked}
                    <span> · </span>
                    Done {counts.done}
                  </p>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
