import { describe, it, expect, vi } from 'vitest'
import { createTotalpassWebhook } from './totalpassWebhook'

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return { ok, status, json: async () => body, text: async () => JSON.stringify(body) } as unknown as Response
}

const base = {
  environment: 'sandbox' as const,
  token: 'jwt-1',
  webhookUrl: 'https://arenahub.website/api/webhooks/totalpass/abc123',
}

describe('createTotalpassWebhook', () => {
  it('monta a request com endpoint, headers e body corretos', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ status: 'success', code: 201 }))
    await createTotalpassWebhook(base, fetchMock)

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://gym-service-api.staging.totalpass.com/partner/webhook/create')
    expect(init.method).toBe('POST')
    expect(init.headers.Authorization).toBe('Bearer jwt-1')
    expect(JSON.parse(init.body)).toEqual({
      webhook_url: 'https://arenahub.website/api/webhooks/totalpass/abc123',
      webhook_type: 'CHECKIN',
    })
  })

  it('devolve ok quando a resposta é 2xx', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ status: 'success' }))
    expect(await createTotalpassWebhook(base, fetchMock)).toEqual({ ok: true })
  })

  it('devolve erro em HTTP não-2xx', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ message: 'invalid token' }, false, 401))
    const res = await createTotalpassWebhook(base, fetchMock)
    expect(res.ok).toBe(false)
    expect((res as { error: string }).error).toContain('401')
  })

  it('devolve erro em falha de rede', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('timeout'))
    const res = await createTotalpassWebhook(base, fetchMock)
    expect(res.ok).toBe(false)
    expect((res as { error: string }).error).toContain('timeout')
  })

  // A TotalPass aceita UM webhook CHECKIN por academia: o create de quem já
  // conectou antes responde 400 "Webhook type already exists". Reconectar
  // (trocar de ambiente, salvar a chave de novo) não pode falhar por isso.
  it('já existe webhook: atualiza a URL pelo PUT /partner/webhook/update', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ statusCode: 400, message: 'Error: Webhook type already exists: CHECKIN' }, false, 400),
      )
      .mockResolvedValueOnce(jsonResponse({ id: 12, webhookType: 'CHECKIN' }))

    expect(await createTotalpassWebhook(base, fetchMock)).toEqual({ ok: true })

    const [url, init] = fetchMock.mock.calls[1]
    expect(url).toBe('https://gym-service-api.staging.totalpass.com/partner/webhook/update')
    expect(init.method).toBe('PUT')
    expect(init.headers.Authorization).toBe('Bearer jwt-1')
    expect(JSON.parse(init.body)).toEqual({
      webhook_url: 'https://arenahub.website/api/webhooks/totalpass/abc123',
      webhook_type: 'CHECKIN',
    })
  })

  it('já existe webhook e o update falha: devolve o erro do update', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ statusCode: 400, message: 'Error: Webhook type already exists: CHECKIN' }, false, 400),
      )
      .mockResolvedValueOnce(jsonResponse({ statusCode: 401, message: 'Unauthorized' }, false, 401))

    const res = await createTotalpassWebhook(base, fetchMock)
    expect(res.ok).toBe(false)
    expect((res as { error: string }).error).toContain('webhook/update')
    expect((res as { error: string }).error).toContain('401')
  })

  it('400 por outro motivo não tenta o update', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ statusCode: 400, message: ['webhook_url must be a string'] }, false, 400))

    const res = await createTotalpassWebhook(base, fetchMock)
    expect(res.ok).toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
