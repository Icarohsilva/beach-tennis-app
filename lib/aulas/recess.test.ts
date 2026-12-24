import { describe, it, expect } from 'vitest'
import {
  MAX_RECESS_DAYS,
  MAX_RECESS_NAME,
  recessDates,
  recessDayCount,
  recessNotice,
  recessPeriodLabel,
  recessesOverlap,
  sessionAlreadyStarted,
  validateRecess,
} from './recess'

const TODAY = '2026-12-24'

describe('validateRecess', () => {
  it('aceita um período futuro e limpa o nome', () => {
    const r = validateRecess({ name: '  Férias   de verão ', start: '2026-12-26', end: '2027-01-05' }, TODAY)
    expect(r).toEqual({ ok: true, name: 'Férias de verão', days: 11 })
  })

  it('aceita começar hoje e recesso de um dia só', () => {
    expect(validateRecess({ name: 'Reforma', start: TODAY, end: TODAY }, TODAY)).toMatchObject({ ok: true, days: 1 })
  })

  it('recusa nome vazio ou comprido demais', () => {
    expect(validateRecess({ name: '   ', start: '2026-12-26', end: '2026-12-27' }, TODAY).ok).toBe(false)
    const longo = 'x'.repeat(MAX_RECESS_NAME + 1)
    expect(validateRecess({ name: longo, start: '2026-12-26', end: '2026-12-27' }, TODAY).ok).toBe(false)
  })

  it('recusa data inexistente ou em branco', () => {
    expect(validateRecess({ name: 'A', start: '', end: '2026-12-27' }, TODAY).ok).toBe(false)
    expect(validateRecess({ name: 'A', start: '2026-02-30', end: '2026-03-02' }, TODAY).ok).toBe(false)
    expect(validateRecess({ name: 'A', start: '26/12/2026', end: '2026-12-27' }, TODAY).ok).toBe(false)
  })

  it('recusa fim antes do início', () => {
    const r = validateRecess({ name: 'A', start: '2026-12-30', end: '2026-12-26' }, TODAY)
    expect(r).toMatchObject({ ok: false })
  })

  it('recusa começar num dia que já passou', () => {
    const r = validateRecess({ name: 'A', start: '2026-12-23', end: '2026-12-30' }, TODAY)
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining('já passou') })
  })

  it('recusa período maior que o teto e aceita exatamente o teto', () => {
    // 2026-12-26 + 119 dias = 2027-04-24 (120 dias contados)
    expect(validateRecess({ name: 'A', start: '2026-12-26', end: '2027-04-24' }, TODAY)).toMatchObject({
      ok: true,
      days: MAX_RECESS_DAYS,
    })
    expect(validateRecess({ name: 'A', start: '2026-12-26', end: '2027-04-25' }, TODAY).ok).toBe(false)
  })

  it('erro de digitação no ano não gera um recesso de décadas', () => {
    expect(validateRecess({ name: 'A', start: '2026-12-26', end: '2062-01-05' }, TODAY).ok).toBe(false)
  })
})

describe('recessDates / recessDayCount', () => {
  it('lista os dias contando as pontas e atravessando o ano', () => {
    expect(recessDates('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
    expect(recessDayCount('2026-12-30', '2027-01-02')).toBe(4)
  })

  it('um dia só', () => {
    expect(recessDates('2026-12-26', '2026-12-26')).toEqual(['2026-12-26'])
  })

  it('número de datas bate com a contagem (ano bissexto)', () => {
    expect(recessDates('2028-02-27', '2028-03-02')).toHaveLength(recessDayCount('2028-02-27', '2028-03-02'))
    expect(recessDates('2028-02-27', '2028-03-02')).toContain('2028-02-29')
  })
})

describe('recessesOverlap', () => {
  it('períodos que se tocam em um dia se sobrepõem', () => {
    expect(recessesOverlap({ start: '2026-12-26', end: '2027-01-05' }, { start: '2027-01-05', end: '2027-01-10' })).toBe(true)
  })
  it('períodos separados não se sobrepõem', () => {
    expect(recessesOverlap({ start: '2026-12-26', end: '2027-01-04' }, { start: '2027-01-05', end: '2027-01-10' })).toBe(false)
  })
  it('um dentro do outro', () => {
    expect(recessesOverlap({ start: '2026-12-20', end: '2027-01-20' }, { start: '2026-12-26', end: '2026-12-28' })).toBe(true)
  })
})

describe('sessionAlreadyStarted', () => {
  // 10:00 em BRT = 13:00 UTC
  const now = new Date('2026-12-24T13:00:00Z')
  it('aula das 7h de hoje já começou às 10h', () => {
    expect(sessionAlreadyStarted('2026-12-24', '07:00:00', now)).toBe(true)
  })
  it('aula das 19h de hoje ainda não começou às 10h', () => {
    expect(sessionAlreadyStarted('2026-12-24', '19:00', now)).toBe(false)
  })
  it('aula de amanhã não começou', () => {
    expect(sessionAlreadyStarted('2026-12-25', '06:00', now)).toBe(false)
  })
})

describe('textos', () => {
  it('rótulo do período', () => {
    expect(recessPeriodLabel('2026-12-26', '2027-01-05')).toBe('26/12/2026 a 05/01/2027')
    expect(recessPeriodLabel('2026-12-26', '2026-12-26')).toBe('26/12/2026')
  })

  it('o aviso é um só e promete só o que o app faz', () => {
    const n = recessNotice('Férias de verão', '2026-12-26', '2027-01-05')
    expect(n.title).toBe('Recesso da arena')
    expect(n.body).toContain('Férias de verão')
    expect(n.body).toContain('26/12/2026 a 05/01/2027')
    expect(n.body).toContain('crédito')
    expect(n.body).not.toContain('—')
  })
})
