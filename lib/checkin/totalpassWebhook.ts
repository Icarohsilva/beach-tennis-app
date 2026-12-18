// lib/checkin/totalpassWebhook.ts
// Registro do webhook de check-in na TotalPass: POST /partner/webhook/create,
// autenticado com o token do partner/auth. Chamado quando a academia conecta
// a place_api_key (features/checkin/totalpassConnect.ts). Peça isolada e testável.
//
// Contrato conferido em dev.totalpass.com/reference/checkincreatewebhook
// (18/12/2026): cada academia tem UM webhook por tipo, e o create de quem já
// tem responde 400 "Webhook type already exists: CHECKIN". Reconectar (salvar
// a chave de novo, trocar de ambiente, domínio novo) cai nesse caso, então o
// 400 com essa mensagem vira PUT /partner/webhook/update com o mesmo corpo.
import { TOTALPASS_BASE_URL, type TotalpassEnvironment } from './totalpassAuth'

export interface CreateTotalpassWebhookInput {
  environment: TotalpassEnvironment
  token: string
  webhookUrl: string
}

export type CreateTotalpassWebhookResult = { ok: true } | { ok: false; error: string }

const ALREADY_EXISTS = /already exists/i

async function send(
  method: 'POST' | 'PUT',
  path: string,
  input: CreateTotalpassWebhookInput,
  fetchImpl: typeof fetch,
): Promise<{ res: Response } | { networkError: string }> {
  try {
    const res = await fetchImpl(`${TOTALPASS_BASE_URL[input.environment]}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${input.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ webhook_url: input.webhookUrl, webhook_type: 'CHECKIN' }),
    })
    return { res }
  } catch (e) {
    return { networkError: (e as Error).message }
  }
}

export async function createTotalpassWebhook(
  input: CreateTotalpassWebhookInput,
  fetchImpl: typeof fetch = fetch,
): Promise<CreateTotalpassWebhookResult> {
  const created = await send('POST', '/partner/webhook/create', input, fetchImpl)
  if ('networkError' in created) {
    return { ok: false, error: `Falha de rede ao criar webhook: ${created.networkError}` }
  }
  if (created.res.ok) return { ok: true }

  const text = await created.res.text().catch(() => '')
  if (created.res.status !== 400 || !ALREADY_EXISTS.test(text)) {
    return { ok: false, error: `HTTP ${created.res.status} do webhook/create: ${text.slice(0, 300)}` }
  }

  const updated = await send('PUT', '/partner/webhook/update', input, fetchImpl)
  if ('networkError' in updated) {
    return { ok: false, error: `Falha de rede ao atualizar webhook: ${updated.networkError}` }
  }
  if (updated.res.ok) return { ok: true }

  const updText = await updated.res.text().catch(() => '')
  return { ok: false, error: `HTTP ${updated.res.status} do webhook/update: ${updText.slice(0, 300)}` }
}
