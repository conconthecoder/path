import { readBackup, toBackup, type Goal } from './model.ts'

export const STORAGE_KEY = 'path.v1'

export type LoadState =
  | { kind: 'ready'; goals: Goal[]; migrated: boolean }
  | { kind: 'memory'; goals: Goal[]; message: string }
  | { kind: 'corrupt'; raw: string; message: string }

const memoryMessage = 'This browser is not storing data. Export a backup before you leave.'
const saveMessage = 'Could not save on this device. Export a backup before you leave.'

export function loadState(): LoadState {
  let raw: string | null
  try {
    raw = localStorage.getItem(STORAGE_KEY)
  } catch {
    return { kind: 'memory', goals: [], message: memoryMessage }
  }
  if (raw === null) return { kind: 'ready', goals: [], migrated: false }
  try {
    return { kind: 'ready', goals: readBackup(raw), migrated: storedVersion(raw) === 1 }
  } catch (error) {
    return {
      kind: 'corrupt',
      raw,
      message: error instanceof Error ? error.message : 'Saved data could not be read.',
    }
  }
}

export function persistGoals(goals: Goal[]): { ok: true } | { ok: false; message: string } {
  try {
    const stored = toBackup(goals)
    delete stored.exportedAt
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stored))
    return { ok: true }
  } catch {
    return { ok: false, message: saveMessage }
  }
}

function storedVersion(raw: string): number | null {
  try {
    const parsed = JSON.parse(raw) as { version?: unknown }
    return typeof parsed.version === 'number' ? parsed.version : null
  } catch {
    return null
  }
}

export function clearStoredGoals(): void {
  localStorage.removeItem(STORAGE_KEY)
}

export function downloadText(filename: string, text: string, type = 'application/json'): void {
  const blob = new Blob([text], { type })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}

export function downloadBackup(goals: Goal[]): void {
  const json = `${JSON.stringify(toBackup(goals), null, 2)}\n`
  const day = new Date().toISOString().slice(0, 10)
  downloadText(`path-${day}.json`, json)
}
