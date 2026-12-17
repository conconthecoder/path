import { describe, expect, it } from 'vitest'
import type { Goal, Step } from './model.ts'
import { layoutOverview, lineageOf } from './overview-layout.ts'

function step(partial: Partial<Step> & Pick<Step, 'id' | 'title'>): Step {
  return {
    status: 'not-started',
    parentId: null,
    blocksChildren: false,
    dependsOn: [],
    x: null,
    y: null,
    hours: null,
    source: 'app',
    updatedAt: '2026-12-01T00:00:00.000Z',
    updatedBy: 'app',
    ...partial,
  }
}

function goal(partial: Partial<Goal> & Pick<Goal, 'id' | 'title'>): Goal {
  return {
    why: '',
    targetDate: null,
    category: '',
    priority: 'none',
    nature: null,
    steps: [],
    archived: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    source: 'app',
    updatedAt: '2026-12-01T00:00:00.000Z',
    updatedBy: 'app',
    ...partial,
  }
}

describe('layoutOverview', () => {
  const clinic = goal({
    id: 'g',
    title: 'Clinic',
    priority: 'high',
    steps: [
      step({ id: 'a', title: 'Call', status: 'in-progress' }),
      step({ id: 'b', title: 'Notes', parentId: 'a' }),
      step({ id: 'd', title: 'Filed', status: 'done' }),
      step({ id: 'c', title: 'Wait', dependsOn: ['a'] }),
    ],
  })

  it('scales orbs by hierarchy and marks now, done, and blocked without boxes', () => {
    const layout = layoutOverview([clinic], new Set(['a']))
    const goalNode = layout.nodes.find((node) => node.id === 'g')
    const child = layout.nodes.find((node) => node.id === 'b')
    const blocked = layout.nodes.find((node) => node.id === 'c')
    const current = layout.nodes.find((node) => node.id === 'a')
    const done = layout.nodes.find((node) => node.id === 'd')
    expect(goalNode && child && goalNode.r > child.r).toBe(true)
    expect(current?.tone).toBe('now')
    expect(done?.tone).toBe('done')
    expect(blocked?.tone).toBe('blocked')
    expect(layout.edges.some((edge) => edge.kind === 'nest' && edge.from === 'a' && edge.to === 'b')).toBe(true)
    expect(layout.edges.some((edge) => edge.kind === 'depends' && edge.from === 'a' && edge.to === 'c')).toBe(true)
    expect(layout.nodes.every((node) => !('width' in node) && !('height' in node))).toBe(true)
  })

  it('lights a node’s ancestors and descendants', () => {
    const layout = layoutOverview([clinic])
    expect([...lineageOf(layout.nodes, layout.edges, 'b')].sort()).toEqual(['a', 'b', 'g'])
    const fromGoal = lineageOf(layout.nodes, layout.edges, 'g')
    expect(fromGoal.has('a')).toBe(true)
    expect(fromGoal.has('b')).toBe(true)
    expect(fromGoal.has('c')).toBe(true)
  })
})
