import { useEffect } from 'react'
import { hrefFor } from '../routes.ts'
import { useGoals } from '../goals.tsx'
import { Link } from '../router.tsx'
import { StepSketch } from '../components/GoalGraph.tsx'
import { SourceTag } from '../components/bits.tsx'

export function MapView() {
  const { goals } = useGoals()
  const active = goals.filter((goal) => !goal.archived)

  useEffect(() => {
    document.title = 'Map · Path'
  }, [])

  return (
    <div>
      <Link href={hrefFor({ name: 'home' })} className="text-[14px] text-[#9a9a9a] hover:text-white">
        All goals
      </Link>
      <h1 className="mt-8 text-[1.75rem] font-medium tracking-[-0.03em]">Map</h1>
      <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-[#9a9a9a]">
        Every current goal, drawn as the steps that lead to it.
      </p>
      {active.length === 0 ? (
        <p className="mt-12 text-[15px] text-[#9a9a9a]">No current goals.</p>
      ) : (
        <ul className="mt-14 grid gap-16">
          {active.map((goal) => (
            <li key={goal.id}>
              <Link
                href={hrefFor({ name: 'goal', id: goal.id, graph: true })}
                className="text-[1.25rem] tracking-[-0.03em] hover:text-white"
              >
                {goal.title}
                <span className="ml-3 align-middle">
                  <SourceTag source={goal.source} />
                </span>
              </Link>
              <div className="mt-4">
                <StepSketch steps={goal.steps} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
