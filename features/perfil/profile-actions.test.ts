import { describe, it, expect, vi, beforeEach } from 'vitest'

const state = { orgId: null as string | null, upserts: 0, updated: null as unknown }
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/features/liga/extraPoints', () => ({ checkProfileComplete: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({
  getActiveOrgId: async () => state.orgId,
  createAdminClient: () => ({}),
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: (t: string) => ({
      update: (p: unknown) => { state.updated = p; return { eq: async () => ({ error: null }) } },
      upsert: async () => { if (t === 'medical_profiles') state.upserts++; return { error: null } },
    }),
  }),
}))

import { updatePersonalData } from './profile-actions'

beforeEach(() => Object.assign(state, { orgId: null, upserts: 0, updated: null }))

describe('updatePersonalData sem academia (conta só de Duelos)', () => {
  it('salva nome e WhatsApp e não toca em medical_profiles quando a data vem vazia', async () => {
    const r = await updatePersonalData({ full_name: 'Ana', phone: '(31) 98105-0135', birth_date: '' })
    expect(r).toEqual({})
    expect(state.updated).toEqual({ full_name: 'Ana', phone: '(31) 98105-0135' })
    expect(state.upserts).toBe(0)
  })
  it('data preenchida sem academia diz o motivo em vez de "recarregue a página"', async () => {
    const r = await updatePersonalData({ full_name: 'Ana', birth_date: '2000-01-01' })
    expect(r.error).toMatch(/academia/i)
    expect(r.error).not.toMatch(/recarregue/i)
  })
  it('com academia grava a data', async () => {
    state.orgId = 'o1'
    expect(await updatePersonalData({ full_name: 'Ana', birth_date: '2000-01-01' })).toEqual({})
    expect(state.upserts).toBe(1)
  })
})
