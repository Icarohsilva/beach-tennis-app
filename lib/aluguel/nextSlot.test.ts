import { describe, expect, it } from 'vitest'
import { nextFullHour } from './nextSlot'

const range: [string, string] = ['08:00', '23:00']

describe('nextFullHour', () => {
  it('hoje: a próxima hora cheia', () => {
    expect(nextFullHour({ date: '2026-12-14', today: '2026-12-14', nowMinutes: 14 * 60 + 20, range })).toBe('15:00')
  })
  it('outro dia: a abertura', () => {
    expect(nextFullHour({ date: '2026-12-15', today: '2026-12-14', nowMinutes: 14 * 60, range })).toBe('08:00')
  })
  it('hoje depois do fecho: o último passo da grade', () => {
    expect(nextFullHour({ date: '2026-12-14', today: '2026-12-14', nowMinutes: 23 * 60 + 10, range })).toBe('22:30')
  })
  it('hoje antes da abertura: a abertura', () => {
    expect(nextFullHour({ date: '2026-12-14', today: '2026-12-14', nowMinutes: 5 * 60, range })).toBe('08:00')
  })
})
