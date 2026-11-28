import { describe, it, expect } from 'vitest'
import { easterSunday, holidayLabel, holidaysBetween, nationalHolidays } from './holidays'

describe('easterSunday', () => {
  it('bate com as Páscoas conhecidas', () => {
    expect(easterSunday(2024)).toBe('2024-03-31')
    expect(easterSunday(2025)).toBe('2025-04-20')
    expect(easterSunday(2026)).toBe('2026-04-05')
    expect(easterSunday(2027)).toBe('2027-03-28')
  })
})

describe('nationalHolidays', () => {
  it('2026: os 9 fixos mais a Sexta-feira Santa, em ordem', () => {
    const list = nationalHolidays(2026)
    expect(list).toHaveLength(10)
    expect(list.map((h) => h.date)).toEqual([
      '2026-01-01',
      '2026-04-03',
      '2026-04-21',
      '2026-05-01',
      '2026-09-07',
      '2026-10-12',
      '2026-11-02',
      '2026-11-15',
      '2026-11-20',
      '2026-12-25',
    ])
    expect(list.find((h) => h.date === '2026-04-03')?.name).toBe('Sexta-feira Santa')
  })

  it('Carnaval e Corpus Christi não entram: são ponto facultativo', () => {
    const dates = nationalHolidays(2026).map((h) => h.date)
    expect(dates).not.toContain('2026-02-17') // terça de Carnaval
    expect(dates).not.toContain('2026-06-04') // Corpus Christi
  })
})

describe('holidaysBetween', () => {
  it('pega só os da janela, atravessando a virada do ano', () => {
    const map = holidaysBetween('2026-12-20', '2027-01-05')
    expect(Object.keys(map).sort()).toEqual(['2026-12-25', '2027-01-01'])
  })

  it('junta os da academia, que continuam marcados como não nacionais', () => {
    const map = holidaysBetween('2026-12-01', '2026-12-31', [{ date: '2026-12-08', name: 'Aniversário da cidade' }])
    expect(map['2026-12-08']).toEqual({ date: '2026-12-08', name: 'Aniversário da cidade', national: false })
    expect(holidayLabel(map['2026-12-08'])).toBe('Feriado · Aniversário da cidade')
    expect(holidayLabel(map['2026-12-25'])).toBe('Feriado nacional · Natal')
  })

  it('a academia renomeia um nacional sem tirar o nacional', () => {
    const map = holidaysBetween('2026-11-20', '2026-11-20', [{ date: '2026-11-20', name: 'Zumbi dos Palmares' }])
    expect(map['2026-11-20']).toMatchObject({ name: 'Zumbi dos Palmares', national: true })
  })
})
