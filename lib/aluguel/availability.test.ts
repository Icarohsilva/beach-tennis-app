import { describe, it, expect } from 'vitest'
import { freeStarts, notBeforeFor, rentalWindow, withinHorizon } from './availability'

const bands = [{ dayOfWeek: 1, start: '08:00', end: '22:00', pricePerHourCents: 10000 }]
const base = { date: '2026-12-14', durationMin: 60, stepMin: 30 as const, opening: {}, bands, busy: [], notBefore: null }

describe('freeStarts', () => {
  it('começa na primeira faixa de preço e termina na última que cabe', () => {
    expect(freeStarts(base)[0]).toBe('08:00')
    expect(freeStarts(base).at(-1)).toBe('21:00')
  })
  it('ocupação bloqueia quem sobrepõe, mas encostar não conta', () => {
    const busy = [{ start: '18:00', end: '19:00' }]
    expect(freeStarts({ ...base, busy })).not.toContain('17:30')
    expect(freeStarts({ ...base, busy })).not.toContain('18:30')
    expect(freeStarts({ ...base, busy })).toContain('17:00')
    expect(freeStarts({ ...base, busy })).toContain('19:00')
  })
  it('passo de 60 min só oferece horas cheias', () => {
    expect(freeStarts({ ...base, stepMin: 60 })).not.toContain('08:30')
    expect(freeStarts({ ...base, stepMin: 60 })).toContain('09:00')
  })
  it('horário de funcionamento corta a janela', () => {
    expect(freeStarts({ ...base, opening: { '1': ['09:00', '12:00'] } }))
      .toEqual(['09:00', '09:30', '10:00', '10:30', '11:00'])
  })
  it('cadastrou horário mas não para o dia: fechado', () => {
    expect(freeStarts({ ...base, opening: { '2': ['09:00', '12:00'] } })).toEqual([])
  })
  it('só oferece horário depois de notBefore', () => {
    expect(freeStarts({ ...base, notBefore: '20:10' })).toEqual(['20:30', '21:00'])
  })
  it('faixa até 24:00 permite terminar à meia-noite', () => {
    const night = [{ dayOfWeek: 1, start: '20:00', end: '24:00', pricePerHourCents: 8000 }]
    expect(freeStarts({ ...base, bands: night }).at(-1)).toBe('23:00')
  })
  it('horário sem preço não é oferecido (buraco entre faixas)', () => {
    const holes = [
      { dayOfWeek: 1, start: '08:00', end: '10:00', pricePerHourCents: 10000 },
      { dayOfWeek: 1, start: '11:00', end: '13:00', pricePerHourCents: 10000 },
    ]
    expect(freeStarts({ ...base, bands: holes })).toEqual(['08:00', '08:30', '09:00', '11:00', '11:30', '12:00'])
  })
})

describe('rentalWindow', () => {
  it("'any' sem horário cadastrado em dia nenhum", () => {
    expect(rentalWindow({}, 1)).toBe('any')
    // Espaço da fase 1 salvo com os sete dias nulos: o mesmo que não cadastrado.
    const allNull = { '0': null, '1': null, '2': null, '3': null, '4': null, '5': null, '6': null }
    expect(rentalWindow(allNull, 3)).toBe('any')
  })
  it('janela do dia, ou null quando fechado', () => {
    expect(rentalWindow({ '1': ['09:00', '12:00'] }, 1)).toEqual(['09:00', '12:00'])
    expect(rentalWindow({ '1': ['09:00', '12:00'] }, 2)).toBeNull()
    expect(rentalWindow({ '1': null, '2': ['09:00', '12:00'] }, 1)).toBeNull()
  })
})

describe('data em BRT com servidor em UTC', () => {
  const now = new Date('2026-12-11T01:30:00Z') // 22:30 de 10/12 em BRT
  it('notBeforeFor', () => {
    expect(notBeforeFor('2026-12-10', now)).toBe('22:30')
    expect(notBeforeFor('2026-12-11', now)).toBeNull()
    expect(notBeforeFor('2026-12-09', now)).toBe('past')
  })
  it('withinHorizon vai de hoje BRT a hoje + horizonte, inclusive', () => {
    expect(withinHorizon('2026-12-10', now, 30)).toBe(true)
    expect(withinHorizon('2026-12-09', now, 30)).toBe(false)
    expect(withinHorizon('2027-01-09', now, 30)).toBe(true)
    expect(withinHorizon('2027-01-10', now, 30)).toBe(false)
  })
})
