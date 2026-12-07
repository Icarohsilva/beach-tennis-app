import { describe, it, expect } from 'vitest'
import { computeTeacherPayoutCents } from './teacherPayout'

describe('computeTeacherPayoutCents', () => {
  it('é zero sem nenhuma aula dada', () => {
    expect(computeTeacherPayoutCents(0, 4000, 50)).toBe(0)
  })

  it('é zero com percentual zero', () => {
    expect(computeTeacherPayoutCents(10, 4000, 0)).toBe(0)
  })

  it('com 100% o professor recebe o valor cheio das aulas dadas', () => {
    expect(computeTeacherPayoutCents(4, 4000, 100)).toBe(4 * 4000)
  })

  it('calcula a fração nos casos comuns', () => {
    // 3 aulas de R$40 (4000 centavos) a 50% = R$60 = 6000 centavos.
    expect(computeTeacherPayoutCents(3, 4000, 50)).toBe(6000)
  })

  it('arredonda centavos fracionados', () => {
    // 1 aula de R$9,99 (999 centavos) a 50% = 499,5 centavos → arredonda pra 500.
    expect(computeTeacherPayoutCents(1, 999, 50)).toBe(500)
  })
})
