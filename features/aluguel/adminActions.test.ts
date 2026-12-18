// features/aluguel/adminActions.test.ts
// Configuração do aluguel: só dono, só com o adicional, e as validações antes do banco.
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ getStaffContext: vi.fn(), createAdminClient: vi.fn() }))
vi.mock('@/lib/billing/courtsAddonAccess', () => ({ courtsAddonError: vi.fn() }))
vi.mock('@/lib/billing/access', () => ({ getPlatformAccess: vi.fn().mockResolvedValue({ allowed: true }) }))
vi.mock('@/lib/notifications/dispatch', () => ({ notifyUsers: vi.fn() }))
vi.mock('./refunds', () => ({ openRefundForRental: vi.fn() }))

import {
  createRentalCoupon,
  saveSpacePrices,
  setRentalCouponActive,
  updateRentalOrgSettings,
  updateSpaceRentalSettings,
} from './adminActions'
import { createAdminClient, getStaffContext } from '@/lib/supabase/server'
import { courtsAddonError } from '@/lib/billing/courtsAddonAccess'
import { COURTS_ADDON_REQUIRED_MESSAGE } from '@/lib/billing/courtsAddon'

interface World {
  space: Record<string, unknown> | null
  priceCount: number
  insertError: { code?: string; message?: string } | null
  rpcError: { message: string } | null
}
let world: World
let rpc: ReturnType<typeof vi.fn>
let inserts: Array<{ table: string; row: Record<string, unknown> }>
let updates: Array<{ table: string; row: Record<string, unknown> }>

function fakeAdmin() {
  rpc = vi.fn(async () => ({ error: world.rpcError }))
  const from = (table: string) => {
    let isUpdate = false
    let isCount = false
    const b: Record<string, unknown> = {}
    for (const m of ['eq', 'in']) b[m] = () => b
    b.select = (_c?: string, opts?: { head?: boolean }) => {
      if (opts?.head) isCount = true
      return b
    }
    b.update = (row: Record<string, unknown>) => {
      isUpdate = true
      updates.push({ table, row })
      return b
    }
    b.insert = (row: Record<string, unknown>) => {
      inserts.push({ table, row })
      return Promise.resolve({ error: world.insertError })
    }
    b.upsert = () => Promise.resolve({ error: null })
    b.maybeSingle = () => Promise.resolve({ data: table === 'spaces' ? world.space : null, error: null })
    b.then = (ok: (v: unknown) => unknown) =>
      Promise.resolve(
        isCount
          ? { count: world.priceCount, error: null }
          : { data: isUpdate && table === 'rental_coupons' ? [{ id: 'c1' }] : [], error: null },
      ).then(ok)
    return b
  }
  return { from, rpc }
}

beforeEach(() => {
  world = { space: { id: 's1', kind: 'court', rental_enabled: false }, priceCount: 1, insertError: null, rpcError: null }
  inserts = []
  updates = []
  vi.mocked(getStaffContext).mockResolvedValue({ userId: 'u', organizationId: 'o1', isOwner: true })
  vi.mocked(courtsAddonError).mockResolvedValue(null)
  vi.mocked(createAdminClient).mockReturnValue(fakeAdmin() as never)
})

const settings = { enabled: true, durations: [60, 90], stepMinutes: 30 as const, paymentTiming: 'on_booking' as const }
const coupon = { code: 'VERAO10', kind: 'percent' as const, value: 10, validFrom: null, validUntil: null, maxUses: null }

describe('autorização', () => {
  it('professor é recusado em todas', async () => {
    vi.mocked(getStaffContext).mockResolvedValue({ userId: 'u', organizationId: 'o1', isOwner: false })
    const msg = 'Só o dono pode mexer no aluguel.'
    expect(await updateSpaceRentalSettings('s1', settings)).toEqual({ error: msg })
    expect(await saveSpacePrices('s1', [])).toEqual({ error: msg })
    expect(await updateRentalOrgSettings({ studentDiscountPct: 10, horizonDays: 30 })).toEqual({ error: msg })
    expect(await createRentalCoupon(coupon)).toEqual({ error: msg })
    expect(await setRentalCouponActive('c1', false)).toEqual({ error: msg })
    expect(inserts).toEqual([])
  })

  it('sem o adicional devolve COURTS_ADDON_REQUIRED_MESSAGE', async () => {
    vi.mocked(courtsAddonError).mockResolvedValue(COURTS_ADDON_REQUIRED_MESSAGE)
    expect(await createRentalCoupon(coupon)).toEqual({ error: COURTS_ADDON_REQUIRED_MESSAGE })
    expect(await saveSpacePrices('s1', [])).toEqual({ error: COURTS_ADDON_REQUIRED_MESSAGE })
    expect(inserts).toEqual([])
  })
})

describe('assinatura da plataforma', () => {
  it('recusa quando o acesso do painel está bloqueado', async () => {
    const { getPlatformAccess } = await import('@/lib/billing/access')
    vi.mocked(getPlatformAccess).mockResolvedValueOnce({ allowed: false } as never)
    expect(await createRentalCoupon(coupon)).toEqual({ error: 'A assinatura da plataforma não está ativa.' })
  })
})

describe('updateSpaceRentalSettings', () => {
  it('ligar sem faixa de preço recusa', async () => {
    world.priceCount = 0
    expect(await updateSpaceRentalSettings('s1', settings)).toEqual({
      error: 'Cadastre o preço antes de abrir para reserva.',
    })
    expect(updates).toEqual([])
  })

  it('só quadra liga', async () => {
    world.space = { id: 's1', kind: 'other' }
    expect((await updateSpaceRentalSettings('s1', settings)).error).toBe('Só quadra pode ser alugada.')
  })

  it('grava durações ordenadas e sem repetição', async () => {
    expect(await updateSpaceRentalSettings('s1', { ...settings, durations: [120, 60, 60] })).toEqual({})
    expect(updates[0].row).toMatchObject({ rental_enabled: true, rental_durations: [60, 120] })
  })

  it('duração fora do passo de 30 min recusa', async () => {
    expect((await updateSpaceRentalSettings('s1', { ...settings, durations: [45] })).error).toBe('Duração inválida.')
  })

  it('desligar não exige preço', async () => {
    world.priceCount = 0
    expect(await updateSpaceRentalSettings('s1', { ...settings, enabled: false })).toEqual({})
  })
})

describe('saveSpacePrices', () => {
  const band = { dayOfWeek: 1, start: '08:00', end: '12:00', pricePerHourCents: 8000 }

  it('faixas sobrepostas devolvem o texto da validação sem chamar o RPC', async () => {
    const r = await saveSpacePrices('s1', [band, { ...band, start: '10:00', end: '14:00' }])
    expect(r.error).toBe('Faixas de preço se sobrepõem na segunda.')
    expect(rpc).not.toHaveBeenCalled()
  })

  it('grava pelo RPC em snake_case', async () => {
    expect(await saveSpacePrices('s1', [band])).toEqual({})
    expect(rpc).toHaveBeenCalledWith('replace_space_prices', {
      p_org: 'o1',
      p_space: 's1',
      p_rows: [{ day_of_week: 1, start_time: '08:00', end_time: '12:00', price_per_hour_cents: 8000 }],
    })
  })

  it('PRICE_OVERLAP do banco vira mensagem', async () => {
    world.rpcError = { message: 'PRICE_OVERLAP' }
    expect((await saveSpacePrices('s1', [band])).error).toMatch(/se sobrepõem/)
  })

  it('apagar tudo com aluguel aberto recusa', async () => {
    world.space = { id: 's1', kind: 'court', rental_enabled: true }
    expect((await saveSpacePrices('s1', [])).error).toMatch(/Feche o aluguel/)
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe('updateRentalOrgSettings', () => {
  it('valida os limites', async () => {
    expect((await updateRentalOrgSettings({ studentDiscountPct: 101, horizonDays: 30 })).error).toBeTruthy()
    expect((await updateRentalOrgSettings({ studentDiscountPct: 10, horizonDays: 121 })).error).toBeTruthy()
    expect((await updateRentalOrgSettings({ studentDiscountPct: 10, horizonDays: 0 })).error).toBeTruthy()
    expect(await updateRentalOrgSettings({ studentDiscountPct: 0, horizonDays: 120 })).toEqual({})
  })
})

describe('createRentalCoupon', () => {
  it('código curto demais', async () => {
    expect(await createRentalCoupon({ ...coupon, code: 'ab' })).toEqual({
      error: 'Use de 3 a 20 letras ou números, sem espaço.',
    })
  })

  it('percentual acima de 100', async () => {
    expect(await createRentalCoupon({ ...coupon, value: 120 })).toEqual({ error: 'Desconto em % vai de 1 a 100.' })
  })

  it('validade invertida', async () => {
    const r = await createRentalCoupon({ ...coupon, validFrom: '2026-12-20', validUntil: '2026-12-10' })
    expect(r.error).toBe('A validade termina antes de começar.')
  })

  it('normaliza o código e grava', async () => {
    expect(await createRentalCoupon({ ...coupon, code: ' verao 10 ' })).toEqual({})
    expect(inserts[0].row).toMatchObject({ organization_id: 'o1', code: 'VERAO10', kind: 'percent', value: 10 })
  })

  it('código repetido (23505) vira mensagem', async () => {
    world.insertError = { code: '23505', message: 'duplicate' }
    expect(await createRentalCoupon(coupon)).toEqual({ error: 'Já existe um cupom com esse código.' })
  })
})

describe('setRentalCouponActive', () => {
  it('liga e desliga', async () => {
    expect(await setRentalCouponActive('c1', false)).toEqual({})
    expect(updates[0]).toEqual({ table: 'rental_coupons', row: { is_active: false } })
  })
})
