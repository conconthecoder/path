import { useEffect } from 'react'
import { useGoals } from '../goals.tsx'
import { GoalCard } from '../components/GoalCard.tsx'
import { GoalComposer } from '../components/GoalComposer.tsx'
import { Link } from '../router.tsx'
import { hrefFor } from '../routes.ts'

export function HomeView() {
  const { goals } = useGoals()
  const active = goals.filter((goal) => !goal.archived)
  const archived = goals.length - active.length

  useEffect(() => {
    document.title = 'Path'
  }, [])

  return (
    <div>
      <h1 className="sr-only">Goals</h1>
      {active.length === 0 ? (
        <div className="max-w-sm">
          <p className="text-[1.75rem] font-medium tracking-[-0.03em]">
            {archived > 0 ? 'Nothing current' : 'No goals yet'}
          </p>
          <p className="mt-4 text-[15px] leading-relaxed text-[#9a9a9a]">
            {archived > 0
              ? 'Archived goals are set aside. A new one starts here.'
              : 'Name a place you want to get to. The steps are how you get there.'}
          </p>
        </div>
      ) : (
        <ul className="grid gap-16">
          {active.map((goal) => (
            <li key={goal.id}>
              <GoalCard goal={goal} />
            </li>
          ))}
        </ul>
      )}
      <GoalComposer />
      <p className="mt-20 flex flex-wrap gap-x-6 gap-y-2 text-[14px]">
        <Link href={hrefFor({ name: 'now' })} className="text-[#9a9a9a] hover:text-white">
          Now
        </Link>
        <Link href={hrefFor({ name: 'map' })} className="text-[#9a9a9a] hover:text-white">
          Map
        </Link>
        {archived > 0 ? (
          <Link href={hrefFor({ name: 'archive' })} className="text-[#9a9a9a] hover:text-white">
            Archived · {archived}
          </Link>
        ) : null}
      </p>
      <p className="mt-16 text-[13px] text-[#9a9a9a]">Stored in this browser.</p>
    </div>
  )
}
