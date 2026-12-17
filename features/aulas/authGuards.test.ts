import { describe, it, expect, vi, beforeEach } from 'vitest'

const getUser = vi.fn()
const single = vi.fn()
const getStaffContext = vi.fn()

vi.mock('@/lib/supabase/server', () => ({
  createClient: () => ({ auth: { getUser } }),
  createAdminClient: () => ({
    from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ single }) }) }) }),
  }),
  getActiveOrgId: async () => 'org-1',
  getStaffContext: (...a: unknown[]) => getStaffContext(...a),
}))

import { requireOwnerAction } from './authGuards'

describe('requireOwnerAction', () => {
  beforeEach(() => {
    getUser.mockResolvedValue({ data: { user: { id: 'u1' } } })
    single.mockResolvedValue({ data: { role: 'admin' } })
  })

  it('recusa o professor (admin que não é dono)', async () => {
    getStaffContext.mockResolvedValue({ userId: 'u1', organizationId: 'org-1', isOwner: false })
    const r = await requireOwnerAction()
    expect(r.error).toMatch(/dono/)
  })

  it('aceita o dono', async () => {
    getStaffContext.mockResolvedValue({ userId: 'u1', organizationId: 'org-1', isOwner: true })
    const r = await requireOwnerAction()
    expect(r.error).toBeUndefined()
    expect(r.orgId).toBe('org-1')
  })

  it('propaga a recusa de quem nem é admin', async () => {
    single.mockResolvedValue({ data: { role: 'student' } })
    const r = await requireOwnerAction()
    expect(r.error).toMatch(/administrador/)
  })
})
