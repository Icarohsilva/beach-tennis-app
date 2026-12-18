// getRentalForBooker: o filtro por booker_id é a autorização (service role não tem RLS).
import { describe, it, expect, vi } from 'vitest'

vi.mock('@/features/dayuse/refundQueries', () => ({ getStudentRefunds: vi.fn().mockResolvedValue([]), getOrgRefunds: vi.fn().mockResolvedValue([]) }))

import { getRentalForBooker } from './queries'
import { getStudentRefunds } from '@/features/dayuse/refundQueries'

function fakeClient(row: Record<string, unknown> | null) {
  const eqs: Array<[string, unknown]> = []
  const b: Record<string, unknown> = {}
  b.select = () => b
  b.in = () => b
  b.eq = (k: string, v: unknown) => { eqs.push([k, v]); return b }
  b.maybeSingle = async () => ({ data: row })
  // system_settings termina sem maybeSingle: torna o builder "thenable".
  b.then = (res: (v: unknown) => void) => res({ data: [{ key: 'pix_key', value: ' k@x.com ' }] })
  return { client: { from: (t: string) => (t === 'rentals' ? b : { ...b }) } as never, eqs }
}

describe('getRentalForBooker', () => {
  it('filtra por id E por booker_id; sem linha devolve null', async () => {
    const { client, eqs } = fakeClient(null)
    expect(await getRentalForBooker(client, 'r1', 'u1')).toBeNull()
    expect(eqs).toContainEqual(['id', 'r1'])
    expect(eqs).toContainEqual(['booker_id', 'u1'])
  })

  it('monta espaço, arena e chave PIX', async () => {
    const { client } = fakeClient({
      id: 'r1', organization_id: 'o1', spaces: { name: null, number: 2 }, organizations: { name: 'Arena', slug: 'arena' },
    })
    const r = await getRentalForBooker(client, 'r1', 'u1')
    expect(r).toMatchObject({ spaceName: 'Espaço 2', orgName: 'Arena', orgSlug: 'arena', pixKey: 'k@x.com', refund: null })
  })

  it('estorno de OUTRO aluguel ou de day use não aparece como o desta reserva', async () => {
    vi.mocked(getStudentRefunds).mockResolvedValueOnce([
      { id: 'x1', rental_id: 'r-outro' },
      { id: 'x2', rental_id: null, booking_id: 'b1' },
      { id: 'x3', rental_id: 'r1' },
    ] as never)
    const { client } = fakeClient({
      id: 'r1', organization_id: 'o1', spaces: { name: null, number: 2 }, organizations: { name: 'Arena', slug: 'arena' },
    })
    expect((await getRentalForBooker(client, 'r1', 'u1'))?.refund?.id).toBe('x3')

    vi.mocked(getStudentRefunds).mockResolvedValueOnce([{ id: 'x1', rental_id: 'r-outro' }] as never)
    expect((await getRentalForBooker(client, 'r1', 'u1'))?.refund).toBeNull()
  })
})
