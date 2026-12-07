export type SourceSection = {
  id: string
  label: string
}

const SECTION_ORDER = ['mark', 'exec', 'agents', 'mine']

export function sectionForSource(source: string): SourceSection {
  if (source === 'mark') return { id: 'mark', label: 'Mark' }
  if (source === 'exec') return { id: 'exec', label: 'Exec function' }
  if (source === 'agent' || source.startsWith('agent:')) return { id: 'agents', label: 'Agents' }
  if (source === 'app' || source === '') return { id: 'mine', label: 'Mine' }
  return { id: `source:${source}`, label: source }
}

export function sourceTag(source: string): string {
  if (source === 'app' || source === '') return 'Mine'
  if (source === 'mark') return 'Mark'
  if (source === 'exec') return 'Exec'
  if (source.startsWith('agent:')) {
    const name = source.slice('agent:'.length)
    if (name === 't3') return 'T3'
    if (name === 'grokbot') return 'Grok'
    return name || 'Agent'
  }
  return source
}

export function groupBySource<T extends { source: string }>(items: readonly T[]): { section: SourceSection; items: T[] }[] {
  const buckets = new Map<string, { section: SourceSection; items: T[] }>()
  for (const item of items) {
    const section = sectionForSource(item.source)
    const bucket = buckets.get(section.id) ?? { section, items: [] }
    bucket.items.push(item)
    buckets.set(section.id, bucket)
  }
  return [...buckets.values()].sort((left, right) => {
    const leftRank = SECTION_ORDER.indexOf(left.section.id)
    const rightRank = SECTION_ORDER.indexOf(right.section.id)
    const leftOrder = leftRank === -1 ? SECTION_ORDER.length : leftRank
    const rightOrder = rightRank === -1 ? SECTION_ORDER.length : rightRank
    if (leftOrder !== rightOrder) return leftOrder - rightOrder
    return left.section.label.localeCompare(right.section.label)
  })
}
