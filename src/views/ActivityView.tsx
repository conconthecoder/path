import { useEffect } from 'react'
import { SourceTag } from '../components/bits.tsx'
import { useGoals } from '../goals.tsx'
import { Link } from '../router.tsx'
import { hrefFor } from '../routes.ts'

export function ActivityView() {
  const { activity } = useGoals()
  const rows = [...activity].reverse().slice(0, 80)

  useEffect(() => {
    document.title = 'Activity · Path'
  }, [])

  return (
    <div>
      <Link href={hrefFor({ name: 'home' })} className="text-[14px] text-[#9a9a9a] hover:text-white">
        All goals
      </Link>
      <h1 className="mt-8 text-[1.75rem] font-medium tracking-[-0.03em]">Activity</h1>
      <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-[#9a9a9a]">Who changed Path, and when.</p>
      {rows.length === 0 ? (
        <p className="mt-12 text-[15px] text-[#9a9a9a]">Nothing has been recorded yet.</p>
      ) : (
        <ul className="mt-12 grid gap-8">
          {rows.map((entry) => (
            <li key={entry.id}>
              <p className="text-[13px] text-[#6f6f6f]">
                <SourceTag source={entry.actor} />
                <span className="ml-3 tabular-nums">{formatWhen(entry.at)}</span>
              </p>
              <p className="mt-1 text-[16px] leading-snug">{entry.summary}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function formatWhen(iso: string, now = Date.now()): string {
  const time = Date.parse(iso)
  if (!Number.isFinite(time)) return ''
  const minutes = Math.round((now - time) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.round(minutes / 60)
  if (hours < 36) return `${hours}h ago`
  const days = Math.round(hours / 24)
  if (days < 14) return `${days}d ago`
  return new Date(time).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}
