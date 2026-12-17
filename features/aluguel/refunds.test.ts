// features/aluguel/refunds.test.ts
// O estorno do aluguel mexe em dinheiro: quanto a academia deve (PIX) e quanto volta
// para a carteira. Os casos que custam caro: devolver duas vezes, abrir estorno para
// aluguel de balcão (sem conta para receber), e — o caso do pagamento em dobro — mexer
// num aluguel que continua valendo.
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createAdminClient: vi.fn() }))
vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn() }))
vi.mock('@/features/wallet/spendWallet', () => ({
  refundWalletSpend: vi.fn().mockResolvedValue({ balanceCents: 2000 }),
}))

import { expireStaleRentals } from './expire'
import { getRentalPayment, openRefundForRental } from './refunds'
import { refundWalletSpend } from '@/features/wallet/spendWallet'
import * as Sentry from '@sentry/nextjs'

interface RentalRow {
  id: string
  organization_id: string
  booker_id: string | null
  status: string
  date: string
  start_time: string
  created_at: string
  refund_pix_key: string | null
  refund_pix_owner: string | null
  paid_method: string | null
}

interface Opts {
  rental?: Partial<RentalRow> | null
  /** payments pagos do aluguel: valor em REAIS e o id do gateway (null = baixa manual). */
  paid?: Array<{ amount: number; gateway_payment_id: string | null }>
  walletSpends?: number[]
  windowHours?: string | null
  duplicateRefund?: boolean
  existingRefundId?: string
  existingAmountCents?: number
  rpcResult?: { data: unknown; error: { message: string } | null }
}

const RENTAL: RentalRow = {
  id: 'r1',
  organization_id: 'org-1',
  booker_id: 'u1',
  status: 'cancelled',
  date: '2026-12-20',
  start_time: '18:00:00',
  created_at: '2026-12-17T12:00:00Z',
  refund_pix_key: '11999990000',
  refund_pix_owner: 'Maria',
  paid_method: 'online',
}

function makeClient(opts: Opts = {}) {
  const inserted: Record<string, unknown>[] = []
  const filters: Record<string, Record<string, unknown>> = {}
  const rpcCalls: Array<{ fn: string; args: unknown }> = []

  const from = vi.fn((table: string) => {
    const f: Record<string, unknown> = {}
    filters[table] = f
    const b: Record<string, unknown> = {}
    b.select = () => b
    b.eq = (k: string, v: unknown) => {
      f[k] = v
      return b
    }
    b.neq = (k: string, v: unknown) => {
      f[`neq:${k}`] = v
      return b
    }
    if (table === 'rentals') {
      b.maybeSingle = () => Promise.resolve({
        data: opts.rental === null ? null : { ...RENTAL, ...(opts.rental ?? {}) },
        error: null,
      })
      return b
    }
    if (table === 'payments') {
      b.then = (ok: (v: unknown) => unknown) =>
        Promise.resolve({ data: opts.paid ?? [], error: null }).then(ok)
      return b
    }
    if (table === 'wallet_transactions') {
      b.then = (ok: (v: unknown) => unknown) =>
        Promise.resolve({
          data: (opts.walletSpends ?? []).map((amount_cents) => ({ amount_cents })),
          error: null,
        }).then(ok)
      return b
    }
    if (table === 'system_settings') {
      b.maybeSingle = () => Promise.resolve({
        data: opts.windowHours == null ? null : { value: opts.windowHours },
        error: null,
      })
      return b
    }
    if (table === 'dayuse_refunds') {
      b.insert = (row: Record<string, unknown>) => {
        inserted.push(row)
        return {
          select: () => ({
            single: () => Promise.resolve(
              opts.duplicateRefund
                ? { data: null, error: { message: 'duplicate key value violates unique constraint', code: '23505' } }
                : { data: { id: 'refund-novo' }, error: null },
            ),
          }),
        }
      }
      b.maybeSingle = () => Promise.resolve({
        data: opts.existingRefundId
          ? { id: opts.existingRefundId, amount_cents: opts.existingAmountCents ?? 0 }
          : null,
        error: null,
      })
      return b
    }
    throw new Error(`tabela inesperada: ${table}`)
  })

  const rpc = vi.fn((fn: string, args: unknown) => {
    rpcCalls.push({ fn, args })
    return Promise.resolve(opts.rpcResult ?? { data: 2, error: null })
  })

  return { client: { from, rpc } as never, inserted, filters, rpcCalls }
}

// 18/12 10h BRT: dois dias antes do jogo, dentro de qualquer janela.
const NOW = '2026-12-18T13:00:00Z'

beforeEach(() => {
  vi.mocked(refundWalletSpend).mockClear()
})

describe('getRentalPayment', () => {
  it('soma só pagamento confirmado do aluguel e o gasto da carteira em módulo', async () => {
    const { client, filters } = makeClient({
      paid: [{ amount: 79.9, gateway_payment_id: 'mp-1' }],
      walletSpends: [-2000],
    })
    const r = await getRentalPayment(client, 'r1')
    expect(r).toMatchObject({ gatewayCents: 7990, walletCents: 2000 })
    expect(filters.payments).toMatchObject({ rental_id: 'r1', status: 'paid', 'neq:gateway': 'on_site' })
    // O débito da reserva, não a devolução (que tem origem 'rentals:reversal').
    expect(filters.wallet_transactions).toMatchObject({
      source_table: 'rentals', source_id: 'r1', reason: 'rental_booking',
    })
  })
})

describe('openRefundForRental', () => {
  it('arena cancela aluguel de R$ 80 (gateway) + R$ 20 (carteira): estorno de 8000, 2000 de volta', async () => {
    const { client, inserted } = makeClient({
      paid: [{ amount: 80, gateway_payment_id: 'mp-1' }],
      walletSpends: [-2000],
    })
    const r = await openRefundForRental(client, {
      orgId: 'org-1', rentalId: 'r1', cause: 'arena_cancelou', nowIso: NOW,
    })
    expect(r.refundId).toBe('refund-novo')
    expect(r.walletRestoredCents).toBe(2000)
    expect(r.eligibility).toMatchObject({ due: true, amountCents: 8000, walletRestoreCents: 2000 })
    expect(inserted[0]).toMatchObject({
      organization_id: 'org-1',
      rental_id: 'r1',
      booking_id: null,
      student_id: 'u1',
      amount_cents: 8000,
      cause: 'arena_cancelou',
      method: 'pix',
      status: 'pendente',
      pix_key: '11999990000',
      pix_owner: 'Maria',
    })
    // A carteira volta pela MESMA chave do vencimento no SQL ('rentals:reversal'):
    // as duas nunca devolvem em dobro.
    expect(refundWalletSpend).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      orgId: 'org-1',
      studentId: 'u1',
      cents: 2000,
      reason: 'rental_booking',
      sourceTable: 'rentals',
      sourceId: 'r1',
    }))
  })

  it('jogador cancela a 2h do início, janela de 5h, reserva de 3 dias atrás: nada é devido', async () => {
    const { client, inserted } = makeClient({
      paid: [{ amount: 80, gateway_payment_id: 'mp-1' }],
      walletSpends: [-2000],
      windowHours: '5',
    })
    // 20/12 16h BRT = 2h antes das 18h.
    const r = await openRefundForRental(client, {
      orgId: 'org-1', rentalId: 'r1', cause: 'aluno_cancelou', nowIso: '2026-12-20T19:00:00Z',
    })
    expect(r.eligibility.due).toBe(false)
    expect(r.refundId).toBeNull()
    expect(r.walletRestoredCents).toBe(0)
    expect(inserted).toHaveLength(0)
    expect(refundWalletSpend).not.toHaveBeenCalled()
  })

  it('aluguel de balcão (sem booker_id) não abre nada', async () => {
    const { client, inserted } = makeClient({
      rental: { booker_id: null },
      paid: [{ amount: 80, gateway_payment_id: null }],
    })
    const r = await openRefundForRental(client, {
      orgId: 'org-1', rentalId: 'r1', cause: 'arena_cancelou', nowIso: NOW,
    })
    expect(r).toEqual({
      eligibility: { due: false, amountCents: 0, walletRestoreCents: 0 },
      refundId: null,
      walletRestoredCents: 0,
    })
    expect(inserted).toHaveLength(0)
    expect(refundWalletSpend).not.toHaveBeenCalled()
  })

  it('aluguel de outra academia (ou inexistente) não abre nada', async () => {
    const { client, inserted } = makeClient({ rental: null })
    const r = await openRefundForRental(client, {
      orgId: 'org-1', rentalId: 'r1', cause: 'arena_cancelou', nowIso: NOW,
    })
    expect(r.refundId).toBeNull()
    expect(inserted).toHaveLength(0)
  })

  it('segunda chamada devolve o mesmo refundId, com o valor GRAVADO', async () => {
    const { client } = makeClient({
      paid: [{ amount: 80, gateway_payment_id: 'mp-1' }],
      duplicateRefund: true,
      existingRefundId: 'refund-antigo',
      existingAmountCents: 6000,
    })
    const r = await openRefundForRental(client, {
      orgId: 'org-1', rentalId: 'r1', cause: 'arena_cancelou', nowIso: NOW,
    })
    expect(r.refundId).toBe('refund-antigo')
    expect(r.eligibility).toMatchObject({ due: true, amountCents: 6000 })
  })

  it('insert do estorno falhando sem estorno existente: Sentry com o aluguel e lança', async () => {
    vi.mocked(Sentry.captureMessage).mockClear()
    const { client } = makeClient({
      paid: [{ amount: 80, gateway_payment_id: 'mp-1' }],
      duplicateRefund: true,
    })
    await expect(openRefundForRental(client, {
      orgId: 'org-1', rentalId: 'r1', cause: 'arena_cancelou', nowIso: NOW,
    })).rejects.toThrow(/r1/)
    expect(Sentry.captureMessage).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ level: 'error', extra: expect.objectContaining({ rentalId: 'r1' }) }),
    )
  })

  it('hold liberado pelo jogador devolve a carteira mesmo fora da janela (como o vencimento)', async () => {
    // Esperar o prazo vencer devolveria o saldo; cancelar antes não pode ser pior.
    const { client, inserted } = makeClient({
      paid: [],
      walletSpends: [-2000],
      windowHours: '5',
    })
    const r = await openRefundForRental(client, {
      orgId: 'org-1',
      rentalId: 'r1',
      cause: 'aluno_cancelou',
      nowIso: '2026-12-20T19:00:00Z',
      releasedHold: true,
    })
    expect(r.walletRestoredCents).toBe(2000)
    expect(r.refundId).toBeNull()
    expect(inserted).toHaveLength(0)
  })

  describe('aluguel que continua valendo (pago em dobro: baixa da dona + pagamento online)', () => {
    it('estorna só o pagamento online e não toca na carteira', async () => {
      const { client, inserted } = makeClient({
        rental: { status: 'confirmed', paid_method: 'pix' },
        paid: [{ amount: 60, gateway_payment_id: 'mp-9' }],
        walletSpends: [-2000],
      })
      const r = await openRefundForRental(client, {
        orgId: 'org-1', rentalId: 'r1', cause: 'arena_cancelou', nowIso: NOW,
      })
      expect(r.refundId).toBe('refund-novo')
      expect(inserted[0]).toMatchObject({ rental_id: 'r1', amount_cents: 6000 })
      expect(r.walletRestoredCents).toBe(0)
      expect(refundWalletSpend).not.toHaveBeenCalled()
    })

    it('baixa manual da própria linha de payments (sem id do gateway) não conta como online', async () => {
      const { client, inserted } = makeClient({
        rental: { status: 'confirmed', paid_method: 'pix' },
        paid: [{ amount: 60, gateway_payment_id: null }],
      })
      const r = await openRefundForRental(client, {
        orgId: 'org-1', rentalId: 'r1', cause: 'arena_cancelou', nowIso: NOW,
      })
      expect(r.refundId).toBeNull()
      expect(inserted).toHaveLength(0)
    })

    it('confirmado PELO pagamento online não estorna nada (é o pagamento que vale)', async () => {
      const { client, inserted } = makeClient({
        rental: { status: 'confirmed', paid_method: 'online' },
        paid: [{ amount: 60, gateway_payment_id: 'mp-1' }],
      })
      const r = await openRefundForRental(client, {
        orgId: 'org-1', rentalId: 'r1', cause: 'arena_cancelou', nowIso: NOW,
      })
      expect(r.refundId).toBeNull()
      expect(inserted).toHaveLength(0)
    })
  })
})

describe('expireStaleRentals', () => {
  it('chama expire_rental_holds com a academia e devolve quantos venceu', async () => {
    const { client, rpcCalls } = makeClient({ rpcResult: { data: 3, error: null } })
    await expect(expireStaleRentals(client, { orgId: 'org-1' })).resolves.toBe(3)
    expect(rpcCalls).toEqual([{ fn: 'expire_rental_holds', args: { p_org: 'org-1' } }])
  })

  it('sem academia varre a base inteira', async () => {
    const { client, rpcCalls } = makeClient()
    await expireStaleRentals(client, {})
    expect(rpcCalls[0].args).toEqual({ p_org: null })
  })

  it('erro do banco vira exceção (quem chama decide se segue)', async () => {
    const { client } = makeClient({ rpcResult: { data: null, error: { message: 'boom' } } })
    await expect(expireStaleRentals(client, {})).rejects.toThrow('boom')
  })
})
