import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { markExported } from '../backup-reminder.ts'
import { readBackup, type Goal, type NowBoard } from '../model.ts'
import { downloadBackup } from '../storage.ts'
import { useGoals } from '../goals.tsx'
import { hrefFor } from '../routes.ts'
import { useRoute } from '../router.tsx'
import { ConfirmDialog } from './ConfirmDialog.tsx'
import { ExportReminder, InstallHint } from './DeviceHints.tsx'
import { ModeMenu } from './ModeMenu.tsx'

type BackupActions = {
  exportNow: () => void
  openImport: () => void
}

const BackupContext = createContext<BackupActions | null>(null)

export function useBackup(): BackupActions {
  const value = useContext(BackupContext)
  if (!value) throw new Error('useBackup must be used within Shell')
  return value
}

export function Shell({ children }: { children: ReactNode }) {
  const { goals, now, replaceGoals, saveMessage, fileLink, fileNotice, reconnectFile } = useGoals()
  const { navigate } = useRoute()
  const fileRef = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<{ goals: Goal[]; now: NowBoard } | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [exportRevision, setExportRevision] = useState(0)

  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => setNotice(null), 4200)
    return () => window.clearTimeout(timeout)
  }, [notice])

  function exportNow() {
    downloadBackup(goals, now)
    try {
      markExported(localStorage, Date.now())
    } catch {
      // The file already started downloading.
    }
    setExportRevision((value) => value + 1)
  }

  function finishImport(incoming: Goal[], board: NowBoard) {
    replaceGoals(incoming, board)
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
          if (goals.length === 0) finishImport(incoming.goals, incoming.now)
          else setPending(incoming)
        } catch (error) {
          setImportError(error instanceof Error ? error.message : 'That file could not be read.')
        }
      })
      .catch(() => setImportError('That file could not be read.'))
  }

  return (
    <BackupContext.Provider value={{ exportNow, openImport: () => fileRef.current?.click() }}>
      <a className="skip" href="#content">
        Skip to content
      </a>
      <div className="shell">
        <header className="mb-12">
          <ModeMenu />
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
            ? `This will replace ${goalCount(goals.length)} on this device with ${goalCount(pending.goals.length)} from the file. Export a backup first if you want to keep what’s here.`
            : ''
        }
        confirmLabel="Replace"
        onOpenChange={(open) => {
          if (!open) setPending(null)
        }}
        onConfirm={() => {
          if (pending) finishImport(pending.goals, pending.now)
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
    </BackupContext.Provider>
  )
}

function goalCount(count: number): string {
  return `${count} ${count === 1 ? 'goal' : 'goals'}`
}
