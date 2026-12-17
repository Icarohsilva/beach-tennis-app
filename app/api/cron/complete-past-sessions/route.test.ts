// app/api/cron/complete-past-sessions/route.test.ts
import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/auth/cronAuth', () => ({ verifyCronSecret: vi.fn() }))
vi.mock('@/lib/utils/gridSchedule', () => ({ brtToday: () => '2026-08-19' }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

import { GET } from './route'
import { verifyCronSecret } from '@/lib/auth/cronAuth'
import { createAdminClient } from '@/lib/supabase/server'

vi.mock('@/lib/supabase/server', () => ({ createAdminClient: vi.fn() }))
vi.mock('@/features/aluguel/expire', () => ({ expireStaleRentals: vi.fn() }))
import { expireStaleRentals } from '@/features/aluguel/expire'
import * as Sentry from '@sentry/nextjs'

/**
 * Fake client: só o encadeamento update().eq().lt().select() que a rota usa.
 * Grava os filtros aplicados para o teste conferir as duas travas (status e
 * data), e devolve `rows` como se fossem as sessões atualizadas.
 */
function makeClient(rows: { id: string }[], error: { message: string } | null = null) {
  const filters: Record<string, unknown> = {}
  const from = vi.fn(() => {
    const b: Record<string, unknown> = {}
    b.update = (payload: Record<string, unknown>) => {
      filters.payload = payload
      return b
    }
    b.eq = (field: string, value: unknown) => {
      filters[field] = value
      return b
    }
    b.lt = (field: string, value: unknown) => {
      filters[field] = value
      return b
    }
    b.select = () => Promise.resolve(error ? { data: null, error } : { data: rows, error: null })
    return b
  })
  return { client: { from } as never, filters }
}

const req = {} as never

describe('GET /api/cron/complete-past-sessions', () => {
  it('recusa sem o secret do cron', async () => {
    vi.mocked(verifyCronSecret).mockReturnValue(false)
    const res = await GET(req)
    expect(res.status).toBe(401)
  })

  it('fecha só o que está scheduled e é de uma data passada', async () => {
    vi.mocked(verifyCronSecret).mockReturnValue(true)
    const { client, filters } = makeClient([{ id: 's1' }, { id: 's2' }])
    vi.mocked(createAdminClient).mockReturnValue(client)

    const res = await GET(req)
    const body = await res.json()

    expect(filters.payload).toEqual({ status: 'completed' })
    expect(filters.status).toBe('scheduled')
    expect(filters.session_date).toBe('2026-08-19')
    expect(body).toMatchObject({ completed: 2 })
  })

  it('sem nada para fechar, devolve zero', async () => {
    vi.mocked(verifyCronSecret).mockReturnValue(true)
    const { client } = makeClient([])
    vi.mocked(createAdminClient).mockReturnValue(client)

    expect(await (await GET(req)).json()).toMatchObject({ completed: 0 })
  })

  it('erro do banco devolve 500 sem lançar', async () => {
    vi.mocked(verifyCronSecret).mockReturnValue(true)
    const { client } = makeClient([], { message: 'boom' })
    vi.mocked(createAdminClient).mockReturnValue(client)

    const res = await GET(req)
    expect(res.status).toBe(500)
  })

  it('vence os holds de aluguel da base inteira antes de fechar as sessões', async () => {
    vi.mocked(verifyCronSecret).mockReturnValue(true)
    vi.mocked(expireStaleRentals).mockReset()
    vi.mocked(expireStaleRentals).mockResolvedValue(4)
    const { client } = makeClient([{ id: 's1' }])
    vi.mocked(createAdminClient).mockReturnValue(client)

    const body = await (await GET(req)).json()
    expect(expireStaleRentals).toHaveBeenCalledWith(client, {})
    expect(body).toEqual({ completed: 1, rentalsExpired: 4 })
  })

  it('falha no vencimento dos aluguéis é registrada e o resto do cron segue', async () => {
    vi.mocked(verifyCronSecret).mockReturnValue(true)
    vi.mocked(expireStaleRentals).mockReset()
    vi.mocked(expireStaleRentals).mockRejectedValue(new Error('rpc caiu'))
    vi.mocked(Sentry.captureException).mockClear()
    const { client, filters } = makeClient([{ id: 's1' }])
    vi.mocked(createAdminClient).mockReturnValue(client)

    const res = await GET(req)
    expect(res.status).toBe(200)
    expect(filters.payload).toEqual({ status: 'completed' })
    expect(await res.json()).toEqual({ completed: 1, rentalsExpired: null })
    expect(Sentry.captureException).toHaveBeenCalled()
  })
})
