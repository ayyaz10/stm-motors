import { describe, expect, it } from '@jest/globals'
import { readableForeground } from './accent-contrast'

describe('readable accent foreground', () => {
  it('chooses a dark foreground for a light accent', () => {
    expect(readableForeground('#f5d46b')).toBe('#10263d')
  })

  it('chooses a light foreground for a dark accent', () => {
    expect(readableForeground('#1763a6')).toBe('#ffffff')
  })

  it('supports shorthand hex and falls back safely for invalid values', () => {
    expect(readableForeground('#fff')).toBe('#10263d')
    expect(readableForeground('transparent')).toBe('#ffffff')
  })
})
