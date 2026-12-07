# Check-in TotalPass Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dar à TotalPass o mesmo nível de automação que a Wellhub já tem — a academia cola a `place_api_key` em Integrações e o ArenaHub autentica, registra o webhook e passa a receber/confirmar check-ins sozinho, sem e-mail nem passo manual.

**Architecture:** Camada isolada e pura em `lib/checkin/totalpass*.ts` (parse do evento, auth, criação de webhook, confirmação), espelhando `wellhub.ts`/`wellhubValidate.ts`. Orquestração de rede em `features/checkin/totalpassConnect.ts` (separada de `actions.ts`, testável sem subir toda a bateria de permissão). `lib/checkin/ingest.ts` generaliza o `validate` para as duas formas (Wellhub e TotalPass) via union discriminada. Sem migration nova: reaproveita `org_integrations.gym_id`/`webhook_secret` com outro significado (token de roteamento gerado por nós, não pela TotalPass).

**Tech Stack:** Next.js 14 App Router, TypeScript, Supabase (`createAdminClient`), Vitest, `fetch` nativo (sem SDK).

**Spec:** [docs/superpowers/specs/2026-12-07-checkin-totalpass-design.md](../specs/2026-12-07-checkin-totalpass-design.md)

---

## File Structure

**Create:**
- `lib/checkin/totalpass.ts` — `parseTotalpassEvent`. Puro.
- `lib/checkin/totalpass.test.ts`
- `lib/checkin/totalpassAuth.ts` — `authenticateTotalpass`.
- `lib/checkin/totalpassAuth.test.ts`
- `lib/checkin/totalpassWebhook.ts` — `createTotalpassWebhook`.
- `lib/checkin/totalpassWebhook.test.ts`
- `lib/checkin/totalpassConfirm.ts` — `confirmTotalpassCheckin`.
- `lib/checkin/totalpassConfirm.test.ts`
- `features/checkin/totalpassConnect.ts` — `connectTotalpassIntegration`.
- `features/checkin/totalpassConnect.test.ts`
- `app/api/webhooks/totalpass/[token]/route.ts`

**Modify:**
- `lib/checkin/ingest.ts` — `IngestPartnerCheckinInput['validate']` vira union; novo helper `runPartnerValidate`.
- `lib/checkin/ingest.test.ts` — `partner: 'wellhub'` nos `validate` existentes + casos novos de `totalpass`.
- `app/api/webhooks/wellhub/route.ts` — acrescenta `partner: 'wellhub' as const` ao `validate` que já monta.
- `features/checkin/actions.ts` — `connectIntegration` delega para `connectTotalpassIntegration` quando `partner === 'totalpass'`.
- `app/(admin)/admin/integracoes/IntegracoesClient.tsx` — novo `TotalpassCard`.
- `app/(admin)/admin/integracoes/page.tsx` — deriva e passa `totalpass`.
- `.env.example` — documenta `TOTALPASS_PARTNER_API_KEY`.
- `docs/faq/academia.md` — §9.4 ganha o passo a passo real.

---

## Task 1: `lib/checkin/totalpass.ts` — parse do evento de webhook

**Files:**
- Create: `lib/checkin/totalpass.ts`
- Test: `lib/checkin/totalpass.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// lib/checkin/totalpass.test.ts
import { describe, it, expect } from 'vitest'
import { parseTotalpassEvent } from './totalpass'

const VALID_EVENT = JSON.stringify({
  type: 'CHECK_IN_CREATED',
  endpoint: 'https://admin.staging.totalpass.com/api/v1/webhook_confirmations/abcdef123456',
  check_in: {
    started_at: '2026-12-07T14:30:00-03:00',
    plan_code: 'PLN1',
    expires_at: '2026-12-07T18:00:00-03:00',
  },
  place: { place: 'uuid-123', name: 'Academia Teste', code: 'PLC1' },
  user: {
    name: 'Fulano da Silva',
    email: 'fulano@example.com',
    phone: '31999999999',
    document_number: '12345678900',
    document_type: 'CPF',
    code: 'TP-USR-1',
  },
})

describe('parseTotalpassEvent', () => {
  it('parses a CHECK_IN_CREATED event', () => {
    const result = parseTotalpassEvent(VALID_EVENT)
    expect(result).toEqual({
      kind: 'checkin',
      endpoint: 'https://admin.staging.totalpass.com/api/v1/webhook_confirmations/abcdef123456',
      partnerMemberId: 'TP-USR-1',
      memberName: 'Fulano da Silva',
      checkinDate: '2026-12-07',
      checkinAt: new Date('2026-12-07T14:30:00-03:00').toISOString(),
      externalRef: 'https://admin.staging.totalpass.com/api/v1/webhook_confirmations/abcdef123456',
    })
  })

  it('ignores events that are not CHECK_IN_CREATED', () => {
    expect(parseTotalpassEvent(JSON.stringify({ type: 'OTHER_EVENT' }))).toEqual({ kind: 'ignored' })
  })

  it('throws when required fields are missing', () => {
    expect(() => parseTotalpassEvent(JSON.stringify({ type: 'CHECK_IN_CREATED' }))).toThrow(
      /malformado/,
    )
  })

  it('throws when started_at is not a valid date', () => {
    const bad = JSON.stringify({
      type: 'CHECK_IN_CREATED',
      endpoint: 'https://x/y',
      check_in: { started_at: 'not-a-date' },
      user: { code: 'U1' },
    })
    expect(() => parseTotalpassEvent(bad)).toThrow(/malformado/)
  })

  it('returns null memberName when user.name is absent', () => {
    const noName = JSON.stringify({
      type: 'CHECK_IN_CREATED',
      endpoint: 'https://x/y',
      check_in: { started_at: '2026-12-07T10:00:00-03:00' },
      user: { code: 'U1' },
    })
    const result = parseTotalpassEvent(noName)
    expect(result).toMatchObject({ memberName: null })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:run -- lib/checkin/totalpass.test.ts`
Expected: FAIL — cannot resolve import `./totalpass`.

- [ ] **Step 3: Write the implementation**

```ts
// lib/checkin/totalpass.ts
// Peça ISOLADA da integração TotalPass (Check-in API): formato do evento de
// webhook. Contrato confirmado em dev.totalpass.com/reference (Create Webhook
// / Check-in). Diferente da Wellhub: o próprio evento já traz a URL de
// confirmação (`endpoint`), exclusiva por check-in e válida só 90 minutos —
// por isso ela mesma serve de chave de dedupe (external_ref), sem precisar
// sintetizar nada a partir de outros campos.
//
// Evento de check-in (TotalPass envia quando o usuário solicita entrada no app):
//   {
//     "type": "CHECK_IN_CREATED",
//     "endpoint": "https://.../webhook_confirmations/<token>",
//     "check_in": { "started_at": "2026-12-07T14:30:00-03:00", ... },
//     "place": { "place": "<uuid>", "name": "...", "code": "..." },
//     "user": { "name": "...", "code": "<id do membro>", ... }
//   }
//
// ASSUNÇÃO A VERIFICAR no primeiro evento real (a doc de ajuda lista os campos
// em prosa, não um JSON de exemplo): usamos `user.code` como ID estável do
// membro — equivalente ao unique_token da Wellhub — e não `document_number`
// (CPF), que é dado sensível e não deveria circular como identificador.

export interface CanonicalCheckinEvent {
  kind: 'checkin'
  endpoint: string
  partnerMemberId: string
  memberName: string | null
  checkinDate: string // yyyy-MM-dd (data local da academia)
  checkinAt: string // instante ISO do evento, normalizado
  externalRef: string // = endpoint (já é único por check-in; a TotalPass garante)
}

export interface IgnoredEvent {
  kind: 'ignored'
}

const GYM_TIMEZONE = 'America/Sao_Paulo'

interface RawTotalpassEvent {
  type?: string
  endpoint?: string
  check_in?: { started_at?: string }
  user?: { name?: string; code?: string }
}

function isoToLocalDate(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: GYM_TIMEZONE }).format(new Date(iso))
}

// Aceita só CHECK_IN_CREATED (único tipo documentado hoje); qualquer outro
// tipo futuro cai em `ignored` em vez de quebrar o webhook.
export function parseTotalpassEvent(rawBody: string): CanonicalCheckinEvent | IgnoredEvent {
  const raw = JSON.parse(rawBody) as RawTotalpassEvent

  if (raw.type !== 'CHECK_IN_CREATED') {
    return { kind: 'ignored' }
  }

  const endpoint = raw.endpoint
  const startedAt = raw.check_in?.started_at
  const partnerMemberId = raw.user?.code
  if (!endpoint || !startedAt || !partnerMemberId) {
    throw new Error('TotalPass checkin malformado: campos obrigatórios ausentes')
  }

  const checkinAtDate = new Date(startedAt)
  if (Number.isNaN(checkinAtDate.getTime())) {
    throw new Error('TotalPass checkin malformado: started_at inválido')
  }

  return {
    kind: 'checkin',
    endpoint,
    partnerMemberId,
    memberName: raw.user?.name?.trim() || null,
    checkinDate: isoToLocalDate(startedAt),
    checkinAt: checkinAtDate.toISOString(),
    externalRef: endpoint,
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:run -- lib/checkin/totalpass.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add lib/checkin/totalpass.ts lib/checkin/totalpass.test.ts
git commit -m "feat(checkin): parse do evento de webhook da TotalPass"
```

---

## Task 2: `lib/checkin/totalpassAuth.ts` — autenticação

**Files:**
- Create: `lib/checkin/totalpassAuth.ts`
- Test: `lib/checkin/totalpassAuth.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// lib/checkin/totalpassAuth.test.ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:run -- lib/checkin/totalpassAuth.test.ts`
Expected: FAIL — cannot resolve import.

- [ ] **Step 3: Write the implementation**

```ts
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:run -- lib/checkin/totalpassAuth.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add lib/checkin/totalpassAuth.ts lib/checkin/totalpassAuth.test.ts
git commit -m "feat(checkin): autenticacao partner/auth da TotalPass"
```

---

## Task 3: `lib/checkin/totalpassWebhook.ts` — criação do webhook

**Files:**
- Create: `lib/checkin/totalpassWebhook.ts`
- Test: `lib/checkin/totalpassWebhook.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// lib/checkin/totalpassWebhook.test.ts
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
    expect(res.error).toContain('401')
  })

  it('devolve erro em falha de rede', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('timeout'))
    const res = await createTotalpassWebhook(base, fetchMock)
    expect(res.ok).toBe(false)
    expect(res.error).toContain('timeout')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:run -- lib/checkin/totalpassWebhook.test.ts`
Expected: FAIL — cannot resolve import.

- [ ] **Step 3: Write the implementation**

```ts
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:run -- lib/checkin/totalpassWebhook.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add lib/checkin/totalpassWebhook.ts lib/checkin/totalpassWebhook.test.ts
git commit -m "feat(checkin): criacao do webhook de check-in na TotalPass"
```

---

## Task 4: `lib/checkin/totalpassConfirm.ts` — confirmação do check-in

**Files:**
- Create: `lib/checkin/totalpassConfirm.ts`
- Test: `lib/checkin/totalpassConfirm.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// lib/checkin/totalpassConfirm.test.ts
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

  it('não valida em outro erro HTTP', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(false, 404, 'Not Found'))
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:run -- lib/checkin/totalpassConfirm.test.ts`
Expected: FAIL — cannot resolve import.

- [ ] **Step 3: Write the implementation**

```ts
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:run -- lib/checkin/totalpassConfirm.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add lib/checkin/totalpassConfirm.ts lib/checkin/totalpassConfirm.test.ts
git commit -m "feat(checkin): confirmacao do check-in da TotalPass"
```

---

## Task 5: Generalizar `lib/checkin/ingest.ts` para os dois parceiros

**Files:**
- Modify: `lib/checkin/ingest.ts`
- Modify: `lib/checkin/ingest.test.ts`
- Modify: `app/api/webhooks/wellhub/route.ts`

- [ ] **Step 1: Update the existing Wellhub tests to the new discriminated shape (still red for now)**

Em `lib/checkin/ingest.test.ts`, nos **dois** testes que passam `validate: { apiKey: 'key-1', gymId: '505', environment: 'sandbox' }` (são os testes `'valida um check-in pendente novo quando há config de validate...'` e `'grava o erro de validação quando o validate falha para um pendente'`) e no teste `'não revalida um pendente reenviado...'`, troque para incluir o discriminante:

```ts
validate: { partner: 'wellhub', apiKey: 'key-1', gymId: '505', environment: 'sandbox' },
```

(mesma troca nas três ocorrências — são literais `{ ...base, validate: {...} }` nos três `it(...)`).

- [ ] **Step 2: Append new TotalPass tests to the same file**

No final do arquivo, antes do `})` que fecha o `describe('ingestPartnerCheckin', ...)`, adicione (e ajuste o mock no topo do arquivo — ver Step 2b abaixo):

```ts
  describe('validate da TotalPass', () => {
    it('confirma um check-in novo (aluno casado) quando há endpoint de confirmação', async () => {
      vi.mocked(confirmTotalpassCheckin).mockResolvedValue({ valid: true })
      const { client, updates } = makeFakeClient({
        membership: { user_id: 'student-1', monthly_checkin_target: 12 },
        existingCheckin: null,
      })
      const res = await ingestPartnerCheckin(
        {
          ...base,
          partner: 'totalpass',
          validate: { partner: 'totalpass', endpoint: 'https://x/webhook_confirmations/abc' },
        },
        client,
      )
      expect(res).toEqual({ recorded: true, pending: false, linkedSessionId: null })
      expect(confirmTotalpassCheckin).toHaveBeenCalledWith({
        endpoint: 'https://x/webhook_confirmations/abc',
      })
      expect(updates.checkins).toEqual([
        { partner_validated: true, partner_validation_error: null },
      ])
    })

    it('grava o erro quando a confirmação da TotalPass expira (422)', async () => {
      vi.mocked(confirmTotalpassCheckin).mockResolvedValue({
        valid: false,
        error: 'Tempo de check-in expirado!',
      })
      const { client, inserts, updates } = makeFakeClient({
        membership: { user_id: 'student-1', monthly_checkin_target: 12 },
        existingCheckin: null,
      })
      const res = await ingestPartnerCheckin(
        {
          ...base,
          partner: 'totalpass',
          validate: { partner: 'totalpass', endpoint: 'https://x/webhook_confirmations/abc' },
        },
        client,
      )
      // Confirmação falhando não derruba o registro do check-in (best-effort).
      expect(res).toEqual({ recorded: true, pending: false, linkedSessionId: null })
      expect(inserts.checkins).toHaveLength(1)
      expect(updates.checkins).toEqual([
        { partner_validated: false, partner_validation_error: 'Tempo de check-in expirado!' },
      ])
    })

    it('confirma um check-in pendente (aluno não casado)', async () => {
      vi.mocked(confirmTotalpassCheckin).mockResolvedValue({ valid: true })
      const { client, updates } = makeFakeClient({ membership: null })
      await ingestPartnerCheckin(
        {
          ...base,
          partner: 'totalpass',
          validate: { partner: 'totalpass', endpoint: 'https://x/webhook_confirmations/abc' },
        },
        client,
      )
      expect(updates.pending_checkins).toEqual([
        { partner_validated: true, partner_validation_error: null },
      ])
    })
  })
```

- [ ] **Step 2b: Add the mock for the new module at the top of the test file**

No topo de `lib/checkin/ingest.test.ts`, junto dos outros `vi.mock(...)`, adicione:

```ts
vi.mock('./totalpassConfirm', () => ({
  confirmTotalpassCheckin: vi.fn(),
}))
```

E no bloco de imports após os mocks, junto de `import { validateWellhubCheckin } from './wellhubValidate'`, adicione:

```ts
import { confirmTotalpassCheckin } from './totalpassConfirm'
```

E no `beforeEach`, junto de `vi.mocked(validateWellhubCheckin).mockReset()`, adicione:

```ts
    vi.mocked(confirmTotalpassCheckin).mockReset()
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npm run test:run -- lib/checkin/ingest.test.ts`
Expected: FAIL — `validate` não aceita `partner`, e `confirmTotalpassCheckin` ainda não é usado por `ingest.ts`.

- [ ] **Step 4: Update `lib/checkin/ingest.ts`**

No topo do arquivo, troque o import de `wellhubValidate`:

```ts
import { validateWellhubCheckin, type WellhubEnvironment } from './wellhubValidate'
```

por (adicionando o novo import ao lado):

```ts
import { validateWellhubCheckin, type WellhubEnvironment } from './wellhubValidate'
import { confirmTotalpassCheckin } from './totalpassConfirm'
```

Troque a declaração do campo `validate` em `IngestPartnerCheckinInput` — de:

```ts
  // Presente só para Wellhub configurado com api_key: dispara o VALIDATE que gera
  // a transação de pagamento. Ausente → grava sem validar (fica p/ reprocessamento).
  validate?: { apiKey: string; gymId: string; environment: WellhubEnvironment }
```

para:

```ts
  // Presente quando o parceiro exige confirmar o check-in depois de gravar
  // (Wellhub: gera a transação de pagamento; TotalPass: confirma dentro da
  // janela de 90min). Ausente → grava sem confirmar (fica p/ reprocessamento).
  validate?:
    | { partner: 'wellhub'; apiKey: string; gymId: string; environment: WellhubEnvironment }
    | { partner: 'totalpass'; endpoint: string }
```

Adicione, logo abaixo da interface `IngestPartnerCheckinInput` (antes de `export interface IngestResult`), o helper que decide qual confirmador chamar:

```ts
/** Chama o confirmador certo pelo discriminante `partner` dentro de `validate`. */
async function runPartnerValidate(
  validate: NonNullable<IngestPartnerCheckinInput['validate']>,
  partnerMemberId: string,
): Promise<{ valid: boolean; error?: string }> {
  if (validate.partner === 'wellhub') {
    return validateWellhubCheckin({
      environment: validate.environment,
      gymId: validate.gymId,
      apiKey: validate.apiKey,
      gympassId: partnerMemberId,
    })
  }
  return confirmTotalpassCheckin({ endpoint: validate.endpoint })
}
```

Substitua o primeiro ponto de chamada (dentro do branch `if (!membership) { ... }`, ramo de `pending_checkins`) — de:

```ts
    if (input.validate) {
      const result = await validateWellhubCheckin({
        environment: input.validate.environment,
        gymId: input.validate.gymId,
        apiKey: input.validate.apiKey,
        gympassId: input.partnerMemberId,
      })
      await client
        .from('pending_checkins')
        .update({
          partner_validated: result.valid,
          partner_validation_error: result.valid ? null : (result.error ?? 'erro desconhecido'),
        })
        .eq('id', (pendingRow as { id: string }).id)
    }
```

para:

```ts
    if (input.validate) {
      const result = await runPartnerValidate(input.validate, input.partnerMemberId)
      await client
        .from('pending_checkins')
        .update({
          partner_validated: result.valid,
          partner_validation_error: result.valid ? null : (result.error ?? 'erro desconhecido'),
        })
        .eq('id', (pendingRow as { id: string }).id)
    }
```

Substitua o segundo ponto de chamada (depois de `recordResolvedCheckin`, no final da função) — de:

```ts
  if (isNew && input.validate && input.externalRef) {
    const result = await validateWellhubCheckin({
      environment: input.validate.environment,
      gymId: input.validate.gymId,
      apiKey: input.validate.apiKey,
      gympassId: input.partnerMemberId,
    })
    await client
      .from('checkins')
      .update({
        partner_validated: result.valid,
        partner_validation_error: result.valid ? null : (result.error ?? 'erro desconhecido'),
      })
      .eq('organization_id', input.orgId)
      .eq('partner', input.partner)
      .eq('external_ref', input.externalRef)
  }
```

para:

```ts
  if (isNew && input.validate && input.externalRef) {
    const result = await runPartnerValidate(input.validate, input.partnerMemberId)
    await client
      .from('checkins')
      .update({
        partner_validated: result.valid,
        partner_validation_error: result.valid ? null : (result.error ?? 'erro desconhecido'),
      })
      .eq('organization_id', input.orgId)
      .eq('partner', input.partner)
      .eq('external_ref', input.externalRef)
  }
```

- [ ] **Step 5: Update `app/api/webhooks/wellhub/route.ts` for the new discriminated shape**

No bloco que monta `validate` dentro da chamada a `ingestPartnerCheckin`, troque:

```ts
        validate: integration.api_key
          ? {
              apiKey: integration.api_key,
              gymId: event.gymId,
              environment: (integration.environment as WellhubEnvironment) ?? 'production',
            }
          : undefined,
```

por:

```ts
        validate: integration.api_key
          ? {
              partner: 'wellhub' as const,
              apiKey: integration.api_key,
              gymId: event.gymId,
              environment: (integration.environment as WellhubEnvironment) ?? 'production',
            }
          : undefined,
```

- [ ] **Step 6: Run tests to verify they pass**

Run: `npm run test:run -- lib/checkin/ingest.test.ts`
Expected: PASS (todos os testes existentes + os 3 novos de TotalPass).

- [ ] **Step 7: Typecheck**

Run: `npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add lib/checkin/ingest.ts lib/checkin/ingest.test.ts app/api/webhooks/wellhub/route.ts
git commit -m "feat(checkin): generaliza a confirmacao de check-in para Wellhub e TotalPass"
```

---

## Task 6: `features/checkin/totalpassConnect.ts` — orquestração de conexão

**Files:**
- Create: `features/checkin/totalpassConnect.ts`
- Test: `features/checkin/totalpassConnect.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// features/checkin/totalpassConnect.test.ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:run -- features/checkin/totalpassConnect.test.ts`
Expected: FAIL — cannot resolve import.

- [ ] **Step 3: Write the implementation**

```ts
// features/checkin/totalpassConnect.ts
// Orquestra a conexão TotalPass: autentica, registra o webhook e só então
// grava a integração como conectada. Separado de features/checkin/actions.ts
// porque tem efeito de rede (duas chamadas HTTP) e merece ser testável
// isoladamente, sem subir toda a bateria de requireAdmin/revalidatePath.
import crypto from 'crypto'
import { createAdminClient } from '@/lib/supabase/server'
import { getSiteUrl } from '@/lib/utils/siteUrl'
import { authenticateTotalpass, type TotalpassEnvironment } from '@/lib/checkin/totalpassAuth'
import { createTotalpassWebhook } from '@/lib/checkin/totalpassWebhook'

type AdminClient = ReturnType<typeof createAdminClient>

export async function connectTotalpassIntegration(
  client: AdminClient,
  orgId: string,
  placeApiKey: string,
  environment: TotalpassEnvironment,
): Promise<{ error?: string }> {
  if (!placeApiKey) return { error: 'Informe a place_api_key.' }

  const partnerApiKey = process.env.TOTALPASS_PARTNER_API_KEY
  if (!partnerApiKey) {
    return { error: 'Integração TotalPass não configurada no servidor (falta TOTALPASS_PARTNER_API_KEY).' }
  }

  // Token de roteamento do webhook (vira o `gym_id` e o segmento da URL):
  // gerado uma vez e preservado entre reconexões — trocá-lo invalidaria a
  // URL já registrada na TotalPass sem re-registrar a nova.
  const { data: existing } = await client
    .from('org_integrations')
    .select('gym_id')
    .eq('organization_id', orgId)
    .eq('partner', 'totalpass')
    .maybeSingle()
  const routingToken =
    (existing as { gym_id: string } | null)?.gym_id ?? crypto.randomBytes(24).toString('hex')

  const auth = await authenticateTotalpass({ environment, placeApiKey, partnerApiKey })
  if (!auth.ok) return { error: `Falha ao autenticar na TotalPass: ${auth.error}` }

  const webhookUrl = `${getSiteUrl()}/api/webhooks/totalpass/${routingToken}`
  const webhook = await createTotalpassWebhook({ environment, token: auth.token, webhookUrl })
  if (!webhook.ok) return { error: `Falha ao registrar o webhook na TotalPass: ${webhook.error}` }

  const { error } = await client.from('org_integrations').upsert(
    {
      organization_id: orgId,
      partner: 'totalpass',
      gym_id: routingToken,
      // A TotalPass não assina o webhook (sem HMAC, ao contrário da Wellhub) —
      // o próprio `gym_id`-como-token na URL já é a defesa. `webhook_secret`
      // só existe pra satisfazer a constraint NOT NULL herdada da Wellhub;
      // não é lido em nenhum lugar do fluxo TotalPass.
      webhook_secret: routingToken,
      api_key: placeApiKey,
      status: 'connected',
      connected_at: new Date().toISOString(),
      environment,
    },
    { onConflict: 'organization_id,partner' },
  )
  if (error) return { error: 'Não foi possível salvar a integração.' }

  return {}
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:run -- features/checkin/totalpassConnect.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Typecheck**

Run: `npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add features/checkin/totalpassConnect.ts features/checkin/totalpassConnect.test.ts
git commit -m "feat(checkin): orquestracao de conexao TotalPass (auth + criar webhook)"
```

---

## Task 7: `app/api/webhooks/totalpass/[token]/route.ts`

**Files:**
- Create: `app/api/webhooks/totalpass/[token]/route.ts`

Esta rota não tem teste unitário próprio (mesmo padrão de `app/api/webhooks/wellhub/route.ts`, que também não tem — a lógica testável fica em `lib/checkin/totalpass.ts` e `lib/checkin/ingest.ts`, já cobertos).

- [ ] **Step 1: Write the route**

```ts
// app/api/webhooks/totalpass/[token]/route.ts
// Webhook de check-in da TotalPass. Diferente da Wellhub: sem assinatura HMAC
// documentada — o token na própria URL (gravado em org_integrations.gym_id na
// conexão, ver features/checkin/totalpassConnect.ts) é o que impede chamada
// espúria: token que não bate com nenhuma linha cai no mesmo "nada a fazer"
// de uma academia desconhecida. Sempre 200 para evento genuíno (mesmo órfão)
// para a TotalPass não reenviar — mesmo padrão do webhook da Wellhub.
import { NextRequest, NextResponse } from 'next/server'
import * as Sentry from '@sentry/nextjs'
import { createAdminClient } from '@/lib/supabase/server'
import { parseTotalpassEvent } from '@/lib/checkin/totalpass'
import { ingestPartnerCheckin } from '@/lib/checkin/ingest'

export const runtime = 'nodejs'

export async function POST(req: NextRequest, { params }: { params: { token: string } }) {
  const rawBody = await req.text()

  let event
  try {
    event = parseTotalpassEvent(rawBody)
  } catch (e) {
    console.error('[webhook/totalpass] payload malformado', e)
    Sentry.captureException(e, { tags: { webhook: 'totalpass' } })
    return NextResponse.json({ error: 'Malformed payload' }, { status: 400 })
  }

  if (event.kind !== 'checkin') {
    return NextResponse.json({ received: true })
  }

  const admin = createAdminClient()

  // Roteia o token da URL → academia. Token desconhecido → 200 (nada a fazer).
  const { data: integration } = await admin
    .from('org_integrations')
    .select('organization_id')
    .eq('partner', 'totalpass')
    .eq('gym_id', params.token)
    .eq('status', 'connected')
    .maybeSingle()

  if (!integration) {
    console.warn('[webhook/totalpass] token desconhecido')
    return NextResponse.json({ received: true })
  }

  try {
    await ingestPartnerCheckin(
      {
        orgId: integration.organization_id as string,
        partner: 'totalpass',
        partnerMemberId: event.partnerMemberId,
        date: event.checkinDate,
        checkinAt: event.checkinAt,
        externalRef: event.externalRef,
        payload: JSON.parse(rawBody),
        validate: { partner: 'totalpass', endpoint: event.endpoint },
      },
      admin,
    )
  } catch (e) {
    // Retry da TotalPass não resolve um bug nosso de ingestão — reporta e
    // ainda assim confirma recebimento (200) pra não entrar em loop de reenvio.
    console.error('[webhook/totalpass] falha ao ingerir check-in', e)
    Sentry.captureException(e, {
      tags: { webhook: 'totalpass' },
      extra: { orgId: integration.organization_id },
    })
  }

  return NextResponse.json({ received: true })
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add app/api/webhooks/totalpass/\[token\]/route.ts
git commit -m "feat(checkin): rota do webhook de check-in da TotalPass"
```

---

## Task 8: `connectIntegration` passa a delegar para TotalPass

**Files:**
- Modify: `features/checkin/actions.ts`

- [ ] **Step 1: Add the import**

No topo de `features/checkin/actions.ts`, junto dos outros imports de `lib/checkin/`, adicione:

```ts
import { connectTotalpassIntegration } from './totalpassConnect'
```

- [ ] **Step 2: Rewrite `connectIntegration`**

Troque a função inteira — de:

```ts
export async function connectIntegration(
  partner: CheckinPartner,
  input: { gymId: string; webhookSecret: string; apiKey?: string; environment?: string },
): Promise<{ error?: string }> {
  const { ok, orgId } = await requireAdmin()
  if (!ok) return { error: 'Sem permissão de administrador.' }

  const gymId = input.gymId.trim()
  const webhookSecret = input.webhookSecret.trim()
  if (!gymId || !webhookSecret) return { error: 'Informe o gym_id e o webhook secret.' }

  const apiKey = input.apiKey?.trim() ?? ''
  const environment = input.environment === 'sandbox' ? 'sandbox' : 'production'

  const adminClient = createAdminClient()
  const { error } = await adminClient
    .from('org_integrations')
    .upsert(
      {
        organization_id: orgId,
        partner,
        gym_id: gymId,
        webhook_secret: webhookSecret,
        status: 'connected',
        connected_at: new Date().toISOString(),
        environment,
        // Só sobrescreve a api_key quando o admin digitou uma nova (evita apagar a existente).
        ...(apiKey ? { api_key: apiKey } : {}),
      },
      { onConflict: 'organization_id,partner' },
    )
  if (error) return { error: 'Não foi possível salvar a integração.' }

  revalidatePath('/admin/integracoes')
  return {}
}
```

para:

```ts
export async function connectIntegration(
  partner: CheckinPartner,
  input: { gymId?: string; webhookSecret?: string; apiKey?: string; environment?: string },
): Promise<{ error?: string }> {
  const { ok, orgId } = await requireAdmin()
  if (!ok) return { error: 'Sem permissão de administrador.' }

  const environment = input.environment === 'sandbox' ? 'sandbox' : 'production'

  // TotalPass: a academia só informa a place_api_key; gym_id/webhook_secret
  // são gerados por nós e a conexão exige rede (auth + criar webhook) — ver
  // totalpassConnect.ts.
  if (partner === 'totalpass') {
    const adminClient = createAdminClient()
    const result = await connectTotalpassIntegration(
      adminClient,
      orgId,
      input.apiKey?.trim() ?? '',
      environment,
    )
    if (result.error) return result
    revalidatePath('/admin/integracoes')
    return {}
  }

  const gymId = input.gymId?.trim() ?? ''
  const webhookSecret = input.webhookSecret?.trim() ?? ''
  if (!gymId || !webhookSecret) return { error: 'Informe o gym_id e o webhook secret.' }

  const apiKey = input.apiKey?.trim() ?? ''

  const adminClient = createAdminClient()
  const { error } = await adminClient
    .from('org_integrations')
    .upsert(
      {
        organization_id: orgId,
        partner,
        gym_id: gymId,
        webhook_secret: webhookSecret,
        status: 'connected',
        connected_at: new Date().toISOString(),
        environment,
        // Só sobrescreve a api_key quando o admin digitou uma nova (evita apagar a existente).
        ...(apiKey ? { api_key: apiKey } : {}),
      },
      { onConflict: 'organization_id,partner' },
    )
  if (error) return { error: 'Não foi possível salvar a integração.' }

  revalidatePath('/admin/integracoes')
  return {}
}
```

- [ ] **Step 3: Typecheck + lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: PASS.

- [ ] **Step 4: Run the full checkin test suite to confirm no Wellhub regression**

Run: `npm run test:run -- lib/checkin features/checkin`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add features/checkin/actions.ts
git commit -m "feat(checkin): connectIntegration delega para a TotalPass quando aplicavel"
```

---

## Task 9: Card da TotalPass em Integrações

**Files:**
- Modify: `app/(admin)/admin/integracoes/page.tsx`
- Modify: `app/(admin)/admin/integracoes/IntegracoesClient.tsx`

- [ ] **Step 1: `page.tsx` — derive and pass `totalpass`**

Em `app/(admin)/admin/integracoes/page.tsx`, logo abaixo de:

```ts
  const wellhub = integrations.find((i) => i.partner === 'wellhub') ?? null
```

adicione:

```ts
  const totalpass = integrations.find((i) => i.partner === 'totalpass') ?? null
```

E no JSX de retorno, adicione a prop ao `<IntegracoesClient ... />`:

```tsx
    <IntegracoesClient
      wellhub={wellhub}
      totalpass={totalpass}
      pending={pending}
      students={students}
      webhookUrl={webhookUrl}
    />
```

- [ ] **Step 2: `IntegracoesClient.tsx` — add `totalpass` to Props and render the new card**

No topo do arquivo, troque a interface `Props`:

```ts
interface Props {
  wellhub: OrgIntegrationView | null
  pending: PendingCheckin[]
  students: { id: string; full_name: string }[]
  webhookUrl: string
}
```

por:

```ts
interface Props {
  wellhub: OrgIntegrationView | null
  totalpass: OrgIntegrationView | null
  pending: PendingCheckin[]
  students: { id: string; full_name: string }[]
  webhookUrl: string
}
```

E a assinatura da função:

```ts
export function IntegracoesClient({ wellhub, pending, students, webhookUrl }: Props) {
```

por:

```ts
export function IntegracoesClient({ wellhub, totalpass, pending, students, webhookUrl }: Props) {
```

Dentro do `return`, logo depois do `</Card>` que fecha o card da Wellhub (antes do `<Card>` de "Check-ins pendentes"), adicione:

```tsx
      <TotalpassCard totalpass={totalpass} />
```

No final do arquivo, depois da função `PendingRow`, adicione o novo componente:

```tsx
function TotalpassCard({ totalpass }: { totalpass: OrgIntegrationView | null }) {
  const router = useRouter()
  const [apiKey, setApiKey] = useState('')
  const [environment, setEnvironment] = useState<'sandbox' | 'production'>(
    totalpass?.environment ?? 'sandbox',
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const connected = totalpass?.status === 'connected'

  async function handleSave() {
    setError('')
    setSaving(true)
    const res = await connectIntegration('totalpass', { apiKey, environment })
    setSaving(false)
    if (res.error) {
      setError(res.error)
      return
    }
    setApiKey('')
    router.refresh()
  }

  async function handleDisconnect() {
    setSaving(true)
    await disconnectIntegration('totalpass')
    setSaving(false)
    router.refresh()
  }

  return (
    <Card>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-white">TotalPass</h2>
        <Badge variant={connected ? 'success' : 'default'}>
          {connected ? 'Conectado' : 'Desconectado'}
        </Badge>
      </div>

      <p className="text-sm text-slate-400 mb-4">
        Cole a <code className="text-brand-400">place_api_key</code> da sua unidade (Portal de
        Parceiros da TotalPass → Integrações). A autenticação e o registro do webhook o
        sistema faz por você.
      </p>

      <div className="space-y-3">
        <Input
          label="place_api_key"
          type="password"
          placeholder={totalpass?.has_api_key ? '••••••• (preencha para alterar)' : ''}
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
        />
        <div>
          <label className="block text-sm text-slate-300 mb-1">Ambiente</label>
          <select
            value={environment}
            onChange={(e) => setEnvironment(e.target.value as 'sandbox' | 'production')}
            className="w-full bg-surface-card border border-surface-border rounded-xl px-3 py-2 text-white text-sm focus:outline-none focus:border-brand-500"
          >
            <option value="sandbox">Sandbox (testes)</option>
            <option value="production">Produção</option>
          </select>
        </div>
        {error && <p className="text-sm text-red-400">{error}</p>}
        <div className="flex gap-2">
          <Button onClick={handleSave} loading={saving} disabled={!apiKey}>
            {totalpass ? 'Salvar' : 'Conectar'}
          </Button>
          {connected && (
            <Button variant="ghost" onClick={handleDisconnect} loading={saving}>
              Desconectar
            </Button>
          )}
        </div>
      </div>
    </Card>
  )
}
```

- [ ] **Step 3: Typecheck + lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: PASS.

- [ ] **Step 4: Build**

Run: `npm run build`
Expected: PASS.

- [ ] **Step 5: Manual smoke (dev)**

Com `npm run dev`, logado como admin da Academia Hudson Barros, abra `/admin/integracoes`: confira que o card **TotalPass** aparece abaixo do da Wellhub, com status "Desconectado", campo `place_api_key` e seletor de Ambiente (sem campos de Gym ID/webhook secret). Cole a `place_api_key` de teste, deixe Ambiente em **Sandbox**, clique **Conectar**. Se `TOTALPASS_PARTNER_API_KEY` ainda não estiver configurada no `.env.local`, espera-se o erro "Integração TotalPass não configurada no servidor" (mensagem do Task 6) — isso confirma que o caminho de erro chega até a tela.

- [ ] **Step 6: Commit**

```bash
git add app/\(admin\)/admin/integracoes/page.tsx app/\(admin\)/admin/integracoes/IntegracoesClient.tsx
git commit -m "feat(checkin): card da TotalPass na tela de Integracoes"
```

---

## Task 10: Variável de ambiente e documentação

**Files:**
- Modify: `.env.example`
- Modify: `docs/faq/academia.md`

- [ ] **Step 1: Document the env var**

Em `.env.example`, depois da linha `MERCADOPAGO_ACCESS_TOKEN=`, adicione:

```
# Credencial de PLATAFORMA da TotalPass (uma só para todo o ArenaHub, nao por
# academia). Obtida em developers.totalpass.com; cada academia soma so a
# place_api_key dela, direto na tela de Integracoes.
TOTALPASS_PARTNER_API_KEY=
```

- [ ] **Step 2: Rewrite `docs/faq/academia.md` §9.4**

Troque o bloco:

```markdown
### 9.4 TotalPass

O **TotalPass** funciona de forma análoga (check-in via parceiro). O valor por check-in do TotalPass é configurado na mesma seção **Parceiros** do Financeiro.
```

por:

```markdown
### 9.4 TotalPass

A integração com a **TotalPass** segue outra lógica: em vez de colar a URL do ArenaHub no portal do parceiro (como na Wellhub), é o **ArenaHub que se registra na TotalPass por você** — a academia só cola uma chave.

**O que você precisa (credencial)**

| Campo | O que é / onde consegue |
|---|---|
| **place_api_key** | Portal de Parceiros da TotalPass → **Integrações** → **Configurar integrações** → selecione **ArenaHub** → **Gerar place_api_key**. |
| **Ambiente** | **Sandbox** (testes) ou **Produção**. |

Cole a `place_api_key` no cartão **TotalPass**, em **Integrações**, e clique em **Conectar**. O ArenaHub autentica na TotalPass e registra o webhook de check-in automaticamente — não existe campo de "Gym ID" ou "webhook secret" para digitar aqui, como há no cartão da Wellhub: são gerados pelo próprio sistema.

**Como funciona o check-in**

1. O aluno solicita entrada pelo app da TotalPass na sua arena.
2. A TotalPass envia o evento ao ArenaHub, com uma confirmação válida por **90 minutos**.
3. O ArenaHub casa o aluno pelo código da TotalPass, confirma o check-in dentro da janela e registra a presença. O valor por check-in é configurado na mesma seção **Parceiros** do Financeiro, igual à Wellhub.

Check-ins sem aluno casado caem na mesma seção **Check-ins pendentes** da Wellhub, para vincular manualmente.
```

- [ ] **Step 3: Commit**

```bash
git add .env.example docs/faq/academia.md
git commit -m "docs: variavel TOTALPASS_PARTNER_API_KEY e passo a passo real no manual da academia"
```

---

## Task 11: Verificação final

- [ ] **Step 1: Run the full test suite**

Run: `npm run test:run`
Expected: PASS.

- [ ] **Step 2: Lint + typecheck + build**

Run: `npm run lint && npx tsc --noEmit && npm run build`
Expected: PASS.

- [ ] **Step 3: Manual smoke — confirmar que a Wellhub não regrediu**

Com `npm run dev`, em `/admin/integracoes`: o card da Wellhub continua salvando/desconectando normalmente (Gym ID + webhook secret + API key), e a fila de **Check-ins pendentes** segue funcionando.

- [ ] **Step 4: Commit (se houver ajustes do smoke)**

```bash
git add -A
git commit -m "test(checkin): ajustes apos verificacao manual da integracao TotalPass"
```

---

## Self-Review — cobertura do spec

- Contrato real da API (auth, criar webhook, payload do evento, confirmação de 90min) → Tasks 1–4.
- URL de webhook por academia, sem migration nova (reaproveita `gym_id`/`webhook_secret`) → Tasks 6, 7.
- `connectIntegration` com efeito de rede (auth + criar webhook antes de marcar conectado) → Tasks 6, 8.
- `partner_api_key` como credencial de plataforma (env var) → Tasks 6, 10.
- Confirmação do check-in reaproveitando o ponto de `validate` da Wellhub (best-effort, não derruba o registro) → Task 5.
- Pendente guarda o `endpoint` no payload cru e tenta confirmar ao vincular manualmente → já coberto por `resolvePendingCheckin`/`pending_checkins.payload`, que já grava o payload cru sem mudança necessária (não precisou de task própria).
- UI (card TotalPass, só `place_api_key` + Ambiente) → Task 9.
- Documentação para a academia → Task 10.
- Fora de escopo (e-mail de homologação, produção, Booking API) → não incluídos, conforme spec.
