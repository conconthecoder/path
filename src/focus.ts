const KEY = 'path.focus-step'

export function markFocusStep(id: string): void {
  try {
    sessionStorage.setItem(KEY, id)
  } catch {
    // Session storage can be blocked. The goal still opens.
  }
}

export function peekFocusStep(id: string): boolean {
  try {
    return sessionStorage.getItem(KEY) === id
  } catch {
    return false
  }
}

export function clearFocusStep(id: string): void {
  try {
    if (sessionStorage.getItem(KEY) === id) sessionStorage.removeItem(KEY)
  } catch {
    // Ignore. A leftover flag only refocuses the step field once.
  }
}
