import { describe, it, expect } from 'vitest'
import { spaceLabel } from './spaceLabel'

describe('spaceLabel', () => {
  it('usa o nome cadastrado', () => expect(spaceLabel(new Map([[1, 'Quadra Central']]), 1)).toBe('Quadra Central'))
  it('sem cadastro, Espaço N', () => expect(spaceLabel(new Map(), 2)).toBe('Espaço 2'))
  it('nulo vira vazio', () => {
    expect(spaceLabel(new Map(), null)).toBe('')
    expect(spaceLabel(new Map(), undefined)).toBe('')
  })
})
