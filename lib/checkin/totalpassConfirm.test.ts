import { describe, it, expect, vi } from 'vitest'
import { confirmTotalpassCheckin } from './totalpassConfirm'

function response(ok: boolean, status: number, text = ''): Response {
  return { ok, status, text: async () => text } as unknown as Response
}

const endpoint = 'https://admin.staging.totalpass.com/api/v1/webhook_confirmations/abc123'

describe('confirmTotalpassCheckin', () => {
  it('faz POST na URL do endpoint, sem body', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(true, 200))
    await confirmTotalpassCheckin({ endpoint }, fetchMock)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(endpoint)
    expect(init.method).toBe('POST')
  })

  it('valida quando a resposta é 200', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(true, 200))
    expect(await confirmTotalpassCheckin({ endpoint }, fetchMock)).toEqual({ valid: true })
  })

  it('não valida em 422 (indisponível/expirado) e preserva a mensagem', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      response(false, 422, 'Tempo de check-in expirado! Um novo check-in precisa ser feito.'),
    )
    const res = await confirmTotalpassCheckin({ endpoint }, fetchMock)
    expect(res.valid).toBe(false)
    expect(res.error).toContain('expirado')
  })

  it('não valida em outro erro HTTP sem corpo (usa a mensagem genérica com o status)', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(false, 404, ''))
    const res = await confirmTotalpassCheckin({ endpoint }, fetchMock)
    expect(res.valid).toBe(false)
    expect(res.error).toContain('404')
  })

  it('não valida em falha de rede', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('timeout'))
    const res = await confirmTotalpassCheckin({ endpoint }, fetchMock)
    expect(res.valid).toBe(false)
    expect(res.error).toContain('timeout')
  })
})
