import { describe, it, expect } from 'vitest'
import { formatElapsed, isRotationMark } from './timer'

describe('formatElapsed', () => {
  it('formata zero como 00:00', () => {
    expect(formatElapsed(0)).toBe('00:00')
  })

  it('formata segundos e minutos com zero à esquerda', () => {
    expect(formatElapsed(65)).toBe('01:05')
  })

  it('passa de 59 minutos sem travar (cronômetro não tem hora)', () => {
    expect(formatElapsed(3661)).toBe('61:01')
  })
})

describe('isRotationMark', () => {
  it('é falso em segundo zero', () => {
    expect(isRotationMark(0, 20)).toBe(false)
  })

  it('é verdadeiro exatamente no múltiplo do intervalo em minutos', () => {
    expect(isRotationMark(20 * 60, 20)).toBe(true)
    expect(isRotationMark(40 * 60, 20)).toBe(true)
  })

  it('é falso fora do múltiplo', () => {
    expect(isRotationMark(19 * 60, 20)).toBe(false)
  })

  it('é falso com intervalo zero ou negativo (configuração inválida)', () => {
    expect(isRotationMark(60, 0)).toBe(false)
    expect(isRotationMark(60, -5)).toBe(false)
  })
})
