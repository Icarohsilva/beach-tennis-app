// features/retrospectiva/treinosCopy.test.ts
import { describe, it, expect } from 'vitest'
import { missingTreinosLabel, treinosLabel } from './treinosCopy'

describe('treinosLabel', () => {
  it('1 vai no singular', () => {
    expect(treinosLabel(1)).toBe('1 treino')
  })

  it('o resto vai no plural, inclusive o zero', () => {
    expect(treinosLabel(0)).toBe('0 treinos')
    expect(treinosLabel(2)).toBe('2 treinos')
    expect(treinosLabel(12)).toBe('12 treinos')
  })

  it('agrupa o milhar em pt-BR', () => {
    expect(treinosLabel(1234)).toBe('1.234 treinos')
  })
})

describe('missingTreinosLabel', () => {
  it('falta 1 treino (verbo e substantivo no singular)', () => {
    expect(missingTreinosLabel(1)).toBe('Falta 1 treino')
  })

  it('faltam 2 treinos (verbo e substantivo no plural)', () => {
    expect(missingTreinosLabel(2)).toBe('Faltam 2 treinos')
    expect(missingTreinosLabel(3)).toBe('Faltam 3 treinos')
  })
})
