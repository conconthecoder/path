import { useEffect, useState } from 'react'
import { Mark } from './Mark.tsx'
import { useDesktopHint } from '../desktop-app.ts'
import { reminderVisible, snoozeExportReminder } from '../backup-reminder.ts'
import {
  installMode,
  isInstallDismissed,
  isIosDevice,
  isStandaloneDisplay,
  rememberInstallDismissed,
  type InstallMode,
} from '../install-prompt.ts'

const hintRow = 'mb-8 flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] leading-relaxed text-[#9a9a9a]'
const hintAction = 'inline-flex min-h-11 items-center text-[13px] text-white hover:text-white/75'
const hintQuiet = 'inline-flex min-h-11 items-center text-[13px] text-[#9a9a9a] hover:text-white'

type BeforeInstallPrompt = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

function readStandalone(): boolean {
  try {
    const nav = navigator as Navigator & { standalone?: boolean }
    return isStandaloneDisplay(window.matchMedia('(display-mode: standalone)').matches, nav.standalone === true)
  } catch {
    return false
  }
}

function readIos(): boolean {
  try {
    return isIosDevice({
      userAgent: navigator.userAgent,
      platform: navigator.platform,
      maxTouchPoints: navigator.maxTouchPoints ?? 0,
    })
  } catch {
    return false
  }
}

function readDismissed(): boolean {
  const store = safeStorage()
  if (!store) return false
  return isInstallDismissed(store)
}

const installAvailable = 'path-install-available'
let deferredPrompt: BeforeInstallPrompt | null = null

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    if (readStandalone() || readDismissed()) return
    event.preventDefault()
    deferredPrompt = event as BeforeInstallPrompt
    window.dispatchEvent(new Event(installAvailable))
  })
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    const store = safeStorage()
    if (store) {
      try {
        rememberInstallDismissed(store)
      } catch {
        // The next launch from the home screen is already standalone.
      }
    }
    window.dispatchEvent(new Event(installAvailable))
  })
}

export function InstallHint() {
  const desktop = useDesktopHint() === 'shortcut'
  const [dismissed, setDismissed] = useState(() => readDismissed())
  const [standalone, setStandalone] = useState(() => readStandalone())
  const [ios, setIos] = useState(() => readIos())
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPrompt | null>(() => deferredPrompt)

  useEffect(() => {
    const sync = () => {
      setStandalone(readStandalone())
      setIos(readIos())
      setDismissed(readDismissed())
      setPromptEvent(deferredPrompt)
    }
    const media = window.matchMedia('(display-mode: standalone)')
    media.addEventListener('change', sync)
    window.addEventListener(installAvailable, sync)
    return () => {
      media.removeEventListener('change', sync)
      window.removeEventListener(installAvailable, sync)
    }
  }, [])

  function keepDismissed() {
    deferredPrompt = null
    setPromptEvent(null)
    setDismissed(true)
    const store = safeStorage()
    if (!store) return
    try {
      rememberInstallDismissed(store)
    } catch {
      // Hidden for this visit even if the dismiss cannot be stored.
    }
  }

  async function install() {
    const event = deferredPrompt ?? promptEvent
    if (!event) return
    deferredPrompt = null
    setPromptEvent(null)
    try {
      await event.prompt()
      await event.userChoice
    } catch {
      // The browser can reject a prompt that was already used.
    }
    keepDismissed()
  }

  const mode: InstallMode = installMode({
    standalone,
    dismissed,
    ios,
    canPrompt: promptEvent !== null,
  })
  if (desktop || mode === 'hidden') return null

  return (
    <div className={hintRow}>
      <span className="inline-flex items-center gap-2">
        <Mark className="size-5 text-white" />
        {mode === 'ios'
          ? 'Add to your home screen. Share > Add to Home Screen.'
          : 'Add to your home screen.'}
      </span>
      {mode === 'native' ? (
        <button type="button" className={hintAction} onClick={() => void install()}>
          Install
        </button>
      ) : null}
      <button type="button" className={hintQuiet} aria-label="Dismiss home screen hint" onClick={keepDismissed}>
        Dismiss
      </button>
    </div>
  )
}

export function ExportReminder({
  goalCount,
  revision,
  onExport,
}: {
  goalCount: number
  revision: number
  onExport: () => void
}) {
  const [closedRevision, setClosedRevision] = useState<number | null>(null)
  const visible = closedRevision !== revision && readReminder(goalCount)

  if (!visible) return null

  return (
    <div className={hintRow}>
      <span>Only stored on this device.</span>
      <button type="button" className={hintAction} onClick={onExport}>
        Export a backup
      </button>
        <button
        type="button"
        className={hintQuiet}
        aria-label="Remind me later"
        onClick={() => {
          const store = safeStorage()
          if (store) {
            try {
              snoozeExportReminder(store, Date.now())
            } catch {
              // Still hide it for this visit.
            }
          }
          setClosedRevision(revision)
        }}
      >
        Later
      </button>
    </div>
  )
}

function readReminder(goalCount: number): boolean {
  const store = safeStorage()
  if (!store) return false
  try {
    return reminderVisible(goalCount, Date.now(), store)
  } catch {
    return false
  }
}

function safeStorage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null
    return localStorage
  } catch {
    return null
  }
}
