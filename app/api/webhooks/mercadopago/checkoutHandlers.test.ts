// app/api/webhooks/mercadopago/checkoutHandlers.test.ts
// O ramo do aluguel de quadra no webhook do Checkout Pro. O que pode dar errado custa
// dinheiro de quem pagou: pagamento atrasado sem estorno, aluguel que a dona já baixou
// recebendo de novo sem estorno, e o segundo pagamento da mesma cobrança sumindo em
// silêncio.
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn(), captureException: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createAdminClient: vi.fn() }))
vi.mock('@/lib/billing/gatewayAccounts', () => ({ getMpAccount: vi.fn() }))
vi.mock('@/lib/billing/mpClient', () => ({ mpGetPayment: vi.fn() }))
vi.mock('@/features/dayuse/refunds', () => ({ openRefundForBooking: vi.fn() }))
vi.mock('@/features/aluguel/refunds', () => ({ openRefundForRental: vi.fn() }))
vi.mock('@/lib/notifications/dispatch', () => ({ notifyUsers: vi.fn() }))

import * as Sentry from '@sentry/nextjs'
import { handleOrgCheckoutPayment } from './checkoutHandlers'
import { createAdminClient } from '@/lib/supabase/server'
import { getMpAccount } from '@/lib/billing/gatewayAccounts'
import { mpGetPayment } from '@/lib/billing/mpClient'
import { openRefundForRental } from '@/features/aluguel/refunds'
import { notifyUsers } from '@/lib/notifications/dispatch'

interface World {
  payment: Record<string, unknown>
  /** Lido de novo depois de um 'noop' (corrida com outra entrega). */
  paymentAfter?: Record<string, unknown>
  rental: Record<string, unknown> | null
  rpcResults: Array<{ data: unknown; error: { message: string; code?: string } | null }>
}

let world: World
let rpcCalls: Array<{ fn: string; args: Record<string, unknown> }>

function fakeAdmin() {
  let paymentReads = 0
  const from = (table: string) => {
    const b: Record<string, unknown> = {}
    for (const m of ['select', 'eq']) b[m] = () => b
    b.maybeSingle = () => {
      if (table === 'payments') {
        paymentReads += 1
        const row = paymentReads > 1 && world.paymentAfter ? world.paymentAfter : world.payment
        return Promise.resolve({ data: row, error: null })
      }
      if (table === 'rentals') return Promise.resolve({ data: world.rental, error: null })
      return Promise.resolve({ data: null, error: null })
    }
    return b
  }
  const rpc = (fn: string, args: Record<string, unknown>) => {
    rpcCalls.push({ fn, args })
    return Promise.resolve(world.rpcResults.shift() ?? { data: 'noop', error: null })
  }
  return { from, rpc }
}

const PAYMENT = {
  id: 'pay1',
  organization_id: 'o1',
  student_id: 'u1',
  status: 'pending',
  type: 'court_rental',
  amount: 80,
  credits_qty: null,
  dayuse_booking_id: null,
  session_id: null,
  tournament_entry_id: null,
  rental_id: 'r1',
  gateway_payment_id: null,
}

const RENTAL = {
  id: 'r1',
  booker_id: 'u1',
  date: '2026-12-20',
  start_time: '18:00:00',
  end_time: '19:00:00',
}

beforeEach(() => {
  world = { payment: { ...PAYMENT }, rental: { ...RENTAL }, rpcResults: [] }
  rpcCalls = []
  vi.mocked(createAdminClient).mockReturnValue(fakeAdmin() as never)
  vi.mocked(getMpAccount).mockResolvedValue({ accessToken: 'tok' } as never)
  vi.mocked(mpGetPayment).mockResolvedValue({
    id: 555, status: 'approved', external_reference: 'pay1', transaction_amount: 80,
  } as never)
  vi.mocked(openRefundForRental).mockReset()
  vi.mocked(openRefundForRental).mockResolvedValue({
    eligibility: { due: true, amountCents: 8000, walletRestoreCents: 0 },
    refundId: 'ref1',
    walletRestoredCents: 0,
  })
  vi.mocked(notifyUsers).mockReset()
  vi.mocked(Sentry.captureMessage).mockClear()
})

describe('handleOrgCheckoutPayment — court_rental', () => {
  it('chama record_rental_checkout_payment com o pagamento e o id do MP', async () => {
    world.rpcResults = [{ data: 'confirmed', error: null }]
    await handleOrgCheckoutPayment('555', 'o1')
    expect(rpcCalls).toEqual([{
      fn: 'record_rental_checkout_payment',
      args: { p_payment_id: 'pay1', p_gateway_payment_id: '555' },
    }])
  })

  it("'confirmed': não abre estorno e avisa quem reservou", async () => {
    world.rpcResults = [{ data: 'confirmed', error: null }]
    await handleOrgCheckoutPayment('555', 'o1')
    expect(openRefundForRental).not.toHaveBeenCalled()
    expect(notifyUsers).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      orgId: 'o1',
      recipients: [{ userId: 'u1' }],
      type: 'rental_confirmed',
    }))
  })

  it("'confirmed' com o aviso falhando não derruba o webhook", async () => {
    world.rpcResults = [{ data: 'confirmed', error: null }]
    vi.mocked(notifyUsers).mockRejectedValue(new Error('push caiu'))
    await expect(handleOrgCheckoutPayment('555', 'o1')).resolves.toBeUndefined()
  })

  it("'late': abre o estorno como arena_cancelou", async () => {
    world.rpcResults = [{ data: 'late', error: null }]
    await handleOrgCheckoutPayment('555', 'o1')
    expect(openRefundForRental).toHaveBeenCalledWith(expect.anything(), {
      orgId: 'o1', rentalId: 'r1', cause: 'arena_cancelou',
    })
  })

  it("'late' com o aluguel apagado (rental_id nulo) registra erro em vez de sumir", async () => {
    world.rpcResults = [{ data: 'late', error: null }]
    world.payment = { ...PAYMENT, rental_id: null }
    await handleOrgCheckoutPayment('555', 'o1')
    expect(openRefundForRental).not.toHaveBeenCalled()
    expect(Sentry.captureMessage).toHaveBeenCalledWith(
      expect.stringContaining('aluguel'),
      expect.objectContaining({ level: 'error' }),
    )
  })

  it('deadlock (40P01) no RPC: tenta mais uma vez', async () => {
    world.rpcResults = [
      { data: null, error: { message: 'deadlock detected', code: '40P01' } },
      { data: 'confirmed', error: null },
    ]
    await handleOrgCheckoutPayment('555', 'o1')
    expect(rpcCalls).toHaveLength(2)
    expect(notifyUsers).toHaveBeenCalled()
  })

  it('deadlock nas duas tentativas lança (o MP reentrega)', async () => {
    world.rpcResults = [
      { data: null, error: { message: 'deadlock detected', code: '40P01' } },
      { data: null, error: { message: 'deadlock detected', code: '40P01' } },
    ]
    await expect(handleOrgCheckoutPayment('555', 'o1')).rejects.toThrow(/record_rental_checkout_payment/)
  })

  it('outro erro do RPC lança sem nova tentativa', async () => {
    world.rpcResults = [{ data: null, error: { message: 'boom' } }]
    await expect(handleOrgCheckoutPayment('555', 'o1')).rejects.toThrow(/boom/)
    expect(rpcCalls).toHaveLength(1)
  })

  it('reentrega do MESMO pagamento que confirmou o aluguel: nada acontece, sem alarme', async () => {
    world.payment = { ...PAYMENT, status: 'paid', gateway_payment_id: '555' }
    world.rental = { ...RENTAL, status: 'confirmed', paid_method: 'online' }
    await handleOrgCheckoutPayment('555', 'o1')
    expect(rpcCalls).toHaveLength(0)
    expect(openRefundForRental).not.toHaveBeenCalled()
    expect(Sentry.captureMessage).not.toHaveBeenCalled()
  })

  it('reentrega do pagamento atrasado (aluguel expirado): refaz o estorno perdido', async () => {
    world.payment = { ...PAYMENT, status: 'paid', gateway_payment_id: '555' }
    world.rental = { ...RENTAL, status: 'expired', paid_method: null }
    await handleOrgCheckoutPayment('555', 'o1')
    expect(rpcCalls).toHaveLength(0)
    expect(openRefundForRental).toHaveBeenCalledWith(expect.anything(), {
      orgId: 'o1', rentalId: 'r1', cause: 'arena_cancelou',
    })
  })

  it('reentrega com aluguel cancelado pelo jogador DEPOIS de pago online: não reabre como arena', async () => {
    // O cancelamento dele já passou pela janela; reabrir como arena_cancelou devolveria o
    // que a janela negou.
    world.payment = { ...PAYMENT, status: 'paid', gateway_payment_id: '555' }
    world.rental = { ...RENTAL, status: 'cancelled', paid_method: 'online' }
    await handleOrgCheckoutPayment('555', 'o1')
    expect(openRefundForRental).not.toHaveBeenCalled()
  })

  it("'late' com o estorno falhando lança (o MP reentrega e a reentrega refaz)", async () => {
    world.rpcResults = [{ data: 'late', error: null }]
    vi.mocked(openRefundForRental).mockRejectedValue(new Error('estorno não registrado'))
    await expect(handleOrgCheckoutPayment('555', 'o1')).rejects.toThrow('estorno não registrado')
  })

  it('SEGUNDO pagamento do MP para a mesma cobrança (outro id): alarme para a arena devolver', async () => {
    // resumeRentalCheckout cria mais de uma preferência para o mesmo payments.id; quem
    // paga duas vezes não pode ter o segundo pagamento descartado em silêncio.
    world.payment = { ...PAYMENT, status: 'paid', gateway_payment_id: '444' }
    await handleOrgCheckoutPayment('555', 'o1')
    expect(rpcCalls).toHaveLength(0)
    expect(Sentry.captureMessage).toHaveBeenCalledWith(
      expect.stringContaining('duplicado'),
      expect.objectContaining({
        level: 'error',
        extra: expect.objectContaining({ payment: 'pay1', registrado: '444', recebido: '555' }),
      }),
    )
  })

  it("'noop' por corrida (outra entrega gravou outro id no meio): alarme também", async () => {
    world.rpcResults = [{ data: 'noop', error: null }]
    world.paymentAfter = { ...PAYMENT, status: 'paid', gateway_payment_id: '444' }
    await handleOrgCheckoutPayment('555', 'o1')
    expect(Sentry.captureMessage).toHaveBeenCalledWith(
      expect.stringContaining('duplicado'),
      expect.objectContaining({ level: 'error' }),
    )
  })

  it("'noop' da reentrega do mesmo id não alarma", async () => {
    world.rpcResults = [{ data: 'noop', error: null }]
    world.paymentAfter = { ...PAYMENT, status: 'paid', gateway_payment_id: '555' }
    await handleOrgCheckoutPayment('555', 'o1')
    expect(Sentry.captureMessage).not.toHaveBeenCalled()
    expect(openRefundForRental).not.toHaveBeenCalled()
  })

  it('valor menor que o esperado não registra nada', async () => {
    vi.mocked(mpGetPayment).mockResolvedValue({
      id: 555, status: 'approved', external_reference: 'pay1', transaction_amount: 10,
    } as never)
    await handleOrgCheckoutPayment('555', 'o1')
    expect(rpcCalls).toHaveLength(0)
  })
})
