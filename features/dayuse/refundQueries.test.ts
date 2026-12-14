// features/dayuse/refundQueries.test.ts
// A fila de estornos passou a servir também ao aluguel de quadra. Cada linha diz de
// onde veio (`kind`) e o rótulo sai de quem existir; a tela de day use do admin continua
// vendo só day use.
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createAdminClient: vi.fn() }))

import { getOrgRefunds, getStudentRefunds } from './refundQueries'

const BASE = {
  id: 'ref1',
  organization_id: 'o1',
  student_id: 'u1',
  amount_cents: 8000,
  cause: 'arena_cancelou',
  method: 'pix',
  status: 'pendente',
  pix_key: null,
  pix_owner: null,
  proof_url: null,
  paid_at: null,
  confirmed_at: null,
  created_at: '2026-12-18T12:00:00Z',
}

const RENTAL_ROW = {
  ...BASE,
  booking_id: null,
  rental_id: 'r1',
  dayuse_bookings: null,
  rentals: {
    date: '2026-12-20',
    start_time: '18:00:00',
    end_time: '19:30:00',
    status: 'cancelled',
    spaces: { number: 2, name: 'Quadra Central' },
  },
  organizations: { name: 'Arena Sol' },
}

const DAYUSE_ROW = {
  ...BASE,
  id: 'ref2',
  booking_id: 'b1',
  rental_id: null,
  dayuse_bookings: {
    slot_id: 's1',
    dayuse_slots: { id: 's1', date: '2026-12-21', start_time: '09:00:00', end_time: '12:00:00', court: 1 },
  },
  rentals: null,
  organizations: { name: 'Arena Sol' },
}

function makeClient(rows: Record<string, unknown>[]) {
  const selects: string[] = []
  const filters: Array<[string, string, unknown]> = []
  const from = vi.fn((table: string) => {
    const b: Record<string, unknown> = {}
    b.select = (s: string) => {
      selects.push(s)
      return b
    }
    b.eq = (k: string, v: unknown) => {
      filters.push(['eq', k, v])
      return b
    }
    b.not = (k: string, op: string, v: unknown) => {
      filters.push(['not', k, `${op}.${v}`])
      return b
    }
    b.order = () => b
    b.in = () => b
    b.range = () => b
    b.then = (ok: (v: unknown) => unknown) =>
      Promise.resolve({
        data: table === 'profiles' ? [{ id: 'u1', full_name: 'Maria' }] : rows,
        error: null,
      }).then(ok)
    return b
  })
  return { client: { from, storage: { from: () => ({ createSignedUrl: vi.fn() }) } } as never, selects, filters }
}

describe('getStudentRefunds', () => {
  it('linha com rentals e dayuse_bookings nulo vira kind rental com o rótulo do espaço', async () => {
    const { client } = makeClient([RENTAL_ROW])
    const [r] = await getStudentRefunds(client, { studentId: 'u1' })
    expect(r.kind).toBe('rental')
    expect(r.slot).toBeNull()
    expect(r.rental).toEqual({
      date: '2026-12-20', start_time: '18:00:00', end_time: '19:30:00', status: 'cancelled',
      space: { number: 2, name: 'Quadra Central' },
    })
    expect(r.label).toContain('Quadra Central')
    expect(r.label).toContain('18:00')
  })

  it('linha de day use continua com o slot e kind dayuse', async () => {
    const { client } = makeClient([DAYUSE_ROW])
    const [r] = await getStudentRefunds(client, { studentId: 'u1' })
    expect(r.kind).toBe('dayuse')
    expect(r.slot).toMatchObject({ id: 's1', court: 1 })
    expect(r.rental).toBeNull()
    expect(r.label).toContain('Day use')
  })

  it('os embeds são left join (sem !inner): estorno de aluguel não some da lista', async () => {
    const { client, selects } = makeClient([])
    await getStudentRefunds(client, { studentId: 'u1' })
    expect(selects[0]).not.toContain('!inner')
    expect(selects[0]).toContain('rentals(')
  })

  it('o recorte por horário de day use deixa o aluguel de fora', async () => {
    const { client } = makeClient([RENTAL_ROW, DAYUSE_ROW])
    const rows = await getStudentRefunds(client, { studentId: 'u1', slotId: 's1' })
    expect(rows.map((r) => r.id)).toEqual(['ref2'])
  })
})

describe('getOrgRefunds', () => {
  it('sem filtro traz as duas origens, cada uma com o seu kind', async () => {
    const { client, filters } = makeClient([RENTAL_ROW, DAYUSE_ROW])
    const rows = await getOrgRefunds(client, 'o1')
    expect(rows.map((r) => r.kind).sort()).toEqual(['dayuse', 'rental'])
    expect(filters.some(([op]) => op === 'not')).toBe(false)
  })

  it("kind 'dayuse' filtra no banco por booking_id preenchido", async () => {
    const { client, filters } = makeClient([DAYUSE_ROW])
    await getOrgRefunds(client, 'o1', { kind: 'dayuse' })
    expect(filters).toContainEqual(['not', 'booking_id', 'is.null'])
  })

  it("kind 'rental' filtra por rental_id preenchido e rotula pelo espaço", async () => {
    const { client, filters } = makeClient([RENTAL_ROW])
    const [r] = await getOrgRefunds(client, 'o1', { kind: 'rental' })
    expect(filters).toContainEqual(['not', 'rental_id', 'is.null'])
    expect(r.kind).toBe('rental')
    expect(r.studentName).toBe('Maria')
    expect(r.label).toContain('Quadra Central')
  })
})
