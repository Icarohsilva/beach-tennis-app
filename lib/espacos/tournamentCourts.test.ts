import { describe, it, expect } from 'vitest'
import { validateTournamentCourts } from './tournamentCourts'

const ok = (courtNumbers: number[], startTime: string | null, endTime: string | null) =>
  validateTournamentCourts({ courtNumbers, startTime, endTime })

describe('validateTournamentCourts', () => {
  it('deduplica e ordena as quadras', () => {
    expect(ok([3, 1, 3, 2], '09:00', '12:00')).toEqual({
      value: { courtNumbers: [1, 2, 3], startTime: '09:00', endTime: '12:00' },
    })
  })
  it('aceita HH:MM:SS do Postgres e devolve HH:MM', () => {
    expect(ok([1], '09:00:00', '12:30:00')).toEqual({
      value: { courtNumbers: [1], startTime: '09:00', endTime: '12:30' },
    })
  })
  it('sem quadras preserva o início e exige término nulo', () => {
    expect(ok([], '09:00', null)).toEqual({ value: { courtNumbers: [], startTime: '09:00', endTime: null } })
    expect(ok([], null, null)).toEqual({ value: { courtNumbers: [], startTime: null, endTime: null } })
    expect('error' in ok([], '09:00', '12:00')).toBe(true)
  })
  it('com quadras exige os dois horários', () => {
    expect('error' in ok([1], null, '12:00')).toBe(true)
    expect('error' in ok([1], '09:00', null)).toBe(true)
  })
  it('exige início antes do fim', () => {
    expect('error' in ok([1], '12:00', '12:00')).toBe(true)
    expect('error' in ok([1], '13:00', '12:00')).toBe(true)
  })
  it('recusa quadra não inteira positiva e horário malformado', () => {
    expect('error' in ok([0], '09:00', '10:00')).toBe(true)
    expect('error' in ok([1.5], '09:00', '10:00')).toBe(true)
    expect('error' in ok([1], '9h', '10:00')).toBe(true)
  })
  it('entrada que não é lista (endpoint público) vira erro de validação, sem lançar', () => {
    const bad = (input: unknown) => validateTournamentCourts(input as never)
    expect(bad({ courtNumbers: '1,2', startTime: '09:00', endTime: '10:00' })).toEqual({ error: 'Quadra inválida.' })
    expect(bad({ courtNumbers: null, startTime: null, endTime: null })).toEqual({ error: 'Quadra inválida.' })
    expect(bad({ startTime: '09:00', endTime: '10:00' })).toEqual({ error: 'Quadra inválida.' })
    expect(bad(null)).toEqual({ error: 'Quadra inválida.' })
  })
})
