import { useEffect } from 'react'
import { useGoals } from '../goals.tsx'
import { GoalCard } from '../components/GoalCard.tsx'
import { Link } from '../router.tsx'
import { hrefFor } from '../routes.ts'

export function ArchiveView() {
  const { goals } = useGoals()
  const archived = goals.filter((goal) => goal.archived)

  useEffect(() => {
    document.title = 'Archive · Path'
  }, [])

  return (
    <div>
      <Link href={hrefFor({ name: 'home' })} className="text-[14px] text-[#9a9a9a] hover:text-white">
        All goals
      </Link>
      <h1 className="mt-8 text-[1.75rem] font-medium tracking-[-0.03em]">Archive</h1>
      <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-[#9a9a9a]">Goals you set aside.</p>
      {archived.length === 0 ? (
        <p className="mt-12 text-[15px] text-[#9a9a9a]">Nothing is archived.</p>
      ) : (
        <ul className="mt-14 grid gap-16">
          {archived.map((goal) => (
            <li key={goal.id}>
              <GoalCard goal={goal} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
