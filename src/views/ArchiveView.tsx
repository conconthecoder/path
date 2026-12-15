import { useGoals } from '../goals.tsx'
import { GoalCard } from '../components/GoalCard.tsx'

export function ArchiveSection() {
  const { goals } = useGoals()
  const archived = goals.filter((goal) => goal.archived)

  return (
    <section id="settings-archive" className="mt-20 scroll-mt-8" aria-labelledby="archive-heading">
      <h2 id="archive-heading" className="text-[1.35rem] font-medium tracking-[-0.03em]">
        Archive
      </h2>
      <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-[#9a9a9a]">Goals you set aside.</p>
      {archived.length === 0 ? (
        <p className="mt-8 text-[15px] text-[#9a9a9a]">Nothing is archived.</p>
      ) : (
        <ul className="mt-10 grid gap-16">
          {archived.map((goal) => (
            <li key={goal.id}>
              <GoalCard goal={goal} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
