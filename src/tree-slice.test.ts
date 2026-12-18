import { describe, expect, it } from 'vitest'
import type { Step } from './model.ts'
import { SLICE_LIMIT, sliceSteps } from './tree-slice.ts'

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

describe('sliceSteps', () => {
  const steps = [
    step({ id: 'a', title: 'Alpha' }),
    step({ id: 'a1', title: 'Alpha child', parentId: 'a' }),
    step({ id: 'a1a', title: 'Alpha grandchild', parentId: 'a1', status: 'done' }),
    step({ id: 'b', title: 'Beta', status: 'in-progress' }),
    step({ id: 'c', title: 'Gamma' }),
    step({ id: 'd', title: 'Delta' }),
    step({ id: 'e', title: 'Epsilon' }),
  ]

  it('caps each level and does not dump a deeper nest', () => {
    const top = sliceSteps(steps, null, { limit: 3, depth: 0 })
    expect(SLICE_LIMIT).toBe(4)
    expect(top.nodes.map((node) => node.id)).toEqual(['a', 'b', 'c'])
    expect(top.hidden).toBe(2)
    expect(top.nodes[0]?.children).toEqual([])
    expect(top.nodes[0]?.childCount).toBe(1)
    expect(top.nodes[0]?.hidden).toBe(1)
    expect(top.nodes.every((node) => node.children.length === 0)).toBe(true)

    const oneLevel = sliceSteps(steps, null, { limit: 4, depth: 1 })
    const alpha = oneLevel.nodes.find((node) => node.id === 'a')
    expect(alpha?.children.map((node) => node.id)).toEqual(['a1'])
    expect(alpha?.children[0]?.children).toEqual([])
    expect(alpha?.children[0]?.childCount).toBe(1)
    expect(alpha?.children[0]?.hidden).toBe(1)
    expect(JSON.stringify(oneLevel)).not.toContain('Alpha grandchild')
  })

  it('marks a completed branch without including every descendant', () => {
    const doneParent = [
      step({ id: 'p', title: 'Parent' }),
      step({ id: 'c', title: 'Child', parentId: 'p', status: 'done' }),
    ]
    const slice = sliceSteps(doneParent, null, { depth: 0 })
    expect(slice.nodes[0]).toMatchObject({ id: 'p', complete: true, status: 'done', children: [] })
  })
})
