// features/checkin/resolvePendingCheckin.test.ts
// Vincular um check-in sem aluno a um MENSALISTA grava só o código: gravar `partner`
// o faria entrar pelo parceiro em vez do plano e gerar pendência de check-in.
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
  createAdminClient: vi.fn(),
  getActiveOrgId: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/billing/planEligibility', () => ({ hasActiveSubscriptionPlan: vi.fn() }))
vi.mock('@/lib/checkin/ingest', () => ({ recordResolvedCheckin: vi.fn().mockResolvedValue({}) }))
vi.mock('@/lib/checkin/orgCheckinTarget', () => ({
  getOrgDefaultCheckinTarget: vi.fn().mockResolvedValue(8),
}))

import { resolvePendingCheckin } from './actions'
import { createClient, createAdminClient, getActiveOrgId } from '@/lib/supabase/server'
import { hasActiveSubscriptionPlan } from '@/lib/billing/planEligibility'

function setup(isSubscriber: boolean) {
  const updates: { table: string; patch: Record<string, unknown> }[] = []
  vi.mocked(createClient).mockReturnValue({
    auth: { getUser: async () => ({ data: { user: { id: 'admin-1' } } }) },
  } as never)
  vi.mocked(getActiveOrgId).mockResolvedValue('org-1')
  vi.mocked(hasActiveSubscriptionPlan).mockResolvedValue(isSubscriber)

  const rowsByTable: Record<string, unknown> = {
    memberships: { role: 'admin', user_id: 'stu-1', monthly_checkin_target: 0 },
    pending_checkins: {
      id: 'p1',
      partner: 'totalpass',
      partner_member_id: 'eq2b 3fbk',
      checkin_date: '2026-12-18',
      external_ref: 'ref-1',
      resolved: false,
      partner_validated: true,
      created_at: '2026-12-18T21:17:26Z',
    },
  }
  vi.mocked(createAdminClient).mockReturnValue({
    from(table: string) {
      const b: Record<string, unknown> = {}
      b.select = () => b
      b.eq = () => b
      b.maybeSingle = () => Promise.resolve({ data: rowsByTable[table] ?? null })
      b.single = b.maybeSingle
      b.update = (patch: Record<string, unknown>) => {
        updates.push({ table, patch })
        return b
      }
      b.then = (res: (v: unknown) => void) => res({ error: null })
      return b
    },
  } as never)
  return updates
}

describe('resolvePendingCheckin', () => {
  beforeEach(() => vi.clearAllMocks())

  it('mensalista: grava o código em maiúsculas e NÃO grava partner nem meta', async () => {
    const updates = setup(true)
    expect(await resolvePendingCheckin('p1', 'stu-1')).toEqual({})
    const patch = updates.find((u) => u.table === 'memberships')!.patch
    expect(patch.totalpass_id).toBe('EQ2B3FBK')
    expect('partner' in patch).toBe(false)
    expect('monthly_checkin_target' in patch).toBe(false)
  })

  it('aluno sem plano: vira aluno do parceiro com a meta padrão da academia', async () => {
    const updates = setup(false)
    await resolvePendingCheckin('p1', 'stu-1')
    const patch = updates.find((u) => u.table === 'memberships')!.patch
    expect(patch).toMatchObject({ partner: 'totalpass', totalpass_id: 'EQ2B3FBK', monthly_checkin_target: 8 })
  })
})
