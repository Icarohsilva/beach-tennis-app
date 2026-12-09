import { describe, it, expect } from 'vitest'
import { fallbackNumbers, isCourtOption } from './spaceOptions'

describe('isCourtOption', () => {
  it('só quadra ativa', () => {
    expect(isCourtOption({ kind: 'court', is_active: true })).toBe(true)
    expect(isCourtOption({ kind: 'court', is_active: false })).toBe(false)
    expect(isCourtOption({ kind: 'other', is_active: true })).toBe(false)
  })
})

describe('fallbackNumbers', () => {
  it('academia sem espaço: 1 e 2', () => expect(fallbackNumbers([])).toEqual([1, 2]))
  it('pula todo número usado, inativo ou de outro tipo inclusive', () => {
    expect(fallbackNumbers([1, 2])).toEqual([3, 4])
    expect(fallbackNumbers([2, 4])).toEqual([1, 3])
    expect(fallbackNumbers(new Set([1, 3, 4]))).toEqual([2, 5])
  })
  it('quantidade configurável', () => expect(fallbackNumbers([1], 3)).toEqual([2, 3, 4]))
})
