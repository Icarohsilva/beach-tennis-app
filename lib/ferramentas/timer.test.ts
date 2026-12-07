import { describe, it, expect } from 'vitest'
import { elapsedSeconds, formatElapsed, isRotationMark, rotationsCompleted } from './timer'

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

describe('elapsedSeconds (relógio de parede, não contagem de ticks)', () => {
  it('parado: devolve só o que já tinha acumulado', () => {
    expect(elapsedSeconds({ accumulatedMs: 65_000, startedAt: null }, 999_999)).toBe(65)
  })

  it('rodando: soma o acumulado ao tempo desde o início', () => {
    expect(elapsedSeconds({ accumulatedMs: 10_000, startedAt: 1_000 }, 6_500)).toBe(15)
  })

  it('tela bloqueada por 5 min: o tempo conta mesmo sem nenhum tick', () => {
    expect(elapsedSeconds({ accumulatedMs: 0, startedAt: 0 }, 5 * 60_000)).toBe(300)
  })

  it('relógio que andou para trás nunca dá tempo negativo', () => {
    expect(elapsedSeconds({ accumulatedMs: 0, startedAt: 5_000 }, 1_000)).toBe(0)
  })
})

describe('rotationsCompleted', () => {
  it('conta quantos rodízios já se completaram', () => {
    expect(rotationsCompleted(0, 20)).toBe(0)
    expect(rotationsCompleted(1199, 20)).toBe(0)
    expect(rotationsCompleted(1200, 20)).toBe(1)
    expect(rotationsCompleted(2500, 20)).toBe(2)
  })

  it('pula marca perdida: do segundo 1190 ao 1215 ainda detecta o rodízio', () => {
    expect(rotationsCompleted(1215, 20) > rotationsCompleted(1190, 20)).toBe(true)
  })

  it('intervalo inválido nunca avisa', () => {
    expect(rotationsCompleted(5000, 0)).toBe(0)
    expect(rotationsCompleted(5000, -3)).toBe(0)
  })
})
