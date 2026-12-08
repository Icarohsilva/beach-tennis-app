import { describe, it, expect } from 'vitest'
import { conflictLines, conflictMessage, shortDate, type ConflictLine } from './conflictText'

const c = (date: string, n = 0): ConflictLine => ({
  date, start: '20:00', end: '21:00', spaceLabel: 'Quadra Central', label: `Turma ${n}`,
})

describe('shortDate', () => {
  it('abrevia o dia da semana em pt-BR', () => {
    expect(shortDate('2026-12-15')).toBe('Ter 15/12')
    expect(shortDate('2026-12-13')).toBe('Dom 13/12')
    expect(shortDate('2026-12-19')).toBe('Sáb 19/12')
  })
  it('zera à esquerda dia e mês', () => {
    expect(shortDate('2027-01-04')).toBe('Seg 04/01')
  })
})

describe('conflictLines', () => {
  it('formata uma linha', () => {
    expect(conflictLines([{ ...c('2026-12-15'), label: 'Turma Intermediário' }])).toEqual([
      'Ter 15/12 · 20:00–21:00 · Quadra Central · Turma Intermediário',
    ])
  })
  it('até 5 linhas sem sobra', () => {
    const l = conflictLines(Array.from({ length: 5 }, (_, i) => c('2026-12-15', i)))
    expect(l).toHaveLength(5)
    expect(l.some((x) => x.startsWith('e mais'))).toBe(false)
  })
  it('acima de 5 corta e conta o resto', () => {
    const l = conflictLines(Array.from({ length: 8 }, (_, i) => c('2026-12-15', i)))
    expect(l).toHaveLength(6)
    expect(l[5]).toBe('e mais 3')
  })
  it('lista vazia não gera linhas', () => {
    expect(conflictLines([])).toEqual([])
  })
})

describe('conflictMessage', () => {
  it('junta por quebra de linha', () => {
    expect(conflictMessage([c('2026-12-15', 1), c('2026-12-22', 2)]).split('\n')).toHaveLength(2)
  })
})
