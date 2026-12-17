import { useEffect, useId, useState, type FormEvent } from 'react'
import { Field, QuietInput, SolidButton, TextButton } from '../components/bits.tsx'
import { useBackup } from '../components/Shell.tsx'
import { DESKTOP_SHORTCUT, MAC_APP_RELEASE_URL, useDesktopHint } from '../desktop-app.ts'
import { useGoals, type FileLink } from '../goals.tsx'
import { SYNC_ATTENTION } from '../sync-once.ts'
import { localFileSupported } from '../local-file.ts'
import type { SettingsSection } from '../routes.ts'
import { setupLink } from '../setup-link.ts'
import { ActivitySection } from './ActivityView.tsx'
import { ArchiveSection } from './ArchiveView.tsx'

export function SettingsView({ section }: { section: SettingsSection | null }) {
  const {
    syncSettings,
    syncFromMac,
    saveSyncSettings,
    syncStatus,
    syncMessage,
    fileLink,
    fileNotice,
    linkNewFile,
    linkExistingFile,
    reconnectFile,
    forgetFile,
  } = useGoals()
  const [token, setToken] = useState(syncSettings.token)
  const [apiUrl, setApiUrl] = useState(syncSettings.apiUrl)
  const [saved, setSaved] = useState(false)
  const [copied, setCopied] = useState(false)
  const tokenId = useId()
  const urlId = useId()
  const linkId = useId()
  const desktopHint = useDesktopHint()
  const fileAccess = localFileSupported()
  const setup = syncSettings.token ? setupLink(window.location.origin, syncSettings.token) : ''
  const { exportNow, openImport } = useBackup()

  useEffect(() => {
    const label =
      section === 'archive'
        ? 'Archive'
        : section === 'activity'
          ? 'Activity'
          : section === 'export'
            ? 'Export'
            : section === 'import'
              ? 'Import'
              : 'Settings'
    document.title = `${label} · Path`
  }, [section])

  useEffect(() => {
    if (!section) return
    document.getElementById(`settings-${section}`)?.scrollIntoView({ block: 'start' })
  }, [section])

  function submit(event: FormEvent) {
    event.preventDefault()
    saveSyncSettings({ token, apiUrl })
    setSaved(true)
  }

  return (
    <div data-testid="settings-view">
      <h1 className="text-[1.75rem] font-medium tracking-[-0.03em]">Settings</h1>
      {syncFromMac ? (
        <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-[#9a9a9a]">
          Sync is on from ~/.config/path/token on this Mac. Remove that file to paste a token instead.
        </p>
      ) : (
        <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-[#9a9a9a]">
          Paste the Path token once. It stays in this browser. Without it, goals stay on this device only.
        </p>
      )}
      {syncFromMac ? null : (
      <form onSubmit={submit} className="mt-12 grid gap-8">
        <Field label="Token" htmlFor={tokenId}>
          <QuietInput
            id={tokenId}
            type="password"
            value={token}
            onChange={(event) => {
              setToken(event.target.value)
              setSaved(false)
            }}
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
        <Field label="API URL" hint="optional" htmlFor={urlId}>
          <QuietInput
            id={urlId}
            value={apiUrl}
            onChange={(event) => {
              setApiUrl(event.target.value)
              setSaved(false)
            }}
            placeholder="https://path-sage.vercel.app"
            autoComplete="off"
            spellCheck={false}
            inputMode="url"
          />
        </Field>
        <p className="text-[13px] leading-relaxed text-[#6f6f6f]">Leave the URL blank to use this site.</p>
        <div className="flex items-center gap-8">
          <SolidButton type="submit">Save</SolidButton>
          {syncSettings.token ? (
            <TextButton
              type="button"
              onClick={() => {
                setToken('')
                setApiUrl(syncSettings.apiUrl)
                setSaved(false)
                saveSyncSettings({ token: '', apiUrl: syncSettings.apiUrl })
              }}
            >
              Stop syncing
            </TextButton>
          ) : null}
        </div>
      </form>
      )}
      <p className="mt-10 text-[14px] text-[#9a9a9a]" role="status">
        {saved ? 'Saved. ' : ''}
        {statusLine(syncStatus, syncSettings.token !== '')}
        {syncMessage ? ` ${syncMessage}` : ''}
      </p>
      {setup ? (
        <div className="mt-16 grid gap-3">
          <h2 className="text-[13px] text-[#9a9a9a]">Setup link</h2>
          <p className="max-w-sm text-[13px] leading-relaxed text-[#6f6f6f]">
            This link contains the token. Anyone who opens it can read and change Path.
          </p>
          <QuietInput id={linkId} readOnly value={setup} aria-label="Setup link" onFocus={(event) => event.target.select()} />
          <TextButton
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(setup).then(
                () => setCopied(true),
                () => setCopied(false),
              )
            }}
          >
            {copied ? 'Copied' : 'Copy link'}
          </TextButton>
        </div>
      ) : null}
      <LocalFile
        supported={fileAccess}
        link={fileLink}
        notice={fileNotice}
        onCreate={() => void linkNewFile()}
        onOpen={() => void linkExistingFile()}
        onReconnect={() => void reconnectFile()}
        onForget={() => void forgetFile()}
      />
      {desktopHint === 'mac-download' ? (
        <p className="mt-16 max-w-sm text-[13px] leading-relaxed text-[#6f6f6f]">
          A Mac menu-bar app is available, with {DESKTOP_SHORTCUT} to show or hide.{' '}
          <a href={MAC_APP_RELEASE_URL} target="_blank" rel="noreferrer" className="text-[#9a9a9a] hover:text-white">
            Latest release
          </a>
        </p>
      ) : null}
      <ArchiveSection />
      <ActivitySection />
      <section id="settings-export" className="mt-20 scroll-mt-8">
        <h2 className="text-[1.35rem] font-medium tracking-[-0.03em]">Export</h2>
        <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-[#9a9a9a]">
          Download a backup of the goals on this device.
        </p>
        <TextButton type="button" onClick={exportNow}>
          Export
        </TextButton>
      </section>
      <section id="settings-import" className="mt-20 scroll-mt-8">
        <h2 className="text-[1.35rem] font-medium tracking-[-0.03em]">Import</h2>
        <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-[#9a9a9a]">
          Replace the goals on this device with a backup file.
        </p>
        <TextButton type="button" onClick={openImport}>
          Import
        </TextButton>
      </section>
    </div>
  )
}

function LocalFile({
  supported,
  link,
  notice,
  onCreate,
  onOpen,
  onReconnect,
  onForget,
}: {
  supported: boolean
  link: FileLink | null
  notice: string | null
  onCreate: () => void
  onOpen: () => void
  onReconnect: () => void
  onForget: () => void
}) {
  if (!supported) {
    return (
      <p className="mt-16 max-w-sm text-[13px] leading-relaxed text-[#6f6f6f]">
        A local file can be linked in Chrome or Edge.
      </p>
    )
  }
  return (
    <div className="mt-16">
      <h2 className="text-[13px] text-[#9a9a9a]">Local file</h2>
      {link?.permission === 'granted' ? (
          <>
            <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-[#9a9a9a]">
              {link.name} is updated when Path changes. A newer revision, or the same revision with a later time, is
              picked up when you come back.
            </p>
            <TextButton type="button" onClick={onForget}>
              Disconnect
            </TextButton>
          </>
        ) : link ? (
          <>
            <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-[#9a9a9a]">
              Path needs permission to use {link.name} again.
            </p>
            <TextButton type="button" onClick={onReconnect}>
              Reconnect file
            </TextButton>
          </>
        ) : (
          <>
            <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-[#9a9a9a]">
              Link a path.json file on this computer. Path writes it when goals change.
            </p>
            <div className="flex items-center gap-8">
              <TextButton type="button" onClick={onCreate}>
                Link local file
              </TextButton>
              <TextButton type="button" onClick={onOpen}>
                Choose existing
              </TextButton>
            </div>
          </>
        )}
      {notice ? (
        <p role="status" className="mt-4 text-[13px] leading-relaxed text-[#9a9a9a]">
          {notice}
        </p>
      ) : null}
    </div>
  )
}

function statusLine(status: 'local' | 'syncing' | 'synced' | 'offline' | 'error', enabled: boolean): string {
  if (!enabled || status === 'local') return 'This browser only.'
  if (status === 'syncing') return 'Syncing.'
  if (status === 'synced') return 'Sync is on.'
  if (status === 'offline') return 'Sync resumes when you’re online.'
  return SYNC_ATTENTION
}
