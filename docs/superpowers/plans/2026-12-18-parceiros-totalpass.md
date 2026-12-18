# Página "Parceiros" (Wellhub e TotalPass) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transformar o "Controle Wellhub" em "Parceiros" com abas Wellhub | TotalPass, trazer os check-ins sem aluno (com nome) para a aba do parceiro, casar o código TotalPass sem diferença de maiúscula e deixar o mensalista informar o código sem virar aluno de parceiro.

**Architecture:** A página `/admin/wellhub` ganha `?parceiro=wellhub|totalpass` como aba; as consultas existentes passam a receber o parceiro. A fila de `pending_checkins` sai de Integrações para um componente da página. Regras puras novas (normalização, nome do payload, decisão do vínculo do mensalista) ficam em `lib/checkin/` com teste.

**Tech Stack:** Next.js 14 App Router, TypeScript, Supabase, Vitest, Tailwind.

**Spec:** `docs/superpowers/specs/2026-12-18-parceiros-totalpass-design.md`

## Global Constraints

- Rota segue `/admin/wellhub`; rótulo do menu e título da página: **"Parceiros"**.
- Sem `?parceiro` a aba aberta é **Wellhub**; valor desconhecido também cai em Wellhub.
- Mensalista = `hasActiveSubscriptionPlan(client, studentId, orgId)` (`lib/billing/planEligibility.ts`), a mesma régua do acesso. Para ele NUNCA se grava `memberships.partner`; só a coluna do código.
- Código TotalPass é gravado e buscado em MAIÚSCULAS; Wellhub não muda.
- Todo grid com `sm:`/`md:` declara `grid-cols-1`; alvos de toque de 44px (`min-h-11`) nas abas.
- Página continua com o `loading.tsx` existente; `revalidatePath('/admin/wellhub')` em toda action que mexe no que a página mostra.

## Review Focus

- Mensalista vinculado pela fila "Check-ins sem aluno": `resolvePendingCheckin` não pode gravar `partner` nele (teste na Task 3).
- Código TotalPass digitado com espaço e minúscula (`" eq2b 3fbk "`) casa com o evento `EQ2B3FBK` (teste na Task 1).
- Payload de TotalPass sem `user.name` ou malformado (`null`, string) não quebra a lista: mostra "Nome não informado" (teste na Task 2).
- Aba TotalPass numa academia sem integração TotalPass e sem alunos: mostra "não conectada" com link para Integrações, não tela vazia (Task 4, verificação manual na bancada/rota).
- Migração de maiúsculas em academia com dois alunos cujo código só difere por caixa: não pode falhar (Task 1 — não há índice único em `totalpass_id`; o passo de verificação confirma).

---

### Task 1: Código TotalPass sem diferença de maiúscula

**Files:**
- Modify: `lib/checkin/partnerId.ts`, `lib/checkin/partnerId.test.ts`
- Modify: `lib/checkin/ingest.ts` (linha do `lookupId`), `features/checkin/actions.ts` (3 chamadas)
- Create: `supabase/migrations/20261218130000_totalpass_id_upper.sql`

**Interfaces:**
- Produces: `normalizePartnerId(raw: string | null | undefined, partner?: CheckinPartner): string | null` — com `partner === 'totalpass'` devolve em maiúsculas; sem `partner` ou `wellhub`, comportamento atual.

- [ ] **Step 1: Testes que falham** em `partnerId.test.ts`:
  - `normalizePartnerId(' eq2b 3fbk ', 'totalpass')` → `'EQ2B3FBK'`
  - `normalizePartnerId('abc 123', 'wellhub')` → `'abc123'` (Wellhub não muda a caixa)
  - `normalizePartnerId('   ', 'totalpass')` → `null`
- [ ] **Step 2:** `npm run test:run -- lib/checkin/partnerId.test.ts` → FAIL nos dois primeiros.
- [ ] **Step 3:** Implementar o parâmetro. Passar o parceiro em `setStudentType` (`input.partner.type`), `selfSetPartnerId` (`partner`), `resolvePendingCheckin` (`partner`) e no `lookupId` do `ingestPartnerCheckin` (`input.partner`). `external_ref` e `pending_checkins.partner_member_id` seguem crus.
- [ ] **Step 4:** Migração de dados: `update public.memberships set totalpass_id = upper(totalpass_id) where totalpass_id is distinct from upper(totalpass_id);` com cabeçalho explicando o porquê (código da TotalPass vem em maiúsculas; ver spec).
- [ ] **Step 5:** Verificar que não há índice único em `totalpass_id`: `grep -rn "totalpass_id" supabase/migrations | grep -i "unique\|index"` → vazio.
- [ ] **Step 6:** `npm run test:run -- lib/checkin features/checkin` → PASS.
- [ ] **Step 7: Commit** `fix(totalpass): código do aluno casa sem diferença de maiúscula`.

### Task 2: Nome do check-in sem aluno, por parceiro

**Files:**
- Create: `lib/checkin/partnerMemberName.ts`, `lib/checkin/partnerMemberName.test.ts`

**Interfaces:**
- Consumes: `wellhubMemberName(payload: unknown): string | null` (`lib/checkin/wellhub.ts`).
- Produces: `partnerMemberName(payload: unknown, partner: CheckinPartner): string | null`.

- [ ] **Step 1: Testes que falham:**
  - TotalPass `{ user: { name: ' Cleveland Wolf ', code: 'EQ2B3FBK' } }` → `'Cleveland Wolf'`
  - TotalPass `{ user: { code: 'X' } }`, `null` e `'texto'` → `null`
  - Wellhub `{ event_data: { user: { first_name: 'Ana', last_name: 'Lima' } } }` → `'Ana Lima'`
- [ ] **Step 2:** rodar → FAIL (módulo não existe).
- [ ] **Step 3:** Implementar: Wellhub delega a `wellhubMemberName`; TotalPass lê `user.name` com guarda de tipo e `trim()`, vazio → `null`.
- [ ] **Step 4:** rodar → PASS.
- [ ] **Step 5: Commit** `feat(parceiros): nome do check-in sem aluno também na TotalPass`.

### Task 3: Mensalista informa o código sem virar aluno de parceiro

**Files:**
- Create: `lib/checkin/partnerLink.ts`, `lib/checkin/partnerLink.test.ts`
- Modify: `features/checkin/actions.ts` (`selfSetPartnerId`, `resolvePendingCheckin`)
- Modify: `features/checkin/SelfPartnerForm.tsx`, `app/(dashboard)/perfil/sections.tsx` (case `'parceiro'`)

**Interfaces:**
- Consumes: `normalizePartnerId` (Task 1), `hasActiveSubscriptionPlan`.
- Produces: `partnerLinkPatch(input: { partner: CheckinPartner; memberId: string | null; isSubscriber: boolean }): Record<string, unknown>` — sempre grava a coluna do código (`wellhub_id`/`totalpass_id`, se `memberId`) e `pending_partner: null`; grava `partner` **só** quando `isSubscriber` é `false`.

- [ ] **Step 1: Testes que falham** em `partnerLink.test.ts`:
  - `partnerLinkPatch({ partner: 'totalpass', memberId: 'EQ2B3FBK', isSubscriber: true })` → `{ totalpass_id: 'EQ2B3FBK', pending_partner: null }` (sem a chave `partner`)
  - `isSubscriber: false` com wellhub → `{ partner: 'wellhub', wellhub_id: '123', pending_partner: null }`
  - `memberId: null, isSubscriber: false` → `{ partner: 'totalpass', pending_partner: null }`
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** Implementar `partnerLinkPatch`. Em `selfSetPartnerId`: tirar a recusa do mensalista e usar `partnerLinkPatch` com `isSubscriber = await hasActiveSubscriptionPlan(adminClient, user.id, orgId)`. Em `resolvePendingCheckin`: idem; a meta padrão (`monthly_checkin_target`) só é preenchida quando NÃO é mensalista. Atualizar o comentário de cabeçalho de `selfSetPartnerId`. Somar `revalidatePath('/admin/wellhub')` em `resolvePendingCheckin`.
- [ ] **Step 4:** Perfil: o case `'parceiro'` passa a usar `hasActiveSubscriptionPlan` e manda ao form `wellhubId` e `totalpassId` separados. `SelfPartnerForm` recebe `{ currentPartner, wellhubId, totalpassId, isActiveSubscriber }`, não esconde mais o formulário; ao trocar o parceiro no seletor, o campo mostra o código já salvo daquele parceiro. Para mensalista, aviso acima do campo, texto exato: `"Você é mensalista: o código só registra seus check-ins. Suas aulas continuam pelo plano."` Seletor inicial: `currentPartner`, senão o parceiro que já tem código, senão `wellhub`.
- [ ] **Step 5:** `npm run test:run -- lib/checkin features/checkin` → PASS; `npx tsc --noEmit -p .` sem erro novo (os 3 de `lib/branding/*.test.ts` já existiam).
- [ ] **Step 6: Commit** `feat(parceiros): mensalista informa o código e só registra check-ins`.

### Task 4: Página "Parceiros" com abas

**Files:**
- Modify: `features/checkin/missedCheckinQueries.ts` (`getWellhubOverview`)
- Create: `features/checkin/partnerPageQueries.ts` (status da integração + fila sem aluno)
- Create: `app/(admin)/admin/wellhub/PartnerTabs.tsx`, `app/(admin)/admin/wellhub/UnmatchedCheckinList.tsx`
- Modify: `app/(admin)/admin/wellhub/page.tsx`, `app/(admin)/admin/integracoes/page.tsx`, `app/(admin)/admin/integracoes/IntegracoesClient.tsx`
- Modify: `lib/nav/adminNav.ts`, `lib/nav/adminNav.test.ts`, `lib/org/permissions.test.ts` (só os nomes dos testes)
- Modify: `app/dev/responsivo/page.tsx` + spec da bancada (bloco `parceiros-abas`)

**Interfaces:**
- Consumes: `partnerMemberName` (Task 2), `resolvePendingCheckin`.
- Produces:
  - `getWellhubOverview(client, orgId, window, partner: CheckinPartner): Promise<WellhubOverview>` — filtra `memberships.partner = partner`.
  - `getPartnerIntegrationStatus(client, orgId, partner): Promise<{ connected: boolean; environment: 'sandbox' | 'production' | null; lastCheckinAt: string | null }>` — `lastCheckinAt` = maior `created_at` entre `checkins` (daquele parceiro, `validation = partner`) e `pending_checkins` do parceiro.
  - `getUnmatchedCheckins(client, orgId, partner): Promise<{ rows: UnmatchedCheckin[]; students: { id: string; full_name: string }[] }>` com `UnmatchedCheckin = { id: string; checkinDate: string; memberId: string; memberName: string | null; validated: boolean }`, ordenado por `created_at` desc, `resolved = false`; `students` = alunos ativos da academia (mesma consulta que Integrações usa hoje).

- [ ] **Step 1:** `adminNav.test.ts`: trocar `'Controle Wellhub'` por `'Parceiros'` → rodar → FAIL. Mudar o `label` em `adminNav.ts` → PASS. Renomear os títulos dos testes de permissão.
- [ ] **Step 2:** `getWellhubOverview` ganha o parâmetro `partner` (filtro `.eq('partner', partner)`); o único chamador é a página (`grep -rn getWellhubOverview` confirma).
- [ ] **Step 3:** `partnerPageQueries.ts` com as duas funções acima.
- [ ] **Step 4:** `UnmatchedCheckinList` (client): é o `PendingRow` de Integrações movido (select de aluno + "Vincular"), recebendo `UnmatchedCheckin`; nome nulo mostra "Nome não informado pelo parceiro". Título da seção: **"Check-ins sem aluno"**; vazio: `EmptyState` "Nenhum check-in sem aluno." / "Quando o código do check-in não casa com nenhum aluno, ele aparece aqui para você vincular."
- [ ] **Step 5:** `PartnerTabs`: dois `<Link>` (`/admin/wellhub` e `/admin/wellhub?parceiro=totalpass`), `aria-current="page"` na ativa, `min-h-11`, preservando `mes`/`filtro`. Página: `<h1>Parceiros</h1>`, subtítulo "Check-ins e pendências dos alunos de Wellhub e TotalPass", abas, cartão de situação ("Conectada · produção" / "Não conectada" + link "Conectar em Integrações" para `/admin/integracoes`; "Último check-in: dd/MM às HH:mm" ou "Nenhum check-in recebido ainda"), KPIs e fila do parceiro da aba, "Check-ins sem aluno", e o bloco de print só na aba Wellhub. O `<select name="parceiro">` do filtro some (a aba o substitui). Hrefs do mês/filtro preservam `parceiro`.
- [ ] **Step 6:** Integrações: remover o card "Check-ins pendentes", `PendingRow` e as consultas de `pending_checkins`/alunos da página; no lugar, uma linha: "Os check-ins sem aluno estão em Parceiros." com link. `TotalpassCard`: ambiente padrão `'production'` (a homologação foi feita em produção e a doc só publica o servidor de produção).
- [ ] **Step 7:** Bancada: bloco `parceiros-abas` com `PartnerTabs` + `UnmatchedCheckinList` (nome de 40 letras, código de 27 caracteres) e asserções de 44px e sem estouro a 320/375/414. `npm run test:responsive` → PASS.
- [ ] **Step 8:** `npm run test:run` (suíte toda) → PASS; `npm run lint` → limpo; `npm run build` → OK.
- [ ] **Step 9:** Atualizar o CLAUDE.md: "Controle Wellhub" → "Parceiros" na menção do menu e uma linha sobre abas/fila sem aluno e o mensalista com código.
- [ ] **Step 10: Commit** `feat(parceiros): página Parceiros com abas Wellhub e TotalPass`.
