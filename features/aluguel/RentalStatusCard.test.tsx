import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))
const resumeRentalCheckout = vi.fn()
vi.mock('./bookActions', () => ({ resumeRentalCheckout: (...a: unknown[]) => resumeRentalCheckout(...a) }))
const cancelRentalAsBooker = vi.fn()
const uploadRentalReceipt = vi.fn()
const setRentalRefundPixKey = vi.fn()
vi.mock('./bookerActions', () => ({
  cancelRentalAsBooker: (...a: unknown[]) => cancelRentalAsBooker(...a),
  uploadRentalReceipt: (...a: unknown[]) => uploadRentalReceipt(...a),
  setRentalRefundPixKey: (...a: unknown[]) => setRentalRefundPixKey(...a),
}))
vi.mock('@/features/dayuse/refundActions', () => ({
  confirmRefundReceived: vi.fn(), setRefundPixKey: vi.fn(), switchRefundToCredit: vi.fn(),
}))

import { RentalStatusCard } from './RentalStatusCard'
import { rentalCancelNotice } from '@/lib/aluguel/messages'
import type { RentalForBooker } from './queries'

const NOW = '2026-12-14T12:00:00.000Z'

const base = {
  id: 'r1', organization_id: 'o1', space_id: 's1', date: '2026-12-20', start_time: '18:00:00',
  end_time: '19:00:00', status: 'holding', origin: 'online', booker_id: 'u1', customer_name: 'Ana',
  customer_phone: null, base_cents: 8000, discount_cents: 0, discount_source: null,
  discount_reason: null, coupon_id: null, total_cents: 8000, wallet_cents: 0,
  payment_method: 'mercadopago', payment_status: 'pending', paid_at: null, paid_method: null,
  paid_by: null, hold_until: '2026-12-14T23:30:00.000Z', receipt_url: null, receipt_uploaded_at: null,
  refund_pix_key: null, refund_pix_owner: null, cancelled_at: null, cancelled_by: null,
  cancel_cause: null, cancel_reason: null, created_by: null, created_at: '2026-12-14T11:00:00.000Z',
  spaceName: 'Quadra 1', orgName: 'Arena X', orgSlug: 'arena', pixKey: null, pixOwner: null, refund: null,
}
const mk = (o: Record<string, unknown> = {}) => ({ ...base, ...o }) as unknown as RentalForBooker
const show = (o: Record<string, unknown> = {}) =>
  render(<RentalStatusCard rental={mk(o)} windowHours={5} nowIso={NOW} />)

beforeEach(() => vi.clearAllMocks())

describe('RentalStatusCard', () => {
  it('mercadopago em holding: Pagar agora e o prazo (BRT)', () => {
    show()
    expect(screen.getByRole('button', { name: 'Pagar agora' })).toBeTruthy()
    expect(screen.getByText(/Pague até 20:30 para garantir o horário/)).toBeTruthy()
  })

  it('pix manual sem comprovante: chave com Copiar, valor e campo do comprovante', () => {
    show({ payment_method: 'pix_manual', pixKey: 'chave@pix.com', pixOwner: 'Arena X' })
    expect(screen.getByText('chave@pix.com')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Copiar' })).toBeTruthy()
    expect(screen.getAllByText('R$ 80,00').length).toBeGreaterThan(0)
    expect(screen.getByLabelText('Comprovante do PIX')).toBeTruthy()
  })

  it('pix manual com comprovante: em análise', () => {
    show({ payment_method: 'pix_manual', receipt_uploaded_at: '2026-12-14T11:30:00Z', hold_until: null })
    expect(screen.getByText('Comprovante em análise. O horário fica seu até a arena conferir.')).toBeTruthy()
    expect(screen.queryByLabelText('Comprovante do PIX')).toBeNull()
  })

  it('confirmada na arena: Pagar na arena', () => {
    show({ status: 'confirmed', payment_method: 'on_site', hold_until: null })
    expect(screen.getAllByText('Pagar na arena').length).toBeGreaterThan(0)
  })

  it('Cancelar reserva abre a confirmação com o aviso do prazo', async () => {
    show({ status: 'confirmed', payment_method: 'on_site', hold_until: null })
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar reserva' }))
    const notice = rentalCancelNotice(mk() as never, 0, 5, NOW)
    expect(await screen.findByText(notice)).toBeTruthy()
    expect(cancelRentalAsBooker).not.toHaveBeenCalled()
  })

  it('confirmando o cancelamento chama a action', async () => {
    cancelRentalAsBooker.mockResolvedValue({})
    show({ status: 'confirmed', payment_method: 'on_site', hold_until: null })
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar reserva' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Sim, cancelar' }))
    await waitFor(() => expect(cancelRentalAsBooker).toHaveBeenCalledWith('r1'))
  })

  it('estorno pendente sem chave: pede a chave PIX da devolução', () => {
    show({
      status: 'cancelled', payment_status: 'paid',
      refund: {
        id: 'f1', amount_cents: 8000, status: 'pendente', pix_key: null, pix_owner: null,
        kind: 'rental', cause: 'aluno_cancelou', rental: null, slot: null, label: 'x',
      },
    })
    expect(screen.getByLabelText('Chave PIX para receber a devolução')).toBeTruthy()
  })
})
