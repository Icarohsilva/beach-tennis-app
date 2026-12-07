// lib/checkin/totalpassWebhook.ts
// Registro do webhook de check-in na TotalPass: POST /partner/webhook/create,
// autenticado com o token do partner/auth. Chamado uma vez por academia, no
// momento em que ela conecta a place_api_key (features/checkin/totalpassConnect.ts).
// Peça isolada e testável.
import { TOTALPASS_BASE_URL, type TotalpassEnvironment } from './totalpassAuth'

export interface CreateTotalpassWebhookInput {
  environment: TotalpassEnvironment
  token: string
  webhookUrl: string
}

export type CreateTotalpassWebhookResult = { ok: true } | { ok: false; error: string }

export async function createTotalpassWebhook(
  input: CreateTotalpassWebhookInput,
  fetchImpl: typeof fetch = fetch,
): Promise<CreateTotalpassWebhookResult> {
  const url = `${TOTALPASS_BASE_URL[input.environment]}/partner/webhook/create`

  let res: Response
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${input.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ webhook_url: input.webhookUrl, webhook_type: 'CHECKIN' }),
    })
  } catch (e) {
    return { ok: false, error: `Falha de rede ao criar webhook: ${(e as Error).message}` }
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    return { ok: false, error: `HTTP ${res.status} do webhook/create: ${text.slice(0, 300)}` }
  }

  return { ok: true }
}
