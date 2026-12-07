import { describe, it, expect, vi } from 'vitest'
import { authenticateTotalpass } from './totalpassAuth'

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return { ok, status, json: async () => body, text: async () => JSON.stringify(body) } as unknown as Response
}

const base = { environment: 'sandbox' as const, placeApiKey: 'place-1', partnerApiKey: 'partner-1' }

describe('authenticateTotalpass', () => {
  it('monta a request com endpoint e body corretos (sandbox)', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ token: 'jwt-1' }))
    await authenticateTotalpass(base, fetchMock)

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://gym-service-api.staging.totalpass.com/partner/auth')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body)).toEqual({ place_api_key: 'place-1', partner_api_key: 'partner-1' })
  })

  it('usa a base de produção quando environment=production', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ token: 'jwt-1' }))
    await authenticateTotalpass({ ...base, environment: 'production' }, fetchMock)
    expect(fetchMock.mock.calls[0][0]).toBe('https://gym-service-api.totalpass.com/partner/auth')
  })

  it('devolve o token em caso de sucesso', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ token: 'jwt-1' }))
    expect(await authenticateTotalpass(base, fetchMock)).toEqual({ ok: true, token: 'jwt-1' })
  })

  it('devolve erro em HTTP não-2xx', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ message: 'Invalid credentials' }, false, 401))
    const res = await authenticateTotalpass(base, fetchMock)
    expect(res.ok).toBe(false)
    expect((res as { error: string }).error).toContain('401')
  })

  it('devolve erro quando a resposta não traz token', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({}))
    const res = await authenticateTotalpass(base, fetchMock)
    expect(res.ok).toBe(false)
  })

  it('devolve erro em falha de rede', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('timeout'))
    const res = await authenticateTotalpass(base, fetchMock)
    expect(res.ok).toBe(false)
    expect((res as { error: string }).error).toContain('timeout')
  })
})
