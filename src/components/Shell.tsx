import { useEffect, useRef, useState, type ReactNode } from 'react'
import { markExported } from '../backup-reminder.ts'
import { DESKTOP_SHORTCUT, useDesktopHint } from '../desktop-app.ts'
import { readBackup, type Goal, type NowBoard, type Payout, type Todo } from '../model.ts'
import { downloadBackup } from '../storage.ts'
import { useGoals, type SyncStatus } from '../goals.tsx'
import { SYNC_ATTENTION, formatSyncTime, type SyncProblem } from '../sync-once.ts'
import { hrefFor } from '../routes.ts'
import { Link, useRoute } from '../router.tsx'
import { PrimaryNav, SecondaryNav } from './PrimaryNav.tsx'
import { TextButton } from './bits.tsx'
import { Mark } from './Mark.tsx'
import { ConfirmDialog } from './ConfirmDialog.tsx'
import { ExportReminder, InstallHint } from './DeviceHints.tsx'

export function Shell({ children }: { children: ReactNode }) {
  const { goals, now, todos, payouts, replaceGoals, saveMessage, syncStatus, syncProblem, retrySync, fileLink, fileNotice, reconnectFile } =
    useGoals()
  const { route, navigate } = useRoute()
  const fileRef = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<{ goals: Goal[]; now: NowBoard; todos: Todo[]; payouts: Payout[] } | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [exportRevision, setExportRevision] = useState(0)
  const desktopHint = useDesktopHint()

  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => setNotice(null), 4200)
    return () => window.clearTimeout(timeout)
  }, [notice])

  function exportNow() {
    downloadBackup(goals, now, { todos, payouts })
    try {
      markExported(localStorage, Date.now())
    } catch {
      // The file already started downloading.
    }
    setExportRevision((value) => value + 1)
  }

  function finishImport(incoming: Goal[], board: NowBoard, lists: { todos: Todo[]; payouts: Payout[] }) {
    replaceGoals(incoming, board, lists)
    setPending(null)
    setNotice(`Imported ${goalCount(incoming.length)}.`)
    navigate(hrefFor({ name: 'goals' }))
  }

  function onFile(file: File) {
    file
      .text()
      .then((text) => {
        try {
          const incoming = readBackup(text)
          if (goals.length === 0) finishImport(incoming.goals, incoming.now, { todos: incoming.todos, payouts: incoming.payouts })
          else setPending(incoming)
        } catch (error) {
          setImportError(error instanceof Error ? error.message : 'That file could not be read.')
        }
      })
      .catch(() => setImportError('That file could not be read.'))
  }

  return (
    <>
      <a className="skip" href="#content">
        Skip to content
      </a>
      <div className={route.name === 'graph' ? 'shell shell-wide' : 'shell'}>
        <header className="mb-10 flex items-start justify-between gap-6">
          <div className="min-w-0">
            <Link
              href={hrefFor({ name: 'now' })}
              className="inline-flex items-center gap-2 text-[15px] font-medium tracking-[-0.02em] text-white"
            >
              <Mark className="size-[26px]" />
              Path
            </Link>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <SyncIndicator status={syncStatus} problem={syncProblem} onRetry={retrySync} />
              {desktopHint === 'shortcut' ? (
                <span className="text-[12px] leading-none text-[#6f6f6f]">{DESKTOP_SHORTCUT}</span>
              ) : null}
            </div>
          </div>
          <div className="flex items-center gap-5">
            <TextButton type="button" onClick={exportNow}>
              Export
            </TextButton>
            <TextButton type="button" onClick={() => fileRef.current?.click()}>
              Import
            </TextButton>
          </div>
        </header>
        {fileLink && fileLink.permission !== 'granted' ? (
          <p className="mb-8 text-[13px] leading-relaxed text-[#9a9a9a]">
            Path needs permission to use {fileLink.name}.{' '}
            <button type="button" className="text-white hover:text-white/75" onClick={() => void reconnectFile()}>
              Reconnect file
            </button>
          </p>
        ) : null}
        {fileNotice ? (
          <p role="status" className="mb-8 text-[13px] leading-relaxed text-[#6f6f6f]">
            {fileNotice}
          </p>
        ) : null}
        <div className="mb-12 flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
          <PrimaryNav />
          <SecondaryNav />
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          aria-label="Import a backup"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) onFile(file)
          }}
        />
        {notice ? (
          <p role="status" className="mb-8 text-[14px] text-[#9a9a9a]">
            {notice}
          </p>
        ) : null}
        {saveMessage ? (
          <p role="alert" className="mb-8 max-w-md text-[14px] leading-relaxed text-white">
            {saveMessage}
          </p>
        ) : (
          <ExportReminder goalCount={goals.length} revision={exportRevision} onExport={exportNow} />
        )}
        <InstallHint />
        <main id="content" tabIndex={-1}>
          {children}
        </main>
      </div>
      <ConfirmDialog
        open={pending !== null}
        title="Replace goals on this device"
        description={
          pending
            ? `This will replace ${goalCount(goals.length)} on this device with ${goalCount(pending.goals.length)} from the file, along with its to-dos and payouts. Export a backup first if you want to keep what’s here.`
            : ''
        }
        confirmLabel="Replace"
        onOpenChange={(open) => {
          if (!open) setPending(null)
        }}
        onConfirm={() => {
          if (pending) finishImport(pending.goals, pending.now, { todos: pending.todos, payouts: pending.payouts })
        }}
      />
      <ConfirmDialog
        open={importError !== null}
        title="Couldn’t import"
        description={importError ?? ''}
        confirmLabel="Close"
        hideCancel
        onOpenChange={(open) => {
          if (!open) setImportError(null)
        }}
        onConfirm={() => setImportError(null)}
      />
    </>
  )
}

function goalCount(count: number): string {
  return `${count} ${count === 1 ? 'goal' : 'goals'}`
}

function SyncIndicator({
  status,
  problem,
  onRetry,
}: {
  status: SyncStatus
  problem: SyncProblem | null
  onRetry: () => void
}) {
  const [open, setOpen] = useState(false)
  if (status === 'error') {
    const code = problem?.status == null ? 'network' : String(problem.status)
    return (
      <span role="status" aria-live="polite" className="inline-flex flex-col items-start gap-2">
        <button
          type="button"
          className="inline-flex items-center gap-1.5 text-left text-[12px] leading-none text-[#6f6f6f] hover:text-white"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          <span aria-hidden className="size-1.5 rounded-full bg-[#3a3a3a]" />
          {SYNC_ATTENTION}
        </button>
        {open ? (
          <span className="grid gap-2 pl-3 text-[12px] leading-relaxed text-[#9a9a9a]">
            <span>
              {code}
              {problem ? ` · ${formatSyncTime(problem.at)} · ${problem.reason}` : ''}
            </span>
            <button type="button" className="w-fit text-[12px] text-white hover:text-white/75" onClick={onRetry}>
              Try again
            </button>
          </span>
        ) : null}
      </span>
    )
  }
  const label =
    status === 'synced'
      ? 'Synced'
      : status === 'syncing'
        ? 'Syncing'
        : status === 'offline'
          ? 'Offline'
          : 'Not connected'
  const dot =
    status === 'synced'
      ? 'bg-white'
      : status === 'syncing'
        ? 'animate-pulse bg-white/80'
        : status === 'local'
          ? 'border border-[#6f6f6f]'
          : 'bg-[#3a3a3a]'
  return (
    <span role="status" aria-live="polite" className="inline-flex items-center gap-1.5 text-[12px] leading-none text-[#6f6f6f]">
      <span aria-hidden className={`size-1.5 rounded-full ${dot}`} />
      {label}
    </span>
  )
}
