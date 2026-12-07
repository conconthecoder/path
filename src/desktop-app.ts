import { useState } from 'react'
import { isIosDevice } from './install-prompt.ts'

/** Marker the Mac app adds to the webview user agent. Keep in step with desktop/src-tauri. */
export const PATH_DESKTOP_UA_TOKEN = 'PathDesktop'

/** Latest unsigned Mac build. The Desktop workflow publishes this release. */
export const MAC_APP_RELEASE_URL = 'https://github.com/conconthecoder/path/releases/latest'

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

declare global {
  interface Window {
    __PATH_DESKTOP__?: boolean
  }
}
