// A agenda do dia com aluguel: bloco com o nome do cliente, hold vencido some, "Pagar na
// arena" e o aluguel que vai até a meia-noite (fim '24:00').
import { describe, it, expect, vi } from 'vitest'

vi.mock('./conflictQueries', async (orig) => ({ ...(await orig<typeof import('./conflictQueries')>()) }))

import { getAgendaDay } from './agendaQuery'

const DATE = '2026-12-14'
const FUTURE = '2999-01-01T00:00:00Z'
const PAST = '2020-01-01T00:00:00Z'

function occ(id: string, sourceId: string, period: string, expires: string | null) {
  return {
    id, source_type: 'rental', source_id: sourceId, period, forced: false, forced_reason: null,
    expires_at: expires, spaces: { number: 1 },
  }
}

function client(tables: Record<string, unknown[]>) {
  return {
    from(table: string) {
      const b: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'in', 'order', 'overlaps', 'or']) b[m] = () => b
      b.range = () => Promise.resolve({ data: tables[table] ?? [], error: null })
      b.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: tables[table] ?? [], error: null }).then(ok)
      return b
    },
  } as never
}

const SPACE = {
  id: 's1', organization_id: 'o1', number: 1, kind: 'court', name: 'Quadra 1', sports: [], covered: false,
  lighting: false, capacity_people: null, opening_hours: {}, photo_url: null, photo_360_url: null,
  sort_order: 1, is_active: true, created_at: '', rental_enabled: true, rental_durations: [60],
  rental_step_minutes: 30, rental_payment_timing: 'on_site',
}

describe('getAgendaDay com aluguel', () => {
  it('vira bloco "aluguel" com o nome do cliente, status e link; hold vencido some; 23:00-24:00 fecha em 24:00', async () => {
    const res = await getAgendaDay(client({
      spaces: [SPACE],
      space_occupancies: [
        occ('o1', 'r1', '["2026-12-14 22:00:00+00","2026-12-14 23:00:00+00")', null), // 19:00-20:00 BRT
        occ('o2', 'r2', '["2026-12-14 23:00:00+00","2026-12-15 00:00:00+00")', FUTURE), // 20:00-21:00
        occ('o3', 'r3', '["2026-12-14 21:00:00+00","2026-12-14 22:00:00+00")', PAST), // vencido
        occ('o4', 'r4', '["2026-12-15 02:00:00+00","2026-12-15 03:00:00+00")', null), // 23:00-24:00 BRT
      ],
      rentals: [
        { id: 'r1', customer_name: 'Carlos', status: 'confirmed', payment_status: 'pending', payment_method: 'on_site', receipt_uploaded_at: null },
        { id: 'r2', customer_name: 'Ana', status: 'holding', payment_status: 'pending', payment_method: 'mercadopago', receipt_uploaded_at: null },
        { id: 'r3', customer_name: 'Velho', status: 'holding', payment_status: 'pending', payment_method: 'mercadopago', receipt_uploaded_at: null },
        { id: 'r4', customer_name: 'Noite', status: 'confirmed', payment_status: 'paid', payment_method: 'on_site', receipt_uploaded_at: null },
      ],
    }), 'o1', DATE)

    const byId = Object.fromEntries(res.blocks.map((b) => [b.id, b]))
    expect(Object.keys(byId).sort()).toEqual(['o1', 'o2', 'o4'])
    expect(byId.o1).toMatchObject({
      kind: 'aluguel', title: 'Carlos', detail: 'Pagar na arena', href: '/admin/aluguel/r1', draggable: false,
      start: '19:00', end: '20:00',
    })
    expect(byId.o2.detail).toBe('Aguardando pagamento')
    expect(byId.o4).toMatchObject({ title: 'Noite', detail: 'Confirmada', start: '23:00', end: '24:00' })
  })
})
