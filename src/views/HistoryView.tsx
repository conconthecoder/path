import { useEffect, useState } from 'react'
import { ConfirmDialog } from '../components/ConfirmDialog.tsx'
import { TextButton } from '../components/bits.tsx'
import { useGoals } from '../goals.tsx'
import { parseHubState } from '../hub.ts'
import { Link } from '../router.tsx'
import { hrefFor } from '../routes.ts'
import { authedJson } from '../sync-client.ts'

type Row = { day: string; revision: number; updatedAt: string; takenAt: string }

export function HistoryView() {
  const { syncSettings, revision, adoptHub } = useGoals()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    document.title = 'History · Path'
  }, [])

  useEffect(() => {
    if (!syncSettings.token) return
    let cancel = false
    void authedJson(syncSettings, '/api/snapshots')
      .then(({ status, body }) => {
        if (cancel) return
        if (status !== 200 || !body || typeof body !== 'object' || !Array.isArray((body as { snapshots?: unknown }).snapshots)) {
          setError('Couldn’t read history.')
          setRows([])
          return
        }
        setRows((body as { snapshots: Row[] }).snapshots)
        setError(null)
      })
      .catch(() => {
        if (!cancel) {
          setError('Couldn’t reach Path.')
          setRows([])
        }
      })
    return () => {
      cancel = true
    }
  }, [syncSettings])

  async function restore(day: string) {
    setNotice(null)
    try {
      const result = await authedJson(syncSettings, '/api/snapshots/restore', {
        method: 'POST',
        match: revision,
        body: { day, source: 'app' },
      })
      if (result.status === 409) {
        setError('The hub changed. Open Path again, then restore.')
        return
      }
      if (result.status !== 200) {
        setError(messageOf(result.body))
        return
      }
      adoptHub(parseHubState(result.body))
      setNotice(`Restored ${day}.`)
      setError(null)
    } catch {
      setError('Couldn’t reach Path.')
    } finally {
      setPending(null)
    }
  }

  return (
    <div data-testid="history-view">
      <Link href={hrefFor({ name: 'activity' })} className="text-[14px] text-[#9a9a9a] hover:text-white">
        Activity
      </Link>
      <h1 className="mt-8 text-[1.75rem] font-medium tracking-[-0.03em]">History</h1>
      <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-[#9a9a9a]">
        A snapshot from the first save of each day, kept for 30 days.
      </p>
      {!syncSettings.token ? (
        <p className="mt-12 text-[15px] text-[#9a9a9a]">History is kept on the hub. Paste the Path token in Sync.</p>
      ) : rows === null ? (
        <p className="mt-12 text-[15px] text-[#6f6f6f]">Loading</p>
      ) : rows.length === 0 ? (
        <p className="mt-12 text-[15px] text-[#9a9a9a]">No snapshots yet. The first save each day keeps one.</p>
      ) : (
        <ul className="mt-12 grid gap-8">
          {rows.map((row) => (
            <li key={row.day} className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-[16px] tabular-nums">{formatDay(row.day)}</p>
                <p className="mt-1 text-[13px] text-[#6f6f6f]">Revision {row.revision}</p>
              </div>
              <TextButton type="button" onClick={() => setPending(row.day)}>
                Restore this day
              </TextButton>
            </li>
          ))}
        </ul>
      )}
      {error ? (
        <p role="alert" className="mt-8 text-[14px] text-white">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="mt-8 text-[14px] text-[#9a9a9a]">
          {notice}
        </p>
      ) : null}
      <ConfirmDialog
        open={pending !== null}
        title="Restore this day"
        description={
          pending
            ? `Replace the hub with the snapshot from ${formatDay(pending)}. Goals, to-dos, and payouts come back as they were. The activity log stays, with a line for this restore.`
            : ''
        }
        confirmLabel="Restore"
        onOpenChange={(open) => {
          if (!open) setPending(null)
        }}
        onConfirm={() => {
          if (pending) void restore(pending)
        }}
      />
    </div>
  )
}

function formatDay(day: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  if (!match) return day
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function messageOf(body: unknown): string {
  if (body && typeof body === 'object' && 'error' in body && typeof (body as { error: unknown }).error === 'string') {
    return (body as { error: string }).error
  }
  return 'Couldn’t restore that day.'
}
