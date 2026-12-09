import { describe, it, expect } from 'vitest'
import { normalizeOpeningHours, dayHours, gridRange } from './openingHours'

describe('normalizeOpeningHours', () => {
  it('aceita HH:MM e null', () => {
    expect(normalizeOpeningHours({ '1': ['06:00', '22:00'], '0': null })).toEqual({ ok: true, value: { '1': ['06:00', '22:00'], '0': null } })
  })
  it('recusa abertura depois do fechamento', () => {
    expect(normalizeOpeningHours({ '1': ['22:00', '06:00'] }).ok).toBe(false)
  })
  it('recusa dia inválido, formato ruim e não-objeto', () => {
    expect(normalizeOpeningHours({ '7': ['06:00', '22:00'] }).ok).toBe(false)
    expect(normalizeOpeningHours({ '1': ['6h', '22:00'] }).ok).toBe(false)
    expect(normalizeOpeningHours(null).ok).toBe(false)
  })
})

describe('dayHours / gridRange', () => {
  it('dayHours devolve null para dia fechado', () => {
    expect(dayHours({ '2': ['07:00', '21:00'] }, 2)).toEqual(['07:00', '21:00'])
    expect(dayHours({ '2': ['07:00', '21:00'] }, 3)).toBeNull()
  })
  it('gridRange une os espaços', () => {
    expect(gridRange([{ opening_hours: { '2': ['07:00', '21:00'] } }, { opening_hours: { '2': ['06:30', '23:00'] } }], 2)).toEqual(['06:30', '23:00'])
  })
  it('gridRange cai no padrão sem horários', () => {
    expect(gridRange([{ opening_hours: {} }], 2)).toEqual(['06:00', '23:00'])
  })
})
