import { SourceTag } from '../components/bits.tsx'
import { useGoals } from '../goals.tsx'
import { sourceTag } from '../sources.ts'

export function ActivitySection() {
  const { activity } = useGoals()
  const rows = [...activity].reverse().slice(0, 80)

  return (
    <section id="settings-activity" className="mt-20 scroll-mt-8" aria-labelledby="activity-heading">
      <h2 id="activity-heading" className="text-[1.35rem] font-medium tracking-[-0.03em]">
        Activity
      </h2>
      <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-[#9a9a9a]">Who changed Path, and when.</p>
      {rows.length === 0 ? (
        <p className="mt-8 text-[15px] text-[#9a9a9a]">Nothing has been recorded yet.</p>
      ) : (
        <ul className="mt-8 grid gap-8">
          {rows.map((entry) => (
            <li key={entry.id}>
              <p className="text-[13px] text-[#6f6f6f]">
                {sourceTag(entry.actor) ? <SourceTag source={entry.actor} /> : null}
                <span className={sourceTag(entry.actor) ? 'ml-3 tabular-nums' : 'tabular-nums'}>{formatWhen(entry.at)}</span>
              </p>
              <p className="mt-1 text-[16px] leading-snug">{entry.summary}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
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
