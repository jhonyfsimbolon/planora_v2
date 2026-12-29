import { describe, expect, it } from 'vitest'
import { normalizeDate, normalizePriority, normalizeStatus, validDate } from './import-utils'

describe('import utilities', () => {
  it('accepts supported dates and rejects invalid calendar dates', () => {
    expect(validDate('2026-12-31')).toBe(true)
    expect(validDate('31/12/2026')).toBe(true)
    expect(validDate('31/02/2026')).toBe(false)
    expect(validDate('')).toBe(true)
  })

  it('normalizes DD/MM/YYYY dates', () => {
    expect(normalizeDate('31/12/2026')).toBe('2026-12-31')
  })

  it('normalizes priority aliases', () => {
    expect(normalizePriority('P1')).toBe('Critical')
    expect(normalizePriority('Urgent')).toBe('Critical')
    expect(normalizePriority('P2')).toBe('High')
    expect(normalizePriority('')).toBe('Medium')
  })

  it('normalizes status aliases', () => {
    expect(normalizeStatus('in_progress')).toBe('In Progress')
    expect(normalizeStatus('in review')).toBe('In Review')
    expect(normalizeStatus('completed')).toBe('Done')
    expect(normalizeStatus('')).toBe('To Do')
  })
})
