import { describe, expect, it } from 'vitest'
import { WEEKDAY_NAMES, formatInt, formatWindowLabel, hourLabel, monthName } from './format'

describe('WEEKDAY_NAMES', () => {
  it('começa no domingo (índice de Date.getDay) e usa o nome por extenso', () => {
    expect(WEEKDAY_NAMES).toEqual([
      'domingo',
      'segunda-feira',
      'terça-feira',
      'quarta-feira',
      'quinta-feira',
      'sexta-feira',
      'sábado',
    ])
  })
})

describe('formatWindowLabel', () => {
  it('escreve o dia sem zero à esquerda e o mês abreviado', () => {
    expect(formatWindowLabel({ from: '2026-07-22', to: '2026-12-08' })).toBe('22 jul a 8 dez')
  })

  it('cobre os doze meses abreviados', () => {
    const abreviados = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
    abreviados.forEach((abrev, i) => {
      const mes = String(i + 1).padStart(2, '0')
      expect(formatWindowLabel({ from: `2026-${mes}-05`, to: `2026-${mes}-05` })).toBe(`5 ${abrev} a 5 ${abrev}`)
    })
  })
})

describe('monthName', () => {
  it('devolve o nome do mês por extenso, em minúsculas', () => {
    expect(monthName('2026-09')).toBe('setembro')
    expect(monthName('2026-01')).toBe('janeiro')
    expect(monthName('2026-03')).toBe('março')
    expect(monthName('2026-12')).toBe('dezembro')
  })

  it('aceita uma data completa e olha só o mês', () => {
    expect(monthName('2026-07-22')).toBe('julho')
  })
})

describe('hourLabel', () => {
  it('escreve a hora com h', () => {
    expect(hourLabel(19)).toBe('19h')
    expect(hourLabel(0)).toBe('0h')
  })

  it('não põe zero à esquerda', () => {
    expect(hourLabel(7)).toBe('7h')
  })
})

describe('formatInt', () => {
  it('usa ponto como separador de milhar', () => {
    expect(formatInt(1234)).toBe('1.234')
    expect(formatInt(1234567)).toBe('1.234.567')
  })

  it('não mexe em número pequeno', () => {
    expect(formatInt(0)).toBe('0')
    expect(formatInt(999)).toBe('999')
  })

  it('mantém o sinal de número negativo', () => {
    expect(formatInt(-1234)).toBe('-1.234')
  })
})
