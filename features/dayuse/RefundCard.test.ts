// features/dayuse/RefundCard.test.ts
import { describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('./refundActions', () => ({
  confirmRefundReceived: vi.fn(), setRefundPixKey: vi.fn(), switchRefundToCredit: vi.fn(),
}))

import { refundCauseText } from './RefundCard'

const rental = (status: string) => ({
  date: '2026-12-20', start_time: '18:00:00', end_time: '19:00:00', status, space: null,
})

describe('refundCauseText', () => {
  it('aluguel ainda confirmado com estorno da arena = pagou duas vezes', () => {
    expect(refundCauseText({ kind: 'rental', cause: 'arena_cancelou', rental: rental('confirmed') }))
      .toBe('Você pagou duas vezes este horário; o valor extra será devolvido.')
  })
  it('aluguel cancelado pela arena mantém o texto de sempre', () => {
    expect(refundCauseText({ kind: 'rental', cause: 'arena_cancelou', rental: rental('cancelled') }))
      .toBe('A academia cancelou este horário.')
  })
  it('day use não muda', () => {
    expect(refundCauseText({ kind: 'dayuse', cause: 'arena_cancelou', rental: null }))
      .toBe('A academia cancelou este horário.')
    expect(refundCauseText({ kind: 'dayuse', cause: 'aluno_cancelou', rental: null }))
      .toBe('Você cancelou dentro do prazo.')
  })
})
