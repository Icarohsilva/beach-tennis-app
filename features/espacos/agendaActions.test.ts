// features/espacos/agendaActions.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: vi.fn(),
  getStaffContext: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/features/aulas/adminActions', () => ({ updateSessionOverride: vi.fn() }))
vi.mock('@/lib/notifications/dispatch', () => ({ notifyUsers: vi.fn() }))
vi.mock('@/features/aulas/sessionUtils', () => ({ expectedStudentIds: vi.fn() }))
vi.mock('@/features/espacos/queries', () => ({ getSpaceNames: vi.fn() }))
vi.mock('@/features/espacos/conflictQueries', async (orig) => ({
  ...(await orig<typeof import('@/features/espacos/conflictQueries')>()),
  findDateConflicts: vi.fn(),
}))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

import { moveSessionOnAgenda } from './agendaActions'
import { createAdminClient, getStaffContext } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { updateSessionOverride } from '@/features/aulas/adminActions'
import { notifyUsers } from '@/lib/notifications/dispatch'
import { expectedStudentIds } from '@/features/aulas/sessionUtils'
import { getSpaceNames } from '@/features/espacos/queries'
import { findDateConflicts } from '@/features/espacos/conflictQueries'

const CLS = { name: 'Turma A', start_time: '18:00:00', end_time: '19:00:00', court: 1, max_students: 8 }

function session(over: Record<string, unknown> = {}) {
  return {
    id: 's1', class_id: 'c1', session_date: '2026-12-15', status: 'scheduled',
    start_time: null, end_time: null, court: null, max_students: null,
    class: CLS, ...over,
  }
}

function setup(opts: { session?: unknown; space?: unknown } = {}) {
  const sessionRow = 'session' in opts ? opts.session : session()
  const spaceRow = 'space' in opts ? opts.space : { number: 2, kind: 'court', is_active: true }
  const from = vi.fn((table: string) => {
    const b: Record<string, unknown> = {
      select: () => b, eq: () => b,
      maybeSingle: () => Promise.resolve({
        data: table === 'class_sessions' ? sessionRow : table === 'spaces' ? spaceRow : null,
      }),
    }
    return b
  })
  vi.mocked(createAdminClient).mockReturnValue({ from } as never)
  return from
}

const to = { spaceNumber: 2, start: '20:00', end: '21:00' }

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-08T15:00:00Z'))
  vi.mocked(getStaffContext).mockResolvedValue({ userId: 'u', organizationId: 'o1', isOwner: true })
  vi.mocked(findDateConflicts).mockResolvedValue([])
  vi.mocked(updateSessionOverride).mockResolvedValue({})
  vi.mocked(expectedStudentIds).mockResolvedValue(['u1', 'u2'])
  vi.mocked(getSpaceNames).mockResolvedValue(new Map([[2, 'Quadra 2']]))
  vi.mocked(notifyUsers).mockResolvedValue(undefined)
})
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks() })

describe('moveSessionOnAgenda', () => {
  it('recusa quem não é dono, sem consultar nem gravar', async () => {
    vi.mocked(getStaffContext).mockResolvedValue({ userId: 'u', organizationId: 'o1', isOwner: false })
    const from = setup()
    expect((await moveSessionOnAgenda('s1', to)).error).toBe('Só o dono da arena muda a agenda.')
    expect(from).not.toHaveBeenCalled()
    expect(updateSessionOverride).not.toHaveBeenCalled()
  })

  it('aula inexistente', async () => {
    setup({ session: null })
    expect((await moveSessionOnAgenda('s1', to)).error).toBe('Aula não encontrada.')
  })

  it.each(['cancelled', 'completed'])('recusa aula %s sem gravar', async (status) => {
    setup({ session: session({ status }) })
    expect((await moveSessionOnAgenda('s1', to)).error).toBe('Esta aula não pode mais ser movida.')
    expect(updateSessionOverride).not.toHaveBeenCalled()
  })

  it('recusa espaço desconhecido', async () => {
    setup({ space: null })
    expect((await moveSessionOnAgenda('s1', to)).error).toBe('Espaço não encontrado.')
    expect(findDateConflicts).not.toHaveBeenCalled()
    expect(updateSessionOverride).not.toHaveBeenCalled()
  })

  it('recusa o que o seletor da turma não oferece: espaço desativado ou que não é quadra', async () => {
    setup({ space: { number: 2, kind: 'court', is_active: false } })
    expect((await moveSessionOnAgenda('s1', to)).error).toBe('Este espaço está desativado.')
    setup({ space: { number: 2, kind: 'other', is_active: true } })
    expect((await moveSessionOnAgenda('s1', to)).error).toBe('Este espaço não é quadra: aula só vai para uma quadra.')
    expect(findDateConflicts).not.toHaveBeenCalled()
    expect(updateSessionOverride).not.toHaveBeenCalled()
  })

  it('a quadra atual da aula, mesmo desativada, aceita mudar só o horário (como o seletor)', async () => {
    setup({ space: { number: 1, kind: 'court', is_active: false } })
    const r = await moveSessionOnAgenda('s1', { spaceNumber: 1, start: '20:00', end: '21:00' })
    expect(r.error).toBeUndefined()
    expect(updateSessionOverride).toHaveBeenCalled()
  })

  it('recusa aula que já começou, sem consultar nem gravar', async () => {
    // relógio: 2026-12-08 12:00 BRT
    setup({ session: session({ session_date: '2026-12-01' }) })
    expect((await moveSessionOnAgenda('s1', to)).error).toBe('Esta aula já começou.')
    setup({ session: session({ session_date: '2026-12-08', start_time: '11:30:00', end_time: '13:00:00' }) })
    expect((await moveSessionOnAgenda('s1', to)).error).toBe('Esta aula já começou.')
    setup({ session: session({ session_date: '2026-12-08', start_time: '12:00:00', end_time: '13:00:00' }) })
    expect((await moveSessionOnAgenda('s1', to)).error).toBe('Esta aula já começou.')
    expect(findDateConflicts).not.toHaveBeenCalled()
    expect(updateSessionOverride).not.toHaveBeenCalled()
    expect(notifyUsers).not.toHaveBeenCalled()
  })

  it('aula de hoje que ainda não começou move e avisa', async () => {
    // a turma é às 18:00 BRT; agora são 12:00 BRT
    setup({ session: session({ session_date: '2026-12-08' }) })
    const r = await moveSessionOnAgenda('s1', to)
    expect(r.error).toBeUndefined()
    expect(notifyUsers).toHaveBeenCalled()
  })

  it('recusa horário inválido', async () => {
    setup()
    expect((await moveSessionOnAgenda('s1', { ...to, start: '21:00', end: '20:00' })).error).toBeTruthy()
    expect((await moveSessionOnAgenda('s1', { ...to, start: '8h', end: '9h' })).error).toBeTruthy()
    expect(updateSessionOverride).not.toHaveBeenCalled()
  })

  it('no-op: destino igual ao efetivo não consulta, grava nem avisa', async () => {
    setup({ session: session({ court: 2, start_time: '20:00:00', end_time: '21:00:00' }) })
    expect(await moveSessionOnAgenda('s1', to)).toEqual({})
    expect(findDateConflicts).not.toHaveBeenCalled()
    expect(updateSessionOverride).not.toHaveBeenCalled()
    expect(notifyUsers).not.toHaveBeenCalled()
  })

  it('devolve conflitos sem gravar', async () => {
    setup()
    vi.mocked(findDateConflicts).mockResolvedValue([
      { date: '2026-12-15', start: '20:00', end: '21:00', spaceLabel: 'Quadra 2', label: 'Turma B' },
    ])
    const r = await moveSessionOnAgenda('s1', to)
    expect(r.conflicts).toHaveLength(1)
    expect(updateSessionOverride).not.toHaveBeenCalled()
    expect(notifyUsers).not.toHaveBeenCalled()
    expect(findDateConflicts).toHaveBeenCalledWith(expect.anything(), 'o1', expect.objectContaining({
      source: 'class_session', sourceId: 's1', date: '2026-12-15', spaceNumber: 2, start: '20:00', end: '21:00',
    }))
  })

  it('aluguel no destino: recusa mesmo com allowConflicts, sem gravar nem avisar', async () => {
    setup()
    vi.mocked(findDateConflicts).mockResolvedValue([
      { date: '2026-12-15', start: '20:00', end: '21:00', spaceLabel: 'Quadra 2', label: 'Aluguel', rental: true },
    ])
    for (const opts of [undefined, { allowConflicts: true }]) {
      const r = await moveSessionOnAgenda('s1', to, opts)
      expect(r.error).toContain('Cancele o aluguel')
    }
    expect(updateSessionOverride).not.toHaveBeenCalled()
    expect(notifyUsers).not.toHaveBeenCalled()
  })

  it('volta a herdar quando o destino é o horário da turma', async () => {
    setup({ session: session({ court: 2, start_time: '20:00:00', end_time: '21:00:00' }) })
    await moveSessionOnAgenda('s1', { spaceNumber: 1, start: '18:00', end: '19:00' })
    expect(updateSessionOverride).toHaveBeenCalledWith('s1', {
      start_time: null, end_time: null, court: null, max_students: null,
    }, { allowConflicts: true })
  })

  it('herda só a quadra quando o horário muda e a quadra volta à da turma', async () => {
    setup({ session: session({ court: 2 }) })
    await moveSessionOnAgenda('s1', { spaceNumber: 1, start: '20:00', end: '21:00' })
    expect(updateSessionOverride).toHaveBeenCalledWith('s1', {
      start_time: '20:00', end_time: '21:00', court: null, max_students: null,
    }, { allowConflicts: true })
  })

  it('preserva o max_students do override da sessão', async () => {
    setup({ session: session({ max_students: 5 }) })
    await moveSessionOnAgenda('s1', to)
    // `allowConflicts`: a checagem já rodou aqui; updateSessionOverride não consulta de novo.
    expect(updateSessionOverride).toHaveBeenCalledWith('s1', {
      start_time: '20:00', end_time: '21:00', court: 2, max_students: 5,
    }, { allowConflicts: true })
  })

  it('avisa os esperados e devolve a contagem', async () => {
    setup()
    const r = await moveSessionOnAgenda('s1', to, { allowConflicts: true })
    expect(r.affected).toBe(2)
    expect(notifyUsers).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      orgId: 'o1',
      recipients: [{ userId: 'u1' }, { userId: 'u2' }],
      type: 'session_moved',
      title: 'Aula remarcada',
      body: 'Turma A de 15/12 agora é 20:00–21:00 em Quadra 2.',
      channels: ['inapp', 'push'],
    }))
    expect(revalidatePath).toHaveBeenCalledWith('/admin/agenda')
  })

  it('erro do updateSessionOverride não avisa; warning passa adiante', async () => {
    setup()
    vi.mocked(updateSessionOverride).mockResolvedValueOnce({ error: 'x' })
    expect((await moveSessionOnAgenda('s1', to)).error).toBe('x')
    expect(notifyUsers).not.toHaveBeenCalled()
    vi.mocked(updateSessionOverride).mockResolvedValueOnce({ warning: 'w' })
    expect((await moveSessionOnAgenda('s1', to)).warning).toBe('w')
  })

  it('falha no aviso não derruba a mudança', async () => {
    setup()
    vi.mocked(notifyUsers).mockRejectedValue(new Error('boom'))
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const r = await moveSessionOnAgenda('s1', to)
    expect(r.error).toBeUndefined()
    expect(r.affected).toBe(0)
    spy.mockRestore()
  })
})
