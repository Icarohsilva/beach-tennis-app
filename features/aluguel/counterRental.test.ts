// features/aluguel/counterRental.test.ts
// Aluguel de balcão (createCounterRental): dono, preço da tabela, desconto avulso com motivo,
// baixa na hora e conflito com molde de aula.
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ getStaffContext: vi.fn(), createAdminClient: vi.fn() }))
vi.mock('@/lib/billing/courtsAddonAccess', () => ({ courtsAddonError: vi.fn().mockResolvedValue(null) }))
vi.mock('@/lib/billing/access', () => ({ getPlatformAccess: vi.fn().mockResolvedValue({ allowed: true }) }))
vi.mock('@/lib/notifications/dispatch', () => ({ notifyUsers: vi.fn() }))
vi.mock('./refunds', () => ({ openRefundForRental: vi.fn() }))
vi.mock('@/features/espacos/conflictQueries', async (orig) => ({
  ...(await orig<typeof import('@/features/espacos/conflictQueries')>()),
  findDateConflicts: vi.fn(),
}))

import { createCounterRental } from './adminActions'
import { createAdminClient, getStaffContext } from '@/lib/supabase/server'
import { findDateConflicts } from '@/features/espacos/conflictQueries'

const SPACE_ID = '3f2b8a52-6c1e-4b0a-9a55-0f6a2f6f1c11'
// 2026-12-14 é segunda-feira (dia 1)
const DATE = '2026-12-14'

interface World {
  space: Record<string, unknown> | null
  bands: Array<Record<string, unknown>>
  occupancies: Array<{ expires_at: string | null }>
  rpcError: { message: string } | null
}
let world: World
let rpc: ReturnType<typeof vi.fn>

function fakeAdmin() {
  rpc = vi.fn(async () => (world.rpcError ? { data: null, error: world.rpcError } : { data: 'rent-1', error: null }))
  return {
    rpc,
    from(table: string) {
      const b: Record<string, unknown> = {}
      for (const m of ['eq', 'select', 'overlaps']) b[m] = () => b
      b.maybeSingle = () => Promise.resolve({ data: table === 'spaces' ? world.space : null, error: null })
      b.then = (ok: (v: unknown) => unknown) =>
        Promise.resolve({
          data: table === 'space_prices' ? world.bands : table === 'space_occupancies' ? world.occupancies : [],
          error: null,
        }).then(ok)
      return b
    },
  }
}

const BAND = { day_of_week: 1, start_time: '08:00:00', end_time: '23:00:00', price_per_hour_cents: 12000 }

const input = (over: Record<string, unknown> = {}) => ({
  spaceId: SPACE_ID, date: DATE, start: '19:00', durationMin: 60,
  customerName: 'Carlos', customerPhone: null, discount: null, paid: null, manualBaseCents: null,
  ...over,
}) as Parameters<typeof createCounterRental>[0]

beforeEach(() => {
  vi.clearAllMocks()
  world = { space: { id: SPACE_ID, number: 2, kind: 'court', is_active: true }, bands: [BAND], occupancies: [], rpcError: null }
  vi.mocked(getStaffContext).mockResolvedValue({ userId: 'owner', organizationId: 'o1', isOwner: true } as never)
  vi.mocked(createAdminClient).mockReturnValue(fakeAdmin() as never)
  vi.mocked(findDateConflicts).mockResolvedValue([])
})

describe('createCounterRental', () => {
  it('professor é recusado', async () => {
    vi.mocked(getStaffContext).mockResolvedValue({ userId: 'u', organizationId: 'o1', isOwner: false } as never)
    expect(await createCounterRental(input())).toEqual({ error: 'Só o dono pode mexer no aluguel.' })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('grava pelo RPC de balcão, sem conta, pagar na arena', async () => {
    const r = await createCounterRental(input({ customerPhone: '31999990000' }))
    expect(r).toEqual({ rentalId: 'rent-1' })
    expect(rpc).toHaveBeenCalledWith('book_rental_atomic', expect.objectContaining({
      p_org: 'o1', p_space: SPACE_ID, p_origin: 'counter', p_status: 'confirmed', p_booker: null,
      p_customer_phone: '(31) 99999-0000', p_base_cents: 12000, p_discount_cents: 0,
      p_payment_method: 'on_site', p_payment_status: 'pending', p_paid_method: null,
      p_end: '20:00', p_created_by: 'owner', p_wallet_cents: 0, p_coupon: null,
    }))
  })

  it('nome obrigatório e telefone, se vier, válido', async () => {
    expect(await createCounterRental(input({ customerName: '  ' }))).toEqual({ error: 'Informe o nome do cliente.' })
    const bad = await createCounterRental(input({ customerPhone: '123' }))
    expect(bad.error).toBeTruthy()
    expect(rpc).not.toHaveBeenCalled()
  })

  it('desconto sem motivo é recusado', async () => {
    const r = await createCounterRental(input({ discount: { kind: 'percent', value: 10, reason: ' ' } }))
    expect(r).toEqual({ error: 'Diga o motivo do desconto.' })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('desconto avulso entra como admin, com motivo', async () => {
    await createCounterRental(input({ durationMin: 90, discount: { kind: 'percent', value: 10, reason: 'Amigo da casa' } }))
    expect(rpc).toHaveBeenCalledWith('book_rental_atomic', expect.objectContaining({
      p_base_cents: 18000, p_discount_cents: 1800, p_discount_source: 'admin', p_discount_reason: 'Amigo da casa',
    }))
  })

  it('"Já pago" grava a baixa e o método', async () => {
    await createCounterRental(input({ paid: { method: 'pix' } }))
    expect(rpc).toHaveBeenCalledWith('book_rental_atomic', expect.objectContaining({
      p_payment_method: 'on_site', p_payment_status: 'paid', p_paid_method: 'pix',
    }))
  })

  it('total zero vira gratuito, sem baixa', async () => {
    await createCounterRental(input({ discount: { kind: 'percent', value: 100, reason: 'Cortesia' }, paid: { method: 'dinheiro' } }))
    expect(rpc).toHaveBeenCalledWith('book_rental_atomic', expect.objectContaining({
      p_payment_method: 'free', p_payment_status: 'not_required', p_paid_method: null,
    }))
  })

  it('sem faixa e sem valor manual pede o valor; com valor manual grava', async () => {
    world.bands = []
    expect(await createCounterRental(input())).toEqual({ error: 'Informe o valor do aluguel.' })
    await createCounterRental(input({ manualBaseCents: 9000 }))
    expect(rpc).toHaveBeenCalledWith('book_rental_atomic', expect.objectContaining({ p_base_cents: 9000 }))
  })

  it('valor manual acima de R$ 5.000,00 é recusado', async () => {
    world.bands = []
    expect((await createCounterRental(input({ manualBaseCents: 500_001 }))).error).toMatch(/passa de R\$ 5\.000,00/)
    expect(rpc).not.toHaveBeenCalled()
    await createCounterRental(input({ manualBaseCents: 500_000 }))
    expect(rpc).toHaveBeenCalledWith('book_rental_atomic', expect.objectContaining({ p_base_cents: 500_000 }))
  })

  it('com faixa, o valor manual é ignorado', async () => {
    await createCounterRental(input({ manualBaseCents: 1 }))
    expect(rpc).toHaveBeenCalledWith('book_rental_atomic', expect.objectContaining({ p_base_cents: 12000 }))
  })

  it('molde de aula no horário devolve conflitos sem gravar; com allowConflicts grava', async () => {
    vi.mocked(findDateConflicts).mockResolvedValue([
      { date: DATE, start: '19:00', end: '20:00', spaceLabel: 'Quadra 2', label: 'Turma A' },
    ])
    const first = await createCounterRental(input())
    expect(first.conflicts).toHaveLength(1)
    expect(rpc).not.toHaveBeenCalled()
    const second = await createCounterRental(input({ allowConflicts: true }))
    expect(second).toEqual({ rentalId: 'rent-1' })
    expect(rpc).toHaveBeenCalledTimes(1)
  })

  it('ocupação viva (inclusive forçada) recusa com mensagem legível; hold vencido não conta', async () => {
    world.occupancies = [{ expires_at: null }]
    const r = await createCounterRental(input({ allowConflicts: true }))
    expect(r.error).toMatch(/acabou de ser reservado/)
    expect(rpc).not.toHaveBeenCalled()

    world.occupancies = [{ expires_at: '2020-01-01T00:00:00Z' }]
    expect(await createCounterRental(input())).toEqual({ rentalId: 'rent-1' })
  })

  it('SLOT_TAKEN do RPC vira a mensagem de horário reservado', async () => {
    world.rpcError = { message: 'SLOT_TAKEN' }
    expect((await createCounterRental(input())).error).toMatch(/acabou de ser reservado/)
  })

  it('espaço de outra academia, coluna sintética e fim depois da meia-noite são recusados', async () => {
    world.space = null
    expect(await createCounterRental(input())).toEqual({ error: 'Espaço não encontrado.' })
    expect(await createCounterRental(input({ spaceId: 'legacy-3' }))).toEqual({ error: 'Espaço não encontrado.' })
    world.space = { id: SPACE_ID, number: 2, kind: 'court', is_active: true }
    expect((await createCounterRental(input({ start: '23:00', durationMin: 90 }))).error).toMatch(/meia-noite/)
  })

  it('aluguel até a meia-noite passa com fim 24:00', async () => {
    world.bands = [{ ...BAND, end_time: '00:00:00' }]
    await createCounterRental(input({ start: '23:00', durationMin: 60 }))
    expect(rpc).toHaveBeenCalledWith('book_rental_atomic', expect.objectContaining({ p_end: '24:00' }))
  })
})
