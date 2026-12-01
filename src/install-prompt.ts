export const INSTALL_DISMISS_KEY = 'path.install.dismissed'

export type InstallMode = 'hidden' | 'ios' | 'native'

export type InstallSignals = {
  standalone: boolean
  dismissed: boolean
  ios: boolean
  canPrompt: boolean
}

export function isStandaloneDisplay(matchesStandalone: boolean, navigatorStandalone: boolean): boolean {
  return matchesStandalone || navigatorStandalone
}

export function isIosDevice(input: {
  userAgent: string
  platform: string
  maxTouchPoints: number
}): boolean {
  if (/iPad|iPhone|iPod/i.test(input.userAgent)) return true
  return input.platform === 'MacIntel' && input.maxTouchPoints > 1
}

export function installMode(input: InstallSignals): InstallMode {
  if (input.standalone || input.dismissed) return 'hidden'
  if (input.canPrompt) return 'native'
  if (input.ios) return 'ios'
  return 'hidden'
}

export function isInstallDismissed(store: { getItem(key: string): string | null }): boolean {
  try {
    return store.getItem(INSTALL_DISMISS_KEY) === '1'
  } catch {
    return false
  }
}

export function rememberInstallDismissed(store: { setItem(key: string, value: string): void }): void {
  store.setItem(INSTALL_DISMISS_KEY, '1')
}
