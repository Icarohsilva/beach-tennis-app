// features/dayuse/refundActions.test.ts
// Trocar o estorno por crédito lança na carteira com o motivo da ORIGEM: o extrato diz
// "Estorno de aluguel" para aluguel e "Estorno de day use" para day use.
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ getAuthUser: vi.fn(), createAdminClient: vi.fn() }))
vi.mock('@/features/aulas/authGuards', () => ({ requireAdmin: vi.fn() }))
vi.mock('@/lib/notifications/dispatch', () => ({ notifyUsers: vi.fn() }))
vi.mock('@/features/wallet/spendWallet', () => ({
  creditWallet: vi.fn().mockResolvedValue({ balanceCents: 8000 }),
}))

import { switchRefundToCredit } from './refundActions'
import { createAdminClient, getAuthUser } from '@/lib/supabase/server'
import { creditWallet } from '@/features/wallet/spendWallet'

let refund: Record<string, unknown>

function fakeAdmin() {
  const from = () => {
    const b: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'update']) b[m] = () => b
    b.maybeSingle = () => Promise.resolve({ data: refund, error: null })
    return b
  }
  return { from }
}

beforeEach(() => {
  vi.mocked(getAuthUser).mockResolvedValue({ id: 'u1' } as never)
  vi.mocked(createAdminClient).mockReturnValue(fakeAdmin() as never)
  vi.mocked(creditWallet).mockClear()
})

describe('switchRefundToCredit', () => {
  it('estorno de aluguel credita com rental_refund', async () => {
    refund = {
      id: 'ref1', organization_id: 'o1', student_id: 'u1', amount_cents: 8000,
      status: 'pendente', booking_id: null, rental_id: 'r1',
    }
    await switchRefundToCredit('ref1')
    expect(creditWallet).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      cents: 8000, reason: 'rental_refund', sourceTable: 'dayuse_refunds', sourceId: 'ref1',
    }))
  })

  it('estorno de day use continua com dayuse_refund', async () => {
    refund = {
      id: 'ref2', organization_id: 'o1', student_id: 'u1', amount_cents: 4000,
      status: 'pendente', booking_id: 'b1', rental_id: null,
    }
    await switchRefundToCredit('ref2')
    expect(creditWallet).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      reason: 'dayuse_refund',
    }))
  })
})
