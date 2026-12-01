import { describe, expect, it } from 'vitest'
import {
  INSTALL_DISMISS_KEY,
  installMode,
  isInstallDismissed,
  isIosDevice,
  isStandaloneDisplay,
  rememberInstallDismissed,
} from './install-prompt.ts'

const iphone =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'

describe('installMode', () => {
  it('hides when the app is already on the home screen', () => {
    expect(isStandaloneDisplay(true, false)).toBe(true)
    expect(isStandaloneDisplay(false, true)).toBe(true)
    expect(isStandaloneDisplay(false, false)).toBe(false)
    expect(installMode({ standalone: true, dismissed: false, ios: true, canPrompt: true })).toBe('hidden')
  })

  it('hides after the hint is dismissed', () => {
    expect(installMode({ standalone: false, dismissed: true, ios: true, canPrompt: true })).toBe('hidden')
  })

  it('offers the browser install prompt when one is available', () => {
    expect(installMode({ standalone: false, dismissed: false, ios: false, canPrompt: true })).toBe('native')
    expect(installMode({ standalone: false, dismissed: false, ios: true, canPrompt: true })).toBe('native')
  })

  it('explains Share > Add to Home Screen on iOS without a prompt', () => {
    expect(installMode({ standalone: false, dismissed: false, ios: true, canPrompt: false })).toBe('ios')
  })

  it('stays hidden on browsers that cannot install from the page', () => {
    expect(installMode({ standalone: false, dismissed: false, ios: false, canPrompt: false })).toBe('hidden')
  })
})

describe('isIosDevice', () => {
  it('recognizes iPhone, iPad, and iPadOS', () => {
    expect(isIosDevice({ userAgent: iphone, platform: 'iPhone', maxTouchPoints: 5 })).toBe(true)
    expect(
      isIosDevice({
        userAgent: iphone.replace('iPhone', 'iPad'),
        platform: 'iPad',
        maxTouchPoints: 5,
      }),
    ).toBe(true)
    expect(
      isIosDevice({
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
        platform: 'MacIntel',
        maxTouchPoints: 5,
      }),
    ).toBe(true)
  })

  it('ignores desktop Safari and Android', () => {
    expect(
      isIosDevice({
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
        platform: 'MacIntel',
        maxTouchPoints: 0,
      }),
    ).toBe(false)
    expect(
      isIosDevice({
        userAgent:
          'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36',
        platform: 'Linux armv8l',
        maxTouchPoints: 5,
      }),
    ).toBe(false)
  })
})

describe('install dismissal', () => {
  it('remembers a dismiss on the device', () => {
    const data = new Map<string, string>()
    const store = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value)
      },
    }
    expect(isInstallDismissed(store)).toBe(false)
    rememberInstallDismissed(store)
    expect(data.get(INSTALL_DISMISS_KEY)).toBe('1')
    expect(isInstallDismissed(store)).toBe(true)
  })
})
