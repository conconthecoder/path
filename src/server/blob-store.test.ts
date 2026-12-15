import { describe, expect, it } from 'vitest'
import { strongEtag } from './blob-store.ts'

describe('strongEtag', () => {
  it('strips a weak validator and keeps the strong etag put() accepts', () => {
    expect(strongEtag('W/"66e7315e4d1c255550125d1e9ae02801"')).toBe('"66e7315e4d1c255550125d1e9ae02801"')
    expect(strongEtag('"66e7315e4d1c255550125d1e9ae02801"')).toBe('"66e7315e4d1c255550125d1e9ae02801"')
    expect(strongEtag(null)).toBeNull()
    expect(strongEtag('')).toBeNull()
    expect(strongEtag('W/')).toBeNull()
  })
})
