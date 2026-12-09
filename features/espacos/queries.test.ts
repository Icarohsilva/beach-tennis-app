// features/espacos/queries.test.ts
import { describe, it, expect, vi, afterEach } from 'vitest'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

import * as Sentry from '@sentry/nextjs'
import { getSpaceNames } from './queries'
import { spaceLabel } from '@/lib/espacos/spaceLabel'

/** Cliente que responde `select ... range` com o resultado dado (ou lança). */
function client(result: { data?: unknown; error?: { message: string } | null } | Error) {
  const b: Record<string, unknown> = {
    select: () => b, eq: () => b, order: () => b,
    range: () => (result instanceof Error ? Promise.reject(result) : Promise.resolve({ data: null, error: null, ...result })),
  }
  return { from: vi.fn(() => b) } as never
}

afterEach(() => vi.clearAllMocks())

describe('getSpaceNames', () => {
  it('número -> nome', async () => {
    const names = await getSpaceNames(client({ data: [{ number: 1, name: 'Central' }, { number: 2, name: 'Coberta' }] }), 'o1')
    expect(names).toEqual(new Map([[1, 'Central'], [2, 'Coberta']]))
  })

  it('erro do banco não lança: mapa vazio, rótulo cai em "Espaço N", e o erro é registrado', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const names = await getSpaceNames(client({ error: { message: 'timeout' } }), 'o1')
    expect(names.size).toBe(0)
    expect(spaceLabel(names, 3)).toBe('Espaço 3')
    expect(spy).toHaveBeenCalled()
    expect(Sentry.captureException).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ extra: { orgId: 'o1' } }))
    spy.mockRestore()
  })

  it('exceção de rede também não lança', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(getSpaceNames(client(new Error('fetch failed')), 'o1')).resolves.toEqual(new Map())
    spy.mockRestore()
  })
})
