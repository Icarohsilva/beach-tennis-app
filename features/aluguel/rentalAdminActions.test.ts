// features/aluguel/rentalAdminActions.test.ts
// As actions da dona sobre um aluguel que já existe: comprovante, baixa e cancelamento.
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ getStaffContext: vi.fn(), createAdminClient: vi.fn() }))
vi.mock('@/lib/billing/courtsAddonAccess', () => ({ courtsAddonError: vi.fn().mockResolvedValue(null) }))
vi.mock('@/lib/billing/access', () => ({ getPlatformAccess: vi.fn().mockResolvedValue({ allowed: true }) }))
vi.mock('@/lib/notifications/dispatch', () => ({ notifyUsers: vi.fn() }))
vi.mock('./refunds', () => ({ openRefundForRental: vi.fn() }))
vi.mock('./coupons', async () => ({
  releaseCouponUse: vi.fn(),
  isDeadlock: (e: { code?: string } | null) => e?.code === '40P01',
}))

import {
  cancelRentalAsArena,
  confirmRentalReceipt,
  markRentalPaidOnSite,
  rejectRentalReceipt,
} from './adminActions'
import { createAdminClient, getStaffContext } from '@/lib/supabase/server'
import { notifyUsers } from '@/lib/notifications/dispatch'
import { openRefundForRental } from './refunds'
import { releaseCouponUse } from './coupons'

type Row = Record<string, unknown>
interface Op { table: string; kind: 'update'; row: Row; eqs: Array<[string, unknown]> }

let rental: Row | null
let updateHit: boolean
let payRows: boolean
let payError: { message: string } | null
let ops: Op[]
let rentalSelectEqs: Array<[string, unknown]>

function fakeAdmin() {
  return {
    from(table: string) {
      const eqs: Array<[string, unknown]> = []
      let op: Op | null = null
      const b: Record<string, unknown> = {}
      for (const m of ['in', 'not', 'is']) b[m] = () => b
      b.eq = (k: string, v: unknown) => { eqs.push([k, v]); return b }
      b.select = () => b
      b.update = (row: Row) => { op = { table, kind: 'update', row, eqs }; ops.push(op); return b }
      b.maybeSingle = () => {
        if (op) return Promise.resolve({ data: table === 'rentals' && updateHit ? { id: 'r1' } : null, error: null })
        if (table === 'rentals') rentalSelectEqs = eqs
        return Promise.resolve({ data: table === 'rentals' ? rental : null, error: null })
      }
      b.then = (ok: (v: unknown) => unknown) =>
        Promise.resolve({ data: op && table === 'payments' && payRows ? [{ id: 'p1' }] : null, error: op && table === 'payments' ? payError : null }).then(ok)
      return b
    },
  }
}

const base = (over: Row = {}): Row => ({
  id: 'r1', organization_id: 'o1', space_id: 's1', date: '2026-12-14', start_time: '18:00:00', end_time: '19:30:00',
  status: 'holding', origin: 'online', booker_id: 'b1', customer_name: 'Maria', customer_phone: '31999990000',
  base_cents: 12000, discount_cents: 0, total_cents: 12000, wallet_cents: 0, coupon_id: null,
  payment_method: 'pix_manual', payment_status: 'pending', receipt_uploaded_at: '2026-12-12T10:00:00Z',
  cancel_cause: null, cancelled_at: null,
  spaces: { name: 'Quadra 1', number: 1 }, organizations: { slug: 'arena' },
  ...over,
})

beforeEach(() => {
  rental = base()
  updateHit = true
  payRows = true
  payError = null
  ops = []
  rentalSelectEqs = []
  vi.clearAllMocks()
  vi.mocked(getStaffContext).mockResolvedValue({ userId: 'owner', organizationId: 'o1', isOwner: true })
  vi.mocked(createAdminClient).mockReturnValue(fakeAdmin() as never)
  vi.mocked(openRefundForRental).mockResolvedValue({
    eligibility: { due: true, amountCents: 12000, walletRestoreCents: 0 }, refundId: 'ref1', walletRestoredCents: 0,
  })
})

describe('autorização e escopo', () => {
  it('professor é recusado', async () => {
    vi.mocked(getStaffContext).mockResolvedValue({ userId: 'u', organizationId: 'o1', isOwner: false })
    expect(await confirmRentalReceipt('r1')).toEqual({ error: 'Só o dono pode mexer no aluguel.' })
    expect(await markRentalPaidOnSite('r1', 'dinheiro')).toEqual({ error: 'Só o dono pode mexer no aluguel.' })
    expect(ops).toEqual([])
  })

  it('lê o aluguel escopado pela academia (id de outra academia = não encontrado)', async () => {
    rental = null
    expect(await confirmRentalReceipt('r1')).toEqual({ error: 'Aluguel não encontrado.' })
    expect(rentalSelectEqs).toContainEqual(['organization_id', 'o1'])
  })

  it('funciona sem o adicional (aluguel feito continua valendo)', async () => {
    const { courtsAddonError } = await import('@/lib/billing/courtsAddonAccess')
    vi.mocked(courtsAddonError).mockResolvedValue('bloqueado')
    expect(await confirmRentalReceipt('r1')).toEqual({})
  })
})

describe('confirmRentalReceipt', () => {
  it('aluguel confirmado não aguarda comprovante', async () => {
    rental = base({ status: 'confirmed' })
    expect(await confirmRentalReceipt('r1')).toEqual({ error: 'Esse aluguel não está aguardando comprovante.' })
  })

  it('sem comprovante enviado também recusa', async () => {
    rental = base({ receipt_uploaded_at: null })
    expect((await confirmRentalReceipt('r1')).error).toMatch(/não está aguardando comprovante/)
  })

  it('confirma, liquida no aluguel, paga o payments do PIX e avisa', async () => {
    expect(await confirmRentalReceipt('r1')).toEqual({})
    const r = ops.find((o) => o.table === 'rentals')!
    expect(r.row).toMatchObject({ status: 'confirmed', payment_status: 'paid', paid_method: 'pix', paid_by: 'owner', hold_until: null })
    expect(r.eqs).toContainEqual(['organization_id', 'o1'])
    const p = ops.find((o) => o.table === 'payments')!
    expect(p.row).toMatchObject({ status: 'paid', settled_method: 'pix' })
    expect(p.eqs).toContainEqual(['gateway', 'pix_manual'])
    expect(notifyUsers).toHaveBeenCalledOnce()
  })

  it('PIX sem linha de pagamento para atualizar vira erro', async () => {
    payRows = false
    expect((await confirmRentalReceipt('r1')).error).toMatch(/registro do pagamento falhou/)
  })

  it('perdeu a corrida: não mexe em payments', async () => {
    updateHit = false
    expect((await confirmRentalReceipt('r1')).error).toMatch(/mudou de estado/)
    expect(ops.some((o) => o.table === 'payments')).toBe(false)
  })
})

describe('rejectRentalReceipt', () => {
  it('exige motivo', async () => {
    expect(await rejectRentalReceipt('r1', '  ')).toEqual({ error: 'Informe o motivo da recusa.' })
    expect(ops).toEqual([])
  })

  it('cancela como arena_cancelou, falha o pagamento pendente, devolve cupom e abre o estorno', async () => {
    rental = base({ coupon_id: 'c1' })
    expect(await rejectRentalReceipt('r1', 'valor não bate')).toEqual({})
    const r = ops.find((o) => o.table === 'rentals')!
    expect(r.row).toMatchObject({ status: 'cancelled', cancel_cause: 'arena_cancelou', cancel_reason: 'valor não bate' })
    expect(ops.find((o) => o.table === 'payments')!.row).toEqual({ status: 'failed' })
    expect(releaseCouponUse).toHaveBeenCalledWith(expect.anything(), 'c1')
    expect(openRefundForRental).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      cause: 'arena_cancelou', releasedHold: true,
    }))
    expect(notifyUsers).toHaveBeenCalledOnce()
  })

  it('só vale para holding + PIX com comprovante', async () => {
    rental = base({ payment_method: 'on_site', receipt_uploaded_at: null })
    expect((await rejectRentalReceipt('r1', 'x')).error).toMatch(/não está aguardando comprovante/)
  })
})

describe('markRentalPaidOnSite', () => {
  const onSite = (over: Row = {}) => base({ status: 'confirmed', payment_method: 'on_site', receipt_uploaded_at: null, ...over })

  it('aluguel já pago', async () => {
    rental = onSite({ payment_status: 'paid' })
    expect(await markRentalPaidOnSite('r1', 'dinheiro')).toEqual({ error: 'Esse aluguel já está pago.' })
  })

  it('só pagamento na arena', async () => {
    rental = onSite({ payment_method: 'mercadopago' })
    expect((await markRentalPaidOnSite('r1', 'dinheiro')).error).toMatch(/não é pago na arena/)
  })

  it('liquida no aluguel e marca a cobrança on_site como paga (settled_*)', async () => {
    rental = onSite()
    expect(await markRentalPaidOnSite('r1', 'maquininha')).toEqual({})
    const r = ops.find((o) => o.table === 'rentals')!
    expect(r.row).toMatchObject({ payment_status: 'paid', paid_method: 'maquininha', paid_by: 'owner' })
    const p = ops.find((o) => o.table === 'payments')!
    expect(p.row).toMatchObject({ status: 'paid', settled_by: 'owner', settled_method: 'maquininha' })
    expect(p.eqs).toContainEqual(['gateway', 'on_site'])
  })

  it('baixa e depois cancelamento pela arena: devolve por fora, sem estorno PIX devido', async () => {
    rental = onSite()
    await markRentalPaidOnSite('r1', 'dinheiro')
    rental = onSite({ payment_status: 'paid' })
    vi.mocked(openRefundForRental).mockResolvedValue({
      eligibility: { due: false, amountCents: 0, walletRestoreCents: 0 }, refundId: null, walletRestoredCents: 0,
    })
    const r = await cancelRentalAsArena('r1', 'chuva')
    expect(r.offAppCents).toBe(12000)
    expect(r.refund?.amountCents).toBe(0)
  })

  it('falha ao atualizar a cobrança da arena aparece como erro', async () => {
    rental = onSite()
    payError = { message: 'db' }
    expect((await markRentalPaidOnSite('r1', 'dinheiro')).error).toMatch(/cobrança na arena não foi atualizada/)
  })

  it('forma de pagamento inválida', async () => {
    rental = onSite()
    expect((await markRentalPaidOnSite('r1', 'online' as never)).error).toBe('Forma de pagamento inválida.')
  })
})

describe('cancelRentalAsArena', () => {
  it('comprovante em análise: recusa cancelar e não toca em nada (recusar é pelo rejectRentalReceipt)', async () => {
    rental = base() // holding + PIX manual + comprovante enviado
    const r = await cancelRentalAsArena('r1', 'chuva')
    expect(r.error).toMatch(/comprovante em análise/)
    expect(ops).toEqual([])
    expect(openRefundForRental).not.toHaveBeenCalled()
    // O caminho certo segue funcionando para o mesmo aluguel.
    expect(await rejectRentalReceipt('r1', 'valor não bate')).toEqual({})
  })

  it('PIX sem comprovante enviado ainda pode ser cancelado', async () => {
    rental = base({ receipt_uploaded_at: null })
    expect((await cancelRentalAsArena('r1', 'chuva')).error).toBeUndefined()
  })

  it('exige motivo', async () => {
    rental = base({ status: 'confirmed', payment_status: 'paid' })
    expect((await cancelRentalAsArena('r1', '')).error).toBe('Informe o motivo do cancelamento.')
  })

  it('abre o estorno com arena_cancelou e avisa quem reservou', async () => {
    rental = base({ status: 'confirmed', payment_status: 'paid' })
    const r = await cancelRentalAsArena('r1', 'chuva')
    expect(r).toEqual({ error: undefined, refund: { amountCents: 12000, walletRestoredCents: 0 }, offAppCents: 0 })
    expect(openRefundForRental).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ cause: 'arena_cancelou', releasedHold: false }))
    expect(vi.mocked(notifyUsers).mock.calls[0][1]).toMatchObject({ recipients: [{ userId: 'b1' }] })
  })

  it('aluguel de balcão já pago na arena devolve offAppCents e não abre estorno devido', async () => {
    rental = base({ status: 'confirmed', origin: 'counter', booker_id: null, payment_method: 'on_site', payment_status: 'paid' })
    vi.mocked(openRefundForRental).mockResolvedValue({
      eligibility: { due: false, amountCents: 0, walletRestoreCents: 0 }, refundId: null, walletRestoredCents: 0,
    })
    const r = await cancelRentalAsArena('r1', 'manutenção')
    expect(r.offAppCents).toBe(12000)
    expect(notifyUsers).not.toHaveBeenCalled()
  })

  it('estorno que não grava: o aluguel já cancelou, o erro aparece', async () => {
    rental = base({ status: 'confirmed', payment_status: 'paid' })
    vi.mocked(openRefundForRental).mockRejectedValue(new Error('insert falhou'))
    const r = await cancelRentalAsArena('r1', 'chuva')
    expect(r.error).toMatch(/Refazer estorno/)
    expect(ops.find((o) => o.table === 'rentals')!.row).toMatchObject({ status: 'cancelled' })
  })

  it('já cancelado pelo jogador: refaz o estorno com a causa real e a hora do cancelamento', async () => {
    rental = base({ status: 'cancelled', cancel_cause: 'aluno_cancelou', cancelled_at: '2026-12-13T12:00:00Z', payment_status: 'paid' })
    const r = await cancelRentalAsArena('r1', '')
    expect(r.error).toBeUndefined()
    expect(openRefundForRental).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      cause: 'aluno_cancelou', nowIso: '2026-12-13T12:00:00Z',
    }))
    expect(ops.some((o) => o.table === 'rentals')).toBe(false)
    expect(notifyUsers).not.toHaveBeenCalled()
  })

  it('refazer estorno que lança volta como erro', async () => {
    rental = base({ status: 'cancelled', cancel_cause: 'arena_cancelou' })
    vi.mocked(openRefundForRental).mockRejectedValue(new Error('x'))
    expect((await cancelRentalAsArena('r1', '')).error).toMatch(/registrar o estorno/)
  })

  it('expirado não cancela', async () => {
    rental = base({ status: 'expired' })
    expect((await cancelRentalAsArena('r1', 'x')).error).toBe('Esse aluguel expirou.')
  })
})
