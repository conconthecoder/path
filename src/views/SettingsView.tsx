import { useEffect, useId, useState, type FormEvent } from 'react'
import { Field, QuietInput, SolidButton, TextButton } from '../components/bits.tsx'
import { DESKTOP_SHORTCUT, MAC_APP_RELEASE_URL, useDesktopHint } from '../desktop-app.ts'
import { useGoals } from '../goals.tsx'
import { Link } from '../router.tsx'
import { hrefFor } from '../routes.ts'

export function SettingsView() {
  const { syncSettings, saveSyncSettings, syncStatus, syncMessage } = useGoals()
  const [token, setToken] = useState(syncSettings.token)
  const [apiUrl, setApiUrl] = useState(syncSettings.apiUrl)
  const [saved, setSaved] = useState(false)
  const tokenId = useId()
  const urlId = useId()
  const desktopHint = useDesktopHint()

  useEffect(() => {
    document.title = 'Sync · Path'
  }, [])

  function submit(event: FormEvent) {
    event.preventDefault()
    saveSyncSettings({ token, apiUrl })
    setSaved(true)
  }

  return (
    <div>
      <Link href={hrefFor({ name: 'home' })} className="text-[14px] text-[#9a9a9a] hover:text-white">
        All goals
      </Link>
      <h1 className="mt-8 text-[1.75rem] font-medium tracking-[-0.03em]">Sync</h1>
      <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-[#9a9a9a]">
        Paste the Path token once. It stays in this browser. Without it, goals stay on this device only.
      </p>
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
      <p className="mt-10 text-[14px] text-[#9a9a9a]" role="status">
        {saved ? 'Saved. ' : ''}
        {statusLine(syncStatus, syncSettings.token !== '')}
        {syncMessage ? ` ${syncMessage}` : ''}
      </p>
      {desktopHint === 'mac-download' ? (
        <p className="mt-16 max-w-sm text-[13px] leading-relaxed text-[#6f6f6f]">
          A Mac menu-bar app is available, with {DESKTOP_SHORTCUT} to show or hide.{' '}
          <a href={MAC_APP_RELEASE_URL} target="_blank" rel="noreferrer" className="text-[#9a9a9a] hover:text-white">
            Latest release
          </a>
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
  return 'Sync didn’t finish.'
}
