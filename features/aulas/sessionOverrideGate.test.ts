// features/aulas/sessionOverrideGate.test.ts
// A trava de conflito de `updateSessionOverride` (remarcar UMA data). Arquivo próprio, no
// mesmo molde de stub de adminActions.test.ts, porque aqui o servidor de conflitos e o
// papel (dono/professor) também são simulados.
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: vi.fn(),
  getStaffContext: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('./authGuards', () => ({ requireAdmin: vi.fn() }))
vi.mock('./waitlistActions', () => ({ promoteFromWaitlist: vi.fn() }))
vi.mock('@/features/espacos/conflictQueries', async (orig) => ({
  ...(await orig<typeof import('@/features/espacos/conflictQueries')>()),
  findDateConflicts: vi.fn(),
}))

import { updateSessionOverride } from './adminActions'
import { createAdminClient, getStaffContext } from '@/lib/supabase/server'
import { requireAdmin } from './authGuards'
import {
  findDateConflicts, CONFLICT_NEEDS_OWNER, type ConflictSummary,
} from '@/features/espacos/conflictQueries'

const CLS = { name: 'Turma A', start_time: '18:00:00', end_time: '19:00:00', court: 1, max_students: 8 }
const CONFLICT: ConflictSummary = {
  date: '2026-12-15', start: '20:00', end: '21:00', spaceLabel: 'Quadra 2', label: 'Turma B',
}

/** Sessão sem override (herda a turma) salvo o que vier em `over`. */
function session(over: Record<string, unknown> = {}) {
  return { id: 's1', session_date: '2026-12-15', start_time: null, end_time: null, court: null, class: CLS, ...over }
}

function setup(row: unknown = session()) {
  const update = vi.fn()
  const from = vi.fn(() => {
    const b: Record<string, unknown> = {
      select: () => b,
      eq: () => b,
      update: (v: unknown) => { update(v); return b },
      maybeSingle: () => Promise.resolve({ data: row }),
      then: (resolve: (v: unknown) => void) => Promise.resolve({ data: null, error: null, count: 0 }).then(resolve),
    }
    return b
  })
  vi.mocked(createAdminClient).mockReturnValue({ from } as never)
  return { update }
}

const unchanged = { start_time: null, end_time: null, court: null, max_students: null }

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(requireAdmin).mockResolvedValue({ userId: 'u', orgId: 'o1' })
  vi.mocked(getStaffContext).mockResolvedValue({ userId: 'u', organizationId: 'o1', isOwner: true })
  vi.mocked(findDateConflicts).mockResolvedValue([])
})

describe('updateSessionOverride — trava de conflito', () => {
  it('dono, conflito e sem a flag: devolve a lista e não grava', async () => {
    const { update } = setup()
    vi.mocked(findDateConflicts).mockResolvedValue([CONFLICT])
    const r = await updateSessionOverride('s1', { ...unchanged, court: 2, start_time: '20:00:00', end_time: '21:00:00' })
    expect(r).toEqual({ conflicts: [CONFLICT] })
    expect(update).not.toHaveBeenCalled()
    expect(findDateConflicts).toHaveBeenCalledWith(expect.anything(), 'o1', expect.objectContaining({
      spaceNumber: 2, date: '2026-12-15', start: '20:00', end: '21:00',
      source: 'class_session', sourceId: 's1', label: 'Turma Turma A',
    }))
  })

  it('dono confirmando (allowConflicts) com conflito de aula grava', async () => {
    const { update } = setup()
    vi.mocked(findDateConflicts).mockResolvedValue([CONFLICT])
    const r = await updateSessionOverride('s1', { ...unchanged, court: 2 }, { allowConflicts: true })
    expect(r).toEqual({})
    expect(update).toHaveBeenCalledWith({ ...unchanged, court: 2 })
  })

  it('dono confirmando NÃO força por cima de aluguel: consulta de novo e recusa', async () => {
    const { update } = setup()
    vi.mocked(findDateConflicts).mockResolvedValue([{ ...CONFLICT, label: 'Aluguel', rental: true }])
    const r = await updateSessionOverride('s1', { ...unchanged, court: 2 }, { allowConflicts: true })
    expect(findDateConflicts).toHaveBeenCalled()
    expect(r.error).toContain('Cancele o aluguel')
    expect(update).not.toHaveBeenCalled()
  })

  it('professor com conflito: erro, sem gravar', async () => {
    vi.mocked(getStaffContext).mockResolvedValue({ userId: 'u', organizationId: 'o1', isOwner: false })
    const { update } = setup()
    vi.mocked(findDateConflicts).mockResolvedValue([CONFLICT])
    const r = await updateSessionOverride('s1', { ...unchanged, court: 2 })
    expect(r).toEqual({ error: CONFLICT_NEEDS_OWNER })
    expect(update).not.toHaveBeenCalled()
  })

  it('professor sem conflito grava normalmente', async () => {
    vi.mocked(getStaffContext).mockResolvedValue({ userId: 'u', organizationId: 'o1', isOwner: false })
    const { update } = setup()
    expect(await updateSessionOverride('s1', { ...unchanged, court: 2 })).toEqual({})
    expect(update).toHaveBeenCalled()
  })

  it('quadra e horário iguais (só a lotação muda): não consulta conflito', async () => {
    const { update } = setup()
    expect(await updateSessionOverride('s1', { ...unchanged, max_students: 5 })).toEqual({})
    expect(findDateConflicts).not.toHaveBeenCalled()
    expect(getStaffContext).not.toHaveBeenCalled()
    expect(update).toHaveBeenCalled()
  })

  it('gravar o mesmo horário que já herda (override explícito igual) também não consulta', async () => {
    setup()
    await updateSessionOverride('s1', { start_time: '18:00:00', end_time: '19:00:00', court: 1, max_students: null })
    expect(findDateConflicts).not.toHaveBeenCalled()
  })

  it('voltar a herdar a turma compara os valores EFETIVOS e checa o lugar da turma', async () => {
    setup(session({ court: 2, start_time: '20:00:00', end_time: '21:00:00' }))
    vi.mocked(findDateConflicts).mockResolvedValue([CONFLICT])
    const r = await updateSessionOverride('s1', unchanged)
    expect(r.conflicts).toEqual([CONFLICT])
    expect(findDateConflicts).toHaveBeenCalledWith(expect.anything(), 'o1', expect.objectContaining({
      spaceNumber: 1, start: '18:00', end: '19:00',
    }))
  })

  it('voltar a herdar quando o override já era igual à turma não consulta', async () => {
    setup(session({ court: 1, start_time: '18:00:00', end_time: '19:00:00' }))
    await updateSessionOverride('s1', unchanged)
    expect(findDateConflicts).not.toHaveBeenCalled()
  })

  it('allowConflicts de professor é erro mesmo sem mudança', async () => {
    vi.mocked(getStaffContext).mockResolvedValue({ userId: 'u', organizationId: 'o1', isOwner: false })
    const { update } = setup()
    expect(await updateSessionOverride('s1', unchanged, { allowConflicts: true })).toEqual({ error: CONFLICT_NEEDS_OWNER })
    expect(update).not.toHaveBeenCalled()
  })
})
