// lib/checkin/totalpassAuth.ts
// Autenticação da API de Check-in da TotalPass: POST /partner/auth com as duas
// chaves (partner_api_key da plataforma + place_api_key da academia) devolve
// um token JWT, válido 24h, exigido pela chamada de criação de webhook.
// Peça isolada e testável; não depende de sessão nem de Supabase.

export type TotalpassEnvironment = 'sandbox' | 'production'

export const TOTALPASS_BASE_URL: Record<TotalpassEnvironment, string> = {
  sandbox: 'https://gym-service-api.staging.totalpass.com',
  production: 'https://gym-service-api.totalpass.com',
}

export interface TotalpassAuthInput {
  environment: TotalpassEnvironment
  placeApiKey: string
  partnerApiKey: string
}

export type TotalpassAuthResult = { ok: true; token: string } | { ok: false; error: string }

export async function authenticateTotalpass(
  input: TotalpassAuthInput,
  fetchImpl: typeof fetch = fetch,
): Promise<TotalpassAuthResult> {
  const url = `${TOTALPASS_BASE_URL[input.environment]}/partner/auth`

  let res: Response
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        place_api_key: input.placeApiKey,
        partner_api_key: input.partnerApiKey,
      }),
    })
  } catch (e) {
    return { ok: false, error: `Falha de rede ao autenticar: ${(e as Error).message}` }
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    return { ok: false, error: `HTTP ${res.status} do partner/auth: ${text.slice(0, 300)}` }
  }

  let body: { token?: string }
  try {
    body = (await res.json()) as { token?: string }
  } catch {
    return { ok: false, error: 'Resposta do partner/auth não é JSON.' }
  }

  if (!body.token) return { ok: false, error: 'Resposta do partner/auth sem token.' }
  return { ok: true, token: body.token }
}
