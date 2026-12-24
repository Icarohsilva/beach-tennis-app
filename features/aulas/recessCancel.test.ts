// features/aulas/recessCancel.test.ts
//
// O que este arquivo tranca: o recesso cancela dezenas de aulas de uma vez, e o erro caro é
// de dinheiro e de ruído — estornar duas vezes, estornar aula que já aconteceu, ou mandar ao
// aluno um aviso por aula em vez de um só.
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))
vi.mock('@/lib/notifications/dispatch', () => ({ notifyUsers: vi.fn().mockResolvedValue(undefined) }))
vi.mock('./cancelSessionBookings', () => ({ refundSessionBookings: vi.fn() }))
vi.mock('./sessionUtils', () => ({ expectedStudentIds: vi.fn() }))

import { cancelRecessSessions } from './recessCancel'
import { notifyUsers } from '@/lib/notifications/dispatch'
import { refundSessionBookings } from './cancelSessionBookings'
import { expectedStudentIds } from './sessionUtils'

interface Sess {
  id: string
  class_id: string
  session_date: string
  start_time: string | null
  class: { name: string; sport: string | null; start_time: string }
}

const sess = (id: string, date: string, time = '19:00:00'): Sess => ({
  id,
  class_id: `class-${id}`,
  session_date: date,
  start_time: null,
  class: { name: 'Beach Tennis', sport: 'beach-tennis', start_time: time },
})

/** Banco simulado: lista as aulas do período, aceita o update e responde às consultas do aviso. */
function makeClient(opts: { sessions: Sess[]; lostRace?: string[]; alreadyNotified?: string[] }) {
  const updates: { id: string | null; patch: Record<string, unknown> }[] = []
  const from = vi.fn((table: string) => {
    let isUpdate = false
    let patch: Record<string, unknown> = {}
    let id: string | null = null
    const b: Record<string, unknown> = {
      select: () => b,
      gte: () => b,
      lte: () => b,
      order: () => b,
      in: () => b,
      range: () => b,
      eq: (col: string, val: string) => {
        if (col === 'id') id = val
        return b
      },
      update: (p: Record<string, unknown>) => {
        isUpdate = true
        patch = p
        return b
      },
      then: (resolve: (v: unknown) => void) => {
        if (table === 'class_sessions' && isUpdate) {
          updates.push({ id, patch })
          const lost = id !== null && (opts.lostRace ?? []).includes(id)
          return Promise.resolve({ data: lost ? [] : [{ id }], error: null }).then(resolve)
        }
        if (table === 'class_sessions') return Promise.resolve({ data: opts.sessions, error: null }).then(resolve)
        if (table === 'notifications') {
          return Promise.resolve({ data: (opts.alreadyNotified ?? []).map((user_id) => ({ user_id })), error: null }).then(resolve)
        }
        return Promise.resolve({ data: [], error: null }).then(resolve)
      },
    }
    return b
  })
  return { client: { from } as never, updates }
}

const NOW = new Date('2026-12-24T13:00:00Z') // 10:00 em BRT
const BASE = { orgId: 'org-1', name: 'Férias de verão', start: '2026-12-26', end: '2027-01-05', now: NOW }

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(refundSessionBookings).mockImplementation(async (_c, { sessionId }) => ({
    cancelled: 2,
    refunded: 1,
    studentIds: [`stu-a-${sessionId}`, 'stu-comum'],
    waitlistStudentIds: [],
  }))
  vi.mocked(expectedStudentIds).mockResolvedValue(['stu-comum'])
})

describe('cancelRecessSessions', () => {
  it('cancela as aulas do período com o motivo do recesso e soma o que foi devolvido', async () => {
    const { client, updates } = makeClient({ sessions: [sess('s1', '2026-12-28'), sess('s2', '2026-12-30')] })

    const r = await cancelRecessSessions(client, BASE)

    expect(r).toMatchObject({ sessionsCancelled: 2, bookingsCancelled: 4, creditsRefunded: 2, remaining: 0, alreadyStarted: 0 })
    expect(updates.map((u) => u.patch)).toEqual([
      { status: 'cancelled', cancelled_reason: 'Recesso: Férias de verão' },
      { status: 'cancelled', cancelled_reason: 'Recesso: Férias de verão' },
    ])
    expect(refundSessionBookings).toHaveBeenCalledTimes(2)
    expect(vi.mocked(refundSessionBookings).mock.calls[0][1].reason).toContain('Recesso da arena')
  })

  it('avisa cada aluno UMA vez, mesmo que ele esteja em várias aulas do período', async () => {
    const { client } = makeClient({ sessions: [sess('s1', '2026-12-28'), sess('s2', '2026-12-30'), sess('s3', '2027-01-02')] })

    const r = await cancelRecessSessions(client, BASE)

    expect(notifyUsers).toHaveBeenCalledTimes(1)
    const call = vi.mocked(notifyUsers).mock.calls[0][1]
    const ids = call.recipients.map((x) => x.userId)
    expect(new Set(ids).size).toBe(ids.length) // sem repetição
    expect(ids).toContain('stu-comum') // estava nas 3 aulas e aparece uma vez
    expect(ids).toHaveLength(4) // stu-comum + um por aula
    expect(r.notified).toBe(4)
    expect(call.title).toBe('Recesso da arena')
    expect(call.body).toContain('26/12/2026 a 05/01/2027')
    expect(call.channels).toEqual(['inapp', 'email', 'whatsapp', 'push'])
  })

  it('não cancela a aula de hoje que já começou, e conta que a deixou', async () => {
    const { client, updates } = makeClient({
      sessions: [sess('cedo', '2026-12-24', '07:00:00'), sess('noite', '2026-12-24', '19:00:00')],
    })

    const r = await cancelRecessSessions(client, { ...BASE, start: '2026-12-24' })

    expect(r.alreadyStarted).toBe(1)
    expect(r.sessionsCancelled).toBe(1)
    expect(updates).toHaveLength(1)
    expect(updates[0].id).toBe('noite')
  })

  it('quem perde a corrida com outro cancelamento não estorna de novo', async () => {
    const { client } = makeClient({ sessions: [sess('s1', '2026-12-28'), sess('s2', '2026-12-30')], lostRace: ['s1'] })

    const r = await cancelRecessSessions(client, BASE)

    expect(r.sessionsCancelled).toBe(1)
    expect(refundSessionBookings).toHaveBeenCalledTimes(1)
    expect(vi.mocked(refundSessionBookings).mock.calls[0][1].sessionId).toBe('s2')
  })

  it('quem já recebeu este aviso numa passada anterior não recebe de novo', async () => {
    const { client } = makeClient({ sessions: [sess('s1', '2026-12-28')], alreadyNotified: ['stu-comum'] })

    const r = await cancelRecessSessions(client, BASE)

    const ids = vi.mocked(notifyUsers).mock.calls[0][1].recipients.map((x) => x.userId)
    expect(ids).not.toContain('stu-comum')
    expect(ids).toEqual(['stu-a-s1'])
    expect(r.notified).toBe(1)
  })

  it('a falha de uma aula não derruba as outras e fica como "falta continuar"', async () => {
    vi.mocked(refundSessionBookings).mockImplementation(async (_c, { sessionId }) => {
      if (sessionId === 's2') throw new Error('rpc caiu')
      return { cancelled: 1, refunded: 1, studentIds: ['stu-x'], waitlistStudentIds: [] }
    })
    const { client } = makeClient({ sessions: [sess('s1', '2026-12-28'), sess('s2', '2026-12-30'), sess('s3', '2027-01-02')] })

    const r = await cancelRecessSessions(client, BASE)

    expect(r.sessionsCancelled).toBe(2)
    expect(r.remaining).toBe(1)
  })

  it('prazo estourado: não inicia nada, avisa que falta tudo e não notifica ninguém', async () => {
    const { client, updates } = makeClient({ sessions: [sess('s1', '2026-12-28'), sess('s2', '2026-12-30')] })

    const r = await cancelRecessSessions(client, { ...BASE, deadline: 0 })

    expect(r.sessionsCancelled).toBe(0)
    expect(r.remaining).toBe(2)
    expect(updates).toHaveLength(0)
    expect(refundSessionBookings).not.toHaveBeenCalled()
    expect(notifyUsers).not.toHaveBeenCalled()
  })

  it('sem aula gerada no período: nada a cancelar nem a avisar', async () => {
    const { client } = makeClient({ sessions: [] })

    const r = await cancelRecessSessions(client, BASE)

    expect(r).toEqual({ sessionsCancelled: 0, bookingsCancelled: 0, creditsRefunded: 0, alreadyStarted: 0, remaining: 0, notified: 0 })
    expect(notifyUsers).not.toHaveBeenCalled()
  })
})
