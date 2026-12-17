// features/duelos/notify.test.ts
// Avisos de duelo: copy por tipo e o contrato com o notifyUsers (sem academia, in-app + push).
// O dispatch roda de verdade; só os canais externos e o Sentry são simulados, como no
// dispatch.test.ts, para provar o caminho inteiro até a linha gravada em `notifications`.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const sendPushMock = vi.fn()
vi.mock('@/lib/notifications/push', () => ({ sendPush: (...a: unknown[]) => sendPushMock(...a) }))
vi.mock('@/lib/notifications/email', () => ({ sendEmail: vi.fn() }))
vi.mock('@/lib/notifications/whatsapp', () => ({ sendWhatsApp: vi.fn() }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

import { notifyDuel, duelNoticeCopy, type DuelNoticeKind } from './notify'
import { sendEmail } from '@/lib/notifications/email'
import { sendWhatsApp } from '@/lib/notifications/whatsapp'

interface Sub { user_id: string; endpoint: string; p256dh: string; auth: string }

function makeClient(subs: Sub[] = []) {
  const calls: string[] = []
  const inserted: Record<string, Record<string, unknown>[]> = {}
  const client = {
    from(table: string) {
      calls.push(table)
      return {
        insert: (rows: Record<string, unknown>[]) => {
          inserted[table] = rows
          return Promise.resolve({ error: null })
        },
        select: () => ({ in: async () => ({ data: subs, error: null }) }),
        delete: () => ({ eq: async () => ({ error: null }) }),
      }
    },
  }
  return { client: client as never, calls, inserted }
}

const ALL_KINDS: DuelNoticeKind[] = [
  'challenge_received', 'seat_accepted', 'seat_declined', 'result_to_confirm',
  'result_confirmed', 'result_contested', 'expiring', 'expired', 'cancelled', 'season_closed',
]

describe('duelNoticeCopy', () => {
  it.each(ALL_KINDS)('%s tem título e corpo em português, curtos e sem emoji', (kind) => {
    const { title, body } = duelNoticeCopy(kind, { points: 12 })
    expect(title.trim().length).toBeGreaterThan(0)
    expect(body.trim().length).toBeGreaterThan(0)
    expect(title.length).toBeLessThanOrEqual(40)
    expect(body.length).toBeLessThanOrEqual(160)
    // Sem emoji: só ASCII imprimível, Latin-1 (os acentos do português) e travessão/aspas.
    expect(`${title}${body}`).not.toMatch(/[^\u0020-\u007E\u00A0-\u00FF\u2013\u2014\u2019]/)
  })

  it('result_confirmed leva os pontos no corpo', () => {
    expect(duelNoticeCopy('result_confirmed', { points: 12 }).body).toContain('12')
    expect(duelNoticeCopy('result_confirmed', { points: 3 }).body).toContain('3')
  })

  it('result_confirmed aceita os pontos como texto', () => {
    expect(duelNoticeCopy('result_confirmed', { points: '16' }).body).toContain('16')
  })

  it('result_confirmed com 0 ponto diz que não pontuou, em vez de "0 pontos"', () => {
    const { body } = duelNoticeCopy('result_confirmed', { points: 0 })
    expect(body).toMatch(/não somou pontos/i)
    expect(body).not.toMatch(/\b0 pontos/)
  })

  it('result_confirmed sem pontos informados não inventa número', () => {
    const { body } = duelNoticeCopy('result_confirmed')
    expect(body).not.toMatch(/\d/)
    expect(duelNoticeCopy('result_confirmed', { points: 'abc' }).body).not.toMatch(/\d/)
  })

  it('expired diz se foi o placar sem confirmação (sem ponto) ou as vagas não completadas', () => {
    const result = duelNoticeCopy('expired', { reason: 'result' }).body
    expect(result).toContain('72')
    expect(result).toMatch(/não pontua/)
    expect(duelNoticeCopy('expired', { reason: 'seats' }).body).toMatch(/vagas/)
    expect(duelNoticeCopy('expired', { reason: 'seats' }).body).not.toMatch(/placar/)
  })

  it('o prazo de confirmação e o aviso vêm das constantes das regras, não de texto fixo', () => {
    expect(duelNoticeCopy('result_to_confirm').body).toContain('72')
    expect(duelNoticeCopy('expiring').body).toContain('24')
  })
})

describe('notifyDuel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sendPushMock.mockResolvedValue('ok')
  })

  it('sem destinatários não chama o cliente', async () => {
    const { client, calls } = makeClient()
    await notifyDuel(client, { userIds: [], kind: 'challenge_received', duelId: 'd1' })
    expect(calls).toEqual([])
    expect(sendPushMock).not.toHaveBeenCalled()
  })

  it('grava o aviso in-app sem academia, com type duel_<kind>', async () => {
    const { client, inserted } = makeClient()
    await notifyDuel(client, { userIds: ['u1', 'u2'], kind: 'seat_accepted', duelId: 'd1' })
    const rows = inserted.notifications
    expect(rows).toHaveLength(2)
    for (const row of rows) {
      expect(row).toMatchObject({
        organization_id: null,
        type: 'duel_seat_accepted',
        read: false,
        title: duelNoticeCopy('seat_accepted').title,
        body: duelNoticeCopy('seat_accepted').body,
      })
    }
    expect(rows.map((r) => r.user_id)).toEqual(['u1', 'u2'])
  })

  it('result_confirmed grava o corpo com os pontos', async () => {
    const { client, inserted } = makeClient()
    await notifyDuel(client, {
      userIds: ['u1'], kind: 'result_confirmed', duelId: 'd1', params: { points: 12 },
    })
    expect(String(inserted.notifications[0].body)).toContain('12')
    expect(inserted.notifications[0].type).toBe('duel_result_confirmed')
  })

  it('usa só in-app e push: nunca e-mail nem WhatsApp, mesmo havendo contato', async () => {
    const { client } = makeClient([{ user_id: 'u1', endpoint: 'https://push/1', p256dh: 'p', auth: 'a' }])
    await notifyDuel(client, { userIds: ['u1'], kind: 'challenge_received', duelId: 'd1' })
    expect(sendEmail).not.toHaveBeenCalled()
    expect(sendWhatsApp).not.toHaveBeenCalled()
    expect(sendPushMock).toHaveBeenCalledTimes(1)
  })

  it('o push abre o duelo; sem duelo (fim de temporada) abre a lista dos Duelos', async () => {
    const { client } = makeClient([{ user_id: 'u1', endpoint: 'https://push/1', p256dh: 'p', auth: 'a' }])
    await notifyDuel(client, { userIds: ['u1'], kind: 'result_to_confirm', duelId: 'd-123' })
    await notifyDuel(client, { userIds: ['u1'], kind: 'season_closed', duelId: null })
    expect(sendPushMock).toHaveBeenNthCalledWith(1, expect.objectContaining({ url: '/liga/duelos/d-123' }))
    expect(sendPushMock).toHaveBeenNthCalledWith(2, expect.objectContaining({ url: '/liga/duelos' }))
  })

  it('a mesma pessoa em userIds duas vezes recebe um aviso só', async () => {
    const { client, inserted } = makeClient()
    await notifyDuel(client, { userIds: ['u1', 'u1', 'u2'], kind: 'cancelled', duelId: 'd1' })
    expect(inserted.notifications.map((r) => r.user_id)).toEqual(['u1', 'u2'])
  })

  it('o texto gravado nunca carrega telefone nem e-mail', async () => {
    const { client, inserted } = makeClient()
    for (const kind of ALL_KINDS) {
      await notifyDuel(client, { userIds: ['u1'], kind, duelId: 'd1', params: { points: 12 } })
      const text = `${inserted.notifications[0].title} ${inserted.notifications[0].body}`
      expect(text).not.toMatch(/@|\d{8,}/)
    }
  })
})
