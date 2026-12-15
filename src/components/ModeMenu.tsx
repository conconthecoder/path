import { Fragment, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { DESKTOP_SHORTCUT } from '../desktop-app.ts'
import { useGoals, type SyncStatus } from '../goals.tsx'
import { headerLabel, headerPlace, MODES, stepMenuIndex } from '../modes.ts'
import { hrefFor } from '../routes.ts'
import { Link, useRoute } from '../router.tsx'
import { SYNC_ATTENTION, formatSyncTime, type SyncProblem } from '../sync-once.ts'
import { ModeGlyph } from './ModeGlyph.tsx'

type MenuEntry = { id: string; label: string; href: string; current: boolean }

export function ModeMenu() {
  const { route } = useRoute()
  const { syncStatus, syncProblem, retrySync } = useGoals()
  const place = headerPlace(route)
  const label = headerLabel(place)
  const routeKey = route.name === 'goal' ? `goal:${route.id}` : route.name === 'settings' ? `settings:${route.section ?? ''}` : route.name
  const [openKey, setOpenKey] = useState<string | null>(null)
  const open = openKey === routeKey
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const itemRefs = useRef<(HTMLAnchorElement | null)[]>([])

  const entries: MenuEntry[] = [
    ...MODES.map((mode) => ({
      id: mode.id,
      label: mode.label,
      href: mode.href,
      current: place === mode.id,
    })),
    {
      id: 'settings',
      label: 'Settings',
      href: hrefFor({ name: 'settings', section: null }),
      current: place === 'settings',
    },
  ]

  useEffect(() => {
    if (!open) return
    function onPointer(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpenKey(null)
    }
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key !== 'Escape') return
      setOpenKey(null)
      triggerRef.current?.focus()
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  function focusEntry(index: number) {
    window.requestAnimationFrame(() => itemRefs.current[index]?.focus())
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = itemRefs.current.findIndex((node) => node === document.activeElement)
    const next = stepMenuIndex(index, entries.length, event.key)
    if (next === null) return
    event.preventDefault()
    event.stopPropagation()
    if (!open) setOpenKey(routeKey)
    window.requestAnimationFrame(() => itemRefs.current[next]?.focus())
  }

  return (
    <div ref={rootRef} className="relative" onKeyDown={onKeyDown}>
      <button
        ref={triggerRef}
        type="button"
        data-testid="mode-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls="mode-menu"
        onClick={() => {
          if (open) {
            setOpenKey(null)
            return
          }
          setOpenKey(routeKey)
          focusEntry(Math.max(0, entries.findIndex((entry) => entry.current)))
        }}
        className="inline-flex min-h-11 items-center gap-2 text-[15px] tracking-[-0.02em] text-white"
      >
        <ModeGlyph place={place} className="size-[18px]" />
        <span className="font-medium">Path</span>
        <span className="text-[#c8c8c8]">{label}</span>
        <svg
          viewBox="0 0 12 12"
          className={open ? 'size-3 rotate-180 text-[#8a8a8a] transition-transform duration-200' : 'size-3 text-[#8a8a8a] transition-transform duration-200'}
          aria-hidden="true"
        >
          <path d="M2.2 4.4 L6 8 L9.8 4.4" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <div id="mode-menu" data-testid="mode-menu" data-open={open ? 'true' : 'false'} className="mode-panel" inert={!open}>
        <div className="mode-panel-clip">
          <div className="mode-panel-card">
            <div role="menu" aria-label="Modes" className="grid py-1">
              {entries.map((entry, index) => (
                <Fragment key={entry.id}>
                  {index === MODES.length ? <div role="separator" className="mx-3 my-1.5 h-px bg-white/10" /> : null}
                  <Link
                    ref={(node) => {
                      itemRefs.current[index] = node
                    }}
                    role="menuitem"
                    href={entry.href}
                    aria-current={entry.current ? 'page' : undefined}
                    tabIndex={-1}
                    className={
                      entry.current
                        ? 'px-3 py-2 text-left text-[14px] text-white outline-offset-[-2px]'
                        : 'px-3 py-2 text-left text-[14px] text-[#8f8f8f] outline-offset-[-2px] hover:text-white'
                    }
                    onClick={() => setOpenKey(null)}
                  >
                    {entry.label}
                  </Link>
                </Fragment>
              ))}
            </div>
            <div className="mx-3 mt-1 border-t border-white/10 px-0 py-3">
              <SyncIndicator status={syncStatus} problem={syncProblem} onRetry={retrySync} />
              <p className="mt-2.5 text-[12px] leading-none text-[#6f6f6f]">
                <span className="shortcut-hint text-[#9a9a9a]">{DESKTOP_SHORTCUT}</span>
                <span className="ml-2">show or hide</span>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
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
  const [details, setDetails] = useState(false)
  if (status === 'error') {
    const code = problem?.status == null ? 'network' : String(problem.status)
    return (
      <span role="status" aria-live="polite" className="grid gap-2">
        <button
          type="button"
          className="inline-flex items-start gap-1.5 text-left text-[12px] leading-snug text-[#6f6f6f] hover:text-white"
          aria-expanded={details}
          onClick={() => setDetails((value) => !value)}
        >
          <span aria-hidden className="mt-1 size-1.5 shrink-0 rounded-full bg-[#3a3a3a]" />
          {SYNC_ATTENTION}
        </button>
        {details ? (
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
  const label = status === 'syncing' ? 'Saving' : status === 'offline' ? 'Offline' : 'Saved'
  const dot = status === 'syncing' ? 'animate-pulse bg-white/80' : status === 'offline' ? 'bg-[#3a3a3a]' : 'bg-white'
  return (
    <span role="status" aria-live="polite" className="inline-flex items-center gap-1.5 text-[12px] leading-none text-[#6f6f6f]">
      <span aria-hidden className={`size-1.5 rounded-full ${dot}`} />
      {label}
    </span>
  )
}
