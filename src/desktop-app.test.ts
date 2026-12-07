import { describe, expect, it } from 'vitest'
import {
  DESKTOP_API_URL,
  DESKTOP_SHORTCUT,
  MAC_APP_RELEASE_URL,
  PATH_DESKTOP_UA_TOKEN,
  desktopHint,
  isMacDesktopBrowser,
  isPathDesktop,
  syncConfigFrom,
} from './desktop-app.ts'

const macSafari =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15'
const pathDesktop = `${macSafari} ${PATH_DESKTOP_UA_TOKEN}/1.0`
const iphone =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
const windows =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'

describe('desktopHint', () => {
  it('shows the shortcut inside the Mac app', () => {
    expect(isPathDesktop({ userAgent: pathDesktop, desktopFlag: false })).toBe(true)
    expect(isPathDesktop({ userAgent: macSafari, desktopFlag: true })).toBe(true)
    expect(
      desktopHint({ userAgent: pathDesktop, platform: 'MacIntel', maxTouchPoints: 0, desktopFlag: false }),
    ).toBe('shortcut')
    expect(
      desktopHint({ userAgent: macSafari, platform: 'MacIntel', maxTouchPoints: 0, desktopFlag: true }),
    ).toBe('shortcut')
  })

  it('mentions the download on a Mac browser, not inside the app', () => {
    expect(isMacDesktopBrowser({ userAgent: macSafari, platform: 'MacIntel', maxTouchPoints: 0 })).toBe(true)
    expect(
      desktopHint({ userAgent: macSafari, platform: 'MacIntel', maxTouchPoints: 0, desktopFlag: false }),
    ).toBe('mac-download')
    expect(MAC_APP_RELEASE_URL).toBe('https://github.com/conconthecoder/path/releases/latest')
  })

  it('stays quiet on iPhone, iPad, and other desktops', () => {
    expect(desktopHint({ userAgent: iphone, platform: 'iPhone', maxTouchPoints: 5, desktopFlag: false })).toBe(
      'none',
    )
    expect(
      desktopHint({
        userAgent: macSafari,
        platform: 'MacIntel',
        maxTouchPoints: 5,
        desktopFlag: false,
      }),
    ).toBe('none')
    expect(desktopHint({ userAgent: windows, platform: 'Win32', maxTouchPoints: 0, desktopFlag: false })).toBe(
      'none',
    )
  })

  it('names Option-Command-3, not the screenshot shortcut', () => {
    expect(DESKTOP_SHORTCUT).toBe('⌥⌘3')
    expect(DESKTOP_SHORTCUT.includes('⇧')).toBe(false)
  })
})

describe('syncConfigFrom', () => {
  it('reads a trimmed token and defaults the API URL', () => {
    expect(syncConfigFrom({ token: '  abc  ' })).toEqual({ token: 'abc', apiUrl: DESKTOP_API_URL })
    expect(syncConfigFrom({ token: 'abc', apiUrl: 'https://example.test/' })).toEqual({
      token: 'abc',
      apiUrl: 'https://example.test',
    })
    expect(syncConfigFrom({ token: '   ' })).toBeNull()
    expect(syncConfigFrom(null)).toBeNull()
    expect(DESKTOP_API_URL).toBe('https://path-sage.vercel.app')
  })
})
