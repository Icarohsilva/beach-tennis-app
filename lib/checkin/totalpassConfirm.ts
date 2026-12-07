// lib/checkin/totalpassConfirm.ts
// Confirmação do check-in da TotalPass: POST na URL `endpoint` que vem dentro
// do PRÓPRIO evento do webhook (não é uma URL fixa, como na Wellhub) — válida
// só 90 minutos. Mesmo shape de WellhubValidateResult ({valid, error?}) para
// lib/checkin/ingest.ts reaproveitar o fluxo sem bifurcar a lógica.

export interface TotalpassConfirmInput {
  endpoint: string
}

export interface TotalpassConfirmResult {
  valid: boolean
  error?: string
}

export async function confirmTotalpassCheckin(
  input: TotalpassConfirmInput,
  fetchImpl: typeof fetch = fetch,
): Promise<TotalpassConfirmResult> {
  let res: Response
  try {
    res = await fetchImpl(input.endpoint, { method: 'POST' })
  } catch (e) {
    return { valid: false, error: `Falha de rede ao confirmar: ${(e as Error).message}` }
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    const label = res.status === 422 ? '422' : `HTTP ${res.status}`
    return {
      valid: false,
      error: text ? text.slice(0, 300) : `${label} ao confirmar check-in na TotalPass.`,
    }
  }

  return { valid: true }
}
