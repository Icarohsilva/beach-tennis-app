// features/aluguel/bookActions.test.ts
// A reserva mexe em dinheiro e em horário disputado: o preço é refeito no servidor, o
// horário tem de estar na disponibilidade (que é quem filtra rental_enabled) e o método
// de pagamento decide status, prazo e cobrança.
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ getAuthUser: vi.fn(), createAdminClient: vi.fn() }))
vi.mock('@/lib/billing/courtsAddonAccess', () => ({ courtsAddonError: vi.fn() }))
vi.mock('./availabilityQuery', () => ({ getDayAvailability: vi.fn() }))
vi.mock('./settingsQuery', () => ({ getRentalOrgSettings: vi.fn() }))
vi.mock('@/lib/billing/planEligibility', () => ({ getActivePlan: vi.fn() }))
vi.mock('@/features/wallet/walletQueries', () => ({ getWalletBalance: vi.fn() }))
vi.mock('@/lib/billing/gatewayAccounts', () => ({ getConnectedMpToken: vi.fn() }))
vi.mock('@/lib/billing/mpClient', () => ({ mpCreatePreference: vi.fn() }))
vi.mock('@/lib/notifications/dispatch', () => ({ notifyUsers: vi.fn() }))

import { bookRental, getAvailabilityAction, quoteRental, resumeRentalCheckout } from './bookActions'
import { createAdminClient, getAuthUser } from '@/lib/supabase/server'
import { courtsAddonError } from '@/lib/billing/courtsAddonAccess'
import { COURTS_ADDON_REQUIRED_MESSAGE } from '@/lib/billing/courtsAddon'
import { getDayAvailability } from './availabilityQuery'
import { getRentalOrgSettings } from './settingsQuery'
import { getActivePlan } from '@/lib/billing/planEligibility'
import { getWalletBalance } from '@/features/wallet/walletQueries'
import { getConnectedMpToken } from '@/lib/billing/gatewayAccounts'
import { mpCreatePreference } from '@/lib/billing/mpClient'
import { mpExpirationIso } from '@/lib/billing/mpExpiration'
import { notifyUsers } from '@/lib/notifications/dispatch'
import { computeMarketplaceFee } from '@/lib/billing/fees'
import { RENTAL_BUSY_RETRY_MESSAGE, RENTAL_SLOT_TAKEN_MESSAGE } from '@/lib/aluguel/messages'

interface World {
  space: Record<string, unknown> | null
  coupons: Record<string, unknown>[]
  profile: { full_name: string | null; phone: string | null }
  rpcErrors: Array<{ message: string; code?: string }>
  payment: Record<string, unknown> | null
  rental: Record<string, unknown> | null
  paymentInsertError?: boolean
  rentalUpdateError?: boolean
  expireError?: boolean
  orgStatus?: string
  orgListed?: boolean
  orgCity?: string | null
}

let world: World
let rpcCalls: Array<{ fn: string; args: Record<string, unknown> }>
let inserts: Array<{ table: string; row: Record<string, unknown> }>
let updates: Array<{ table: string; row: Record<string, unknown>; filters: Record<string, unknown> }>
let order: string[]
let reads: Array<{ table: string; filters: Record<string, unknown> }>

function fakeAdmin() {
  const from = (table: string) => {
    const filters: Record<string, unknown> = {}
    let pendingUpdate: Record<string, unknown> | null = null
    const b: Record<string, unknown> = {}
    const rows = (): Record<string, unknown>[] => {
      if (table === 'organizations') {
        return [{
          id: 'o1', name: 'Arena Sol', slug: 'arena-sol', owner_id: 'owner1', platform_fee_pct: 5,
          status: world.orgStatus ?? 'active', is_listed: world.orgListed ?? true, city: world.orgCity === undefined ? 'BH' : world.orgCity,
        }]
      }
      if (table === 'spaces') return world.space ? [world.space] : []
      if (table === 'rental_coupons') return world.coupons.filter((c) => c.code === filters.code)
      if (table === 'profiles') return [world.profile]
      if (table === 'memberships') return []
      if (table === 'payments') return world.payment ? [world.payment] : []
      if (table === 'rentals') return world.rental ? [world.rental] : []
      return []
    }
    for (const m of ['select', 'order', 'limit', 'gt', 'in']) b[m] = () => b
    b.is = (k: string, v: unknown) => {
      filters[`is:${k}`] = v
      return b
    }
    b.eq = (k: string, v: unknown) => {
      filters[k] = v
      return b
    }
    b.maybeSingle = () => Promise.resolve({ data: rows()[0] ?? null, error: null })
    b.single = () => Promise.resolve({ data: rows()[0] ?? null, error: null })
    b.update = (row: Record<string, unknown>) => {
      pendingUpdate = row
      order.push(`update:${table}`)
      return b
    }
    b.insert = (row: Record<string, unknown>) => {
      inserts.push({ table, row })
      order.push(`insert:${table}`)
      const ins: Record<string, unknown> = {}
      ins.select = () => ins
      ins.single = () => Promise.resolve(
        table === 'payments' && world.paymentInsertError
          ? { data: null, error: { message: 'insert falhou' } }
          : { data: { id: 'pay1' }, error: null },
      )
      ins.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(ok)
      return ins
    }
    b.then = (ok: (v: unknown) => unknown) => {
      if (pendingUpdate) updates.push({ table, row: pendingUpdate, filters: { ...filters } })
      if (table === 'memberships') reads.push({ table, filters: { ...filters } })
      const error = pendingUpdate && table === 'rentals' && world.rentalUpdateError ? { message: 'update falhou' } : null
      return Promise.resolve({ data: rows(), error }).then(ok)
    }
    return b
  }
  const rpc = (fn: string, args: Record<string, unknown>) => {
    rpcCalls.push({ fn, args })
    order.push(`rpc:${fn}`)
    if (fn === 'book_rental_atomic') {
      const err = world.rpcErrors.shift()
      if (err) return Promise.resolve({ data: null, error: err })
      return Promise.resolve({ data: 'r1', error: null })
    }
    if (fn === 'expire_rental_holds' && world.expireError) {
      return Promise.resolve({ data: null, error: { message: 'expire falhou' } })
    }
    return Promise.resolve({ data: 0, error: null })
  }
  return { from, rpc }
}

const SPACE = {
  id: 's1', organization_id: 'o1', number: 1, name: 'Quadra 1', rental_payment_timing: 'on_booking',
}

const BASE_INPUT = {
  slug: 'arena-sol', spaceId: 's1', date: '2027-01-04', start: '18:00', durationMin: 60,
  couponCode: null as string | null, useWallet: false, phone: null as string | null, refundPixKey: null as string | null,
}

const QUOTE_INPUT = {
  slug: 'arena-sol', spaceId: 's1', date: '2027-01-04', start: '18:00', durationMin: 60,
  couponCode: null as string | null,
}

function settings(over: object = {}) {
  return {
    studentDiscountPct: 0, horizonDays: 30, pixKey: null, pixOwner: null, mpToken: 'tok', feePct: 5, ...over,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  world = {
    space: { ...SPACE },
    coupons: [],
    profile: { full_name: 'Ana Lima', phone: '(31) 99999-9999' },
    rpcErrors: [],
    payment: null,
    rental: null,
  }
  rpcCalls = []
  inserts = []
  updates = []
  order = []
  reads = []
  vi.mocked(createAdminClient).mockReturnValue(fakeAdmin() as never)
  vi.mocked(getAuthUser).mockResolvedValue({ id: 'u1', email: 'ana@x.com' } as never)
  vi.mocked(courtsAddonError).mockResolvedValue(null)
  vi.mocked(getDayAvailability).mockResolvedValue([
    {
      start: '18:00', end: '19:00',
      spaces: [{ spaceId: 's1', number: 1, name: 'Quadra 1', priceCents: 8000, photoUrl: null, covered: false, lighting: true }],
    },
  ])
  vi.mocked(getRentalOrgSettings).mockResolvedValue(settings())
  vi.mocked(getActivePlan).mockResolvedValue(null)
  vi.mocked(getWalletBalance).mockResolvedValue(0)
  vi.mocked(getConnectedMpToken).mockResolvedValue('tok')
  vi.mocked(mpCreatePreference).mockResolvedValue({ id: 'pref1', init_point: 'https://mp/checkout' })
  vi.mocked(notifyUsers).mockResolvedValue(undefined)
})

const bookCall = () => rpcCalls.find((c) => c.fn === 'book_rental_atomic')

describe('bookRental — portas de entrada', () => {
  it('sem login: pede para entrar', async () => {
    vi.mocked(getAuthUser).mockResolvedValue(null)
    expect(await bookRental(BASE_INPUT)).toEqual({ error: 'Entre na sua conta para reservar.' })
    expect(bookCall()).toBeUndefined()
  })

  it('arena fora da vitrine (a mesma régua da página): disponibilidade, cotação e reserva recusam', async () => {
    for (const over of [{ orgListed: false }, { orgStatus: 'suspended' }, { orgCity: null }] as Partial<World>[]) {
      Object.assign(world, { orgStatus: undefined, orgListed: undefined, orgCity: undefined }, over)
      expect(await getAvailabilityAction({ slug: 'arena-sol', date: '2027-01-04', durationMin: 60, sport: null }))
        .toEqual({ error: 'Arena não encontrada.' })
      expect(await quoteRental(QUOTE_INPUT)).toEqual({ error: 'Arena não encontrada.' })
      expect(await bookRental(BASE_INPUT)).toEqual({ error: 'Arena não encontrada.' })
    }
    expect(getDayAvailability).not.toHaveBeenCalled()
    expect(bookCall()).toBeUndefined()
  })

  it('sem o adicional: recusa e não chama o RPC', async () => {
    vi.mocked(courtsAddonError).mockResolvedValue(COURTS_ADDON_REQUIRED_MESSAGE)
    expect(await bookRental(BASE_INPUT)).toEqual({ error: COURTS_ADDON_REQUIRED_MESSAGE })
    expect(bookCall()).toBeUndefined()
  })

  it('horário fora da disponibilidade: horário tomado, RPC não chamado', async () => {
    expect(await bookRental({ ...BASE_INPUT, start: '19:00' })).toEqual({ error: RENTAL_SLOT_TAKEN_MESSAGE })
    expect(await bookRental({ ...BASE_INPUT, spaceId: 's2' })).toEqual({ error: RENTAL_SLOT_TAKEN_MESSAGE })
    expect(bookCall()).toBeUndefined()
  })

  it('perfil sem telefone e WhatsApp inválido: pede o WhatsApp', async () => {
    world.profile.phone = null
    expect(await bookRental({ ...BASE_INPUT, phone: '9999' })).toEqual({ error: 'Informe um WhatsApp com DDD.' })
    expect(bookCall()).toBeUndefined()
  })

  it('perfil sem telefone e WhatsApp válido: grava formatado ANTES do RPC', async () => {
    world.profile.phone = null
    const r = await bookRental({ ...BASE_INPUT, phone: '31988887777' })
    expect(r).toMatchObject({ rentalId: 'r1' })
    const up = updates.find((u) => u.table === 'profiles')
    expect(up?.row).toEqual({ phone: '(31) 98888-7777' })
    expect(order.indexOf('update:profiles')).toBeLessThan(order.indexOf('rpc:book_rental_atomic'))
    expect(bookCall()?.args.p_customer_phone).toBe('(31) 98888-7777')
  })
})

describe('bookRental — desconto recalculado no servidor', () => {
  beforeEach(() => {
    vi.mocked(getActivePlan).mockResolvedValue({ classesPerWeek: 2 } as never)
    vi.mocked(getRentalOrgSettings).mockResolvedValue(settings({ studentDiscountPct: 10 }))
  })

  it('cupom de 15% vence o desconto de aluno de 10%', async () => {
    world.coupons = [{
      id: 'c15', organization_id: 'o1', code: 'VERAO15', kind: 'percent', value: 15,
      valid_from: null, valid_until: null, max_uses: null, uses: 0, is_active: true,
    }]
    await bookRental({ ...BASE_INPUT, couponCode: ' verao15 ' })
    expect(bookCall()?.args).toMatchObject({
      p_base_cents: 8000, p_discount_cents: 1200, p_discount_source: 'coupon', p_coupon: 'c15',
    })
  })

  it('cupom de 5% perde para o desconto de aluno: cupom não é gasto', async () => {
    world.coupons = [{
      id: 'c5', organization_id: 'o1', code: 'CINCO', kind: 'percent', value: 5,
      valid_from: null, valid_until: null, max_uses: null, uses: 0, is_active: true,
    }]
    await bookRental({ ...BASE_INPUT, couponCode: 'CINCO' })
    expect(bookCall()?.args).toMatchObject({
      p_discount_cents: 800, p_discount_source: 'student', p_coupon: null,
    })
  })

  it('cupom vencido: recusa antes do RPC', async () => {
    world.coupons = [{
      id: 'cx', organization_id: 'o1', code: 'VELHO', kind: 'percent', value: 50,
      valid_from: null, valid_until: '2020-01-01', max_uses: null, uses: 0, is_active: true,
    }]
    expect(await bookRental({ ...BASE_INPUT, couponCode: 'VELHO' })).toEqual({ error: 'Este cupom venceu.' })
    expect(bookCall()).toBeUndefined()
  })
})

describe('bookRental — métodos de pagamento', () => {
  it('carteira parcial + Mercado Pago: payments, preferência e hold de 30 min', async () => {
    vi.mocked(getWalletBalance).mockResolvedValue(3000)
    const before = Date.now()
    const r = await bookRental({ ...BASE_INPUT, useWallet: true, refundPixKey: 'ana@pix.com' })
    expect(r).toEqual({ rentalId: 'r1', checkoutUrl: 'https://mp/checkout' })
    const args = bookCall()!.args
    expect(args).toMatchObject({
      p_org: 'o1', p_space: 's1', p_date: '2027-01-04', p_start: '18:00', p_end: '19:00',
      p_origin: 'online', p_status: 'holding', p_booker: 'u1', p_customer_name: 'Ana Lima',
      p_customer_phone: '(31) 99999-9999', p_base_cents: 8000, p_discount_cents: 0,
      p_wallet_cents: 3000, p_payment_method: 'mercadopago', p_payment_status: 'pending',
      p_paid_method: null, p_created_by: 'u1',
    })
    const hold = new Date(args.p_hold_until as string).getTime()
    expect(hold - before).toBeGreaterThanOrEqual(29 * 60 * 1000)
    expect(hold - before).toBeLessThanOrEqual(31 * 60 * 1000)

    const pay = inserts.find((i) => i.table === 'payments')!.row
    expect(pay).toMatchObject({
      organization_id: 'o1', student_id: 'u1', type: 'court_rental', rental_id: 'r1',
      amount: 50, gateway: 'mercadopago', status: 'pending',
    })
    const pref = vi.mocked(mpCreatePreference).mock.calls[0]
    expect(pref[0]).toBe('tok')
    expect(pref[1].external_reference).toBe('pay1')
    expect(pref[1].notification_url).toContain('?org=o1')
    expect(pref[1].marketplace_fee).toBe(computeMarketplaceFee(50, 5))
    expect(pref[1].items[0].unit_price).toBe(50)
    // O link morre com o hold: pagar depois do prazo viraria pagamento tardio e estorno.
    expect(pref[1].expires).toBe(true)
    expect(pref[1].expiration_date_to).toBe(mpExpirationIso(new Date(args.p_hold_until as string)))
    expect(pref[1].expiration_date_to).toMatch(/-03:00$/)

    const pix = updates.find((u) => u.table === 'rentals')
    expect(pix?.row).toEqual({ refund_pix_key: 'ana@pix.com' })
  })

  it('preferência do MP falha: aluguel fica holding e checkoutUrl nulo', async () => {
    vi.mocked(mpCreatePreference).mockRejectedValue(new Error('mp fora'))
    expect(await bookRental(BASE_INPUT)).toEqual({ rentalId: 'r1', checkoutUrl: null })
  })

  it('PIX manual: hold de 24h e payments pendente', async () => {
    vi.mocked(getRentalOrgSettings).mockResolvedValue(settings({ mpToken: null, pixKey: 'chave@arena' }))
    const before = Date.now()
    expect(await bookRental(BASE_INPUT)).toEqual({ rentalId: 'r1', checkoutUrl: null })
    const args = bookCall()!.args
    expect(args).toMatchObject({ p_status: 'holding', p_payment_method: 'pix_manual' })
    expect(new Date(args.p_hold_until as string).getTime() - before).toBeGreaterThanOrEqual(23.9 * 3600 * 1000)
    expect(inserts.find((i) => i.table === 'payments')!.row).toMatchObject({ gateway: 'pix_manual', amount: 80 })
    expect(mpCreatePreference).not.toHaveBeenCalled()
  })

  it('pagar na arena: confirmada, sem prazo, payments on_site e sem preferência', async () => {
    world.space = { ...SPACE, rental_payment_timing: 'on_site' }
    expect(await bookRental(BASE_INPUT)).toEqual({ rentalId: 'r1', checkoutUrl: null })
    expect(bookCall()!.args).toMatchObject({
      p_payment_method: 'on_site', p_status: 'confirmed', p_hold_until: null, p_payment_status: 'pending',
    })
    expect(inserts.find((i) => i.table === 'payments')!.row).toMatchObject({
      gateway: 'on_site', status: 'pending', type: 'court_rental', rental_id: 'r1', amount: 80,
    })
    expect(mpCreatePreference).not.toHaveBeenCalled()
  })

  it('carteira cobre tudo: confirmada e paga com carteira, sem payments', async () => {
    vi.mocked(getWalletBalance).mockResolvedValue(10000)
    await bookRental({ ...BASE_INPUT, useWallet: true })
    expect(bookCall()!.args).toMatchObject({
      p_payment_method: 'wallet', p_status: 'confirmed', p_payment_status: 'paid',
      p_paid_method: 'carteira', p_wallet_cents: 8000, p_hold_until: null,
    })
    expect(inserts.filter((i) => i.table === 'payments')).toHaveLength(0)
  })

  it('saldo existe mas useWallet falso: carteira não é tocada', async () => {
    vi.mocked(getWalletBalance).mockResolvedValue(10000)
    await bookRental(BASE_INPUT)
    expect(bookCall()!.args).toMatchObject({ p_wallet_cents: 0, p_payment_method: 'mercadopago' })
  })

  it('desconto de 100%: gratuita, not_required, cupom gasto', async () => {
    world.coupons = [{
      id: 'c100', organization_id: 'o1', code: 'CORTESIA', kind: 'percent', value: 100,
      valid_from: null, valid_until: null, max_uses: 1, uses: 0, is_active: true,
    }]
    await bookRental({ ...BASE_INPUT, couponCode: 'CORTESIA' })
    expect(bookCall()!.args).toMatchObject({
      p_payment_method: 'free', p_payment_status: 'not_required', p_status: 'confirmed',
      p_coupon: 'c100', p_discount_cents: 8000, p_paid_method: null, p_hold_until: null,
    })
    expect(inserts.filter((i) => i.table === 'payments')).toHaveLength(0)
  })

  it('avisa a dona (best-effort)', async () => {
    vi.mocked(notifyUsers).mockRejectedValue(new Error('push fora'))
    expect(await bookRental(BASE_INPUT)).toMatchObject({ rentalId: 'r1' })
    const call = vi.mocked(notifyUsers).mock.calls[0][1]
    expect(call).toMatchObject({ orgId: 'o1', type: 'rental_booked', title: 'Nova reserva de quadra', channels: ['inapp', 'push'] })
    expect(call.recipients).toEqual([{ userId: 'owner1' }])
  })
})

describe('bookRental — revisão', () => {
  it('nome do cliente nunca é o e-mail: sem nome vira "Cliente"', async () => {
    world.profile.full_name = '   '
    await bookRental(BASE_INPUT)
    expect(bookCall()!.args.p_customer_name).toBe('Cliente')
  })

  it('useWallet ausente usa o saldo, como na cotação', async () => {
    vi.mocked(getWalletBalance).mockResolvedValue(3000)
    const { useWallet: _omit, ...noWallet } = BASE_INPUT
    void _omit
    await bookRental(noWallet)
    expect(bookCall()!.args.p_wallet_cents).toBe(3000)
    vi.mocked(getWalletBalance).mockResolvedValue(3000)
    const q = await quoteRental(QUOTE_INPUT)
    expect(q).toMatchObject({ walletCents: 3000 })
  })

  it('co-donos arquivados não são avisados', async () => {
    await bookRental(BASE_INPUT)
    const m = reads.find((r) => r.table === 'memberships')
    expect(m?.filters).toMatchObject({ is_co_owner: true, 'is:archived_at': null })
  })

  it('payments falha no PIX: derruba o hold e devolve erro', async () => {
    vi.mocked(getRentalOrgSettings).mockResolvedValue(settings({ mpToken: null, pixKey: 'chave@arena' }))
    world.paymentInsertError = true
    expect(await bookRental(BASE_INPUT)).toEqual({ error: 'Erro ao iniciar o pagamento. Tente novamente.' })
    const up = updates.find((u) => u.table === 'rentals')
    expect(new Date(up!.row.hold_until as string).getTime()).toBeLessThan(Date.now())
    expect(rpcCalls.find((c) => c.fn === 'expire_rental_holds')?.args).toEqual({ p_space: 's1' })
  })

  it('abandonar falha no update: registra, não varre e devolve erro', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    world.paymentInsertError = true
    world.rentalUpdateError = true
    expect(await bookRental(BASE_INPUT)).toEqual({ error: 'Erro ao iniciar o pagamento. Tente novamente.' })
    expect(rpcCalls.find((c) => c.fn === 'expire_rental_holds')).toBeUndefined()
    expect(err.mock.calls.some((c) => String(c[0]).includes('hold abandonado'))).toBe(true)
    err.mockRestore()
  })

  it('abandonar com expire_rental_holds falhando: registra e devolve erro', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    world.paymentInsertError = true
    world.expireError = true
    expect(await bookRental(BASE_INPUT)).toEqual({ error: 'Erro ao iniciar o pagamento. Tente novamente.' })
    expect(err.mock.calls.some((c) => String(c[0]).includes('expire_rental_holds'))).toBe(true)
    err.mockRestore()
  })
})

describe('bookRental — erros do RPC', () => {
  it('SLOT_TAKEN vira o texto de horário tomado', async () => {
    world.rpcErrors = [{ message: 'SLOT_TAKEN', code: 'P0001' }]
    expect(await bookRental(BASE_INPUT)).toEqual({ error: RENTAL_SLOT_TAKEN_MESSAGE })
  })

  it('deadlock: tenta de novo uma vez e reserva', async () => {
    world.rpcErrors = [{ message: 'deadlock detected', code: '40P01' }]
    expect(await bookRental(BASE_INPUT)).toMatchObject({ rentalId: 'r1' })
    expect(rpcCalls.filter((c) => c.fn === 'book_rental_atomic')).toHaveLength(2)
  })

  it('deadlock duas vezes: "tente novamente"', async () => {
    world.rpcErrors = [
      { message: 'deadlock detected', code: '40P01' },
      { message: 'deadlock detected', code: '40P01' },
    ]
    expect(await bookRental(BASE_INPUT)).toEqual({ error: RENTAL_BUSY_RETRY_MESSAGE })
    expect(rpcCalls.filter((c) => c.fn === 'book_rental_atomic')).toHaveLength(2)
  })
})

describe('quoteRental', () => {
  it('mostra base, desconto do cupom, carteira e quanto paga agora', async () => {
    vi.mocked(getWalletBalance).mockResolvedValue(3000)
    world.coupons = [{
      id: 'c15', organization_id: 'o1', code: 'VERAO15', kind: 'percent', value: 15,
      valid_from: null, valid_until: null, max_uses: null, uses: 0, is_active: true,
    }]
    const q = await quoteRental({ ...QUOTE_INPUT, couponCode: 'VERAO15' })
    expect(q).toMatchObject({
      baseCents: 8000, discountCents: 1200, discountSource: 'coupon', totalCents: 6800,
      walletBalanceCents: 3000, walletCents: 3000, payNowCents: 3800,
      timing: 'on_booking', method: 'mercadopago', needsPhone: false, couponNotice: null,
    })
    expect((q as { discountLabel: string }).discountLabel).toContain('VERAO15')
  })

  it('interruptor da carteira desligado: nada sai do saldo', async () => {
    vi.mocked(getWalletBalance).mockResolvedValue(10000)
    expect(await quoteRental({ ...QUOTE_INPUT, useWallet: false })).toMatchObject({
      walletBalanceCents: 10000, walletCents: 0, payNowCents: 8000, method: 'mercadopago',
    })
  })

  it('cupom que perde para o desconto de aluno: avisa', async () => {
    vi.mocked(getActivePlan).mockResolvedValue({ classesPerWeek: 2 } as never)
    vi.mocked(getRentalOrgSettings).mockResolvedValue(settings({ studentDiscountPct: 10 }))
    world.coupons = [{
      id: 'c5', organization_id: 'o1', code: 'CINCO', kind: 'percent', value: 5,
      valid_from: null, valid_until: null, max_uses: null, uses: 0, is_active: true,
    }]
    const q = await quoteRental({ ...QUOTE_INPUT, couponCode: 'CINCO' })
    expect(q).toMatchObject({ discountSource: 'student', discountCents: 800, discountLabel: 'Desconto de aluno (10%)' })
    expect((q as { couponNotice: string }).couponNotice).toMatch(/Vale o maior/)
  })

  it('cupom inválido vira aviso, sem derrubar a cotação', async () => {
    const q = await quoteRental({ ...QUOTE_INPUT, couponCode: 'NAOEXISTE' })
    expect(q).toMatchObject({ discountCents: 0, totalCents: 8000, couponNotice: 'Cupom inválido.' })
  })

  it('sem login: cupom nem é consultado, pede login', async () => {
    vi.mocked(getAuthUser).mockResolvedValue(null)
    world.coupons = [{
      id: 'c15', organization_id: 'o1', code: 'VERAO15', kind: 'percent', value: 15,
      valid_from: null, valid_until: '2020-01-01', max_uses: null, uses: 0, is_active: true,
    }]
    const lookups: string[] = []
    const real = fakeAdmin()
    vi.mocked(createAdminClient).mockReturnValue({
      ...real,
      from: (t: string) => {
        lookups.push(t)
        return real.from(t)
      },
    } as never)
    const q = await quoteRental({ ...QUOTE_INPUT, couponCode: 'VERAO15' })
    expect(q).toMatchObject({
      discountCents: 0, totalCents: 8000, couponNotice: 'Entre na sua conta para usar o cupom.',
    })
    expect(lookups).not.toContain('rental_coupons')
  })

  it('logado: mensagem específica do cupom continua', async () => {
    world.coupons = [{
      id: 'cx', organization_id: 'o1', code: 'VELHO', kind: 'percent', value: 50,
      valid_from: null, valid_until: '2020-01-01', max_uses: null, uses: 0, is_active: true,
    }]
    expect(await quoteRental({ ...QUOTE_INPUT, couponCode: 'VELHO' })).toMatchObject({ couponNotice: 'Este cupom venceu.' })
  })

  it('sem login: cotação pública, sem carteira nem desconto de aluno', async () => {
    vi.mocked(getAuthUser).mockResolvedValue(null)
    const q = await quoteRental(QUOTE_INPUT)
    expect(q).toMatchObject({ baseCents: 8000, walletBalanceCents: 0, walletCents: 0, needsPhone: false })
    expect(getActivePlan).not.toHaveBeenCalled()
  })

  it('perfil sem telefone: needsPhone', async () => {
    world.profile.phone = null
    expect(await quoteRental(QUOTE_INPUT)).toMatchObject({ needsPhone: true })
  })
})

describe('getAvailabilityAction', () => {
  it('pública: devolve as opções do dia', async () => {
    vi.mocked(getAuthUser).mockResolvedValue(null)
    const r = await getAvailabilityAction({ slug: 'arena-sol', date: '2027-01-04', durationMin: 60, sport: null })
    expect(r).toMatchObject({ options: [{ start: '18:00' }] })
  })
  it('sem o adicional: recusa', async () => {
    vi.mocked(courtsAddonError).mockResolvedValue(COURTS_ADDON_REQUIRED_MESSAGE)
    expect(await getAvailabilityAction({ slug: 'arena-sol', date: '2027-01-04', durationMin: 60, sport: null }))
      .toEqual({ error: COURTS_ADDON_REQUIRED_MESSAGE })
    expect(getDayAvailability).not.toHaveBeenCalled()
  })
  it('data malformada: recusa', async () => {
    expect(await getAvailabilityAction({ slug: 'arena-sol', date: 'amanhã', durationMin: 60, sport: null }))
      .toHaveProperty('error')
  })
})

describe('resumeRentalCheckout', () => {
  const future = () => new Date(Date.now() + 10 * 60 * 1000).toISOString()
  const rental = (over: object = {}) => ({
    id: 'r1', organization_id: 'o1', booker_id: 'u1', status: 'holding', payment_method: 'mercadopago',
    hold_until: future(), date: '2027-01-04', start_time: '18:00:00', space_id: 's1', ...over,
  })

  it('nova preferência para o MESMO payments.id', async () => {
    world.rental = rental()
    world.payment = { id: 'pay9', amount: 50 }
    expect(await resumeRentalCheckout('r1')).toEqual({ checkoutUrl: 'https://mp/checkout' })
    const pref = vi.mocked(mpCreatePreference).mock.calls[0][1]
    expect(pref.external_reference).toBe('pay9')
    expect(pref.items[0].unit_price).toBe(50)
    expect(pref.expires).toBe(true)
    expect(pref.expiration_date_to).toBe(mpExpirationIso(new Date(world.rental.hold_until as string)))
  })

  it('mpExpirationIso: instante certo com offset de Brasília', () => {
    expect(mpExpirationIso(new Date('2026-12-10T21:30:15.123Z'))).toBe('2026-12-10T18:30:15.123-03:00')
    expect(mpExpirationIso(new Date('2026-12-11T01:00:00.000Z'))).toBe('2026-12-10T22:00:00.000-03:00')
  })

  it('de outra pessoa: recusa', async () => {
    world.rental = rental({ booker_id: 'outro' })
    world.payment = { id: 'pay9', amount: 50 }
    expect(await resumeRentalCheckout('r1')).toHaveProperty('error')
    expect(mpCreatePreference).not.toHaveBeenCalled()
  })

  it('prazo vencido, confirmada ou PIX manual: recusa', async () => {
    world.payment = { id: 'pay9', amount: 50 }
    for (const over of [
      { hold_until: new Date(Date.now() - 1000).toISOString() },
      { status: 'confirmed' },
      { payment_method: 'pix_manual' },
    ]) {
      world.rental = rental(over)
      expect(await resumeRentalCheckout('r1')).toHaveProperty('error')
    }
    expect(mpCreatePreference).not.toHaveBeenCalled()
  })

  it('sem login: recusa', async () => {
    vi.mocked(getAuthUser).mockResolvedValue(null)
    expect(await resumeRentalCheckout('r1')).toHaveProperty('error')
  })
})
