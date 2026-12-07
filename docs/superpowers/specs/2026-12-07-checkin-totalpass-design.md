# Check-in TotalPass

**Data:** 2026-12-07
**Status:** Design aprovado (ver checkpoint no final)

## Problema

A Wellhub já está integrada de ponta a ponta: card em `/admin/integracoes`, webhook assinado (HMAC), `validate` que gera pagamento, fila de pendentes. A TotalPass só existe no modelo de dados (`memberships.partner`, `totalpass_id`, `CheckinPartner`) — sem card, sem webhook, sem validador. O objetivo desta entrega é dar à TotalPass o mesmo nível de automação, para que uma academia conecte sua `place_api_key` e comece a receber check-ins sem precisar de e-mail nenhum, nem para a TotalPass nem para nós.

A API de Check-in da TotalPass tem uma arquitetura diferente da Wellhub:

| | Wellhub | TotalPass |
|---|---|---|
| Quem registra o webhook | A **academia**, colando a URL no portal da Wellhub | **Nós** (ArenaHub), chamando a API da TotalPass |
| Chave de academia | `gym_id` + `api_key` (Access Control) | `place_api_key` |
| Chave de plataforma | Não existe | `partner_api_key` (uma só, para todo o ArenaHub) |
| Assinatura do webhook | HMAC-SHA1 (`X-Gympass-Signature`) | **Nenhuma** documentada |
| Confirmação do check-in | `POST /access/v1/validate` (URL fixa, com `gympass_id`) | `POST {endpoint}` — URL **vem no próprio evento**, válida só **90 minutos** |

## Contrato da API (fonte: `dev.totalpass.com/reference`, Check-in)

- **Auth** — `POST https://gym-service-api.totalpass.com/partner/auth` (staging: `gym-service-api.staging.totalpass.com`)
  Body: `{ place_api_key, partner_api_key }` → 201 `{ partner: {name, partnerApiKey}, place: {name, placeApiKey}, token }`. Token (JWT) renovado a cada 24h.
- **Criar webhook** — `POST .../partner/webhook/create`, header `Authorization: Bearer <token>`
  Body: `{ webhook_url, webhook_type: "CHECKIN" }` → 201 `{ status: "success", code: 201 }`.
- **Evento recebido no nosso webhook**:
  ```json
  {
    "type": "CHECK_IN_CREATED",
    "endpoint": "https://.../webhook_confirmations/<token>",
    "check_in": { "started_at": "...", "plan_code": "...", "expires_at": "..." },
    "place": { "place": "<uuid>", "name": "...", "code": "..." },
    "user": { "name": "...", "email": "...", "phone": "...", "document_number": "...", "document_type": "...", "code": "..." }
  }
  ```
- **Confirmar check-in** — `POST {endpoint}` (a URL do próprio evento, sem parâmetro adicional conhecido). 200 = confirmado; 422 = indisponível/expirado (passou dos 90 min, ou já validado manualmente na recepção).

## Decisões

1. **URL de webhook por academia**, não compartilhada: `/api/webhooks/totalpass/[orgId]/[webhookToken]`. O payload do evento não devolve a `place_api_key`, só um `place.code`/`place.place` (uuid) sem garantia de que bate com algo que guardamos — identificar a academia pela própria rota remove essa ambiguidade e não exige campo extra no formulário. `webhookToken` é um segredo aleatório gerado na conexão (coluna nova `org_integrations.webhook_token`), compensando a ausência de assinatura HMAC que a Wellhub tem e a TotalPass não documenta.
2. **`connectIntegration('totalpass', …)` passa a ter efeito de rede.** Ao salvar a `place_api_key`, a action autentica (`auth`) e cria o webhook (`webhook/create`) antes de marcar `status = 'connected'`. Falha em qualquer etapa → erro devolvido ao formulário, nada fica marcado como conectado. Isso é o que elimina o "pedir por e-mail": a academia só cola a chave e o sistema termina o resto.
3. **`partner_api_key` é credencial de plataforma**, não de academia: variável de ambiente `TOTALPASS_PARTNER_API_KEY` (mesmo padrão de `MP_APP_ID`/`MP_APP_SECRET`), lida só no servidor, nunca por academia.
4. **Confirmação do check-in** reaproveita o ponto onde a Wellhub chama `validate` hoje, dentro de `ingestPartnerCheckin` — síncrona, best-effort: falha não derruba o registro do check-in (fica marcado em `partner_validated`/`partner_validation_error`, colunas que já existem e já são genéricas por parceiro).
5. **Pendente (aluno não casado):** o `endpoint` de confirmação já fica salvo em `pending_checkins.payload` (grava o payload cru, como a Wellhub já faz). Ao vincular manualmente (`resolvePendingCheckin`), tenta confirmar de novo; se os 90 minutos já passaram, falha graciosamente — mesmo padrão do erro de `validate` que a Wellhub já tem hoje.

## Arquitetura / Arquivos

**Create**
- `lib/checkin/totalpass.ts` — `parseTotalpassEvent(rawBody)`, puro, espelha `wellhub.ts`.
- `lib/checkin/totalpassAuth.ts` — `authenticateTotalpass({ environment, placeApiKey, partnerApiKey }, fetchImpl)`.
- `lib/checkin/totalpassWebhook.ts` — `createTotalpassWebhook({ environment, token, webhookUrl }, fetchImpl)`.
- `lib/checkin/totalpassConfirm.ts` — `confirmTotalpassCheckin({ endpoint }, fetchImpl)` → mesmo shape de `WellhubValidateResult` (`{ valid, error? }`), para `ingest.ts` reaproveitar o fluxo sem bifurcar a lógica.
- `app/api/webhooks/totalpass/[orgId]/[token]/route.ts`.
- `.test.ts` para os 4 arquivos de `lib/checkin/`, com `fetchImpl` mockado e os exemplos literais da doc.

**Modify**
- `lib/checkin/ingest.ts` — generaliza `IngestPartnerCheckinInput['validate']` para union (`wellhub` | `totalpass`), cada ramo chamando seu confirmador.
- `features/checkin/actions.ts` — `connectIntegration` ganha o fluxo de rede para `totalpass` (auth + create webhook) e gera o `webhook_token`.
- `app/(admin)/admin/integracoes/IntegracoesClient.tsx` — card TotalPass: só o campo `place_api_key` (sem "webhook secret" manual — é gerado, não digitado).
- `app/(admin)/admin/integracoes/page.tsx` — passa os dados de `totalpass` ao client.
- `types/index.ts` — `OrgIntegration.webhook_token`.
- `supabase/migrations/` — nova migration: `org_integrations.webhook_token`.
- `docs/faq/academia.md` §9.4 — troca o parágrafo vago por passo a passo real.

## Fora de escopo (por agora)

- E-mail de homologação à TotalPass (etapa 3 do processo deles — usuário de teste com nome/CPF/e-mail/CEP/endereço). Fica para quando o código estiver pronto e testado contra o sandbox.
- Produção: as chaves que você já tem são de teste; ir para produção é uma troca de ambiente, não de código.
- Booking API (agendamento de aulas pela TotalPass) — fora do pedido atual, só Check-in.

## Testes

- Vitest puro para parse/auth/webhook/confirm, usando os exemplos literais da documentação (JSON de auth, de criação de webhook, de evento de check-in, de erro 422).
- `ingest.ts`: client mockado cobrindo match encontrado → confirma; sem match → `pending_checkins` guarda o `endpoint`; confirmação expirada (422) → não derruba o registro do check-in.

## Checkpoint

Design apresentado em chat e seguido adiante com os dados de cadastro que você trouxe (partner_api_key/place_api_key de teste já emitidos). Nenhuma objeção aos 4 pontos de decisão foi levantada — seguindo com a implementação. `partner_api_key`/`place_api_key` **não** devem ser colados no chat; `partner_api_key` vai para a env var `TOTALPASS_PARTNER_API_KEY` (Vercel), `place_api_key` de teste vai direto no card de Integrações quando ele existir.
