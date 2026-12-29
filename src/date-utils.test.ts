import { describe, expect, it } from 'vitest'
import { localDateKey } from './date-utils'

describe('localDateKey', () => {
  it('keeps date-only values unchanged', () => {
    expect(localDateKey('2026-12-29')).toBe('2026-12-29')
  })

  it('uses local calendar date for timestamps', () => {
    const date = new Date(2026, 11, 29, 0, 30)
    expect(localDateKey(date)).toBe('2026-12-29')
  })
})
