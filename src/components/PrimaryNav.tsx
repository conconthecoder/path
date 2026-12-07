import type { KeyboardEvent } from 'react'
import { useGoals } from '../goals.tsx'
import { hrefFor, type Route } from '../routes.ts'
import { Link, useRoute } from '../router.tsx'
import { NavMark, type NavLit } from './NavMark.tsx'

const TABS: { name: 'now' | 'goals' | 'graph'; label: string; lit: NavLit }[] = [
  { name: 'now', label: 'Now', lit: 'v' },
  { name: 'goals', label: 'Goals', lit: 'circle' },
  { name: 'graph', label: 'Graph', lit: 'all' },
]

function selectedTab(route: Route): 'now' | 'goals' | 'graph' | null {
  if (route.name === 'now') return 'now'
  if (route.name === 'goals' || route.name === 'home') return 'goals'
  if (route.name === 'graph') return 'graph'
  return null
}

export function PrimaryNav() {
  const { route, navigate } = useRoute()
  const current = selectedTab(route)

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    const key = event.key
    if (key !== 'ArrowRight' && key !== 'ArrowLeft' && key !== 'Home' && key !== 'End') return
    event.preventDefault()
    const focused = TABS.findIndex((tab) => document.getElementById(`primary-${tab.name}`) === document.activeElement)
    const index = focused === -1 ? Math.max(0, TABS.findIndex((tab) => tab.name === current)) : focused
    const nextIndex =
      key === 'Home' ? 0 : key === 'End' ? TABS.length - 1 : key === 'ArrowRight' ? (index + 1) % TABS.length : (index - 1 + TABS.length) % TABS.length
    const next = TABS[nextIndex]
    if (!next) return
    navigate(hrefFor({ name: next.name }))
    window.requestAnimationFrame(() => document.getElementById(`primary-${next.name}`)?.focus())
  }

  return (
    <nav aria-label="Primary" onKeyDown={onKeyDown}>
      <div className="flex items-end gap-7">
        {TABS.map((tab) => {
          const selected = current === tab.name
          return (
            <a
              key={tab.name}
              id={`primary-${tab.name}`}
              href={hrefFor({ name: tab.name })}
              aria-current={selected ? 'page' : undefined}
              aria-label={tab.label}
              tabIndex={current === null || selected ? 0 : -1}
              onClick={(event) => {
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
                event.preventDefault()
                navigate(hrefFor({ name: tab.name }))
              }}
              className="flex flex-col items-center gap-1.5 text-white outline-offset-4"
            >
              <NavMark lit={tab.lit} active={selected} className="size-7" />
              <span className={selected ? 'text-[12px] text-white' : 'text-[12px] text-[#6f6f6f]'}>{tab.label}</span>
              <span className={selected ? 'h-px w-full bg-white motion-safe:transition-colors motion-safe:duration-300' : 'h-px w-full bg-transparent'} />
            </a>
          )
        })}
      </div>
    </nav>
  )
}

const MORE: { name: 'activity' | 'history' | 'modeling' | 'cs' | 'money' | 'archive' | 'settings'; label: string }[] = [
  { name: 'activity', label: 'Activity' },
  { name: 'history', label: 'History' },
  { name: 'modeling', label: 'Modeling' },
  { name: 'cs', label: 'CS' },
  { name: 'money', label: 'Money' },
  { name: 'archive', label: 'Archive' },
  { name: 'settings', label: 'Settings' },
]

export function SecondaryNav() {
  const { route } = useRoute()
  const { goals } = useGoals()
  const archived = goals.filter((goal) => goal.archived).length
  return (
    <nav aria-label="More" className="flex flex-wrap gap-x-5 gap-y-1">
      {MORE.map((item) => {
        const selected = route.name === item.name
        const label = item.name === 'archive' && archived > 0 ? `Archive · ${archived}` : item.label
        return (
          <Link
            key={item.name}
            href={hrefFor({ name: item.name })}
            aria-current={selected ? 'page' : undefined}
            className={selected ? 'text-[13px] text-white' : 'text-[13px] text-[#6f6f6f] hover:text-white'}
          >
            {label}
          </Link>
        )
      })}
    </nav>
  )
}
