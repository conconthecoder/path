import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { OrphanPickList } from './components/TodayList.tsx'
import type { TodoItem } from './model.ts'

function todo(partial: Partial<TodoItem> & Pick<TodoItem, 'id' | 'title'>): TodoItem {
  return {
    done: false,
    parentId: null,
    updatedAt: '2026-12-01T00:00:00.000Z',
    updatedBy: 'app',
    ...partial,
  }
}

describe('orphan picker', () => {
  it('lists existing orphans to place and has no way to create one', () => {
    const html = renderToStaticMarkup(
      createElement(OrphanPickList, {
        items: [todo({ id: 'stamps', title: 'Buy stamps' })],
        onPick: () => undefined,
      }),
    )
    expect(html).toContain('Buy stamps')
    expect(html).toContain('<button')
    expect(html).not.toContain('Add an orphan task')
    expect(html).not.toContain('<input')
    expect(html).not.toContain('<form')
  })

  it('stays empty when there is nothing to pick', () => {
    const html = renderToStaticMarkup(createElement(OrphanPickList, { items: [], onPick: () => undefined }))
    expect(html).toBe('')
  })
})
