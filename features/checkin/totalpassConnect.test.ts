import { describe, it, expect, vi, beforeEach } from 'vitest'
import { connectTotalpassIntegration } from './totalpassConnect'

vi.mock('@/lib/checkin/totalpassAuth', () => ({ authenticateTotalpass: vi.fn() }))
vi.mock('@/lib/checkin/totalpassWebhook', () => ({ createTotalpassWebhook: vi.fn() }))

import { authenticateTotalpass } from '@/lib/checkin/totalpassAuth'
import { createTotalpassWebhook } from '@/lib/checkin/totalpassWebhook'

function makeFakeClient(opts: { existingGymId?: string | null }) {
  const upserts: unknown[] = []
  const client = {
    from(_table: string) {
      const builder: Record<string, unknown> = {}
      builder.select = () => builder
      builder.eq = () => builder
      builder.maybeSingle = () =>
        Promise.resolve({ data: opts.existingGymId ? { gym_id: opts.existingGymId } : null })
      builder.upsert = (row: unknown) => {
        upserts.push(row)
        return Promise.resolve({ error: null })
      }
      return builder
    },
  }
  return { client: client as never, upserts }
}

describe('connectTotalpassIntegration', () => {
  beforeEach(() => {
    vi.mocked(authenticateTotalpass).mockReset()
    vi.mocked(createTotalpassWebhook).mockReset()
    process.env.TOTALPASS_PARTNER_API_KEY = 'partner-key-1'
    process.env.NEXT_PUBLIC_SITE_URL = 'https://arenahub.website'
  })

  it('autentica, registra o webhook e salva a integração conectada', async () => {
    vi.mocked(authenticateTotalpass).mockResolvedValue({ ok: true, token: 'jwt-1' })
    vi.mocked(createTotalpassWebhook).mockResolvedValue({ ok: true })
    const { client, upserts } = makeFakeClient({ existingGymId: null })

    const res = await connectTotalpassIntegration(client, 'org-1', 'place-key-1', 'sandbox')

    expect(res).toEqual({})
    expect(authenticateTotalpass).toHaveBeenCalledWith({
      environment: 'sandbox',
      placeApiKey: 'place-key-1',
      partnerApiKey: 'partner-key-1',
    })
    expect(createTotalpassWebhook).toHaveBeenCalledWith(
      expect.objectContaining({ environment: 'sandbox', token: 'jwt-1' }),
    )
    const webhookCall = vi.mocked(createTotalpassWebhook).mock.calls[0][0]
    expect(webhookCall.webhookUrl).toMatch(
      /^https:\/\/arenahub\.website\/api\/webhooks\/totalpass\/[0-9a-f]{32,}$/,
    )
    expect(upserts).toHaveLength(1)
    expect(upserts[0]).toMatchObject({
      organization_id: 'org-1',
      partner: 'totalpass',
      api_key: 'place-key-1',
      status: 'connected',
      environment: 'sandbox',
    })
  })

  it('reaproveita o gym_id (token de roteamento) já existente em reconexão', async () => {
    vi.mocked(authenticateTotalpass).mockResolvedValue({ ok: true, token: 'jwt-1' })
    vi.mocked(createTotalpassWebhook).mockResolvedValue({ ok: true })
    const { client, upserts } = makeFakeClient({ existingGymId: 'token-existente' })

    await connectTotalpassIntegration(client, 'org-1', 'place-key-2', 'sandbox')

    expect(createTotalpassWebhook).toHaveBeenCalledWith(
      expect.objectContaining({
        webhookUrl: 'https://arenahub.website/api/webhooks/totalpass/token-existente',
      }),
    )
    expect(upserts[0]).toMatchObject({ gym_id: 'token-existente', webhook_secret: 'token-existente' })
  })

  it('devolve erro sem salvar quando falta place_api_key', async () => {
    const { client, upserts } = makeFakeClient({})
    const res = await connectTotalpassIntegration(client, 'org-1', '', 'sandbox')
    expect(res.error).toBeTruthy()
    expect(authenticateTotalpass).not.toHaveBeenCalled()
    expect(upserts).toHaveLength(0)
  })

  it('devolve erro quando TOTALPASS_PARTNER_API_KEY não está configurada no servidor', async () => {
    process.env.TOTALPASS_PARTNER_API_KEY = ''
    const { client, upserts } = makeFakeClient({})
    const res = await connectTotalpassIntegration(client, 'org-1', 'place-key-1', 'sandbox')
    expect(res.error).toBeTruthy()
    expect(authenticateTotalpass).not.toHaveBeenCalled()
    expect(upserts).toHaveLength(0)
  })

  it('devolve erro quando a autenticação falha, sem registrar webhook nem salvar', async () => {
    vi.mocked(authenticateTotalpass).mockResolvedValue({ ok: false, error: 'Invalid credentials' })
    const { client, upserts } = makeFakeClient({})
    const res = await connectTotalpassIntegration(client, 'org-1', 'place-key-1', 'sandbox')
    expect(res.error).toContain('Invalid credentials')
    expect(createTotalpassWebhook).not.toHaveBeenCalled()
    expect(upserts).toHaveLength(0)
  })

  it('devolve erro quando o registro do webhook falha, sem marcar conectado', async () => {
    vi.mocked(authenticateTotalpass).mockResolvedValue({ ok: true, token: 'jwt-1' })
    vi.mocked(createTotalpassWebhook).mockResolvedValue({ ok: false, error: 'HTTP 500' })
    const { client, upserts } = makeFakeClient({})
    const res = await connectTotalpassIntegration(client, 'org-1', 'place-key-1', 'sandbox')
    expect(res.error).toContain('HTTP 500')
    expect(upserts).toHaveLength(0)
  })
})
