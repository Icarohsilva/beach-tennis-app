// features/aluguel/bookerActions.test.ts
// O que quem reservou faz sozinho: mandar o comprovante do PIX, cancelar e informar a
// chave do estorno. A autorização é o filtro por `booker_id`, e o horário tem de estar
// ainda em jogo (comprovante no prazo, reserva que não começou).
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ getAuthUser: vi.fn(), createAdminClient: vi.fn() }))
vi.mock('@/lib/notifications/dispatch', () => ({ notifyUsers: vi.fn() }))
vi.mock('./refunds', () => ({ openRefundForRental: vi.fn() }))

import { cancelRentalAsBooker, setRentalRefundPixKey, uploadRentalReceipt } from './bookerActions'
import { createAdminClient, getAuthUser } from '@/lib/supabase/server'
import { notifyUsers } from '@/lib/notifications/dispatch'
import { openRefundForRental } from './refunds'

interface World {
  rental: Record<string, unknown> | null
  /** Resultado do update condicional de `rentals` (null = nenhuma linha bateu). */
  rentalUpdateHit: boolean
  coupon: { id: string; uses: number } | null
}

let world: World
let updates: Array<{ table: string; row: Record<string, unknown>; filters: Record<string, unknown> }>
let uploads: Array<{ bucket: string; path: string }>

function fakeAdmin() {
  const from = (table: string) => {
    const filters: Record<string, unknown> = {}
    let pendingUpdate: Record<string, unknown> | null = null
    const b: Record<string, unknown> = {}
    const record = () => {
      if (pendingUpdate) updates.push({ table, row: pendingUpdate, filters: { ...filters } })
    }
    for (const m of ['select', 'in', 'limit', 'order']) b[m] = () => b
    for (const m of ['eq', 'gt', 'is', 'neq']) {
      b[m] = (k: string, v: unknown) => {
        filters[`${m}:${k}`] = v
        return b
      }
    }
    b.or = (expr: string) => {
      filters.or = expr
      return b
    }
    b.update = (row: Record<string, unknown>) => {
      pendingUpdate = row
      return b
    }
    const rows = (): Record<string, unknown>[] => {
      if (table === 'rentals') {
        if (pendingUpdate) return world.rentalUpdateHit ? [{ id: 'r1' }] : []
        if (!world.rental) return []
        // A autorização é o filtro: aluguel de outra pessoa não volta.
        if (filters['eq:booker_id'] && filters['eq:booker_id'] !== world.rental.booker_id) return []
        return [world.rental]
      }
      if (table === 'rental_coupons') return world.coupon ? [world.coupon] : []
      if (table === 'organizations') return [{ owner_id: 'owner1' }]
      if (table === 'memberships') return []
      if (table === 'dayuse_refunds') return pendingUpdate ? [{ id: 'ref1' }] : []
      return []
    }
    b.maybeSingle = () => {
      record()
      return Promise.resolve({ data: rows()[0] ?? null, error: null })
    }
    b.then = (ok: (v: unknown) => unknown) => {
      record()
      return Promise.resolve({ data: rows(), error: null }).then(ok)
    }
    return b
  }
  const storage = {
    from: (bucket: string) => ({
      upload: (path: string) => {
        uploads.push({ bucket, path })
        return Promise.resolve({ error: null })
      },
    }),
  }
  return { from, storage, rpc: vi.fn() }
}

function receiptForm(type = 'image/png', size = 1000): FormData {
  const fd = new FormData()
  fd.set('rentalId', 'r1')
  fd.set('file', new File([new Uint8Array(size)], 'c.png', { type }))
  return fd
}

const FUTURE = new Date(Date.now() + 60 * 60 * 1000).toISOString()
const PAST = new Date(Date.now() - 60 * 1000).toISOString()

function rental(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'r1',
    organization_id: 'o1',
    booker_id: 'u1',
    status: 'holding',
    payment_method: 'pix_manual',
    hold_until: FUTURE,
    receipt_uploaded_at: null,
    // Jogo daqui a 10 dias.
    date: new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10),
    start_time: '18:00:00',
    end_time: '19:00:00',
    coupon_id: null,
    customer_name: 'Maria',
    created_at: new Date().toISOString(),
    spaces: { name: 'Quadra 1', number: 1 },
    organizations: { slug: 'arena-sol' },
    ...over,
  }
}

beforeEach(() => {
  world = { rental: rental(), rentalUpdateHit: true, coupon: null }
  updates = []
  uploads = []
  vi.mocked(getAuthUser).mockResolvedValue({ id: 'u1' } as never)
  vi.mocked(createAdminClient).mockReturnValue(fakeAdmin() as never)
  vi.mocked(notifyUsers).mockReset()
  vi.mocked(openRefundForRental).mockReset()
  vi.mocked(openRefundForRental).mockResolvedValue({
    eligibility: { due: false, amountCents: 0, walletRestoreCents: 0 },
    refundId: null,
    walletRestoredCents: 0,
  })
})

describe('uploadRentalReceipt', () => {
  it('sem login recusa', async () => {
    vi.mocked(getAuthUser).mockResolvedValue(null as never)
    expect(await uploadRentalReceipt(receiptForm())).toEqual({ error: 'Não autenticado' })
  })

  it('formato não suportado recusa antes de subir', async () => {
    expect(await uploadRentalReceipt(receiptForm('application/pdf'))).toEqual({
      error: 'Formato não suportado. Envie JPG, PNG ou WEBP.',
    })
    expect(uploads).toHaveLength(0)
  })

  it('comprovante depois do prazo devolve a mensagem e não sobe nada', async () => {
    world.rental = rental({ hold_until: PAST })
    expect(await uploadRentalReceipt(receiptForm())).toEqual({
      error: 'O prazo para enviar o comprovante acabou.',
    })
    expect(uploads).toHaveLength(0)
  })

  it('prazo vencendo entre a leitura e a gravação: o update condicional não bate e devolve a mensagem', async () => {
    world.rentalUpdateHit = false
    expect(await uploadRentalReceipt(receiptForm())).toEqual({
      error: 'O prazo para enviar o comprovante acabou.',
    })
  })

  it('comprovante no prazo sobe no bucket e zera hold_until', async () => {
    expect(await uploadRentalReceipt(receiptForm())).toEqual({})
    expect(uploads).toEqual([{ bucket: 'payment-receipts', path: 'rental/r1/receipt.png' }])
    const upd = updates.find((u) => u.table === 'rentals')
    expect(upd?.row).toMatchObject({ receipt_url: 'rental/r1/receipt.png', hold_until: null })
    expect(upd?.row.receipt_uploaded_at).toEqual(expect.any(String))
    // Condicional: ainda segurando, PIX manual, do próprio jogador.
    expect(upd?.filters).toMatchObject({
      'eq:id': 'r1',
      'eq:booker_id': 'u1',
      'eq:status': 'holding',
      'eq:payment_method': 'pix_manual',
    })
    expect(String(upd?.filters.or)).toMatch(/^hold_until\.gt\..+,hold_until\.is\.null$/)
  })

  it('trocar o comprovante já enviado (hold_until nulo) é aceito', async () => {
    world.rental = rental({ hold_until: null, receipt_uploaded_at: PAST })
    expect(await uploadRentalReceipt(receiptForm())).toEqual({})
  })

  it('aluguel de outra pessoa: Reserva não encontrada.', async () => {
    world.rental = rental({ booker_id: 'outro' })
    expect(await uploadRentalReceipt(receiptForm())).toEqual({ error: 'Reserva não encontrada.' })
  })
})

describe('cancelRentalAsBooker', () => {
  it('aluguel de outra pessoa: Reserva não encontrada.', async () => {
    world.rental = rental({ booker_id: 'outro' })
    expect(await cancelRentalAsBooker('r1')).toEqual({ error: 'Reserva não encontrada.' })
    expect(updates).toHaveLength(0)
  })

  it('aluguel que já começou: Essa reserva já começou.', async () => {
    world.rental = rental({ status: 'confirmed', date: '2020-01-01' })
    expect(await cancelRentalAsBooker('r1')).toEqual({ error: 'Essa reserva já começou.' })
    expect(updates).toHaveLength(0)
  })

  it('aluguel já encerrado não cancela de novo', async () => {
    world.rental = rental({ status: 'expired' })
    const r = await cancelRentalAsBooker('r1')
    expect(r.error).toBeTruthy()
    expect(updates).toHaveLength(0)
  })

  it('confirmado: cancela como aluno_cancelou, abre o estorno e avisa a dona', async () => {
    world.rental = rental({ status: 'confirmed', payment_method: 'mercadopago', hold_until: null })
    vi.mocked(openRefundForRental).mockResolvedValue({
      eligibility: { due: true, amountCents: 8000, walletRestoreCents: 2000 },
      refundId: 'ref1',
      walletRestoredCents: 2000,
    })
    const r = await cancelRentalAsBooker('r1')
    expect(r).toEqual({ refund: { amountCents: 8000, walletRestoredCents: 2000 } })

    const upd = updates.find((u) => u.table === 'rentals')
    expect(upd?.row).toMatchObject({ status: 'cancelled', cancel_cause: 'aluno_cancelou', cancelled_by: 'u1' })
    // Condicional no status lido: não passa por cima do vencimento nem de outro cancelamento.
    expect(upd?.filters).toMatchObject({ 'eq:id': 'r1', 'eq:status': 'confirmed' })

    expect(openRefundForRental).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      orgId: 'o1', rentalId: 'r1', cause: 'aluno_cancelou', releasedHold: false,
    }))
    // Confirmado: o uso do cupom não volta.
    expect(updates.find((u) => u.table === 'rental_coupons')).toBeUndefined()
    expect(notifyUsers).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      orgId: 'o1', type: 'rental_cancelled', recipients: [{ userId: 'owner1' }],
    }))
  })

  it('estorno devido que não grava aparece como erro (o aluguel já está cancelado)', async () => {
    world.rental = rental({ status: 'confirmed', payment_method: 'mercadopago', hold_until: null })
    vi.mocked(openRefundForRental).mockRejectedValue(new Error('insert falhou'))
    const r = await cancelRentalAsBooker('r1')
    expect(r.error).toMatch(/não conseguimos registrar o seu estorno/)
    expect(updates.find((u) => u.table === 'rentals')?.row).toMatchObject({ status: 'cancelled' })
    expect(notifyUsers).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      body: expect.stringContaining('refaça pela ficha'),
    }))
  })

  it('ainda em holding: devolve o uso do cupom e marca o pagamento pendente como failed', async () => {
    world.rental = rental({ coupon_id: 'c1', payment_method: 'mercadopago' })
    world.coupon = { id: 'c1', uses: 3 }
    await cancelRentalAsBooker('r1')

    const cup = updates.find((u) => u.table === 'rental_coupons')
    expect(cup?.row).toEqual({ uses: 2 })
    // Otimista: só grava se ninguém mexeu no contador entre a leitura e a escrita.
    expect(cup?.filters).toMatchObject({ 'eq:id': 'c1', 'eq:uses': 3 })

    const pay = updates.find((u) => u.table === 'payments')
    expect(pay?.row).toEqual({ status: 'failed' })
    expect(pay?.filters).toMatchObject({ 'eq:rental_id': 'r1', 'eq:status': 'pending' })

    expect(openRefundForRental).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      releasedHold: true,
    }))
  })

  it('comprovante em análise: o jogador não cancela (a arena confere e decide)', async () => {
    world.rental = rental({ hold_until: null, receipt_uploaded_at: PAST })
    expect(await cancelRentalAsBooker('r1')).toEqual({
      error: 'Seu comprovante está em análise. Fale com a arena para cancelar ou aguarde a conferência.',
    })
    expect(updates).toHaveLength(0)
    expect(openRefundForRental).not.toHaveBeenCalled()
  })

  it('holding sem comprovante: o update exige comprovante ainda ausente (corrida com o envio)', async () => {
    await cancelRentalAsBooker('r1')
    const upd = updates.find((u) => u.table === 'rentals')
    expect(upd?.filters).toMatchObject({ 'is:receipt_uploaded_at': null })
  })

  it('cancelamento perdido para o vencimento (update não bate) não abre estorno', async () => {
    world.rentalUpdateHit = false
    const r = await cancelRentalAsBooker('r1')
    expect(r.error).toBeTruthy()
    expect(openRefundForRental).not.toHaveBeenCalled()
  })

  it('aviso à dona falhando não derruba o cancelamento', async () => {
    world.rental = rental({ status: 'confirmed', hold_until: null })
    vi.mocked(notifyUsers).mockRejectedValue(new Error('push caiu'))
    const r = await cancelRentalAsBooker('r1')
    expect(r.error).toBeUndefined()
  })
})

describe('setRentalRefundPixKey', () => {
  it('chave vazia recusa', async () => {
    expect(await setRentalRefundPixKey({ rentalId: 'r1', pixKey: '  ', pixOwner: null })).toEqual({
      error: 'Informe a chave PIX.',
    })
  })

  it('grava no aluguel e no estorno pendente dele', async () => {
    expect(await setRentalRefundPixKey({ rentalId: 'r1', pixKey: ' 11999990000 ', pixOwner: 'Maria' })).toEqual({})
    const r = updates.find((u) => u.table === 'rentals')
    expect(r?.row).toEqual({ refund_pix_key: '11999990000', refund_pix_owner: 'Maria' })
    expect(r?.filters).toMatchObject({ 'eq:id': 'r1', 'eq:booker_id': 'u1' })
    const ref = updates.find((u) => u.table === 'dayuse_refunds')
    expect(ref?.row).toEqual({ pix_key: '11999990000', pix_owner: 'Maria' })
    expect(ref?.filters).toMatchObject({ 'eq:rental_id': 'r1', 'eq:student_id': 'u1', 'eq:status': 'pendente' })
  })

  it('aluguel de outra pessoa: Reserva não encontrada.', async () => {
    world.rentalUpdateHit = false
    expect(await setRentalRefundPixKey({ rentalId: 'r1', pixKey: 'x', pixOwner: null })).toEqual({
      error: 'Reserva não encontrada.',
    })
    expect(updates.find((u) => u.table === 'dayuse_refunds')).toBeUndefined()
  })
})
