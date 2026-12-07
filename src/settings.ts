export const SETTINGS_KEY = 'path.settings.v1'

export type SyncSettings = {
  token: string
  apiUrl: string
}

export function emptySettings(): SyncSettings {
  return { token: '', apiUrl: '' }
}

export function loadSettings(read: (key: string) => string | null = (key) => localStorage.getItem(key)): SyncSettings {
  try {
    const raw = read(SETTINGS_KEY)
    if (!raw) return emptySettings()
    const parsed = JSON.parse(raw) as { token?: unknown; apiUrl?: unknown }
    return cleanSettings({
      token: typeof parsed.token === 'string' ? parsed.token : '',
      apiUrl: typeof parsed.apiUrl === 'string' ? parsed.apiUrl : '',
    })
  } catch {
    return emptySettings()
  }
}

export function cleanSettings(settings: SyncSettings): SyncSettings {
  return {
    token: settings.token.trim(),
    apiUrl: settings.apiUrl.trim().replace(/\/$/, ''),
  }
}

export function saveSettings(settings: SyncSettings, write: (key: string, value: string) => void = (key, value) => localStorage.setItem(key, value)): SyncSettings {
  const cleaned = cleanSettings(settings)
  write(SETTINGS_KEY, JSON.stringify(cleaned))
  return cleaned
}
