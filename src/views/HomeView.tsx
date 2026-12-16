import { useEffect, useState } from 'react'
import { useGoals, type SyncStatus } from '../goals.tsx'
import { SYNC_ATTENTION } from '../sync-once.ts'
import { pickFeaturedGoal } from '../featured.ts'
import { goalCategories, type Nature, type Priority } from '../model.ts'
import { FeaturedGoal } from '../components/FeaturedGoal.tsx'
import { GoalCard } from '../components/GoalCard.tsx'
import { GoalComposer } from '../components/GoalComposer.tsx'
import { TextButton } from '../components/bits.tsx'
import { groupBySource } from '../sources.ts'

const PRIORITY_FILTERS: { id: Priority; label: string }[] = [
  { id: 'high', label: 'High' },
  { id: 'medium', label: 'Medium' },
  { id: 'low', label: 'Low' },
  { id: 'none', label: 'None' },
]

const NATURE_FILTERS: { id: Nature | 'unset'; label: string }[] = [
  { id: 'practical', label: 'Practical' },
  { id: 'abstract', label: 'Abstract' },
  { id: 'unset', label: 'Unset' },
]

export function GoalsView() {
  const { goals, syncStatus, syncMessage, syncSettings } = useGoals()
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [category, setCategory] = useState<string | null>(null)
  const [priority, setPriority] = useState<Priority | null>(null)
  const [nature, setNature] = useState<Nature | 'unset' | null>(null)
  const active = goals.filter((goal) => !goal.archived)
  const categories = goalCategories(active)
  const hasBlank = active.some((goal) => goal.category.trim() === '')
  const filtering = category !== null || priority !== null || nature !== null
  const shown = active.filter((goal) => {
    if (category !== null && goal.category.trim() !== category) return false
    if (priority !== null && goal.priority !== priority) return false
    if (nature === 'unset' && goal.nature !== null) return false
    if ((nature === 'practical' || nature === 'abstract') && goal.nature !== nature) return false
    return true
  })
  const featured = pickFeaturedGoal(shown)
  const sections = withUncategorized(groupBySource(featured ? shown.filter((goal) => goal.id !== featured.id) : shown))
  const activeLabels = [
    category === null ? null : category || 'Uncategorized',
    priority === null ? null : PRIORITY_FILTERS.find((item) => item.id === priority)?.label,
    nature === null ? null : NATURE_FILTERS.find((item) => item.id === nature)?.label,
  ].filter((label): label is string => Boolean(label))

  useEffect(() => {
    document.title = 'Goals · Path'
  }, [])

  function clearFilters() {
    setCategory(null)
    setPriority(null)
    setNature(null)
  }

  return (
    <div data-testid="goals-view">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-[1.75rem] font-medium tracking-[-0.03em]">Goals</h1>
        {active.length > 0 ? (
          <TextButton
            type="button"
            aria-expanded={filtersOpen}
            aria-controls="goal-filters"
            data-testid="goals-filter"
            className="h-9 text-[13px] text-[#6f6f6f]"
            onClick={() => setFiltersOpen((open) => !open)}
          >
            Filter
          </TextButton>
        ) : null}
      </div>
      {filtering ? (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="active-filters">
          {activeLabels.map((label, index) => (
            <span key={`${label}-${index}`} className="text-[13px] text-[#9a9a9a]">
              {label}
            </span>
          ))}
          <button type="button" className="text-[13px] text-white hover:text-white/75" onClick={clearFilters}>
            Clear
          </button>
        </div>
      ) : null}
      {active.length === 0 ? (
        <div className="mt-12 max-w-sm">
          <p className="text-[1.25rem] text-white">{goals.length > 0 ? 'Nothing current' : 'No goals yet'}</p>
          <p className="mt-3 text-[15px] leading-relaxed text-[#9a9a9a]">
            {goals.length > 0
              ? 'Archived goals are set aside. A new one starts here.'
              : 'Name a place you want to get to. The steps are how you get there.'}
          </p>
        </div>
      ) : (
        <>
          <div id="goal-filters" data-testid="goal-filters" className={filtersOpen ? 'mt-8 grid gap-6' : 'hidden'}>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2" role="group" aria-label="Category">
              <FilterChip selected={category === null} onClick={() => setCategory(null)}>
                All
              </FilterChip>
              {categories.map((name) => (
                <FilterChip key={name} selected={category === name} onClick={() => setCategory(name)}>
                  {name}
                </FilterChip>
              ))}
              {hasBlank ? (
                <FilterChip selected={category === ''} onClick={() => setCategory('')}>
                  Uncategorized
                </FilterChip>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2" role="group" aria-label="Priority">
              <FilterChip selected={priority === null} onClick={() => setPriority(null)}>
                Any priority
              </FilterChip>
              {PRIORITY_FILTERS.map((item) => (
                <FilterChip key={item.id} selected={priority === item.id} onClick={() => setPriority(item.id)}>
                  {item.label}
                </FilterChip>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2" role="group" aria-label="Nature">
              <FilterChip selected={nature === null} onClick={() => setNature(null)}>
                Any nature
              </FilterChip>
              {NATURE_FILTERS.map((item) => (
                <FilterChip key={item.id} selected={nature === item.id} onClick={() => setNature(item.id)}>
                  {item.label}
                </FilterChip>
              ))}
            </div>
          </div>
          {shown.length === 0 ? (
            <div className="mt-12">
              <p className="text-[15px] text-[#9a9a9a]">Nothing matches these filters.</p>
              <TextButton type="button" className="mt-2 text-white" onClick={clearFilters}>
                Clear filters
              </TextButton>
            </div>
          ) : (
            <>
              {featured ? <FeaturedGoal goal={featured} /> : null}
              {sections.length > 0 ? (
                <div className="mt-16 grid gap-20">
                  {sections.map((section) => (
                    <section key={section.section.id}>
                      {section.section.label ? (
                        <h2 className="mb-8 text-[13px] text-[#6f6f6f]">{section.section.label}</h2>
                      ) : null}
                      <ul className="grid gap-16">
                        {section.items.map((goal) => (
                          <li key={goal.id}>
                            <GoalCard goal={goal} />
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>
              ) : null}
            </>
          )}
        </>
      )}
      <GoalComposer />
      <p className="mt-16 text-[13px] text-[#9a9a9a]">
        {storageLine(syncStatus, syncSettings.token !== '')}
        {syncMessage ? ` ${syncMessage}` : ''}
      </p>
    </div>
  )
}

function withUncategorized<T extends { category: string }>(
  sections: { section: { id: string; label: string }; items: T[] }[],
) {
  const loose: T[] = []
  const grouped: { section: { id: string; label: string }; items: T[] }[] = []
  for (const section of sections) {
    const categorized = section.items.filter((goal) => goal.category.trim() !== '')
    loose.push(...section.items.filter((goal) => goal.category.trim() === ''))
    if (categorized.length > 0) grouped.push({ section: section.section, items: categorized })
  }
  if (loose.length > 0) grouped.push({ section: { id: 'uncategorized', label: 'Uncategorized' }, items: loose })
  return grouped
}

function FilterChip({
  selected,
  onClick,
  children,
}: {
  selected: boolean
  onClick: () => void
  children: string
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={selected ? 'text-[14px] text-white' : 'text-[14px] text-[#6f6f6f] hover:text-white'}
    >
      {children}
    </button>
  )
}

function storageLine(status: SyncStatus, enabled: boolean): string {
  if (!enabled || status === 'local') return 'Stored in this browser.'
  if (status === 'syncing') return 'Stored in this browser. Syncing.'
  if (status === 'synced') return 'Stored in this browser. Synced.'
  if (status === 'offline') return 'Stored in this browser. Sync resumes when you’re online.'
  return `Stored in this browser. ${SYNC_ATTENTION}`
}
