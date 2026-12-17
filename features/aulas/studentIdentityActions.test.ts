// features/aulas/studentIdentityActions.test.ts
// Exclusão permanente e os Duelos: depois de anonimizar, a pessoa sai dos Duelos (duelos abertos
// cancelados, `left_at`) e a linha de `duel_profiles` é apagada, porque ali mora a data de
// nascimento, que não tem razão de sobreviver a quem foi excluído. O retiro é best-effort: falha
// vai para o Sentry e nunca desfaz a anonimização já gravada.
import { describe, it, expect, vi, beforeEach } from 'vitest'

type Row = Record<string, unknown>

const calls: Array<{ table: string; op: string; payload?: Row; filters: Array<[string, unknown]> }> = []
let failDelete: string | null = null

const tables: Record<string, Row | Row[] | null> = {}

function builder(table: string) {
  let op = 'select'
  let payload: Row | undefined
  const filters: Array<[string, unknown]> = []
  const result = () => {
    calls.push({ table, op, payload, filters })
    if (op === 'delete' && failDelete === table) return { data: null, error: { message: 'boom' } }
    if (op === 'select') {
      const v = tables[table]
      return { data: v ?? null, error: null }
    }
    return { data: null, error: null }
  }
  const b: Record<string, unknown> = {
    select() { return b },
    update(p: Row) { op = 'update'; payload = p; return b },
    delete() { op = 'delete'; return b },
    eq(c: string, v: unknown) { filters.push([c, v]); return b },
    neq(c: string, v: unknown) { filters.push([`!${c}`, v]); return b },
    maybeSingle: async () => result(),
    then(resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) {
      return Promise.resolve(result()).then(resolve, reject)
    },
  }
  return b
}

const adminClient = {
  from: (t: string) => builder(t),
  auth: {
    admin: {
      getUserById: vi.fn(async () => ({ data: { user: { id: 'stu' } } })),
      deleteUser: vi.fn(async () => ({ error: null })),
    },
  },
}

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createAdminClient: () => adminClient }))
vi.mock('./authGuards', () => ({ requireAdmin: async () => ({ userId: 'adm', orgId: 'org' }) }))
vi.mock('@/lib/notifications/email', () => ({ sendEmail: vi.fn() }))
const captureException = vi.fn()
vi.mock('@sentry/nextjs', () => ({ captureException: (...a: unknown[]) => captureException(...a) }))
const withdrawFromDuelos = vi.fn()
vi.mock('@/features/duelos/withdraw', () => ({
  withdrawFromDuelos: (...a: unknown[]) => withdrawFromDuelos(...a),
}))

import { permanentlyDeleteStudent } from './studentIdentityActions'

beforeEach(() => {
  calls.length = 0
  failDelete = null
  captureException.mockReset()
  withdrawFromDuelos.mockReset()
  withdrawFromDuelos.mockResolvedValue({})
  tables.memberships = null
  tables.profiles = { deleted_at: null }
})

/** A mesma tabela é lida duas vezes (o vínculo desta academia e os das outras). */
function setMemberships() {
  let n = 0
  tables.memberships = null
  const orig = adminClient.from
  adminClient.from = (t: string) => {
    if (t === 'memberships') {
      n += 1
      tables.memberships = n === 1 ? { role: 'student', archived_at: '2026-12-01' } : []
    }
    return orig(t)
  }
  return () => { adminClient.from = orig }
}

describe('permanentlyDeleteStudent e os Duelos', () => {
  it('tira a pessoa dos Duelos e apaga duel_profiles depois de anonimizar', async () => {
    const restore = setMemberships()
    const res = await permanentlyDeleteStudent('stu')
    restore()
    expect(res).toEqual({})
    expect(withdrawFromDuelos).toHaveBeenCalledWith(adminClient, 'stu', 'delete')
    const anonymize = calls.findIndex((c) => c.table === 'profiles' && c.op === 'update')
    const del = calls.findIndex((c) => c.table === 'duel_profiles' && c.op === 'delete')
    expect(anonymize).toBeGreaterThanOrEqual(0)
    expect(del).toBeGreaterThan(anonymize)
    expect(calls[del].filters).toEqual([['profile_id', 'stu']])
  })

  it('retiro que não terminou não desfaz a exclusão (o próprio withdraw já registra no Sentry)', async () => {
    withdrawFromDuelos.mockResolvedValue({ failed: 'open' })
    const restore = setMemberships()
    const res = await permanentlyDeleteStudent('stu')
    restore()
    expect(res).toEqual({})
    // a linha com a data de nascimento sai mesmo assim
    expect(calls.some((c) => c.table === 'duel_profiles' && c.op === 'delete')).toBe(true)
  })

  it('retiro que lança exceção e delete que falha vão para o Sentry sem virar erro', async () => {
    withdrawFromDuelos.mockRejectedValue(new Error('rede'))
    failDelete = 'duel_profiles'
    const restore = setMemberships()
    const res = await permanentlyDeleteStudent('stu')
    restore()
    expect(res).toEqual({})
    expect(captureException).toHaveBeenCalledTimes(2)
  })

  it('não mexe nos Duelos quando a anonimização falha', async () => {
    const restore = setMemberships()
    const orig = adminClient.from
    adminClient.from = (t: string) => {
      const b = orig(t) as Record<string, unknown>
      if (t !== 'profiles') return b
      const upd = b.update as (p: Row) => unknown
      b.update = (p: Row) => {
        upd(p)
        return { eq: async () => ({ error: { message: 'x' } }) }
      }
      return b
    }
    const res = await permanentlyDeleteStudent('stu')
    adminClient.from = orig
    restore()
    expect(res.error).toBeTruthy()
    expect(withdrawFromDuelos).not.toHaveBeenCalled()
  })
})
