import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = { current: 'none' as string, updatedRows: [{ organization_id: 'o1' }] as unknown[] }
const updateSpy = vi.fn()
const inSpy = vi.fn()
const insertSpy = vi.fn()

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/billing/subscriptionEvents', () => ({
  recordSubscriptionEvent: vi.fn(),
  currentSubscriptionState: vi.fn(),
}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) } }),
  createAdminClient: () => ({
    from: (table: string) => {
      if (table === 'profiles') {
        return { select: () => ({ eq: () => ({ single: async () => ({ data: { is_platform_admin: true } }) }) }) }
      }
      if (table === 'platform_admin_audit_log') return { insert: insertSpy }
      return {
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: { courts_addon_status: state.current } }) }),
        }),
        update: (patch: unknown) => {
          updateSpy(patch)
          const chain = {
            eq: () => chain,
            in: (col: string, vals: string[]) => {
              inSpy(col, vals)
              return chain
            },
            select: async () => ({ data: state.updatedRows, error: null }),
          }
          return chain
        },
      }
    },
  }),
}))

import { setCourtsAddonComped } from './actions'

beforeEach(() => {
  state.current = 'none'
  state.updatedRows = [{ organization_id: 'o1' }]
  updateSpy.mockClear()
  inSpy.mockClear()
  insertSpy.mockClear()
})

describe('setCourtsAddonComped', () => {
  it.each(['trial', 'active'])('recusa cortesia (liga ou desliga) sobre %s', async (st) => {
    state.current = st
    for (const on of [true, false]) {
      const res = await setCourtsAddonComped('o1', on)
      expect(res.error).toMatch(/contratado/)
    }
    expect(updateSpy).not.toHaveBeenCalled()
  })

  it('desligar quem nunca teve é erro e não grava', async () => {
    const res = await setCourtsAddonComped('o1', false)
    expect(res.error).toBe('Esta academia não tem o adicional liberado.')
    expect(updateSpy).not.toHaveBeenCalled()
  })

  it('liga a partir de none/cancelled com filtro de status na escrita', async () => {
    state.current = 'cancelled'
    const res = await setCourtsAddonComped('o1', true)
    expect(res).toEqual({})
    expect(updateSpy.mock.calls[0][0]).toMatchObject({ courts_addon_status: 'comped' })
    expect(inSpy).toHaveBeenCalledWith('courts_addon_status', ['none', 'comped', 'cancelled'])
    expect(insertSpy).toHaveBeenCalled()
  })

  it('revoga cortesia gravando cancelled', async () => {
    state.current = 'comped'
    expect(await setCourtsAddonComped('o1', false)).toEqual({})
    expect(updateSpy.mock.calls[0][0]).toMatchObject({ courts_addon_status: 'cancelled' })
  })

  it('corrida: nenhuma linha atualizada devolve erro e não audita', async () => {
    state.current = 'comped'
    state.updatedRows = []
    const res = await setCourtsAddonComped('o1', false)
    expect(res.error).toMatch(/mudou/)
    expect(insertSpy).not.toHaveBeenCalled()
  })
})
