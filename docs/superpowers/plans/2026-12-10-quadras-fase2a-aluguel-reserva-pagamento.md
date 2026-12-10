# Quadras — Fase 2A: Aluguel avulso, reserva e pagamento — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Qualquer pessoa com conta do app reserva e paga um horário de quadra pelo celular, e a dona configura preço, duração, desconto e cupom, dá baixa, cancela e cria aluguel de balcão pela agenda, sem que o mesmo horário seja vendido duas vezes.

**Architecture:** O aluguel é uma tabela nova (`rentals`) que grava a própria ocupação em `space_occupancies` **por trigger**, sem o `put_occupancy` (que transforma conflito em `forced`): a ocupação do aluguel nunca é forçada, e sobreposição é recusada. A reserva passa por um RPC (`book_rental_atomic`) que trava o espaço com o mesmo advisory lock da fase 1, derruba holds vencidos daquele espaço, confere sobreposição contra **todas** as ocupações (inclusive as forçadas), consome o cupom e debita a carteira, tudo numa transação. O hold tem prazo em `space_occupancies.expires_at`, que toda leitura filtra. Pagamento e estorno reaproveitam o desenho do day use (`resolveDayUsePaymentMethod`, `payments`, webhook do Mercado Pago, `dayuse_refunds` generalizada). O acesso ao adicional é uma checagem única, `hasCourtsAddon(orgId)`, ligada por academia no painel da plataforma.

**Tech Stack:** Next.js 14 App Router · TypeScript · Supabase/Postgres (prod 17; harness local 16) · Tailwind · Vitest · harness `tests/sql`

**Spec:** `docs/superpowers/specs/2026-12-08-quadras-aluguel-design.md` (§6 Fase 2, §7, §8). Base da fase 1: `docs/superpowers/plans/2026-12-08-quadras-fase1-espacos-agenda.md` e a seção "Espaços e agenda única" do `CLAUDE.md`.

**Decisões deste plano em relação ao spec** (o spec deixa nomes, divisão em PRs e encaixe com carteira/estorno ao builder, §9):
- **A fase 2 virou dois PRs.** Este (2A) entrega preço, desconto, cupom, pagamento, a página pública `/reservar/[slug]`, o painel do aluguel e o aluguel de balcão. **2B** (PR separado, depois): editor do mapa, maquete 3D e foto 360°. A reserva do 2A mostra a **foto comum** do espaço (`spaces.photo_url`).
- **Gate por cortesia até a fase 7.** O adicional nasce desligado em toda academia; o admin da plataforma liga "Adicional de quadras" em `/super-admin/[id]` (gravado em `platform_subscriptions`, com auditoria). A fase 7 troca o interruptor por cobrança, usando a MESMA checagem `hasCourtsAddon`.
- **Aluguel de balcão entra no 2A**: tocar num horário vazio da agenda abre "Novo aluguel" (espaço, horário, nome + WhatsApp do cliente, desconto avulso com motivo, pagar na arena ou já pago). O desconto avulso da dona (spec §6) existe **só** aqui.
- **Configuração de aluguel por espaço** (liga, durações, passo, pagamento antecipado ou na arena) são colunas de `spaces`; o que é da academia inteira (% de aluno, horizonte) fica em `system_settings`. O spec listava tudo em `system_settings`, mas "por espaço" pede coluna.
- **Pagamento que chega depois do prazo do hold** vira estorno, como no day use, e não reconfirmação: o horário pode já ter sido vendido.
- **Comprovante de PIX enviado segura o horário** até a dona conferir (o `hold_until` é zerado no envio). Sem isso a reserva de quem pagou cairia às 24h enquanto a arena não abriu o painel.
- **Aluguel não muda de horário nem de espaço no 2A** (um trigger recusa): mover = cancelar e criar, como no day use.
- **Uso de cupom volta quando a reserva cai sem ter sido paga** (hold vencido, ou cancelada ainda em `holding`); cancelar reserva confirmada não devolve o uso.
- **Aluguel de balcão sem conta não gera `payments`** (`payments.student_id` é NOT NULL): a baixa fica em `rentals.payment_status`/`paid_method`. **A fase 6 (caixa) tem de ler as duas fontes.**
- **"Indicadores do dia" da agenda** (pendência da fase 1) continuam fora.

## Global Constraints

- Tudo da fase 1 continua valendo: BRT (`America/Sao_Paulo`), `tstzrange '[)'`, RLS com `(select auth.uid())` e `auth_admin_org_ids()`, helpers memoizados, `fetchAllPages`/`chunk`, `loading.tsx` em toda pasta nova com `page.tsx`, piso 320px, `grid-cols-1` de base, `useConfirm`, `<Button>`, migração idempotente.
- Dinheiro sempre em **centavos inteiros** (`*_cents int`). `payments.amount` é numeric em reais: converter na borda (`cents / 100`), como o day use.
- **Desconto não acumula: vale o maior** (aluno, cupom ou avulso da dona). Empate: aluno > avulso > cupom, para não gastar uso de cupom à toa.
- **Crédito de aula não paga quadra.** Só o saldo em dinheiro da carteira, com abatimento parcial (a reserva expira e devolve o saldo).
- **Preço é preço**: sem forma online de receber, a reserva antecipada cai para `on_site` e a tela da dona avisa (`needsSetup`). Valor zero = `free`.
- Hold: **30 min** Mercado Pago, **24 h** PIX manual (`holdUntilIso` de `lib/dayuse/paymentMethod.ts`).
- Janela de cancelamento com devolução: `getRefundWindowHours(client, orgId)` (a mesma do day use, que por padrão é a da aula). A arena cancelando devolve sempre.
- Quem reserva online: conta do app **sem** criar membership, com WhatsApp (`parseWhatsApp`). Desconto de aluno só para quem tem plano ativo **naquela** academia (`getActivePlan`).
- Painel do aluguel (preços, cupons, lista, baixa, cancelamento, balcão) é **só dono/co-dono** (`isOwner`). O professor vê os blocos de aluguel na agenda, sem tocar.
- Sem o adicional: `/reservar/[slug]` responde 404, as telas do aluguel mostram o aviso de bloqueio e as actions recusam com `COURTS_ADDON_REQUIRED_MESSAGE`. Aluguel já feito continua valendo, aparece na agenda e pode ser baixado ou cancelado.
- `rentals` não tem FK para `profiles` além de `booker_id`: uma segunda FK deixaria ambíguo o embed `profiles(...)` (o mesmo motivo de `partner_checkin_by` no day use).
- Código de app nunca escreve em `space_occupancies`; o aluguel chega lá pelo trigger de `rentals`.
- Migrações novas: `supabase/migrations/202612101*.sql`, aplicadas pelo dono, uma por vez, ANTES do deploy.

## Review Focus

1. **Dois cliques no mesmo horário, no mesmo segundo**, inclusive por cima de uma ocupação `forced`: um reserva, o outro recebe "Esse horário acabou de ser reservado" (teste SQL na Task 3: `SLOT_TAKEN` na segunda chamada e sobre linha forçada).
2. **Hold vencido e ainda não varrido** segurando o horário: a próxima reserva naquele espaço o derruba na mesma transação e entra; a disponibilidade já não o mostra como ocupado (teste SQL na Task 3, teste da query na Task 5).
3. **Pagamento do Mercado Pago chegando depois do prazo**: o pagamento fica pago, a reserva fica `expired` e o estorno abre como `arena_cancelou` (teste SQL na Task 4, teste do webhook na Task 7).
4. **Reservar hoje perto da meia-noite** com o servidor em UTC: 22:30 BRT já é o dia seguinte em UTC, e a lista de horários de hoje não pode oferecer o que já passou nem esconder o dia de amanhã (teste puro na Task 5 com `now` fixo em `2026-12-11T01:30:00Z`).
5. **Último uso do cupom disputado por duas pessoas**: com `max_uses = 1`, uma recebe "Este cupom já foi usado o máximo de vezes" e nenhuma reserva fica sem o desconto prometido na tela (teste SQL na Task 3: `COUPON_EXHAUSTED`).

---

## File Structure

| Arquivo | Responsabilidade |
|---|---|
| `supabase/migrations/20261210120000_courts_addon.sql` | estado do adicional em `platform_subscriptions`, ações novas da auditoria |
| `supabase/migrations/20261210120100_payment_type_court_rental.sql` | `court_rental` no enum `payment_transaction_type` (arquivo próprio: valor novo de enum não pode ser usado na mesma transação) |
| `supabase/migrations/20261210120200_rental_pricing.sql` | colunas de aluguel em `spaces`, `space_prices` + `replace_space_prices`, `rental_coupons` |
| `supabase/migrations/20261210120300_rentals.sql` | `space_occupancies.expires_at`, `rentals` + trigger de ocupação, `book_rental_atomic`, `expire_rental_holds`, `payments.rental_id`, `record_rental_checkout_payment`, `dayuse_refunds.rental_id` |
| `tests/sql/run.sh`, `tests/sql/stub_schema.sql`, `tests/sql/rentals.test.sql` | harness aplica também `202612101*`; stub ganha as tabelas que as migrações tocam |
| `lib/billing/courtsAddon.ts` (+test) | regra pura do adicional |
| `lib/billing/courtsAddonAccess.ts` | `hasCourtsAddon`, `courtsAddonError` (servidor, no padrão de `lib/billing/access.ts`) |
| `features/super-admin/CourtsAddonToggle.tsx` + `actions.ts` | interruptor da cortesia |
| `lib/aluguel/pricing.ts` (+test) | faixas de preço, preço base, desconto, cupom |
| `lib/aluguel/availability.ts` (+test) | janela do dia e horários livres |
| `lib/aluguel/messages.ts` (+test) | textos de status, WhatsApp e avisos |
| `features/aluguel/settingsQuery.ts` | configuração da academia e dos espaços |
| `features/aluguel/availabilityQuery.ts` | `getDayAvailability` |
| `features/aluguel/bookActions.ts` | `getAvailabilityAction`, `quoteRental`, `bookRental`, `resumeRentalCheckout` |
| `features/aluguel/bookerActions.ts` | `uploadRentalReceipt`, `cancelRentalAsBooker`, `setRentalRefundPixKey` |
| `features/aluguel/adminActions.ts` | configuração, cupons, baixa, comprovante, cancelamento, balcão |
| `features/aluguel/refunds.ts`, `features/aluguel/expire.ts` | estorno e expiração (não são `'use server'`) |
| `features/aluguel/queries.ts` | listas e ficha do aluguel |
| `features/aluguel/*.tsx` | UI (fluxo de reserva, ficha, painel, diálogo de balcão) |
| `features/espacos/conflictQueries.ts`, `agendaQuery.ts`, `AgendaGrid.tsx`, `lib/espacos/agendaLayout.ts` | aluguel na agenda e horário vazio clicável |
| `features/dayuse/refundQueries.ts`, `refundActions.ts`, `lib/wallet/wallet.ts` | estorno generalizado para aluguel |
| `app/api/webhooks/mercadopago/checkoutHandlers.ts`, `app/api/cron/complete-past-sessions/route.ts` | ramo `court_rental` e varredura de holds |
| `app/(public)/reservar/[slug]/…`, `app/(admin)/admin/aluguel/…` | rotas |

---

### Task 1: Gate do adicional de quadras

**Files:**
- Create: `supabase/migrations/20261210120000_courts_addon.sql`
- Create: `lib/billing/courtsAddon.ts`, `lib/billing/courtsAddon.test.ts`
- Create: `lib/billing/courtsAddonAccess.ts`
- Create: `features/super-admin/CourtsAddonToggle.tsx`
- Modify: `features/super-admin/actions.ts`, `app/(super-admin)/super-admin/[id]/page.tsx`
- Modify: `tests/sql/run.sh`, `tests/sql/stub_schema.sql`
- Create: `tests/sql/rentals.test.sql`

**Interfaces:**
- Produces (SQL): `platform_subscriptions.courts_addon_status text not null default 'none' check (courts_addon_status in ('none','comped','trial','active','cancelled'))`, `platform_subscriptions.courts_addon_trial_ends_at timestamptz`; `platform_admin_audit_log_action_check` recriada com as 7 ações de `20261207120000_platform_audit_message_delete.sql` + `'grant_courts_addon'`, `'revoke_courts_addon'`.
- Produces (TS):
  - `type CourtsAddonStatus = 'none' | 'comped' | 'trial' | 'active' | 'cancelled'`
  - `courtsAddonActive(state: { status: CourtsAddonStatus; trialEndsAt: string | null }, now: Date): boolean`
  - `COURTS_ADDON_REQUIRED_MESSAGE = 'O aluguel de quadras é um adicional. Fale com a ArenaOrbi para liberar.'` (em `lib/billing/courtsAddon.ts`, montado com `BRAND.name`)
  - `hasCourtsAddon(orgId: string): Promise<boolean>` (`cache` do React, service role; sem linha → `false`)
  - `courtsAddonError(orgId: string): Promise<string | null>` (null quando liberado, senão a mensagem)
  - `setCourtsAddonComped(orgId: string, on: boolean, note?: string): Promise<{ error?: string }>` em `features/super-admin/actions.ts`
  - `PlatformAuditAction` ganha `'grant_courts_addon' | 'revoke_courts_addon'`

- [ ] **Step 1: Teste puro que falha** — `lib/billing/courtsAddon.test.ts`:

```ts
const now = new Date('2026-12-10T12:00:00Z')
expect(courtsAddonActive({ status: 'none', trialEndsAt: null }, now)).toBe(false)
expect(courtsAddonActive({ status: 'comped', trialEndsAt: null }, now)).toBe(true)
expect(courtsAddonActive({ status: 'active', trialEndsAt: null }, now)).toBe(true)
expect(courtsAddonActive({ status: 'trial', trialEndsAt: '2026-12-11T00:00:00Z' }, now)).toBe(true)
expect(courtsAddonActive({ status: 'trial', trialEndsAt: '2026-12-10T12:00:00Z' }, now)).toBe(false) // venceu no instante
expect(courtsAddonActive({ status: 'trial', trialEndsAt: null }, now)).toBe(false)
expect(courtsAddonActive({ status: 'cancelled', trialEndsAt: null }, now)).toBe(false)
```

- [ ] **Step 2: Rodar e ver falhar** — `npm run test:run -- lib/billing/courtsAddon.test.ts` → FAIL (módulo não existe).

- [ ] **Step 3: Implementar** `lib/billing/courtsAddon.ts` e `lib/billing/courtsAddonAccess.ts` (lê `courts_addon_status, courts_addon_trial_ends_at` de `platform_subscriptions` por `organization_id`, no padrão de `lib/billing/access.ts`).

- [ ] **Step 4: Rodar e ver passar** — mesmo comando → PASS.

- [ ] **Step 5: Harness SQL.** Em `tests/sql/run.sh`, o laço de migrações passa a aplicar `202612081*.sql` **e depois** `202612101*.sql` (comentário do topo atualizado). Em `stub_schema.sql`: `platform_subscriptions(organization_id uuid primary key, status text)` e `platform_admin_audit_log(id uuid default gen_random_uuid(), action text, constraint platform_admin_audit_log_action_check check (action in ('suspend_org')))`. Em `tests/sql/rentals.test.sql`, primeiro bloco:

```sql
insert into organizations(id) values ('a0000000-0000-0000-0000-0000000000a1');
insert into platform_subscriptions(organization_id, status) values ('a0000000-0000-0000-0000-0000000000a1', 'active');
assert (select courts_addon_status from platform_subscriptions) = 'none';
insert into platform_admin_audit_log(action) values ('grant_courts_addon'), ('revoke_courts_addon'), ('delete_org');
begin update platform_subscriptions set courts_addon_status = 'gratis'; assert false;
exception when check_violation then null; end;
```

Run: `npm run test:sql` → FAIL em `rentals.test.sql` (coluna não existe).

- [ ] **Step 6: Escrever `20261210120000_courts_addon.sql`** (`add column if not exists`; `drop constraint if exists` + `add constraint`; cabeçalho dizendo que a fase 7 troca a cortesia por cobrança e mantém a coluna). Run: `npm run test:sql` → `rentals.test.sql ... ok` e os dois testes da fase 1 ok.

- [ ] **Step 7: Action e interruptor.** `setCourtsAddonComped`: `requirePlatformAdmin()`; liga → `courts_addon_status = 'comped'`, desliga → `'cancelled'` (nunca de volta a `'none'`: a fase 7 lê `none` como "nunca teve" e oferece o teste grátis); grava auditoria (`grant_courts_addon`/`revoke_courts_addon`, `details: { from, to }`, `note`); `revalidatePath('/super-admin/' + orgId)`. `CourtsAddonToggle` (client) com o estado atual, `useConfirm` com campo de nota e `<Button>`; entra na página `/super-admin/[id]` logo abaixo de `OrgLifecycleActions`, que lê `courts_addon_status` na mesma consulta da assinatura.

- [ ] **Step 8: Commit** — `feat(quadras): adicional de quadras liberado por academia no painel da plataforma`.

---

### Task 2: Regras de preço, desconto e cupom + banco da tabela de preços

**Files:**
- Create: `lib/aluguel/pricing.ts`, `lib/aluguel/pricing.test.ts`
- Create: `supabase/migrations/20261210120200_rental_pricing.sql`
- Modify: `tests/sql/rentals.test.sql`, `tests/sql/stub_schema.sql` (só se faltar coluna)
- Modify: `types/index.ts` (campos novos de `Space`, `PriceBand`, `RentalCoupon`)

**Interfaces:**
- Produces (TS, `lib/aluguel/pricing.ts`):
  - `interface PriceBand { dayOfWeek: number; start: string; end: string; pricePerHourCents: number }` (HH:MM, `end` pode ser `'24:00'`)
  - `validatePriceBands(bands: PriceBand[]): { ok: true } | { ok: false; error: string }`
  - `rentalBaseCents(bands: PriceBand[], date: string, start: string, durationMin: number): number | null`
  - `type DiscountSource = 'student' | 'coupon' | 'admin'`
  - `interface DiscountOffer { kind: 'percent' | 'fixed'; value: number }` (percent 1–100; fixed em centavos)
  - `bestDiscount(i: { baseCents: number; studentPct: number; coupon: DiscountOffer | null; admin: DiscountOffer | null }): { cents: number; source: DiscountSource | null }`
  - `normalizeCouponCode(raw: string): string | null` (trim, maiúsculas, sem espaço; válido = `^[A-Z0-9_-]{3,20}$`, senão null)
  - `couponProblem(c: { is_active: boolean; valid_from: string | null; valid_until: string | null; max_uses: number | null; uses: number }, today: string): string | null`
- Produces (SQL):
  - `spaces` + `rental_enabled boolean not null default false`, `rental_durations int[] not null default '{60,90,120}'` (check: todos múltiplos de 30, entre 30 e 480, não vazio), `rental_step_minutes int not null default 30 check (rental_step_minutes in (30,60))`, `rental_payment_timing text not null default 'on_booking' check (rental_payment_timing in ('on_booking','on_site'))`
  - `space_prices(id uuid pk, organization_id uuid not null → organizations on delete cascade, space_id uuid not null → spaces on delete cascade, day_of_week int not null check 0..6, start_time time not null, end_time time not null, price_per_hour_cents int not null check (> 0), check (end_time > start_time))` — fim do dia é gravado como `'24:00'` (o `time` do Postgres aceita `24:00:00`, e `parsePeriod` da fase 1 já devolve `'24:00'` para ocupação que termina à meia-noite); índice `(space_id, day_of_week, start_time)`
  - `replace_space_prices(p_org uuid, p_space uuid, p_rows jsonb) returns void` (security definer; `EXECUTE` revogado de public/anon/authenticated): confere que o espaço é da academia, apaga as faixas do espaço e insere as novas na mesma transação; sobreposição no mesmo dia → `raise exception 'PRICE_OVERLAP'` e nada muda
  - `rental_coupons(id uuid pk, organization_id uuid not null → organizations on delete cascade, code text not null, kind text not null check in ('percent','fixed'), value int not null check (value > 0), check (kind <> 'percent' or value <= 100), valid_from date, valid_until date, max_uses int check (max_uses is null or max_uses > 0), uses int not null default 0 check (uses >= 0), is_active boolean not null default true, created_at timestamptz default now(), unique (organization_id, code))`
  - RLS ligada nas duas tabelas, com select só para `organization_id in (select auth_admin_org_ids())` e nenhuma policy de escrita. A página pública lê preço por service role, no servidor: cupom nunca é legível por quem reserva (senão a lista de códigos vazaria).

- [ ] **Step 1: Testes puros que falham** — `lib/aluguel/pricing.test.ts` (2026-12-14 é segunda, `dayOfWeek = 1`):

```ts
const seg = (start: string, end: string, cents: number) => ({ dayOfWeek: 1, start, end, pricePerHourCents: cents })
// preço base
expect(rentalBaseCents([seg('18:00', '22:00', 12000)], '2026-12-14', '18:00', 90)).toBe(18000)
expect(rentalBaseCents([seg('17:00', '18:00', 8000), seg('18:00', '22:00', 12000)], '2026-12-14', '17:30', 60)).toBe(10000) // atravessa faixa
expect(rentalBaseCents([seg('18:00', '19:00', 8001)], '2026-12-14', '18:00', 60)).toBe(8001) // arredonda no total, não por fatia
expect(rentalBaseCents([seg('18:00', '19:00', 8000)], '2026-12-14', '18:30', 60)).toBeNull() // 19:00–19:30 sem preço
expect(rentalBaseCents([seg('18:00', '22:00', 8000)], '2026-12-14', '18:00', 45)).toBeNull()
expect(rentalBaseCents([seg('18:00', '22:00', 8000)], '2026-12-15', '18:00', 60)).toBeNull() // terça sem faixa
expect(rentalBaseCents([seg('22:00', '24:00', 9000)], '2026-12-14', '23:00', 60)).toBe(9000)
// faixas
expect(validatePriceBands([seg('18:00', '20:00', 1), seg('19:30', '21:00', 1)])).toEqual({ ok: false, error: 'Faixas de preço se sobrepõem na segunda.' })
expect(validatePriceBands([seg('18:00', '20:00', 1), seg('20:00', '21:00', 1)]).ok).toBe(true)
expect(validatePriceBands([seg('18:15', '20:00', 1)]).ok).toBe(false) // só :00 e :30
expect(validatePriceBands([seg('18:00', '20:00', 0)]).ok).toBe(false)
// desconto: vale o maior; empate não gasta cupom
expect(bestDiscount({ baseCents: 10000, studentPct: 10, coupon: { kind: 'percent', value: 15 }, admin: null })).toEqual({ cents: 1500, source: 'coupon' })
expect(bestDiscount({ baseCents: 10000, studentPct: 10, coupon: { kind: 'fixed', value: 1000 }, admin: null })).toEqual({ cents: 1000, source: 'student' })
expect(bestDiscount({ baseCents: 10000, studentPct: 0, coupon: { kind: 'fixed', value: 20000 }, admin: null })).toEqual({ cents: 10000, source: 'coupon' })
expect(bestDiscount({ baseCents: 10000, studentPct: 0, coupon: null, admin: null })).toEqual({ cents: 0, source: null })
expect(bestDiscount({ baseCents: 10000, studentPct: 0, coupon: { kind: 'percent', value: 20 }, admin: { kind: 'fixed', value: 2000 } })).toEqual({ cents: 2000, source: 'admin' })
// cupom
expect(normalizeCouponCode('  verao 10 ')).toBe('VERAO10')
expect(normalizeCouponCode('ab')).toBeNull()
const c = { is_active: true, valid_from: '2026-12-01', valid_until: '2026-12-31', max_uses: 10, uses: 3 }
expect(couponProblem(c, '2026-12-10')).toBeNull()
expect(couponProblem({ ...c, is_active: false }, '2026-12-10')).toBe('Cupom inválido.')
expect(couponProblem(c, '2026-11-30')).toBe('Este cupom ainda não está valendo.')
expect(couponProblem(c, '2027-01-01')).toBe('Este cupom venceu.')
expect(couponProblem({ ...c, uses: 10 }, '2026-12-10')).toBe('Este cupom já foi usado o máximo de vezes.')
```

- [ ] **Step 2: Rodar e ver falhar** — `npm run test:run -- lib/aluguel/pricing.test.ts` → FAIL.

- [ ] **Step 3: Implementar `lib/aluguel/pricing.ts`.** Preço base: fatias de 30 min a partir de `start`; cada fatia usa a faixa do dia da semana que cobre o **início** da fatia; total = `Math.round(Σ pricePerHourCents / 2)`; qualquer fatia sem faixa → `null`. Nome do dia no erro de sobreposição: `['domingo','segunda','terça','quarta','quinta','sexta','sábado']`.

- [ ] **Step 4: Rodar e ver passar** → PASS.

- [ ] **Step 5: Teste SQL que falha** — acrescentar a `tests/sql/rentals.test.sql`:

```sql
-- espaço da fase 1 nasce sem aluguel, com as durações padrão
assert (select rental_enabled from spaces where organization_id = org and number = 1) = false;
assert (select rental_durations from spaces where organization_id = org and number = 1) = '{60,90,120}';
-- troca atômica: sobreposição recusa e mantém as faixas antigas
perform replace_space_prices(org, s1, '[{"day_of_week":1,"start_time":"18:00","end_time":"22:00","price_per_hour_cents":12000}]');
begin
  perform replace_space_prices(org, s1, '[{"day_of_week":1,"start_time":"18:00","end_time":"20:00","price_per_hour_cents":1},{"day_of_week":1,"start_time":"19:00","end_time":"21:00","price_per_hour_cents":1}]');
  assert false;
exception when raise_exception then assert sqlerrm like '%PRICE_OVERLAP%'; end;
assert (select count(*) from space_prices where space_id = s1) = 1;
-- espaço de outra academia é recusado
begin perform replace_space_prices(outra_org, s1, '[]'); assert false;
exception when raise_exception then null; end;
-- cupom: código único por academia
insert into rental_coupons(organization_id, code, kind, value) values (org, 'VERAO10', 'percent', 10);
begin insert into rental_coupons(organization_id, code, kind, value) values (org, 'VERAO10', 'fixed', 500); assert false;
exception when unique_violation then null; end;
```

Run: `npm run test:sql` → FAIL.

- [ ] **Step 6: Escrever `20261210120200_rental_pricing.sql`** com o que está em Interfaces. A sobreposição no RPC compara intervalos do mesmo `day_of_week` (`a.start < b.end and b.start < a.end`). Run: `npm run test:sql` → ok.

- [ ] **Step 7: Tipos** — em `types/index.ts`, `Space` ganha `rental_enabled`, `rental_durations: number[]`, `rental_step_minutes: 30 | 60`, `rental_payment_timing: 'on_booking' | 'on_site'`; `RentalCoupon` com as colunas da tabela. `npx tsc --noEmit` sem erro novo (os 3 de `lib/branding/*.test.ts` já existiam).

- [ ] **Step 8: Commit** — `feat(aluguel): preço por faixa, desconto e cupom`.

---

### Task 3: Banco da reserva — `rentals`, ocupação, RPC de reserva e expiração

**Files:**
- Create: `supabase/migrations/20261210120300_rentals.sql` (esta task escreve a primeira metade; a Task 4 completa o arquivo)
- Modify: `tests/sql/stub_schema.sql`, `tests/sql/rentals.test.sql`
- Modify: `types/index.ts` (`Rental`, `RentalStatus`, `RentalPaymentMethod`, `RentalPaymentStatus`)

**Interfaces:**
- Consumes: `occupancy_period`, lock `pg_advisory_xact_lock(hashtextextended(space_id::text, 0))` e a constraint `space_occupancies_no_overlap` da fase 1; `rental_coupons` da Task 2.
- Produces (SQL):
  - `space_occupancies.expires_at timestamptz` (nulo = não expira)
  - `rentals(id uuid pk, organization_id uuid not null → organizations on delete cascade, space_id uuid not null → spaces, date date not null, start_time time not null, end_time time not null check (end_time > start_time), status text not null check in ('holding','confirmed','cancelled','expired'), origin text not null check in ('online','counter'), booker_id uuid → profiles on delete set null, customer_name text not null, customer_phone text, base_cents int not null check (>= 0), discount_cents int not null default 0, discount_source text check in ('student','coupon','admin'), discount_reason text, coupon_id uuid → rental_coupons on delete set null, total_cents int not null, wallet_cents int not null default 0, payment_method text not null check in ('free','wallet','mercadopago','pix_manual','on_site'), payment_status text not null check in ('pending','paid','not_required'), paid_at timestamptz, paid_method text check in ('dinheiro','pix','maquininha','online','carteira'), paid_by uuid, hold_until timestamptz, receipt_url text, receipt_uploaded_at timestamptz, refund_pix_key text, refund_pix_owner text, cancelled_at timestamptz, cancelled_by uuid, cancel_cause text check in ('arena_cancelou','aluno_cancelou'), cancel_reason text, created_by uuid, created_at timestamptz not null default now(), check (discount_cents between 0 and base_cents), check (total_cents = base_cents - discount_cents), check (wallet_cents between 0 and total_cents))` — `paid_by`, `cancelled_by`, `created_by` **sem** FK (ver Global Constraints)
  - índices: `(organization_id, date)`, `(booker_id, date desc)`, `(hold_until) where status = 'holding'`
  - RLS: select para `booker_id = (select auth.uid())` ou `organization_id in (select auth_admin_org_ids())`; nenhuma policy de escrita
  - trigger `rentals_sync_occupancy` (after insert/update, `security definer`): insert com status `holding`/`confirmed` → insere em `space_occupancies` (`source_type 'rental'`, `forced false`, `expires_at = case status when 'holding' then hold_until end`), **sem** capturar `exclusion_violation`; update para `cancelled`/`expired` → apaga a ocupação; update de status ou `hold_until` → reescreve `expires_at`; mudança de `space_id`, `date`, `start_time` ou `end_time` → `raise exception 'RENTAL_SLOT_IMMUTABLE'`
  - `expire_rental_holds(p_org uuid default null, p_space uuid default null) returns int` (security definer; `EXECUTE` revogado): para cada `holding` com `hold_until is not null and hold_until <= now()` no escopo, com `for update skip locked`: status `expired`; cupom `uses = greatest(uses - 1, 0)`; `wallet_cents > 0` e `booker_id` → `wallet_apply(org, booker, wallet_cents, 'rental_booking', 'rentals:reversal', id, null)`; `payments` pendentes do aluguel → `failed` (só depois da Task 4 existir a coluna: nesta task o bloco de `payments` não entra); devolve quantos expirou
  - `book_rental_atomic(p_org uuid, p_space uuid, p_date date, p_start time, p_end time, p_origin text, p_status text, p_booker uuid, p_customer_name text, p_customer_phone text, p_base_cents int, p_discount_cents int, p_discount_source text, p_discount_reason text, p_coupon uuid, p_wallet_cents int, p_payment_method text, p_payment_status text, p_paid_method text, p_hold_until timestamptz, p_created_by uuid) returns uuid` (security definer; `EXECUTE` revogado). `p_status` é `'holding'` (exige `p_hold_until`, senão `INVALID_HOLD`) ou `'confirmed'`; `p_paid_method` só com `p_payment_status 'paid'` (grava também `paid_at = now()` e `paid_by = p_created_by`). Ordem: espaço é da academia e ativo, senão `SPACE_NOT_RENTABLE` → advisory lock do espaço → `expire_rental_holds(p_space := p_space)` → período nulo → `INVALID_PERIOD` → existe ocupação no espaço com `period && v_period` e `(expires_at is null or expires_at > now())`, **forçada ou não** → `SLOT_TAKEN` → `p_coupon` não nulo: `update rental_coupons set uses = uses + 1 where id = p_coupon and organization_id = p_org and is_active and (max_uses is null or uses < max_uses)`, nenhuma linha → `COUPON_EXHAUSTED` → insere o aluguel (o trigger insere a ocupação; `exclusion_violation` → `SLOT_TAKEN`) → `p_wallet_cents > 0` → `wallet_apply(p_org, p_booker, -p_wallet_cents, 'rental_booking', 'rentals', v_id, p_created_by)` (o `INSUFFICIENT_BALANCE` dela desfaz tudo)
- Produces (TS): `type RentalStatus = 'holding' | 'confirmed' | 'cancelled' | 'expired'`, `type RentalPaymentMethod = 'free' | 'wallet' | 'mercadopago' | 'pix_manual' | 'on_site'`, `type RentalPaymentStatus = 'pending' | 'paid' | 'not_required'`, `interface Rental` com as colunas.

- [ ] **Step 1: Stub.** `stub_schema.sql` ganha `wallets(organization_id, student_id, balance_cents int default 0, primary key(organization_id, student_id))`, `wallet_transactions(id, organization_id, student_id, amount_cents, reason, source_table, source_id, created_by)` com o índice único `(organization_id, student_id, reason, source_table, source_id) where source_id is not null`, e um `wallet_apply` reduzido do real (`20260910120000_wallets.sql`): mesma assinatura, `insert ... on conflict do nothing`, saldo negativo → `raise exception 'INSUFFICIENT_BALANCE'`, devolve o saldo.

- [ ] **Step 2: Testes SQL que falham** — em `rentals.test.sql` (helper `book(...)` local chamando `book_rental_atomic` com `p_origin 'online'`, `p_payment_method 'mercadopago'`, `p_payment_status 'pending'`, e `p_status` = `'holding'` quando recebe `hold`, senão `'confirmed'`):

```sql
-- reserva entra e ocupa, com prazo
v1 := book(s1, '2026-12-14', '18:00', '19:00', hold := now() + interval '30 min');
assert (select expires_at is not null from space_occupancies where source_id = v1 and source_type = 'rental');
-- termina à meia-noite: ocupa até 00:00 do dia seguinte
perform book(s1, '2026-12-14', '23:00', '24:00', hold := null);
assert exists (select 1 from space_occupancies where period = occupancy_period('2026-12-14', '23:00', '24:00'));
-- holding sem prazo é recusado
begin perform book_rental_atomic(org, s1, '2026-12-20', '10:00', '11:00', 'online', 'holding', ...hold_until := null...); assert false;
exception when raise_exception then assert sqlerrm like '%INVALID_HOLD%'; end;
-- clique simultâneo: o segundo perde
begin perform book(s1, '2026-12-14', '18:30', '19:30', hold := now() + interval '30 min'); assert false;
exception when raise_exception then assert sqlerrm like '%SLOT_TAKEN%'; end;
-- encostar não é sobrepor
perform book(s1, '2026-12-14', '19:00', '20:00', hold := null);
-- ocupação FORÇADA também barra o aluguel
perform put_occupancy(org, s2, occupancy_period('2026-12-14','18:00','19:00'), 'block', gen_random_uuid(), true);
begin perform book(s2, '2026-12-14', '18:00', '19:00', hold := null); assert false;
exception when raise_exception then assert sqlerrm like '%SLOT_TAKEN%'; end;
-- hold vencido e não varrido: o próximo derruba e entra, e o vencido devolve cupom e carteira
update rentals set hold_until = now() - interval '1 min' where id = v1;
v3 := book(s1, '2026-12-14', '18:00', '19:00', hold := null);
assert (select status from rentals where id = v1) = 'expired';
assert not exists (select 1 from space_occupancies where source_id = v1);
-- cupom no limite
update rental_coupons set max_uses = 1, uses = 0 where code = 'VERAO10';
perform book(s3, '2026-12-14', '08:00', '09:00', coupon := cupom);
begin perform book(s3, '2026-12-14', '09:00', '10:00', coupon := cupom); assert false;
exception when raise_exception then assert sqlerrm like '%COUPON_EXHAUSTED%'; end;
-- carteira: debita na reserva, devolve no vencimento (uma vez só)
insert into wallets values (org, aluno, 3000);
v4 := book(s3, '2026-12-15', '08:00', '09:00', wallet := 2000, booker := aluno, hold := now() - interval '1 s');
assert (select balance_cents from wallets where student_id = aluno) = 1000;
assert expire_rental_holds(org) >= 1;
perform expire_rental_holds(org);
assert (select balance_cents from wallets where student_id = aluno) = 3000;
-- saldo insuficiente desfaz a reserva inteira
begin perform book(s3, '2026-12-16', '08:00', '09:00', wallet := 99999, booker := aluno); assert false;
exception when raise_exception then null; end;
assert not exists (select 1 from rentals where date = '2026-12-16');
-- cancelar libera; mover é recusado
update rentals set status = 'cancelled' where id = v3;
assert not exists (select 1 from space_occupancies where source_id = v3);
begin update rentals set start_time = '20:00', end_time = '21:00' where id = (select id from rentals where status = 'confirmed' limit 1); assert false;
exception when raise_exception then assert sqlerrm like '%RENTAL_SLOT_IMMUTABLE%'; end;
-- espaço de outra academia
begin perform book_rental_atomic(outra_org, s1, ...); assert false;
exception when raise_exception then assert sqlerrm like '%SPACE_NOT_RENTABLE%'; end;
```

Run: `npm run test:sql` → FAIL.

- [ ] **Step 3: Escrever a primeira metade de `20261210120300_rentals.sql`.** Cabeçalho com o porquê: ocupação do aluguel nunca é `forced` (o trigger não usa `put_occupancy`), o lock é o mesmo da fase 1, a checagem explícita existe porque a constraint `WHERE NOT forced` não vê as forçadas, e holds vencidos caem aqui e no cron. Run: `npm run test:sql` → ok.

- [ ] **Step 4: Tipos** em `types/index.ts`. `npx tsc --noEmit` sem erro novo.

- [ ] **Step 5: Commit** — `feat(aluguel): reserva atômica com hold, cupom e carteira`.

---

### Task 4: Banco do pagamento e do estorno do aluguel

**Files:**
- Create: `supabase/migrations/20261210120100_payment_type_court_rental.sql`
- Modify: `supabase/migrations/20261210120300_rentals.sql` (segunda metade)
- Modify: `tests/sql/stub_schema.sql`, `tests/sql/rentals.test.sql`

**Interfaces:**
- Produces (SQL):
  - `alter type payment_transaction_type add value if not exists 'court_rental';` (sozinho no arquivo, como `20260826000850_payment_transaction_type_tournament_entry.sql`)
  - `payments.rental_id uuid references rentals(id) on delete set null` + índice parcial `where rental_id is not null`
  - `expire_rental_holds` passa a marcar `payments` pendentes do aluguel como `failed` (`create or replace`)
  - `record_rental_checkout_payment(p_payment_id uuid, p_gateway_payment_id text) returns text` (security definer; `EXECUTE` revogado): advisory lock do espaço do aluguel → `update payments set status='paid', paid_at=now(), gateway_payment_id=… where id=… and status in ('pending','failed') and type='court_rental' returning rental_id` (nenhuma linha → `'noop'`; `failed` entra porque o vencimento do hold marca o pagamento como falho, e o dinheiro que o Mercado Pago confirmar depois disso tem de ser registrado para virar estorno, senão ficaria pago no gateway e invisível no app) → aluguel `holding` com `hold_until > now()` → `confirmed`, `payment_status 'paid'`, `paid_at now()`, `paid_method 'online'`, `hold_until null` → `'confirmed'`; aluguel `holding` vencido → `perform expire_rental_holds(p_space := espaço)` → `'late'`; qualquer outro status → `'late'`
  - `dayuse_refunds.booking_id` perde o `not null`; `dayuse_refunds.rental_id uuid unique references rentals(id) on delete cascade`; `check (num_nonnulls(booking_id, rental_id) = 1)`

- [ ] **Step 1: Stub.** Enum `payment_status ('pending','paid','failed','refunded')`, enum `payment_transaction_type ('per_class','day_use','tournament_entry')`, `payments(id uuid pk, organization_id uuid, student_id uuid not null, amount numeric, status payment_status default 'pending', type payment_transaction_type, gateway text, gateway_payment_id text, paid_at timestamptz, dayuse_booking_id uuid)`, `dayuse_bookings(id uuid pk)` e `dayuse_refunds` com as colunas de `20260910130000` que importam (`booking_id uuid not null unique references dayuse_bookings`, `student_id`, `amount_cents`, `cause`, `organization_id`). O `run.sh` aplica cada arquivo numa transação própria, então o `add value` do 120100 está commitado quando o 120300 roda.

- [ ] **Step 2: Testes SQL que falham:**

```sql
-- pago dentro do prazo confirma
r1 := book(s4, '2026-12-17', '18:00', '19:00', booker := aluno, hold := now() + interval '30 min');
insert into payments(id, organization_id, student_id, amount, type, gateway, rental_id) values (p1, org, aluno, 80, 'court_rental', 'mercadopago', r1);
assert record_rental_checkout_payment(p1, 'mp-1') = 'confirmed';
assert (select status || '/' || payment_status from rentals where id = r1) = 'confirmed/paid';
assert (select expires_at from space_occupancies where source_id = r1) is null;
assert record_rental_checkout_payment(p1, 'mp-1') = 'noop'; -- reentrega do MP
-- pago depois do prazo: dinheiro pago, reserva expirada
r2 := book(s4, '2026-12-17', '20:00', '21:00', booker := aluno, hold := now() - interval '1 s');
insert into payments(...) values (p2, ..., r2);
assert record_rental_checkout_payment(p2, 'mp-2') = 'late';
assert (select status from payments where id = p2) = 'paid';
assert (select status from rentals where id = r2) = 'expired';
-- hold que vence marca o pagamento pendente como falho
r3 := book(s4, '2026-12-18', '18:00', '19:00', booker := aluno, hold := now() - interval '1 s');
insert into payments(...) values (p3, ..., r3);
perform expire_rental_holds(org);
assert (select status from payments where id = p3) = 'failed';
-- e se o MP confirmar depois disso, o dinheiro é registrado e vira estorno
assert record_rental_checkout_payment(p3, 'mp-3') = 'late';
assert (select status from payments where id = p3) = 'paid';
-- estorno: de day use OU de aluguel, nunca os dois nem nenhum
insert into dayuse_refunds(organization_id, rental_id, student_id, amount_cents, cause) values (org, r2, aluno, 8000, 'arena_cancelou');
begin insert into dayuse_refunds(organization_id, student_id, amount_cents, cause) values (org, aluno, 100, 'arena_cancelou'); assert false;
exception when check_violation then null; end;
begin insert into dayuse_refunds(organization_id, rental_id, student_id, amount_cents, cause) values (org, r2, aluno, 1, 'arena_cancelou'); assert false;
exception when unique_violation then null; end;
```

Run: `npm run test:sql` → FAIL.

- [ ] **Step 3: Escrever o arquivo 120100 e a segunda metade do 120300.** Run: `npm run test:sql` → ok nos três testes.

- [ ] **Step 4: Commit** — `feat(aluguel): pagamento e estorno do aluguel no banco`.

---

### Task 5: Disponibilidade

**Files:**
- Create: `lib/aluguel/availability.ts`, `lib/aluguel/availability.test.ts`
- Create: `features/aluguel/settingsQuery.ts`, `features/aluguel/availabilityQuery.ts`, `features/aluguel/availabilityQuery.test.ts`
- Modify: `features/espacos/conflictQueries.ts` (+ seu teste)

**Interfaces:**
- Consumes: `PriceBand`, `rentalBaseCents` (Task 2); `dayHours` (`lib/espacos/openingHours.ts`); `brtToday`, `addDaysStr` (`lib/utils/gridSchedule.ts`); `toMinutes` (`lib/espacos/agendaDrag.ts`).
- Produces (puro, `lib/aluguel/availability.ts`):
  - `rentalWindow(opening: OpeningHours, dayOfWeek: number): [string, string] | 'any' | null` — `'any'` quando o espaço não cadastrou horário em dia nenhum (`{}`): aí só as faixas de preço decidem; com cadastro, o dia sem horário é `null` (fechado)
  - `freeStarts(i: { date: string; durationMin: number; stepMin: 30 | 60; opening: OpeningHours; bands: PriceBand[]; busy: Array<{ start: string; end: string }>; notBefore: string | null }): string[]` — candidatos de `00:00` em diante, de `stepMin` em `stepMin`, que cabem na janela, têm preço (`rentalBaseCents !== null`), não sobrepõem `busy` (`[)`), terminam até `24:00` e começam **depois** de `notBefore`
  - `notBeforeFor(date: string, now: Date): string | null | 'past'` — data passada (BRT) → `'past'`; hoje → `HH:MM` de agora em BRT; futuro → `null`
  - `withinHorizon(date: string, now: Date, horizonDays: number): boolean` (de hoje BRT até hoje + horizonte, inclusive)
- Produces (servidor):
  - `getRentalOrgSettings(client: AdminClient, orgId: string): Promise<{ studentDiscountPct: number; horizonDays: number; pixKey: string | null; pixOwner: string | null; mpToken: string | null; feePct: number }>` — `system_settings` chaves `court_rental_student_discount_pct` (padrão 0), `court_rental_horizon_days` (padrão 30), `pix_key`, `pix_key_owner`; `getConnectedMpToken(orgId)`; `organizations.platform_fee_pct`
  - `listRentableSpaces(client: AdminClient, orgId: string): Promise<Array<Space & { bands: PriceBand[] }>>` — `kind = 'court'`, ativos, `rental_enabled`, ordenados por `sort_order`; `end_time '00:00'` vira `'24:00'`
  - `loadBusyForDate(client: AdminClient, orgId: string, date: string): Promise<WallInterval[]>` (exportada de `conflictQueries.ts`; ocupações ∪ moldes projetados, a mesma conta de `findDateConflicts`, que passa a usá-la por dentro)
  - `interface StartOption { start: string; end: string; spaces: Array<{ spaceId: string; number: number; name: string; priceCents: number; photoUrl: string | null; covered: boolean; lighting: boolean }> }`
  - `getDayAvailability(client: AdminClient, orgId: string, i: { date: string; durationMin: number; sport: string | null; now?: Date }): Promise<StartOption[]>` — só espaços cuja `rental_durations` inclui a duração e, com `sport`, cujas `sports` o incluem; data fora do horizonte ou passada → `[]`
- `loadOccupancies` (interna) passa a ler `expires_at`, **descarta** a linha vencida (`expires_at <= now()`) e rotula `rental` como `'Aluguel'`.

- [ ] **Step 1: Testes puros que falham** — `lib/aluguel/availability.test.ts`:

```ts
const bands = [{ dayOfWeek: 1, start: '08:00', end: '22:00', pricePerHourCents: 10000 }]
const base = { date: '2026-12-14', durationMin: 60, stepMin: 30 as const, opening: {}, bands, busy: [], notBefore: null }
expect(freeStarts(base)[0]).toBe('08:00')
expect(freeStarts(base).at(-1)).toBe('21:00')
expect(freeStarts({ ...base, busy: [{ start: '18:00', end: '19:00' }] })).not.toContain('17:30')
expect(freeStarts({ ...base, busy: [{ start: '18:00', end: '19:00' }] })).toContain('17:00') // encosta
expect(freeStarts({ ...base, stepMin: 60 })).not.toContain('08:30')
expect(freeStarts({ ...base, opening: { '1': ['09:00', '12:00'] } })).toEqual(['09:00', '09:30', '10:00', '10:30', '11:00'])
expect(freeStarts({ ...base, opening: { '2': ['09:00', '12:00'] } })).toEqual([]) // cadastrou horário, mas não para segunda
expect(freeStarts({ ...base, notBefore: '20:10' })).toEqual(['20:30', '21:00'])
expect(rentalWindow({}, 1)).toBe('any')
// meia-noite: servidor em UTC, arena em BRT
const now = new Date('2026-12-11T01:30:00Z') // 22:30 de 10/12 em BRT
expect(notBeforeFor('2026-12-10', now)).toBe('22:30')
expect(notBeforeFor('2026-12-11', now)).toBeNull()
expect(notBeforeFor('2026-12-09', now)).toBe('past')
expect(withinHorizon('2027-01-09', now, 30)).toBe(true)
expect(withinHorizon('2027-01-10', now, 30)).toBe(false)
```

- [ ] **Step 2: Rodar e ver falhar** — `npm run test:run -- lib/aluguel/availability.test.ts` → FAIL.

- [ ] **Step 3: Implementar `lib/aluguel/availability.ts`.** Run → PASS.

- [ ] **Step 4: Teste da query que falha** — `features/aluguel/availabilityQuery.test.ts`, com o cliente falso no estilo dos testes de `features/espacos/conflictQueries.test.ts`: dois espaços alugáveis; uma ocupação de aula 18:00–19:00 no espaço 1; um aluguel `holding` com `expires_at` vencido 20:00–21:00 no espaço 1; uma turma ativa (molde) na segunda 08:00–09:00 no espaço 2 sem sessão gerada. Esperado para segunda, 60 min: `18:00` só oferece o espaço 2; `20:00` oferece os dois (hold vencido não ocupa); `08:00` só oferece o espaço 1 (o molde ocupa o 2); `priceCents` de cada espaço vem das faixas dele. E em `conflictQueries.test.ts`: `findDateConflicts` continua devolvendo o mesmo de antes, e um aluguel vencido não aparece como conflito.

- [ ] **Step 5: Implementar** `settingsQuery.ts`, `loadBusyForDate` (refatorando `findDateConflicts` para chamá-la por dentro, sem mudar o que ela devolve) e `getDayAvailability`. Run: `npm run test:run -- features/aluguel features/espacos lib/aluguel` → PASS.

- [ ] **Step 6: Commit** — `feat(aluguel): horários livres por dia e duração`.

---

### Task 6: Reservar e pagar (actions do jogador)

**Files:**
- Create: `features/aluguel/bookActions.ts`, `features/aluguel/bookActions.test.ts`
- Create: `lib/aluguel/messages.ts`, `lib/aluguel/messages.test.ts`
- Modify: `lib/wallet/wallet.ts` (`WALLET_REASONS.rentalBooking = 'rental_booking'`, `rentalRefund = 'rental_refund'`, rótulos "Aluguel de quadra" e "Estorno de aluguel")

**Interfaces:**
- Consumes: Tasks 1–5; `resolveDayUsePaymentMethod`, `holdUntilIso` (`lib/dayuse/paymentMethod.ts`); `splitWithWallet`; `getWalletBalance`; `getActivePlan`; `mpCreatePreference`, `computeMarketplaceFee`, `getSiteUrl`; `parseWhatsApp`, `formatWhatsApp`; `getAuthUser`.
- Produces (`'use server'`; **só estas quatro funções são exportadas** do arquivo):
  - `getAvailabilityAction(i: { slug: string; date: string; durationMin: number; sport: string | null }): Promise<{ options: StartOption[] } | { error: string }>` — pública (sem login): resolve a academia pelo slug, recusa sem o adicional
  - `quoteRental(i: { slug: string; spaceId: string; date: string; start: string; durationMin: number; couponCode: string | null }): Promise<RentalQuote | { error: string }>` com `interface RentalQuote { baseCents: number; discountCents: number; discountSource: DiscountSource | null; discountLabel: string | null; couponNotice: string | null; totalCents: number; walletBalanceCents: number; walletCents: number; payNowCents: number; timing: 'on_booking' | 'on_site'; method: RentalPaymentMethod; needsPhone: boolean }`
  - `bookRental(i: { slug: string; spaceId: string; date: string; start: string; durationMin: number; couponCode: string | null; useWallet: boolean; phone: string | null; refundPixKey: string | null }): Promise<{ rentalId: string; checkoutUrl: string | null } | { error: string }>`
  - `resumeRentalCheckout(rentalId: string): Promise<{ checkoutUrl: string } | { error: string }>` — só o `booker`, só `holding` com `mercadopago` dentro do prazo; nova preferência para o MESMO `payments.id`
- Produces (puro, `lib/aluguel/messages.ts`):
  - `RENTAL_SLOT_TAKEN_MESSAGE = 'Esse horário acabou de ser reservado. Escolha outro.'`
  - `rentalErrorMessage(dbMessage: string): string` (`SLOT_TAKEN`, `COUPON_EXHAUSTED`, `SPACE_NOT_RENTABLE`, `INSUFFICIENT_BALANCE`, `INVALID_PERIOD` → texto; outro → "Não foi possível reservar. Tente novamente.")
  - `rentalStatusLabel(r: Pick<Rental, 'status' | 'payment_status' | 'payment_method' | 'receipt_uploaded_at'>): string` ("Confirmada", "Aguardando pagamento", "Comprovante em análise", "Pagar na arena", "Cancelada", "Expirou")

- [ ] **Step 1: Testes que falham.** `messages.test.ts`: cada código vira o texto acima; `rentalStatusLabel` para `holding/pix_manual` com e sem comprovante, `confirmed/on_site/pending` = "Pagar na arena", `confirmed/paid` = "Confirmada". `bookActions.test.ts` (mocks de `@/lib/supabase/server`, `getConnectedMpToken`, `mpCreatePreference`, no estilo dos testes de `features/dayuse`):
  - sem login → `{ error: 'Entre na sua conta para reservar.' }`
  - sem o adicional → `COURTS_ADDON_REQUIRED_MESSAGE`, e o RPC não é chamado
  - horário fora de `getDayAvailability` → `RENTAL_SLOT_TAKEN_MESSAGE`, RPC não chamado
  - perfil sem telefone e `phone` inválido → "Informe um WhatsApp com DDD."; válido → `profiles.phone` gravado formatado antes do RPC
  - aluno com plano e `court_rental_student_discount_pct = 10`, cupom de 15% → o RPC recebe `p_discount_source 'coupon'`, `p_coupon` = id do cupom; com cupom de 5% → `p_discount_source 'student'` e `p_coupon null`
  - saldo 3000, total 8000, `useWallet` → `p_wallet_cents 3000`; `mercadopago` → `payments` inserido com `type 'court_rental'`, `rental_id`, `amount 50`, `gateway 'mercadopago'`, `student_id` = quem reserva, e `mpCreatePreference` com `external_reference` = id do payment, `notification_url` com `?org=`, `marketplace_fee = computeMarketplaceFee(50, feePct)`
  - `rental_payment_timing 'on_site'` → `p_payment_method 'on_site'`, `p_status 'confirmed'`, `p_hold_until null`, `payments` pendente com `gateway 'on_site'`, sem preferência
  - total coberto pela carteira → `p_payment_method 'wallet'`, `p_status 'confirmed'`, `p_payment_status 'paid'`, `p_paid_method 'carteira'`, sem `payments`
  - total zero (desconto de 100%) → `p_payment_method 'free'`, `p_payment_status 'not_required'`, `p_coupon` preenchido
  - RPC devolve `SLOT_TAKEN` → `RENTAL_SLOT_TAKEN_MESSAGE`

- [ ] **Step 2: Rodar e ver falhar** — `npm run test:run -- features/aluguel/bookActions.test.ts lib/aluguel/messages.test.ts` → FAIL.

- [ ] **Step 3: Implementar.** `p_status` é `'holding'` quando o método é `mercadopago`/`pix_manual`, senão `'confirmed'`. O preço e o desconto são recalculados no servidor (nunca aceitos do cliente). Hold: `holdUntilIso(method)` para `mercadopago`/`pix_manual`, nulo nos outros. `customer_name` = `profiles.full_name`, `customer_phone` = `profiles.phone`. `origin 'online'`. Falha ao criar a preferência do MP depois do RPC: o aluguel fica `holding` e a resposta traz `checkoutUrl: null` com a página da reserva oferecendo "Pagar" (`resumeRentalCheckout`). Avisa a dona com `notifyUsers(..., channels: ['inapp','push'])`, tipo `rental_booked`, título "Nova reserva de quadra", best-effort.

- [ ] **Step 4: Rodar e ver passar** → PASS. `npm run test:sql` continua ok.

- [ ] **Step 5: Commit** — `feat(aluguel): reservar e pagar quadra`.

---

### Task 7: Webhook, expiração, estorno e ações de quem reservou

**Files:**
- Create: `features/aluguel/expire.ts`, `features/aluguel/refunds.ts`, `features/aluguel/refunds.test.ts`
- Create: `features/aluguel/bookerActions.ts`, `features/aluguel/bookerActions.test.ts`
- Modify: `app/api/webhooks/mercadopago/checkoutHandlers.ts` (+ teste), `app/api/cron/complete-past-sessions/route.ts`
- Modify: `features/dayuse/refundQueries.ts`, `features/dayuse/refundActions.ts` (+ testes)

**Interfaces:**
- Consumes: `resolveRefundEligibility`, `cancelNoticeForStudent`, `getRefundWindowHours`, `refundWalletSpend`, `WALLET_REASONS` (Task 6).
- Produces:
  - `expireStaleRentals(client: AdminClient, opts: { orgId?: string }): Promise<number>` → `rpc('expire_rental_holds', { p_org })`
  - `getRentalPayment(client: AdminClient, rentalId: string): Promise<{ gatewayCents: number; walletCents: number }>` — `payments` pagos por `rental_id` + `wallet_transactions` com `source_table 'rentals'`, `reason 'rental_booking'`
  - `openRefundForRental(client: AdminClient, i: { orgId: string; rentalId: string; cause: RefundCause; nowIso?: string }): Promise<{ eligibility: RefundEligibility; refundId: string | null; walletRestoredCents: number }>` — aluguel sem `booker_id` → `{ eligibility: { due: false, amountCents: 0, walletRestoreCents: 0 }, refundId: null, walletRestoredCents: 0 }`; parte da carteira volta por `refundWalletSpend({ sourceTable: 'rentals', sourceId, reason: 'rental_booking' })` (a mesma chave do vencimento no SQL, então nunca devolve duas vezes); parte do gateway abre `dayuse_refunds` com `rental_id` (idempotente pela unicidade), `pix_key` = `refund_pix_key` do aluguel
  - `uploadRentalReceipt(formData: FormData): Promise<{ error?: string }>` (campos `rentalId`, `file`; bucket `payment-receipts`, caminho `rental/${id}/receipt.${ext}`, os mesmos `MIME_TO_EXT`/`MAX_RECEIPT_BYTES` de `features/dayuse/receiptActions.ts` — mover as duas constantes para `lib/utils/receipt.ts` e importar dos dois lados); update condicional `status = 'holding' and payment_method = 'pix_manual' and hold_until > now()` grava `receipt_url`, `receipt_uploaded_at` e **`hold_until = null`**; nenhuma linha → "O prazo para enviar o comprovante acabou."
  - `cancelRentalAsBooker(rentalId: string): Promise<{ error?: string; refund?: { amountCents: number; walletRestoredCents: number } }>` — só o `booker`, só `holding`/`confirmed` que ainda não começou; `cancel_cause 'aluno_cancelou'`; ainda em `holding`: devolve o uso do cupom e marca o `payments` pendente como `failed` (um pagamento que chegue depois cai no `'late'` e vira estorno); abre o estorno; avisa a dona (`rental_cancelled`, best-effort)
  - `setRentalRefundPixKey(i: { rentalId: string; pixKey: string; pixOwner: string | null }): Promise<{ error?: string }>` — grava no aluguel e no estorno `pendente` dele
  - `rentalCancelNotice(r: Rental, paidCents: number, windowHours: number, nowIso: string): string` em `lib/aluguel/messages.ts` (embrulha `cancelNoticeForStudent` com `bookedAtIso = created_at`)
  - `getStudentRefunds`/`getOrgRefunds`: embeds `dayuse_bookings(...)` e `rentals(date, start_time, end_time, spaces(number, name))` sem `!inner`; cada linha ganha `kind: 'dayuse' | 'rental'` e o rótulo vem de quem existir; `getOrgRefunds(client, orgId, opts?: { kind?: 'dayuse' | 'rental' })`, e `/admin/financeiro/day-use` passa `{ kind: 'dayuse' }` (a tela de hoje não muda)
  - `refundActions`: crédito na carteira usa `WALLET_REASONS.rentalRefund` quando o estorno tem `rental_id`

- [ ] **Step 1: Testes que falham.**
  - `checkoutHandlers` (teste existente ganha casos): `pay.type 'court_rental'` chama `record_rental_checkout_payment`; resultado `'late'` → `openRefundForRental(..., cause 'arena_cancelou')`; `'confirmed'` → não abre estorno e avisa quem reservou (`rental_confirmed`).
  - `refunds.test.ts`: aluguel pago R$ 80 pelo gateway + R$ 20 de carteira, arena cancela → estorno de 8000 e 2000 devolvidos; jogador cancela a 2h do início com janela de 5h e reserva feita há 3 dias → `due: false`; aluguel de balcão (sem `booker_id`) → nada abre; segunda chamada devolve o mesmo `refundId`.
  - `bookerActions.test.ts`: comprovante depois do prazo → mensagem; comprovante no prazo zera `hold_until`; cancelar aluguel de outra pessoa → "Reserva não encontrada."; cancelar aluguel que já começou → "Essa reserva já começou."
  - `refundQueries`: uma linha com `rentals` e `dayuse_bookings` nulo vira `kind 'rental'` com o rótulo do espaço.

- [ ] **Step 2: Rodar e ver falhar** → FAIL.

- [ ] **Step 3: Implementar.** No cron `complete-past-sessions`, chamar `expireStaleRentals(admin, {})` no começo, com `try/catch` que registra e segue (o resto do cron não pode cair por isso). A página pública e o painel também chamam `expireStaleRentals(admin, { orgId })` antes de ler.

- [ ] **Step 4: Rodar e ver passar** — `npm run test:run -- features/aluguel features/dayuse app/api/webhooks` → PASS.

- [ ] **Step 5: Commit** — `feat(aluguel): webhook, vencimento e estorno do aluguel`.

---

### Task 8: Página pública de reserva

**Files:**
- Create: `app/(public)/reservar/[slug]/{page,loading}.tsx`, `app/(public)/reservar/[slug]/cadastrar/{page,loading}.tsx`
- Create: `features/aluguel/ReservarFlow.tsx`, `features/aluguel/RentalCheckout.tsx`, `features/aluguel/MyRentalsList.tsx`, `features/aluguel/queries.ts` (`listBookerRentals`)
- Create: `components/auth/AppOnlySignupForm.tsx`; Modify: `app/(public)/d/[id]/cadastrar/DayUseSignupForm.tsx` (vira casca dele)
- Create: `lib/utils/safeNext.ts` (+test)
- Modify: `middleware.ts`, `app/arenas/[slug]/page.tsx`

**Interfaces:**
- Consumes: Tasks 5 e 6.
- Produces:
  - `listBookerRentals(client: AdminClient, orgId: string, userId: string): Promise<Array<Rental & { spaceName: string }>>` — aluguéis `holding`/`confirmed` de hoje (BRT) em diante, por data e hora
  - `safeNext(raw: string | null | undefined, fallback: string): string` — aceita só caminho que começa com `/` e não com `//` nem `/\`
  - `AppOnlySignupForm({ next, subtitle }: { next: string; subtitle: string })` — o formulário de hoje de `DayUseSignupForm` (sem `org_invite_code`, WhatsApp obrigatório), redirecionando para `next`
  - `ReservarFlow({ slug, orgName, sports, durations, initial }: { slug: string; orgName: string; sports: string[]; durations: number[]; initial: ReservarSelection })` com `interface ReservarSelection { sport: string | null; date: string; durationMin: number; start: string | null; spaceId: string | null }` espelhada na URL (`?modalidade=&data=&duracao=&inicio=&espaco=`) por `router.replace`, para o login e o cadastro voltarem ao mesmo ponto
  - `RentalCheckout` — resumo (espaço, data, horário, preço base, desconto e de onde veio, cupom com "Aplicar", carteira com interruptor, "Pagar agora R$ X" ou "Pagar na arena"), WhatsApp quando `needsPhone`, chave PIX para estorno quando o método é antecipado, e o aviso `PAYMENT_REFUND_PROMISE` adaptado ("Se a reserva for cancelada pela arena, o valor volta…"); sem login, dois `<Button>`: Entrar (`/login?next=`) e Criar conta (`/reservar/[slug]/cadastrar?next=`)

- [ ] **Step 1: Teste que falha** — `lib/utils/safeNext.test.ts`: `safeNext('/reservar/x?data=2026-12-14', '/')` passa; `'//evil.com'`, `'https://evil.com'`, `'/\\evil.com'`, `null` → fallback. Run → FAIL; implementar; Run → PASS.

- [ ] **Step 2: Página.** `page.tsx` (Server Component): academia por `slug` (`organizations.slug`), `hasCourtsAddon` falso ou nenhum espaço alugável → `notFound()`; `expireStaleRentals(admin, { orgId })`; modalidades = união das `sports` dos espaços alugáveis (vazio = não mostra o passo); durações = união das `rental_durations`; com login, `MyRentalsList` com os aluguéis futuros de quem está logado naquela academia, cada um levando a `/reservar/[slug]/r/[id]`. Fluxo: modalidade → dia (chips dos próximos 14 dias dentro do horizonte, com seletor de data para o resto) → duração → horários (grade de chips com o menor preço do horário) → espaço (cartão com `photo_url` em `next/image`, coberta, iluminação, preço) → checkout. `startNavigation()` antes de `router.push` para o MP. `middleware.ts`: `pathname.startsWith('/reservar/')` entre as rotas públicas. Vitrine `app/arenas/[slug]/page.tsx`: `<Link href="/reservar/[slug]"><Button>Reservar quadra</Button></Link>` quando `hasCourtsAddon` e há espaço alugável.

- [ ] **Step 3: Teste de componente** — `features/aluguel/ReservarFlow.test.tsx` (Testing Library, `getAvailabilityAction` e `quoteRental` mockados): escolher duração 90 dispara a busca com `durationMin: 90`; horário sem espaço livre não aparece; escolher horário e espaço mostra o checkout; sem login aparecem "Entrar" e "Criar conta" com `next` contendo `inicio=` e `espaco=`.

- [ ] **Step 4: Rodar** — `npm run test:run -- features/aluguel lib/utils/safeNext.test.ts` → PASS; `npm run lint` sem erro novo.

- [ ] **Step 5: Commit** — `feat(aluguel): página pública de reserva de quadra`.

---

### Task 9: Página da reserva de quem alugou

**Files:**
- Create: `app/(public)/reservar/[slug]/r/[id]/{page,loading}.tsx`
- Create: `features/aluguel/RentalStatusCard.tsx`, `features/aluguel/RentalStatusCard.test.tsx`
- Modify: `features/aluguel/queries.ts` (`getRentalForBooker`)

**Interfaces:**
- Consumes: Tasks 6 e 7.
- Produces: `getRentalForBooker(client: AdminClient, rentalId: string, userId: string): Promise<(Rental & { spaceName: string; orgName: string; orgSlug: string; pixKey: string | null; pixOwner: string | null; refund: StudentRefund | null }) | null>` — null quando o aluguel não é de `userId`.

- [ ] **Step 1: Teste de componente que falha** — `RentalStatusCard.test.tsx`:
  - `holding` + `mercadopago` → botão "Pagar agora" e o prazo ("Pague até 20:30 para garantir o horário")
  - `holding` + `pix_manual` sem comprovante → chave PIX com "Copiar", valor, campo de comprovante
  - com comprovante → "Comprovante em análise. O horário fica seu até a arena conferir."
  - `confirmed` + `on_site` → "Pagar na arena"
  - "Cancelar reserva" abre `useConfirm` com `rentalCancelNotice(...)` na mensagem
  - estorno `pendente` sem chave → campo "Chave PIX para receber a devolução"

- [ ] **Step 2: Rodar e ver falhar** → FAIL.

- [ ] **Step 3: Implementar.** Página: sem login → `redirect('/login?next=' + caminho)`; `getRentalForBooker` nulo → `notFound()`; chama `expireStaleRentals(admin, { orgId })` antes de ler. Esta página **não** exige o adicional ativo (reserva feita é honrada). O retorno do MP (`back_urls`) aponta para cá.

- [ ] **Step 4: Rodar e ver passar** → PASS.

- [ ] **Step 5: Commit** — `feat(aluguel): página da reserva com pagamento, comprovante e cancelamento`.

---

### Task 10: Painel — preços, configuração e cupons

**Files:**
- Create: `app/(admin)/admin/aluguel/precos/{page,loading}.tsx`, `app/(admin)/admin/aluguel/cupons/{page,loading}.tsx`
- Create: `features/aluguel/adminActions.ts` (primeira parte), `features/aluguel/adminActions.test.ts`
- Create: `features/aluguel/SpaceRentalForm.tsx`, `features/aluguel/PriceBandsEditor.tsx`, `features/aluguel/CouponsPanel.tsx`, `features/aluguel/CourtsAddonLocked.tsx`
- Modify: `lib/org/permissions.ts` (área `'aluguel'` em `OWNER_ONLY`), `app/(admin)/layout.tsx` (item "Aluguel de quadras" → `/admin/aluguel`, só com o adicional)

**Interfaces:**
- Consumes: Tasks 1, 2, 5.
- Produces (`'use server'`, todas com `requireOwner()`-equivalente de action — `getStaffContext()` + `isOwner`, senão "Só o dono pode mexer no aluguel." — e `courtsAddonError`):
  - `updateSpaceRentalSettings(spaceId: string, i: { enabled: boolean; durations: number[]; stepMinutes: 30 | 60; paymentTiming: 'on_booking' | 'on_site' }): Promise<{ error?: string }>` — ligar exige pelo menos uma faixa de preço ("Cadastre o preço antes de abrir para reserva.") e `kind = 'court'`
  - `saveSpacePrices(spaceId: string, bands: PriceBand[]): Promise<{ error?: string }>` — `validatePriceBands` e depois `rpc('replace_space_prices')`; `PRICE_OVERLAP` vira o texto da validação
  - `updateRentalOrgSettings(i: { studentDiscountPct: number; horizonDays: number }): Promise<{ error?: string }>` — % de 0 a 100, horizonte de 1 a 120
  - `createRentalCoupon(i: { code: string; kind: 'percent' | 'fixed'; value: number; validFrom: string | null; validUntil: string | null; maxUses: number | null }): Promise<{ error?: string }>` — `normalizeCouponCode`; código repetido → "Já existe um cupom com esse código."
  - `setRentalCouponActive(couponId: string, active: boolean): Promise<{ error?: string }>`
  - `CourtsAddonLocked` — cartão "Aluguel de quadras é um adicional" com o texto de `COURTS_ADDON_REQUIRED_MESSAGE`; nenhuma página do aluguel quebra sem o adicional

- [ ] **Step 1: Testes que falham** — `adminActions.test.ts`: professor → recusa; sem adicional → `COURTS_ADDON_REQUIRED_MESSAGE`; ligar espaço sem faixa → mensagem; faixas sobrepostas → texto de `validatePriceBands` sem chamar o RPC; cupom `'ab'` → "Use de 3 a 20 letras ou números, sem espaço."; percentual 120 → "Desconto em % vai de 1 a 100."; cupom repetido (erro `23505`) → mensagem.

- [ ] **Step 2: Rodar e ver falhar** → FAIL.

- [ ] **Step 3: Implementar.** `/admin/aluguel/precos`: `requirePlatformAccess()` na primeira linha, depois `requireOwner()`; sem adicional → `CourtsAddonLocked`. Um cartão por espaço (`CollapsibleCard`): liga/desliga, durações (chips 30–240 de 30 em 30), passo, "Pagar na reserva"/"Pagar na arena" (rótulos de `DAY_USE_TIMING_LABEL`), faixas por dia (`PriceBandsEditor`: linhas dia · início · fim · R$/hora, "Copiar para os outros dias"). Aviso `needsSetup` quando algum espaço pede pagamento na reserva e a academia não tem Mercado Pago nem chave PIX: "Sem forma de receber online, as reservas ficam para pagar na arena. Configure em Financeiro." Cartão da academia: % de desconto para aluno com plano (0 = desligado) e horizonte. `/admin/aluguel/cupons`: lista (código, desconto, validade, usos `n/max`, ativo) e formulário.

- [ ] **Step 4: Rodar e ver passar** → PASS; `npm run lint`.

- [ ] **Step 5: Commit** — `feat(aluguel): painel de preços, durações, pagamento e cupons`.

---

### Task 11: Painel — aluguéis, baixa, comprovante e cancelamento

**Files:**
- Create: `app/(admin)/admin/aluguel/{page,loading}.tsx`, `app/(admin)/admin/aluguel/[id]/{page,loading}.tsx`
- Modify: `features/aluguel/adminActions.ts` (+ teste), `features/aluguel/queries.ts`, `lib/aluguel/messages.ts` (+ teste)
- Create: `features/aluguel/RentalAdminList.tsx`, `features/aluguel/RentalAdminActions.tsx`

**Interfaces:**
- Consumes: Tasks 6, 7, 10.
- Produces:
  - `listOrgRentals(client: AdminClient, orgId: string, i: { from: string; to: string }): Promise<Array<Rental & { spaceName: string }>>` (`fetchAllPages`)
  - `getRentalForAdmin(client: AdminClient, orgId: string, rentalId: string): Promise<(Rental & { spaceName: string; bookerName: string | null; refund: AdminRefund | null }) | null>`
  - `confirmRentalReceipt(rentalId: string): Promise<{ error?: string }>` — só `holding` + `pix_manual` com comprovante; vira `confirmed`, `payment_status 'paid'`, `paid_method 'pix'`, `paid_by`, e o `payments` pendente vira `paid`; avisa quem reservou
  - `rejectRentalReceipt(rentalId: string, reason: string): Promise<{ error?: string }>` — cancela com `cancel_cause 'arena_cancelou'`, `cancel_reason`, `payments` pendente → `failed`, `openRefundForRental` (devolve a parte da carteira); avisa
  - `markRentalPaidOnSite(rentalId: string, method: 'dinheiro' | 'pix' | 'maquininha'): Promise<{ error?: string }>` — só `payment_status 'pending'` e `payment_method 'on_site'`; o `payments` pendente (quando existe) vira `paid` com `settled_method`/`settled_by`, como `markDayUsePaidOnSite`
  - `cancelRentalAsArena(rentalId: string, reason: string): Promise<{ error?: string; refund?: { amountCents: number; walletRestoredCents: number }; offAppCents?: number }>` — qualquer aluguel `holding`/`confirmed`; `openRefundForRental(..., 'arena_cancelou')`; aluguel de balcão já pago devolve `offAppCents` (a tela diz "Devolva R$ X ao cliente por fora: ele não tem conta no app"); avisa quem reservou com o motivo
  - `rentalWhatsAppText(r: { customerName: string; spaceName: string; date: string; start: string; end: string; totalCents: number; kind: 'cobranca' | 'confirmacao' | 'cancelamento'; reason?: string; link?: string }): string` e `whatsAppUrl(phone: string, text: string)` (reusar o de `AttendeeRow` do day use se já existir exportado; senão `https://wa.me/55<dígitos>?text=`)

- [ ] **Step 1: Testes que falham** — `adminActions.test.ts` ganha: confirmar comprovante de aluguel `confirmed` → "Esse aluguel não está aguardando comprovante."; recusar exige motivo; baixa em aluguel já pago → "Esse aluguel já está pago."; cancelar pela arena chama `openRefundForRental` com `arena_cancelou` e avisa; balcão pago devolve `offAppCents`. `messages.test.ts`: o texto de cobrança contém nome, espaço, "seg 14/12", "18:00–19:30" e "R$ 120,00".

- [ ] **Step 2: Rodar e ver falhar** → FAIL.

- [ ] **Step 3: Implementar.** `/admin/aluguel`: `requirePlatformAccess()`, `requireOwner()`, `expireStaleRentals`; links para Preços e Cupons; três blocos — "Comprovantes para conferir", "A receber na arena" (pagamento pendente, de hoje para trás e futuros) e "Próximos aluguéis" (14 dias) — e a lista de estornos de aluguel (`getOrgRefunds(..., { kind: 'rental' })`, mesmo componente de linha de `/admin/financeiro/day-use`). Sem o adicional, os blocos continuam (aluguel feito é honrado), só sem os links de configuração e com `CourtsAddonLocked` no topo. `/admin/aluguel/[id]`: ficha com cliente, WhatsApp, valores (base, desconto e motivo, carteira, total), método, status, comprovante (URL assinada do bucket privado) e as ações cabíveis (`RentalAdminActions` com `useConfirm`; recusa e cancelamento pedem o motivo pelo campo `input` do diálogo).

- [ ] **Step 4: Rodar e ver passar** → PASS; `npm run lint`.

- [ ] **Step 5: Commit** — `feat(aluguel): painel dos aluguéis com baixa, comprovante e cancelamento`.

---

### Task 12: Agenda — bloco de aluguel e aluguel de balcão

**Files:**
- Modify: `lib/espacos/agendaLayout.ts` (+ teste), `features/espacos/agendaColors.ts`, `features/espacos/agendaQuery.ts` (+ teste), `features/espacos/AgendaGrid.tsx` (+ teste), `features/espacos/LivePlan.tsx` (+ teste), `app/(admin)/admin/agenda/page.tsx`
- Create: `features/aluguel/NewRentalDialog.tsx`, `features/aluguel/NewRentalDialog.test.tsx`
- Modify: `features/aluguel/adminActions.ts` (+ teste)

**Interfaces:**
- Consumes: Tasks 2, 3, 6; `findDateConflicts`, `useConfirmConflicts`, `conflictOutcome` (fase 1).
- Produces:
  - `BlockKind = 'aula' | 'dayuse' | 'torneio' | 'aluguel'` (`KIND_LABEL.aluguel = 'Aluguel'` e uma cor própria em `KIND_STYLE`: os dois são `Record<BlockKind, …>`, então o `tsc` aponta o que faltar); bloco de aluguel: `title` = `customer_name`, `detail` = `rentalStatusLabel(...)`, `href` = `/admin/aluguel/[id]`, `draggable false`; aluguel `holding` com `expires_at` vencido não aparece
  - `AgendaGrid` ganha `onEmptyTap?: (spaceNumber: number, time: string) => void` — chamado ao tocar numa célula de 30 min sem bloco, numa coluna de espaço real (nunca `legacy-N`), só quando a prop existe; tocar num bloco continua abrindo o `href`
  - `createCounterRental(i: { spaceId: string; date: string; start: string; durationMin: number; customerName: string; customerPhone: string | null; discount: { kind: 'percent' | 'fixed'; value: number; reason: string } | null; paid: { method: 'dinheiro' | 'pix' | 'maquininha' } | null; manualBaseCents: number | null; allowConflicts?: boolean }): Promise<{ rentalId?: string; error?: string; conflicts?: ConflictLine[] }>` — dono + adicional; nome obrigatório; telefone opcional mas, se vier, válido; desconto exige motivo; preço base das faixas do espaço; quando as faixas não cobrem o horário (ou o espaço não tem faixa), vale `manualBaseCents`, e sem ele "Informe o valor do aluguel." (com faixa, `manualBaseCents` é ignorado: o preço da tabela não se edita no balcão, o que muda é o desconto com motivo); confere moldes pela `findDateConflicts` (sem `allowConflicts` → devolve `conflicts`); RPC com `origin 'counter'`, `booker null`, `p_status 'confirmed'`, método `on_site`, `payment_status` `'paid'` (com `paid_method`, `paid_by`, `paid_at`) ou `'pending'`, total zero → `free`/`not_required`; `SLOT_TAKEN` → `RENTAL_SLOT_TAKEN_MESSAGE`
  - `NewRentalDialog({ open, spaceNumber, spaces, date, start, onClose })` — espaço (`SpaceSelect` só com quadras ativas), início, duração (`rental_durations` do espaço, ou 60/90/120 se ele não aluga online), nome, WhatsApp (máscara de `formatWhatsApp`), "Valor do aluguel" só quando a tabela não cobre o horário, desconto avulso (R$ ou %, motivo obrigatório), "Já pago" com o método ou "Paga na arena"; mostra o total antes de salvar

- [ ] **Step 1: Testes que falham.**
  - `agendaLayout`/`agendaQuery`: ocupação `rental` vira bloco `aluguel` com o nome do cliente; `holding` vencido some; aluguel `on_site` pendente mostra "Pagar na arena"; aluguel 23:00–24:00 vira bloco com `end '24:00'`.
  - `LivePlan`: com o relógio dentro de um aluguel, o cartão do espaço diz "Aluguel · até 21:00".
  - `AgendaGrid.test.tsx`: com `onEmptyTap`, tocar na célula vazia das 19:00 da coluna do espaço 2 chama `(2, '19:00')`; tocar num bloco não chama; sem a prop, nada acontece; coluna `legacy-N` nunca chama.
  - `adminActions.test.ts`: professor recusado; molde de aula no horário → volta `conflicts` sem gravar, e com `allowConflicts: true` grava; desconto sem motivo → "Diga o motivo do desconto."; "Já pago" grava `payment_status 'paid'` e `paid_method`; espaço sem faixa e sem `manualBaseCents` → "Informe o valor do aluguel.", com `manualBaseCents: 9000` grava `base_cents 9000`.
  - `NewRentalDialog.test.tsx`: 90 min a R$ 120/h com desconto de 10% mostra "Total R$ 162,00"; o botão fica desabilitado sem nome.

- [ ] **Step 2: Rodar e ver falhar** → FAIL.

- [ ] **Step 3: Implementar.** `/admin/agenda` passa `onEmptyTap` só para o dono com o adicional, e um `<Button>` "Novo aluguel" no topo abre o diálogo com o primeiro espaço e o próximo horário cheio. Depois de criar: `router.refresh()`. Conflito de molde passa por `useConfirmConflicts` (a aula que a grade gerar depois naquele horário vira `forced/conflict` e aparece na lista de conflitos, como na fase 1). A célula vazia clicável tem `aria-label="Novo aluguel no {espaço} às {hora}"` e foco por teclado; só existe com a prop.

- [ ] **Step 4: Rodar e ver passar** — `npm run test:run -- features/espacos features/aluguel lib/espacos` → PASS.

- [ ] **Step 5: Commit** — `feat(aluguel): aluguel na agenda e aluguel de balcão`.

---

### Task 13: Bancada responsiva, CLAUDE.md e verificação final

**Files:**
- Modify: `app/dev/responsivo/page.tsx` (+ fixtures), `tests/responsive*.spec.ts` se a bancada pedir
- Modify: `CLAUDE.md`, `docs/superpowers/specs/2026-12-08-quadras-aluguel-design.md`

- [ ] **Step 1: Bancada.** Blocos novos com fixtures fixas (sem Supabase): `ReservarFlow` no passo de horários (16 chips, 3 espaços com nome de 30 letras), `RentalCheckout` com desconto, cupom e carteira, `RentalStatusCard` no estado PIX com chave longa, e `NewRentalDialog` aberto. Run: `npm run test:responsive` → as três asserções passam em 320/375/414.

- [ ] **Step 2: CLAUDE.md.** Seção nova "Aluguel de quadras (fase 2A)" depois de "Espaços e agenda única": as quatro migrações vão antes do código; o gate (`hasCourtsAddon`, cortesia pelo painel da plataforma até a fase 7, `none` nunca volta); `book_rental_atomic` como única porta (lock, holds, forçadas, cupom, carteira); ocupação do aluguel pelo trigger e nunca forçada; `expires_at` filtrado em toda leitura; comprovante segura o horário; pagamento tardio vira estorno; aluguel não muda de horário; balcão sem conta não gera `payments` (a fase 6 lê as duas fontes); `dayuse_refunds` cobre aluguel por `rental_id`. Na tabela de "Business Logic Utilities", linha de `lib/aluguel/`. No spec, bloco "Decisões do plano da Fase 2A" com a lista do topo deste plano e as pendências que sobrarem.

- [ ] **Step 3: Verificação completa.**

Run: `npm run test:run` → todos passam (antes: 2383).
Run: `npm run test:sql` → `mirror`, `spaces` e `rentals` ok.
Run: `npm run lint` → sem erro novo.
Run: `npx tsc --noEmit` → só os 3 erros antigos de `lib/branding/*.test.ts`.
Run: `npm run build` → sucesso.

- [ ] **Step 4: Commit** — `docs(aluguel): CLAUDE.md, spec e bancada da fase 2A`.
