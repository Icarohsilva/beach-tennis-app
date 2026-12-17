// lib/duelos/ids.test.ts
import { describe, it, expect } from 'vitest'
import { isUuid } from './ids'

describe('isUuid', () => {
  it('aceita uuid (maiúscula ou minúscula)', () => {
    expect(isUuid('00000000-0000-0000-0000-0000000000d1')).toBe(true)
    expect(isUuid('3F2504E0-4F89-11D3-9A0C-0305E82C3301')).toBe(true)
  })
  it.each([[''], ['lixo'], ['00000000-0000-0000-0000-0000000000d'], ['00000000-0000-0000-0000-0000000000d1 '],
    ['g0000000-0000-0000-0000-000000000000'], [null], [undefined], [42], [{}], [['00000000-0000-0000-0000-000000000000']]])(
    'recusa %j', (v) => {
      expect(isUuid(v)).toBe(false)
    })
})
