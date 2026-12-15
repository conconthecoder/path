import { describe, expect, it } from 'vitest'
import { headerLabel, headerPlace, MODES, stepMenuIndex, syncMenuLabel } from './modes.ts'
import { SYNC_ATTENTION } from './sync-once.ts'

describe('header modes', () => {
  it('lists the primary modes in menu order', () => {
    expect(MODES.map((mode) => mode.id)).toEqual(['now', 'goals', 'graph'])
    expect(MODES.map((mode) => mode.href)).toEqual(['#/now', '#/goals', '#/graph'])
  })

  it('names the place the header is in, including a goal as Goals', () => {
    expect(headerPlace({ name: 'now' })).toBe('now')
    expect(headerPlace({ name: 'goals' })).toBe('goals')
    expect(headerPlace({ name: 'home' })).toBe('goals')
    expect(headerPlace({ name: 'goal', id: 'a' })).toBe('goals')
    expect(headerPlace({ name: 'graph' })).toBe('graph')
    expect(headerPlace({ name: 'settings', section: null })).toBe('settings')
    expect(headerPlace({ name: 'settings', section: 'archive' })).toBe('settings')
    expect(headerLabel('now')).toBe('Now')
    expect(headerLabel('settings')).toBe('Settings')
  })

  it('maps sync state onto Saved, Saving, and the existing error line', () => {
    expect(syncMenuLabel('local')).toBe('Saved')
    expect(syncMenuLabel('synced')).toBe('Saved')
    expect(syncMenuLabel('syncing')).toBe('Saving')
    expect(syncMenuLabel('offline')).toBe('Offline')
    expect(syncMenuLabel('error')).toBe(SYNC_ATTENTION)
  })

  it('moves a menu cursor with the arrow keys, Home, and End', () => {
    expect(stepMenuIndex(-1, 4, 'ArrowDown')).toBe(0)
    expect(stepMenuIndex(-1, 4, 'ArrowUp')).toBe(3)
    expect(stepMenuIndex(0, 4, 'ArrowUp')).toBe(3)
    expect(stepMenuIndex(3, 4, 'ArrowDown')).toBe(0)
    expect(stepMenuIndex(2, 4, 'Home')).toBe(0)
    expect(stepMenuIndex(2, 4, 'End')).toBe(3)
    expect(stepMenuIndex(1, 4, 'Enter')).toBeNull()
    expect(stepMenuIndex(0, 0, 'ArrowDown')).toBeNull()
  })
})