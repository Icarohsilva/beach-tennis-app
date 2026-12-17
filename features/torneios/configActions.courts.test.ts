import { describe, it, expect, vi, beforeEach } from 'vitest'

let stored: Record<string, unknown> | null
const updateMock = vi.fn()
const updateEq2 = vi.fn()

function builder() {
  const b: Record<string, unknown> = {}
  b.select = () => b
  b.eq = () => b
  b.single = () => Promise.resolve({ data: { role: 'admin' } })
  b.maybeSingle = () => Promise.resolve({ data: stored })
  b.update = (v: unknown) => { updateMock(v); return { eq: () => ({ eq: () => updateEq2() }) } }
  return b
}
vi.mock('@/lib/supabase/server', () => ({
  createClient: () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) } }),
  createAdminClient: () => ({ from: () => builder() }),
  getActiveOrgId: vi.fn().mockResolvedValue('org-1'),
  getStaffContext: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/features/espacos/conflictQueries', async (orig) => ({
  ...(await orig<typeof import('@/features/espacos/conflictQueries')>()),
  findDateConflicts: vi.fn(),
}))

import { updateTournamentCourts, updateTournamentContent } from './configActions'
import { getStaffContext } from '@/lib/supabase/server'
import { findDateConflicts, CONFLICT_NEEDS_OWNER, type ConflictSummary } from '@/features/espacos/conflictQueries'

const conflict: ConflictSummary = {
  date: '2026-12-20', start: '09:00', end: '10:00', spaceLabel: 'Quadra 1', label: 'Turma X',
}
const input = { courtNumbers: [2, 1], startTime: '09:00', endTime: '12:00' }

beforeEach(() => {
  vi.clearAllMocks()
  updateEq2.mockResolvedValue({ error: null })
  stored = { id: 't1', name: 'Open', date: '2026-12-20', court_numbers: [], start_time: null, end_time: null, event: null }
  vi.mocked(getStaffContext).mockResolvedValue({ isOwner: true } as never)
  vi.mocked(findDateConflicts).mockResolvedValue([])
})

describe('updateTournamentCourts', () => {
  it('dono com conflito recebe a lista e nada é gravado', async () => {
    vi.mocked(findDateConflicts).mockResolvedValue([conflict])
    const r = await updateTournamentCourts('t1', input)
    expect(r).toEqual({ conflicts: [conflict] })
    expect(findDateConflicts).toHaveBeenCalledTimes(2)
    expect(updateMock).not.toHaveBeenCalled()
  })

  it('dono confirmando grava quadras ordenadas', async () => {
    vi.mocked(findDateConflicts).mockResolvedValue([conflict])
    const r = await updateTournamentCourts('t1', input, { allowConflicts: true })
    expect(r).toEqual({})
    expect(updateMock).toHaveBeenCalledWith({ court_numbers: [1, 2], start_time: '09:00', end_time: '12:00' })
  })

  it('aluguel no horário: recusa mesmo com allowConflicts e não grava', async () => {
    vi.mocked(findDateConflicts).mockResolvedValue([{ ...conflict, label: 'Aluguel', rental: true }])
    const r = await updateTournamentCourts('t1', input, { allowConflicts: true })
    expect(r.error).toContain('Cancele o aluguel')
    expect(updateMock).not.toHaveBeenCalled()
  })

  it('não-dono com allowConflicts recebe erro sem consultar nem gravar', async () => {
    vi.mocked(getStaffContext).mockResolvedValue({ isOwner: false } as never)
    const r = await updateTournamentCourts('t1', input, { allowConflicts: true })
    expect(r).toEqual({ error: CONFLICT_NEEDS_OWNER })
    expect(findDateConflicts).not.toHaveBeenCalled()
    expect(updateMock).not.toHaveBeenCalled()
  })

  it('quadras e horários iguais aos gravados pulam a consulta', async () => {
    stored = { ...stored, court_numbers: [1, 2], start_time: '09:00:00', end_time: '12:00:00' }
    const r = await updateTournamentCourts('t1', input)
    expect(r).toEqual({})
    expect(findDateConflicts).not.toHaveBeenCalled()
  })

  it('courtNumbers que não é lista devolve erro de validação em vez de lançar', async () => {
    const r = await updateTournamentCourts('t1', { courtNumbers: '1,2', startTime: '09:00', endTime: '12:00' } as never)
    expect(r).toEqual({ error: 'Quadra inválida.' })
    expect(findDateConflicts).not.toHaveBeenCalled()
    expect(updateMock).not.toHaveBeenCalled()
  })

  it('sem quadras não consulta e zera o término', async () => {
    const r = await updateTournamentCourts('t1', { courtNumbers: [], startTime: null, endTime: null })
    expect(r).toEqual({})
    expect(findDateConflicts).not.toHaveBeenCalled()
  })

  it('validação recusa quadras sem horário', async () => {
    const r = await updateTournamentCourts('t1', { courtNumbers: [1], startTime: null, endTime: null })
    expect(r.error).toBeTruthy()
    expect(updateMock).not.toHaveBeenCalled()
  })
})

describe('updateTournamentContent: dono único do horário', () => {
  it('com quadras recusa horário diferente e não grava', async () => {
    stored = { ...stored, court_numbers: [1], start_time: '09:00:00', end_time: '12:00:00' }
    const r = await updateTournamentContent('t1', { start_time: '13:00:00' })
    expect(r.error).toBe('O horário deste torneio é definido em Quadras e horário.')
    expect(updateMock).not.toHaveBeenCalled()
  })

  it('com quadras aceita o mesmo horário', async () => {
    stored = { ...stored, court_numbers: [1], start_time: '09:00:00', end_time: '12:00:00' }
    const r = await updateTournamentContent('t1', { start_time: '09:00:00', venue: 'X' })
    expect(r).toEqual({})
    expect(updateMock).toHaveBeenCalled()
  })

  it('sem quadras muda o horário como antes', async () => {
    const r = await updateTournamentContent('t1', { start_time: '13:00:00' })
    expect(r).toEqual({})
    expect(updateMock).toHaveBeenCalledWith({ start_time: '13:00:00' })
  })

  it('início depois do término vira mensagem clara', async () => {
    stored = { ...stored, end_time: '12:00:00' }
    const r = await updateTournamentContent('t1', { start_time: '13:00:00' })
    expect(r.error).toMatch(/antes do término/)
    expect(updateMock).not.toHaveBeenCalled()
  })
})
