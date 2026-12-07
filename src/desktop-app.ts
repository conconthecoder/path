import { useState } from 'react'
import { isIosDevice } from './install-prompt.ts'

/** Marker the Mac app adds to the webview user agent. Keep in step with desktop/src-tauri. */
export const PATH_DESKTOP_UA_TOKEN = 'PathDesktop'

/** Latest unsigned Mac build. The Desktop workflow publishes this release. */
export const MAC_APP_RELEASE_URL = 'https://github.com/conconthecoder/path/releases/latest'

/** Injected by the Mac app when ~/.config/path/token exists. */
export const DESKTOP_API_URL = 'https://path-sage.vercel.app'

export type DesktopSyncConfig = {
  token: string
  apiUrl: string
}

export const DESKTOP_SHORTCUT = '⌥⌘3'

export type DesktopHint = 'shortcut' | 'mac-download' | 'none'

export function isPathDesktop(input: { userAgent: string; desktopFlag: boolean }): boolean {
  return input.desktopFlag || input.userAgent.includes(PATH_DESKTOP_UA_TOKEN)
}

export function isMacDesktopBrowser(input: {
  userAgent: string
  platform: string
  maxTouchPoints: number
}): boolean {
  if (isIosDevice(input)) return false
  return /Mac/i.test(input.platform) || /Macintosh|Mac OS X/i.test(input.userAgent)
}

export function desktopHint(input: {
  userAgent: string
  platform: string
  maxTouchPoints: number
  desktopFlag: boolean
}): DesktopHint {
  if (isPathDesktop(input)) return 'shortcut'
  if (isMacDesktopBrowser(input)) return 'mac-download'
  return 'none'
}

export function readDesktopHint(): DesktopHint {
  if (typeof navigator === 'undefined') return 'none'
  return desktopHint({
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    desktopFlag: typeof window !== 'undefined' && window.__PATH_DESKTOP__ === true,
  })
}

export function useDesktopHint(): DesktopHint {
  const [hint] = useState(readDesktopHint)
  return hint
}

export function isDesktopShell(): boolean {
  if (typeof window === 'undefined') return false
  return window.__PATH_DESKTOP__ === true || window.navigator.userAgent.includes(PATH_DESKTOP_UA_TOKEN)
}

export function syncConfigFrom(value: unknown): DesktopSyncConfig | null {
  if (!value || typeof value !== 'object') return null
  const record = value as { token?: unknown; apiUrl?: unknown }
  if (typeof record.token !== 'string') return null
  const token = record.token.trim()
  if (!token) return null
  const apiUrl =
    typeof record.apiUrl === 'string' && record.apiUrl.trim()
      ? record.apiUrl.trim().replace(/\/$/, '')
      : DESKTOP_API_URL
  return { token, apiUrl }
}

export function readInjectedSync(): DesktopSyncConfig | null {
  if (typeof window === 'undefined') return null
  return syncConfigFrom(window.__PATH_SYNC__)
}

export async function loadDesktopSync(): Promise<DesktopSyncConfig | null> {
  const invoke = typeof window === 'undefined' ? null : window.__TAURI__?.core?.invoke
  if (typeof invoke === 'function') {
    try {
      const result = await invoke('desktop_config')
      if (result == null) return null
      return syncConfigFrom(result)
    } catch {
      return readInjectedSync()
    }
  }
  return readInjectedSync()
}

declare global {
  interface Window {
    __PATH_DESKTOP__?: boolean
    __PATH_SYNC__?: { token?: string; apiUrl?: string }
    __TAURI__?: {
      core?: {
        invoke?: (command: string, args?: Record<string, unknown>) => Promise<unknown>
      }
    }
  }
}
