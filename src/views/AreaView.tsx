import { useEffect } from 'react'
import { AREA_LABELS, goalsInArea, type Area } from '../model.ts'
import { useGoals } from '../goals.tsx'
import { Link } from '../router.tsx'
import { hrefFor } from '../routes.ts'

export function AreaView({ area }: { area: Area }) {
  const { goals } = useGoals()
  const label = AREA_LABELS[area]
  const filed = goalsInArea(goals, area)

  useEffect(() => {
    document.title = `${label} · Path`
  }, [label])

  return (
    <div data-testid={`area-${area}`}>
      <Link href={hrefFor({ name: 'goals' })} className="text-[14px] text-[#9a9a9a] hover:text-white">
        All goals
      </Link>
      <h1 className="mt-8 text-[1.75rem] font-medium tracking-[-0.03em]">{label}</h1>
      <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-[#9a9a9a]">Nothing filed here yet.</p>
      {filed.length === 0 ? (
        <p className="mt-12 text-[15px] text-[#6f6f6f]">Empty</p>
      ) : (
        <ul className="mt-12 grid gap-6">
          {filed.map((goal) => (
            <li key={goal.id}>
              <Link href={hrefFor({ name: 'goal', id: goal.id })} className="text-[16px] text-white hover:text-white/75">
                {goal.title}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
