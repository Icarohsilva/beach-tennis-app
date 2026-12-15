// getRentalForBooker: o filtro por booker_id é a autorização (service role não tem RLS).
import { describe, it, expect, vi } from 'vitest'

vi.mock('@/features/dayuse/refundQueries', () => ({ getStudentRefunds: vi.fn().mockResolvedValue([]) }))

import { getRentalForBooker } from './queries'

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
})
