import { describe, expect, it } from 'vitest'
import { groupBySource, sectionForSource, sourceTag } from './sources.ts'

describe('sources', () => {
  it('groups goals into Mark, exec, agents, then unlabeled app goals', () => {
    const groups = groupBySource([
      { id: '1', source: 'app' },
      { id: '2', source: 'agent:t3' },
      { id: '3', source: 'exec' },
      { id: '4', source: 'mark' },
      { id: '5', source: 'agent:grokbot' },
      { id: '6', source: 'clinic' },
    ])
    expect(groups.map((group) => group.section.label)).toEqual(['Mark', 'Exec function', 'Agents', '', 'clinic'])
    expect(groups[2]?.items.map((item) => item.id)).toEqual(['2', '5'])
    expect(groups[3]?.items.map((item) => item.id)).toEqual(['1'])
    expect(sectionForSource('agent:t3').id).toBe('agents')
    expect(sectionForSource('app').id).toBe('app')
    expect(sourceTag('agent:grokbot')).toBe('Grok')
    expect(sourceTag('agent:t3')).toBe('T3')
    expect(sourceTag('app')).toBe('')
    expect(sourceTag('')).toBe('')
  })
})
