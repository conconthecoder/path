import { describe, expect, it } from 'vitest'
import { SETTINGS_KEY } from './settings.ts'
import { applySetupLink, setupLink, takeSetupKey } from './setup-link.ts'

describe('setup link', () => {
  it('builds a settings hash that carries the token', () => {
    expect(setupLink('https://path-sage.vercel.app', 'secret')).toBe(
      'https://path-sage.vercel.app/#/settings?key=secret',
    )
    expect(setupLink('https://path-sage.vercel.app/', 'a+b/c= d')).toBe(
      'https://path-sage.vercel.app/#/settings?key=a%2Bb%2Fc%3D%20d',
    )
  })

  it('reads the key and strips it from the hash', () => {
    const taken = takeSetupKey('https://path-sage.vercel.app/#/settings?key=a%2Bb%2Fc%3D%20d&x=1')
    expect(taken.key).toBe('a+b/c= d')
    expect(taken.url).toBe('https://path-sage.vercel.app/#/settings?x=1')
    expect(takeSetupKey('https://path-sage.vercel.app/#/settings').key).toBeNull()
    expect(takeSetupKey('https://path-sage.vercel.app/#/settings?key=').key).toBeNull()
    expect(takeSetupKey('https://path-sage.vercel.app/#/settings?key=%20').key).toBeNull()
  })

  it('saves the token and replaces the address', () => {
    const storage = new Map<string, string>([[SETTINGS_KEY, JSON.stringify({ token: '', apiUrl: 'https://example.test' })]])
    let next = ''
    const applied = applySetupLink(
      { href: 'https://path-sage.vercel.app/#/settings?key=from-link' },
      {
        replaceState: (_data, _unused, url) => {
          next = String(url)
        },
      },
      {
        getItem: (key) => storage.get(key) ?? null,
        setItem: (key, value) => {
          storage.set(key, value)
        },
      },
    )
    expect(applied).toBe(true)
    expect(next).toBe('https://path-sage.vercel.app/#/settings')
    expect(JSON.parse(storage.get(SETTINGS_KEY) ?? '{}')).toEqual({
      token: 'from-link',
      apiUrl: 'https://example.test',
    })
  })
})
