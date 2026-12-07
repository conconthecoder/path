import { loadSettings, saveSettings } from './settings.ts'

export function setupLink(origin: string, token: string): string {
  const base = origin.trim().replace(/\/$/, '')
  return `${base}/#/settings?key=${encodeURIComponent(token)}`
}

export function takeSetupKey(url: string): { url: string; key: string | null } {
  const hashAt = url.indexOf('#')
  if (hashAt === -1) return { url, key: null }
  const before = url.slice(0, hashAt)
  const hash = url.slice(hashAt + 1)
  const queryAt = hash.indexOf('?')
  if (queryAt === -1) return { url, key: null }
  const path = hash.slice(0, queryAt)
  const params = new URLSearchParams(hash.slice(queryAt + 1))
  const raw = params.get('key')
  if (raw === null || !raw.trim()) return { url, key: null }
  params.delete('key')
  const rest = params.toString()
  const nextHash = `${path || '/'}${rest ? `?${rest}` : ''}`
  return { url: `${before}#${nextHash}`, key: raw.trim() }
}

export function applySetupLink(
  loc: { href: string },
  history: { replaceState: (data: unknown, unused: string, url?: string | URL | null) => void },
  storage: { getItem: (key: string) => string | null; setItem: (key: string, value: string) => void },
): boolean {
  const taken = takeSetupKey(loc.href)
  if (!taken.key) return false
  try {
    const current = loadSettings((key) => storage.getItem(key))
    saveSettings({ token: taken.key, apiUrl: current.apiUrl }, (key, value) => storage.setItem(key, value))
  } catch {
    // The address bar still loses the secret.
  }
  history.replaceState(null, '', taken.url)
  return true
}
