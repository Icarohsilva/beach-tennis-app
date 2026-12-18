import { describe, it, expect, vi, beforeEach } from 'vitest'

const sendPushMock = vi.fn()
vi.mock('./push', () => ({ sendPush: (...a: unknown[]) => sendPushMock(...a) }))
vi.mock('./email', () => ({ sendEmail: vi.fn() }))
vi.mock('./whatsapp', () => ({ sendWhatsApp: vi.fn() }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

import { notifyUsers } from './dispatch'
import { sendEmail } from './email'
import { sendWhatsApp } from './whatsapp'
import * as Sentry from '@sentry/nextjs'

function makeFakeClient(opts: { insertError?: { message: string } } = {}) {
  const inserted: Record<string, unknown[]> = {}
  const client = {
    from(table: string) {
      return {
        insert: (rows: unknown[]) => {
          inserted[table] = rows as unknown[]
          return Promise.resolve({ error: opts.insertError ?? null })
        },
      }
    },
  }
  return { client: client as never, inserted }
}

// Mock mínimo do admin client: registra deletes e devolve as subs no select().in().
function makeClient(subs: Array<{ user_id: string; endpoint: string; p256dh: string; auth: string }>) {
  const deleted: string[] = []
  const client = {
    from() {
      return {
        insert: () => ({ error: null }),
        select: () => ({
          in: async () => ({ data: subs, error: null }),
        }),
        delete: () => ({
          eq: async (_col: string, val: string) => {
            deleted.push(val)
            return { error: null }
          },
        }),
      }
    },
    deleted,
  }
  return client
}

const sub = { user_id: 'u1', endpoint: 'https://push/1', p256dh: 'p', auth: 'a' }

describe('notifyUsers', () => {
  beforeEach(() => {
    vi.mocked(sendEmail).mockReset()
    vi.mocked(sendWhatsApp).mockReset()
    vi.mocked(Sentry.captureException).mockReset()
  })

  it('sem destinatarios nao faz nada', async () => {
    const { client } = makeFakeClient()
    await notifyUsers(client, {
      orgId: 'org-1', recipients: [], type: 'admin_message', title: 'T', body: 'B',
      channels: ['inapp', 'email', 'whatsapp'],
    })
    expect(sendEmail).not.toHaveBeenCalled()
    expect(sendWhatsApp).not.toHaveBeenCalled()
  })

  it('insere em notifications quando channels inclui inapp', async () => {
    const { client, inserted } = makeFakeClient()
    await notifyUsers(client, {
      orgId: 'org-1', recipients: [{ userId: 'u1' }], type: 'waitlist_offer',
      title: 'Vaga disponivel!', body: 'Corpo', channels: ['inapp'],
    })
    expect(inserted.notifications).toEqual([
      { organization_id: 'org-1', user_id: 'u1', type: 'waitlist_offer', title: 'Vaga disponivel!', body: 'Corpo', read: false },
    ])
  })

  it('insert falhando lanca (in-app e o canal garantido)', async () => {
    const { client } = makeFakeClient({ insertError: { message: 'db down' } })
    await expect(
      notifyUsers(client, {
        orgId: 'org-1', recipients: [{ userId: 'u1' }], type: 'admin_message',
        title: 'T', body: 'B', channels: ['inapp'],
      }),
    ).rejects.toThrow(/db down/)
  })

  it('chama sendEmail so para destinatarios com email', async () => {
    const { client } = makeFakeClient()
    vi.mocked(sendEmail).mockResolvedValue(undefined)
    await notifyUsers(client, {
      orgId: 'org-1',
      recipients: [{ userId: 'u1', email: 'a@x.com' }, { userId: 'u2' }],
      type: 'low_credits', title: 'T', body: 'B', channels: ['email'],
    })
    expect(sendEmail).toHaveBeenCalledTimes(1)
    expect(sendEmail).toHaveBeenCalledWith({ to: 'a@x.com', subject: 'T', html: expect.stringContaining('B') })
  })

  it('chama sendWhatsApp so para destinatarios com phone', async () => {
    const { client } = makeFakeClient()
    vi.mocked(sendWhatsApp).mockResolvedValue(undefined)
    await notifyUsers(client, {
      orgId: 'org-1',
      recipients: [{ userId: 'u1', phone: '11988887777' }, { userId: 'u2' }],
      type: 'class_cancelled', title: 'T', body: 'B', channels: ['whatsapp'],
    })
    expect(sendWhatsApp).toHaveBeenCalledTimes(1)
    expect(sendWhatsApp).toHaveBeenCalledWith({ phone: '11988887777', message: '*T*\n\nB' })
  })

  it('falha em um email nao impede os demais nem o whatsapp e reporta ao Sentry', async () => {
    const { client } = makeFakeClient()
    vi.mocked(sendEmail).mockRejectedValueOnce(new Error('smtp fail')).mockResolvedValueOnce(undefined)
    vi.mocked(sendWhatsApp).mockResolvedValue(undefined)
    await notifyUsers(client, {
      orgId: 'org-1',
      recipients: [
        { userId: 'u1', email: 'a@x.com', phone: '11988887777' },
        { userId: 'u2', email: 'b@x.com' },
      ],
      type: 'payment_past_due', title: 'T', body: 'B', channels: ['email', 'whatsapp'],
    })
    expect(sendEmail).toHaveBeenCalledTimes(2)
    expect(sendWhatsApp).toHaveBeenCalledTimes(1)
    expect(Sentry.captureException).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ tags: { channel: 'email', notificationType: 'payment_past_due' } }),
    )
  })
})

describe('notifyUsers — sem academia (orgId null)', () => {
  beforeEach(() => {
    vi.mocked(sendEmail).mockReset()
    vi.mocked(sendWhatsApp).mockReset()
    vi.mocked(Sentry.captureException).mockReset()
  })

  it('insere organization_id null em notifications (quem joga sem arena)', async () => {
    const { client, inserted } = makeFakeClient()
    await notifyUsers(client, {
      orgId: null, recipients: [{ userId: 'u1' }, { userId: 'u2' }], type: 'duel_challenge_received',
      title: 'Título', body: 'Corpo', channels: ['inapp'],
    })
    expect(inserted.notifications).toEqual([
      { organization_id: null, user_id: 'u1', type: 'duel_challenge_received', title: 'Título', body: 'Corpo', read: false },
      { organization_id: null, user_id: 'u2', type: 'duel_challenge_received', title: 'Título', body: 'Corpo', read: false },
    ])
  })

  it('insert falhando continua lançando com orgId null', async () => {
    const { client } = makeFakeClient({ insertError: { message: 'db down' } })
    await expect(
      notifyUsers(client, {
        orgId: null, recipients: [{ userId: 'u1' }], type: 'duel_cancelled',
        title: 'T', body: 'B', channels: ['inapp'],
      }),
    ).rejects.toThrow(/db down/)
  })

  it('e-mail sem academia não diz "da sua academia" no rodapé; com academia segue igual', async () => {
    const { client } = makeFakeClient()
    vi.mocked(sendEmail).mockResolvedValue(undefined)
    await notifyUsers(client, {
      orgId: null, recipients: [{ userId: 'u1', email: 'a@x.com' }],
      type: 'duel_cancelled', title: 'T', body: 'B', channels: ['email'],
    })
    await notifyUsers(client, {
      orgId: 'org-1', recipients: [{ userId: 'u1', email: 'a@x.com' }],
      type: 'low_credits', title: 'T', body: 'B', channels: ['email'],
    })
    const [semArena, comArena] = vi.mocked(sendEmail).mock.calls.map((c) => c[0].html)
    expect(semArena).not.toContain('da sua academia')
    expect(semArena).toContain('mensagem automática')
    expect(comArena).toContain('Esta é uma mensagem automática da sua academia.')
  })

  it('falha de e-mail com orgId null reporta ao Sentry com orgId null no contexto', async () => {
    const { client } = makeFakeClient()
    vi.mocked(sendEmail).mockRejectedValueOnce(new Error('smtp fail'))
    await notifyUsers(client, {
      orgId: null, recipients: [{ userId: 'u1', email: 'a@x.com' }],
      type: 'duel_cancelled', title: 'T', body: 'B', channels: ['email'],
    })
    expect(Sentry.captureException).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ extra: { orgId: null, userId: 'u1' } }),
    )
  })
})

describe('notifyUsers — canal push', () => {
  beforeEach(() => vi.clearAllMocks())

  it('envia push para as inscrições dos destinatários', async () => {
    sendPushMock.mockResolvedValue('ok')
    const client = makeClient([sub])
    await notifyUsers(client as never, {
      orgId: 'org1',
      recipients: [{ userId: 'u1' }],
      type: 'admin_message',
      title: 't',
      body: 'b',
      channels: ['push'],
    })
    expect(sendPushMock).toHaveBeenCalledTimes(1)
    expect(client.deleted).toHaveLength(0)
  })

  it('poda a inscrição quando sendPush retorna expired', async () => {
    sendPushMock.mockResolvedValue('expired')
    const client = makeClient([sub])
    await notifyUsers(client as never, {
      orgId: 'org1',
      recipients: [{ userId: 'u1' }],
      type: 'admin_message',
      title: 't',
      body: 'b',
      channels: ['push'],
    })
    expect(client.deleted).toEqual(['https://push/1'])
  })

  it('isola falha de envio no Sentry sem propagar', async () => {
    sendPushMock.mockRejectedValue(new Error('boom'))
    const client = makeClient([sub])
    await expect(
      notifyUsers(client as never, {
        orgId: 'org1',
        recipients: [{ userId: 'u1' }],
        type: 'admin_message',
        title: 't',
        body: 'b',
        channels: ['push'],
      }),
    ).resolves.toBeUndefined()
    expect(Sentry.captureException).toHaveBeenCalledTimes(1)
  })

  it('envia push com orgId null (aviso sem academia) e sem url por padrão', async () => {
    sendPushMock.mockResolvedValue('ok')
    const client = makeClient([sub])
    await notifyUsers(client as never, {
      orgId: null,
      recipients: [{ userId: 'u1' }],
      type: 'duel_challenge_received',
      title: 't',
      body: 'b',
      channels: ['push'],
    })
    expect(sendPushMock).toHaveBeenCalledTimes(1)
    // Sem `url` o objeto não ganha a chave: o sendPush cai no '/home' dele, como sempre.
    expect(sendPushMock).toHaveBeenCalledWith({
      subscription: { endpoint: 'https://push/1', p256dh: 'p', auth: 'a' },
      title: 't',
      body: 'b',
    })
  })

  it('repassa a url ao push para o toque abrir a tela certa', async () => {
    sendPushMock.mockResolvedValue('ok')
    const client = makeClient([sub])
    await notifyUsers(client as never, {
      orgId: null,
      recipients: [{ userId: 'u1' }],
      type: 'duel_result_to_confirm',
      title: 't',
      body: 'b',
      channels: ['push'],
      url: '/liga/duelos/abc',
    })
    expect(sendPushMock).toHaveBeenCalledWith(expect.objectContaining({ url: '/liga/duelos/abc' }))
  })

  it('não busca push quando o canal não está incluído', async () => {
    const client = makeClient([sub])
    await notifyUsers(client as never, {
      orgId: 'org1',
      recipients: [{ userId: 'u1' }],
      type: 'admin_message',
      title: 't',
      body: 'b',
      channels: ['inapp'],
    })
    expect(sendPushMock).not.toHaveBeenCalled()
  })
})
