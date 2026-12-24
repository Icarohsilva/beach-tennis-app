# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev          # start dev server on localhost:3000
npm run build        # production build
npm run lint         # ESLint via next lint
npm run test         # vitest watch mode
npm run test:run     # vitest single run (CI)

# run a single test file
npm run test:run -- lib/utils/creditRules.test.ts

npm run test:responsive        # Playwright: 320/375/414px na bancada de fixtures
npm run test:responsive:rotas  # o mesmo nas rotas reais (precisa de .env.local)
npm run test:sql               # tests/sql: sobe Postgres 16 descartável (/usr/lib/postgresql/16/bin, ou PG_BIN) e roda cada .test.sql; sem credenciais do Supabase. Como root troca para o usuário `postgres` (initdb recusa root)
```

`scripts/excluir-academias.sql` apaga academia de teste (e os usuários que só existiam
nela) pelo SQL Editor do Supabase. Seleção é por **UUID conferido na tela**, nunca por
nome — existem várias academias homônimas, e um `ILIKE '%teste%'` levaria junto uma
academia real chamada "Teste". Quem tem vínculo em outra academia é **preservado**: o app
é multi-vínculo, e apagar esse usuário destruiria histórico de produção. O passo 5.2
existe porque `profiles.organization_id` não tem `on delete cascade` — sem ele o
`delete from organizations` falha.

Rodar o passo 5 **sem confirmar é ensaio**: ele faz o trabalho, imprime o que faria e
levanta exceção, desfazendo tudo. Só aplica depois de
`update _exclusao_academias_alvo set confirmado = true`. O desenho é assim porque o SQL
Editor usa conexão de pool: temp table não sobrevive entre execuções (daí a tabela real,
derrubada no passo 6) e `begin` com `commit` comentado deixaria o editor decidir o destino
da transação — apagar achando que não apagou, ou o contrário. Pelo mesmo motivo a trava de
"academia com sinal de vida" é repetida dentro do passo 5: os passos rodam
independentemente, então uma trava que só existisse no passo 4 seria pulável.

## Plugins do Claude Code

Instalados via marketplace oficial da Anthropic (`claude plugin list` mostra `scope: user`,
valem para qualquer projeto nesta máquina — não são dependência do repo). Usar sempre que a
tarefa se encaixar, em vez de decidir de memória ou fazer scraping manual:

| Plugin | Quando usar |
|---|---|
| **context7** | Antes de responder sobre API/config de uma lib externa (Next.js, Supabase JS, date-fns, Tailwind etc.) — busca a doc atual em vez de confiar em conhecimento de treino, que pode estar desatualizado |
| **playwright** | Para validar UI de verdade num browser: rodar o dev server (`arenahub-dev` em `.claude/launch.json`) e clicar o fluxo, não só checar tipo/lint |
| **supabase** | Para inspecionar o projeto Supabase real (schema, RLS, migrations aplicadas) via MCP em vez de assumir pelo código local — **sempre usar `lib/supabase/client.ts` / `server.ts` no código da app**; o plugin é ferramenta de inspeção do Claude, não uma forma nova de acessar o banco a partir da aplicação |

Não confundir com `npx claude install <url>`: esse comando não existe. Plugin novo entra com
`claude plugin install <nome>@claude-plugins-official` (ou outro marketplace já configurado).

## Fluxo de trabalho (git)

**Antes de qualquer push, confira se o PR da branch já foi mergeado.** A branch de
trabalho é reaproveitada entre tarefas, e o PR dela costuma ser mergeado enquanto
a tarefa seguinte já está em andamento. Empilhar commit novo sobre histórico já
mergeado produz um PR que "não tem mudança nenhuma" (o GitHub já viu tudo) ou
que reabre commits antigos — nos dois casos o trabalho novo se perde de vista.

```bash
git fetch origin main
git log --oneline origin/main..HEAD   # o que ainda NÃO está na main
```

Como ler o resultado:

- **Vazio** → tudo já foi mergeado. Recomece a branch da main antes de trabalhar:
  `git checkout -B <branch> origin/main`.
- **Só os commits desta tarefa** → o PR anterior foi mergeado e o trabalho novo
  ficou de fora. Rebaseie sobre a main (`git rebase origin/main`), rode a
  validação **de novo depois do rebase** (a main pode ter andado) e faça
  `git push --force-with-lease`. O PR que sair daí é um PR **novo** — o mergeado
  não volta a receber commit.
- **Commits que você já viu no PR anterior** → aquele PR ainda está aberto; o
  push normal segue nele.

Um PR mergeado está encerrado. Nunca reutilize a numeração nem force o push por
cima do que já entrou na main.

## Architecture

**Stack:** Next.js 14 App Router · TypeScript · Tailwind CSS · Supabase · Vitest · Vercel

Academy/school management app for any activity with classes and students — beach tennis, padel, crossfit, pilates, football schools, etc. (in Portuguese). Core module: class scheduling and attendance. Secondary: payments/subscriptions, social community, tournaments.

### Route Groups

| Route Group | Protection | Purpose |
|---|---|---|
| `app/(auth)/` | Public | Login, cadastro, recuperar-senha |
| `app/(dashboard)/` | Authenticated (cookie) + server-side user check | Student-facing UI with `StudentBottomNav` |
| `app/(admin)/` | Authenticated + role=admin check | Admin panel with sidebar |
| `app/(super-admin)/` | Authenticated + `profiles.is_platform_admin` | Painel da PLATAFORMA (dona do SaaS) — ver abaixo |
| `app/experimental/` | Public | Legacy redirect to `/arenas` (a experimental é marcada na vitrine da arena e cria conta) |

**Two-tier route protection:** [middleware.ts](middleware.ts) is Edge Runtime — it checks for a `sb-*-auth-token` cookie only (no Supabase import, no async). Real auth validation happens in each layout Server Component via `createClient()`. Admin role check uses `createAdminClient()` (service role key, bypasses RLS).

### Painel de Plataforma (`app/(super-admin)/`)

Gestão do SaaS em si — receita, retenção e as academias como tenants. Não confundir
com `app/(admin)/`, que é o painel de UMA academia.

| Rota | Conteúdo |
|---|---|
| `/super-admin` | Visão geral: fila de atenção, MRR/ARR/ARPA, churn e conversão de trial, aquisição, uso agregado |
| `/super-admin/academias` | Tabela de tenants com busca, filtros (assinatura, saúde, UF), ordenação e export CSV |
| `/super-admin/[id]` | Visão 360 da academia: cobrança, ativação, uso semanal, ações de ciclo de vida e auditoria |
| `/super-admin/auditoria` | Trilha de todas as ações da plataforma sobre academias |
| `/super-admin/{reembolsos,exclusoes,feedback}` | Filas operacionais (CDC, LGPD, suporte) |

- [lib/superAdmin/metrics.ts](lib/superAdmin/metrics.ts) — TODA a matemática do painel, pura e testada:
  `platformSummary()`, `tenantHealth()`, `attentionQueue()`, `growthSeries()`, `cohortRetention()`,
  `filterTenants()`/`sortTenants()`, `tenantsToCsv()`. Não existe histórico de MRR no schema, então
  as métricas derivam do estado atual de `platform_subscriptions` + `organizations.created_at`;
  cada aproximação está comentada no arquivo.
- [features/super-admin/platformQueries.ts](features/super-admin/platformQueries.ts) — leitura cross-org
  paginada (o PostgREST corta em 1000 linhas) que monta `TenantSnapshot[]`.
- Conta **cortesia** (`platform_subscriptions.is_comped`) tem acesso liberado mas fica fora do MRR.
- Ações que mexem em acesso/cobrança (suspender, estender trial, cortesia) gravam em
  `platform_admin_audit_log`.

### Supabase Clients

- [lib/supabase/client.ts](lib/supabase/client.ts) — `createClient()` for Client Components (uses `createBrowserClient`)
- [lib/supabase/server.ts](lib/supabase/server.ts) — `createClient()` for Server Components/layouts; `createAdminClient()` for admin role checks and service-level writes (bypasses RLS)

Never import `@supabase/supabase-js` directly — always use the wrappers above.

**Identidade/academia vem sempre dos helpers memoizados** de `lib/supabase/server.ts` (`getAuthUser`, `getMemberships`, `getActiveOrgId`, `getActiveMembership`, `getCurrentOrg`, `getStaffContext`). Eles são embrulhados em `requestCache` ([lib/utils/requestCache.ts](lib/utils/requestCache.ts)), então a cascata inteira custa 1 `auth.getUser()` + 1 select por request em vez de ~10. Nunca chame `supabase.auth.getUser()` direto numa página ou layout — some com o ganho. Em server action o valor congela no primeiro acesso do request: para reler algo que a própria action acabou de escrever, vá direto na tabela.

**Toda leitura de lista que cresce com o tamanho da academia passa por `fetchAllPages`** ([lib/supabase/paginate.ts](lib/supabase/paginate.ts)). O Supabase hospedado corta qualquer resposta em 1.000 linhas (`max_rows`), inclusive para a service role, e devolve `error: null` — a query "dá certo" com resultado errado. Use `chunk(ids, IN_CHUNK_SIZE)` para `.in(...)` com muitos ids (a lista vai na URL). Leitura com teto natural (uma sessão, um aluno, 20 notificações) pode usar `.select()` direto. Para contar, use `{ count: 'exact', head: true }` — nunca `select('id')` + `.length`, que trafega a tabela para contar no Node.

Crons varrem a base inteira: usam `fetchAllPages`, `mapWithConcurrency` ([lib/utils/concurrency.ts](lib/utils/concurrency.ts)) com orçamento de tempo, e respondem `truncated: true` quando não terminaram — o que sobrar fica para a próxima passada (todas as operações são idempotentes).

### Business Logic Utilities

| File | Purpose |
|---|---|
| [lib/utils/creditRules.ts](lib/utils/creditRules.ts) | `canCancelWithRefund()`, `getMakeupCreditExpiry()` — 5h cancellation window |
| [lib/utils/dateHelpers.ts](lib/utils/dateHelpers.ts) | `getDatesForDayOfWeekInMonth()`, `formatDate()`, `formatTime()` (pt-BR locale via date-fns) |
| [lib/utils/cn.ts](lib/utils/cn.ts) | `cn(...classes)` — clsx + tailwind-merge |
| [lib/checkin/selfCheckin.ts](lib/checkin/selfCheckin.ts) | `resolveSelfCheckinStatus()`, `selfCheckinWindow()`, `haversineMeters()` — geofence e janela (1h antes do início → 1h depois do fim) da confirmação de presença pelo aluno |
| [lib/liga/](lib/liga/) | `divisions.ts` (promoção/rebaixamento), `streak.ts` (semanas seguidas), `points.ts` (pesos), `sportForPoints.ts` (qual esporte a presença credita) e `medals.ts` (catálogo de medalhas) — regras puras da Liga |
| [lib/aulas/classRules.ts](lib/aulas/classRules.ts) | `buildClassRules()` — **única fonte** das regras que o aluno lê no modal de `/home` (`features/home/RulesCard.tsx` + `RulesModal.tsx`, montado por `features/aulas/classRulesQuery.ts`). Derivado da configuração real da academia, nunca texto fixo — o mesmo motivo do `RulesCard` da Liga. **Regra nova ou alterada no sistema de aulas (cota, teto diário, cancelamento, crédito, férias, acúmulo, check-in, kids) tem de atualizar este arquivo**, senão o modal passa a prometer o que o app não faz mais |
| [lib/aulas/icsFeed.ts](lib/aulas/icsFeed.ts) | `buildIcsCalendar()` — gera o `.ics` da agenda externa do aluno (RFC 5545), consumido por `app/api/calendar/[token]/route.ts`. Ver "Agenda externa (.ics)" abaixo |
| [lib/espacos/](lib/espacos/) | Regras puras da agenda única: `spaceLabel`, `projectTemplates` (projeção dos moldes), `canDeactivateSpace` (ocupação futura, turma ativa e recorrência de day use seguram o espaço), `isCourtOption`/`fallbackNumbers` (seletor), `layoutLanes`/`statusAt`/`nextBusy` (agenda), `conflictText` e `agendaDrag` (drop e texto do "Mover aula?"). Ver "Espaços e agenda única" |
| [lib/aluguel/](lib/aluguel/) | Regras puras do aluguel de quadras: `pricing` (faixas, `rentalBaseCents`, `bestDiscount` — vale o MAIOR desconto, empate aluno > avulso > cupom —, `couponProblem`), `availability`/`nextSlot` (janela do dia em BRT e horários livres), `reservarView` (`formatBRL`, URL da seleção) e `messages` (status, prazo, aviso de cancelamento, WhatsApp). Ver "Aluguel de quadras (fase 2A)" |
| [lib/utils/xlsx.ts](lib/utils/xlsx.ts) | `buildXlsx()` — planilha `.xlsx` de uma aba, sem dependência (ZIP STORE + OOXML mínimo), com cabeçalho travado, filtro e data de verdade. Prefira a CSV em exportação nova: o CSV com `;` só abre certo no Excel pt-BR de computador, e no celular cai tudo numa coluna. Usado pelos confrontos (`lib/torneios/matchExport.ts`) e pela planilha de camisas (`shirtRowsToSheet`); o download no navegador é `downloadXlsx` ([lib/utils/downloadXlsx.ts](lib/utils/downloadXlsx.ts)) |

These have Vitest unit tests co-located (`.test.ts` files).

### Data Model Key Points

All types are in [types/index.ts](types/index.ts). Key invariants:

- `memberships.credits_balance` is a **cached** value — source of truth is the `credit_transactions` table (a coluna saiu de `profiles` em `20260624000100_drop_profiles_per_org_columns.sql`: crédito é por-academia)
- Liga: `liga_points` é o extrato (verdade) e `liga_standings` é cache de posição, mesmo par ledger→cache do crédito. Escrita **só** pelas RPCs `liga_award_points` / `liga_revoke_points` (atômicas, `security definer`), nunca por update direto
- `classes` = recurring schedule templates; `class_sessions` = specific dated instances of a class
- Gerar a grade (`features/aulas/gridGeneration.ts`) tem **duas** metades: cria a
  sessão que falta (upsert idempotente pelo índice único `class_id,session_date`) e
  **reabre a que está cancelada**. A segunda existe porque índice não olha `status`,
  então sessão cancelada era conflito, era pulada, e ficava cancelada para sempre.
  Consequência que precisa estar clara: **cancelamento dentro da janela gerada não
  sobrevive à geração seguinte**, a não ser que o dia seja feriado (abaixo). Três
  travas seguram o resto: só toca em `cancelled` (aula `completed` tem chamada
  feita), só nas turmas **ativas** do escopo (senão "Gerar semana" desfaria
  `deleteClass`) e só nos pares (turma, data) que a geração produziria.
- **Feriado não gera aula** ([lib/aulas/holidays.ts](lib/aulas/holidays.ts), puro e testado;
  `org_holidays` para os da academia; leitura em `features/aulas/holidayQueries.ts`). Os
  nacionais são CALCULADOS (os fixos da lei + Sexta-feira Santa pela Páscoa), não gravados:
  valem para todo ano sem ninguém cadastrar. Carnaval e Corpus Christi ficam de fora de
  propósito (ponto facultativo): a academia que fecha marca o dia, como o feriado da cidade.
  `generateGrid` tira as datas de feriado das linhas, e com isso das DUAS metades: não cria e
  não reabre (antes o feriado cancelado à mão voltava na geração seguinte), devolvendo
  `holidaysSkipped` para a resposta do admin. A geração de UMA data apontada pelo admin
  (`generateGridDay`/`Date`/`Class`) não pula em silêncio: devolve `holiday` e a tela pergunta
  "gerar mesmo assim?" (`useGenerateWithHoliday`), chamando de novo com `evenIfHoliday` →
  `includeHolidays`. Day use e torneio não passam por aqui e são criados normalmente no
  feriado. No calendário do painel (`AdminCalendar`) o feriado sai da conta de "a gerar"
  (`getAdminMonth` zera `pending`), e a ficha do dia mostra o feriado com "Gerar aulas mesmo
  assim", "Não é mais feriado" (só o da academia: o nacional é código) ou, em dia comum
  futuro, "Marcar este dia como feriado" (`markHoliday`), que pode cancelar as aulas já
  geradas pelo `setSessionCancelled` de sempre (estorno, cota isenta, aviso). Marcar não
  cancela sozinho porque aula já gerada pode ter reserva paga. A agenda do aluno marca o dia
  (`ArenaWeek` recebe o mapa da semana; `ArenaCalendar` recebe as linhas de `org_holidays` de
  uma janela larga e calcula os nacionais de cada mês no cliente, sem consulta na troca de mês).
- **Recesso da arena** (período fechado, ex.: férias coletivas; Configurações › Aulas e presença ›
  "Recesso da arena", só dono). É um registro (`org_recesses`, máx. 120 dias) que se EXPANDE em uma
  linha de `org_holidays` por dia com `recess_id`, então toda leitura de feriado já o respeita sem
  tela nova: `generateGrid` não cria nem reabre aula no período, a agenda do aluno marca o dia
  ("Recesso · nome") e o aluguel libera a projeção da turma. Dia que já era feriado da academia
  não é duplicado nem apagado ao desfazer. Criar (`createRecess`, `features/aulas/recessActions.ts`)
  cancela as aulas JÁ geradas pelo mesmo estorno do cancelamento avulso (`refundSessionBookings`),
  em lote ([features/aulas/recessCancel.ts](features/aulas/recessCancel.ts), não `'use server'`):
  idempotente (só toca em `scheduled`), com orçamento de 40 s e retomável pelo botão "Continuar
  cancelamento" (`continueRecess`). Diferença do cancelamento avulso: **um aviso por aluno**, com o
  período, em vez de um por aula (dedupe por título+corpo entre passadas). Aula de HOJE ainda
  `scheduled` é cancelada mesmo que o horário já tenha passado (aula que aconteceu já está
  `completed` e não entra; decisão do dono: quem reservou recebe o crédito). **Desfazer o recesso não reabre as aulas**: a próxima "Gerar semana"
  reabre as canceladas (e devolve aos fixos, como sempre). Day use, torneio e aluguel já marcados não
  são cancelados. Migração `20261224120000_org_recesses.sql` antes do deploy (a leitura de feriado
  degrada sem a coluna `recess_id`, mas a tela de recesso não).
- Reabrir devolve a aula aos alunos **fixos** e só a eles, apagando as reservas
  marcadas com `session_bookings.cancelled_by_session` para
  `reconcileAllActiveEnrollments` recriá-las — é ele que revalida capacidade,
  férias, cota e pendência de check-in. Quem pagou com crédito não volta (o crédito
  já foi estornado; re-debitar pode falhar) e é convidado por notificação. O filtro
  é `cancelled_by_session`, **nunca** `admin_waived`: essa coluna também marca o
  aluno que o professor tirou daquela data, e ressuscitá-lo desfaria uma decisão da
  academia
- **Day use tem o mesmo par molde→instância das aulas**, com uma diferença deliberada:
  `dayuse_recurrences` é o horário fixo semanal e `dayuse_slots` a data reservável, gerada
  por `generateDayUse` ([features/dayuse/generation.ts](features/dayuse/generation.ts)) na
  mesma passada do cron `weekly-grid-generation` (o Hobby da Vercel só dá um cron diário),
  mas em varredura PRÓPRIA — o laço da grade só entra em academia com `grid_auto_enabled`,
  e pendurar o day use ali faria a recorrência não gerar para quem monta a grade na mão.
  Horizonte rolante de 28 dias, sem marca d'água: a idempotência vem do índice único
  `(organization_id, court, date, start_time)`. **Data removida NÃO é ressuscitada pela
  geração seguinte** — o oposto de `generateGrid`, porque no day use remover uma data é
  decisão explícita da academia (feriado, quadra em manutenção). Aquele índice cobre slot
  inativo também, então `createDayUseSlot` REATIVA o horário removido em vez de inserir
  outro. Desligar a recorrência recolhe as datas futuras que ela gerou (`recurrence_id`),
  menos as que já têm reserva — apagá-las mataria reserva paga em silêncio.
- **Day use tem página pública própria** (`/d/[id]`, em `app/(public)/d/[id]/`, liberada em
  `middleware.ts`): é o link que a arena manda no WhatsApp, e a lista da página da arena
  aponta para lá em vez de mandar visitante para `/cadastro`. Quem não tem conta reserva
  criando uma na hora (`/d/[id]/cadastrar`), e essa conta é **só do aplicativo**: o formulário
  não manda `org_invite_code`, então `handle_new_user` cria perfil com ZERO memberships. Por
  isso `bookDayUse` **não** cria vínculo (o `upsert` de `athlete` que existia foi removido —
  ler a própria reserva nunca dependeu de membership, `dayuse_bookings_select` é
  `student_id = auth.uid()`), a Liga só credita quem É da academia, e o estado "sua reserva"
  mora na própria página pública, porque o avulso não tem `/home`. Isto contradiz de propósito
  o que o cabeçalho de `20260810000200_signup_without_org.sql` previa ("reserva de day use →
  membership athlete"); o torneio (`registerExternal`) continua criando vínculo, e a
  divergência entre os dois fluxos é conhecida.
- **Página de day use** (`dayuse_pages`, link `/dayuse/[slug]`, liberado em `middleware.ts`) é a
  capa que agrupa as datas de UM day use ("Day Use de Verão"), no mesmo desenho do evento de
  torneio (`tournament_events` → `/e/[slug]`): nome, slug global, descrição, flyer no bucket
  `dayuse-images` e `is_published`. A página é só a capa: reserva, pagamento, parceiro e lista
  do quiosque continuam na DATA, e cada card leva a `/d/[id]`, que ganhou o "Todas as datas de…"
  de volta (só para página publicada). A data aponta para a página (`dayuse_slots.page_id`) e a
  recorrência também (`dayuse_recurrences.page_id`): `generateDayUse` copia o `page_id` do
  molde para a data NOVA, e `setDayUseRecurrencePage` leva junto as datas futuras já geradas —
  senão as próximas quatro semanas, que são as que a arena divulga agora, ficariam de fora.
  Publicar exige data futura ativa vinculada. Admin em `/admin/grade/dayuse`
  (`DayUsePagesPanel`, recolhido; `DayUsePagePicker` em cada data e recorrência). A página
  pública mostra a capa inteira (mesmo motivo de `/e/[slug]`), as datas antes da descrição e
  vagas/lotado pela régua de ocupação de sempre (`hold_until`), com a lógica pura em
  [lib/dayuse/pageView.ts](lib/dayuse/pageView.ts). Na vitrine da arena (`/arenas/[slug]`,
  `getArenaShowcase().dayUsePages`) cada página publicada com data futura vira cartaz
  (`DayUsePageTeaser`, o mesmo formato do `EventTeaser`), e as datas que estão num cartaz
  **saem** da lista solta de day use — o mesmo motivo de o torneio dentro de evento não
  aparecer solto. Página em rascunho não esconde nada: as datas dela seguem na lista.
- Preço de day use: `dayuse_slots.price_cents` nulo herda `system_settings.day_use_price`.
  **O preço é o preço** — `dayUseChargeCents` ([lib/dayuse/dayUseKind.ts](lib/dayuse/dayUseKind.ts))
  não é mais condicionado a "consigo cobrar no app". Já foi, e o resultado apareceu em uso
  real: o admin definia R$ 20 e TODA tela, inclusive o link do aluno, dizia "Gratuito".
  O que varia é **como se paga** (`resolveDayUsePaymentMethod`): carteira, Checkout Pro,
  PIX na chave da arena ou **`on_site`** — pagar na porta, que é o caso mais comum e era
  justamente o que virava "gratuito". `on_site` confirma a reserva na hora e deixa um
  `payments` pendente com `gateway: 'on_site'` para o admin dar baixa (`markDayUsePaidOnSite`)
  na tela do day use. `dayUsePriceView` devolve `payOnSite` para a tela dizer "pago na arena"
  em vez de "gratuito"; "Gratuito" passou a significar só preço zero.
- **ONDE se paga é escolha da academia, por horário** (`dayuse_slots.payment_timing` e
  `dayuse_recurrences.payment_timing`, `'on_booking' | 'on_site'`, default `on_site`):
  "Pagar na inscrição" ou "Pagar na arena", nos três formulários do admin (criar data,
  recorrência, editar). Antes disso o app **deduzia** da configuração — tinha PIX ou gateway,
  cobrava na inscrição —, e deduzir erra nas duas direções: a arena que tem chave PIX mas
  cobra na porta prendia o aluno num pagamento indesejado, e quem quer receber antes não
  tinha como exigir. A escolha vem **antes** da configuração em `resolveDayUsePaymentMethod`:
  `on_site` não abre cobrança online nem com Mercado Pago conectado. A configuração entra
  como **teto**: pedir `on_booking` sem forma de receber cai para `on_site` com
  `dayUsePriceView().needsSetup` ligado — a tela do admin avisa em vez de a reserva quebrar na
  frente do aluno. Nunca leia `slot.payment_timing` cru numa tela; use
  `dayUsePriceView().timing`, que é o efetivo. O aluno lê isso em toda superfície (link
  público, modal da agenda, card de `/agendar/dayuse`, vitrine da arena e mensagem de
  WhatsApp), com `PAYMENT_REFUND_PROMISE` ao lado quando paga adiantado: quem paga antes de
  jogar precisa ler que day use cancelado devolve o dinheiro pelo PIX informado.
- **Não pagar tem três saídas para o admin**, todas na tela do day use: cobrar por WhatsApp
  (mensagem pronta em `AttendeeRow`), recusar o comprovante (`rejectDayUseReceipt`, só quando
  existe comprovante) e **cancelar a inscrição por falta de pagamento**
  (`cancelDayUseBookingAsAdmin`). A terceira existe porque as duas primeiras não cobriam o
  caso mais comum — reservou, nunca pagou e nem comprovante enviou: não havia comprovante a
  recusar, e a vaga ficava presa até o horário passar. Ela também alcança a reserva
  `confirmed` de pagamento na arena, e passa por `openRefundForBooking` pelo mesmo motivo da
  recusa: o aluno pode ter abatido crédito da carteira antes de parar de pagar o resto.
- **Pagamento de day use tem MÉTODO e prazo por método** (`dayuse_bookings.payment_method`
  + `hold_until`, regras em [lib/dayuse/paymentMethod.ts](lib/dayuse/paymentMethod.ts)):
  `mercadopago` segura a vaga 30 min (o webhook confirma em segundos) e `pix_manual` segura
  **24h**, porque ali o gargalo é humano — a arena confere comprovante quando abre o painel.
  Os 30 min eram cravados dentro de `book_dayuse_atomic`; virar coluna deixou o prazo
  consultável e corrigível. **Toda leitura de ocupação filtra `hold_until > now()`**, nunca
  `booked_at`: contar por `booked_at` tiraria a reserva de PIX manual da contagem em 30 min e
  a vaga seria vendida duas vezes. `canCharge` de `getDayUsePricing` passou a incluir a chave
  PIX da academia — antes disso, arena com venda ligada, preço definido e só PIX entregava day
  use **de graça**. Recusar um comprovante passa por `openRefundForBooking` de propósito: o
  pagamento nunca virou `paid`, então nenhum estorno PIX abre, mas a parte que o aluno tinha
  abatido da carteira volta para ele.
- **Day use por Wellhub/TotalPass** ([lib/dayuse/partnerCheckin.ts](lib/dayuse/partnerCheckin.ts)).
  A arena liga cada parceiro em Financeiro › Planos (`system_settings.day_use_partners`,
  "wellhub,totalpass"); ligado, todo day use **pago** oferece "Usar Wellhub/TotalPass" ao lado
  do reservar, nas três telas (`PartnerBookButtons`), com o aviso de que check-in recusado vira
  cobrança na arena. A reserva vai com `payment_method` = o parceiro: nasce `confirmed`, **sem
  `payments`** e sem tocar na carteira — quem paga é o app do parceiro, então não há estorno a
  abrir e o aviso de cancelamento usa `paidCents = 0`. O que falta é o quiosque validar:
  `partner_checkin_at` via `markDayUsePartnerCheckin`, ou "Não passou: cobrar"
  (`convertPartnerBookingToOnSite`), que troca o método para `on_site` e abre o `payments`
  pendente pelo preço do day use, caindo no "Marcar como pago" de sempre. `bookDayUse` revalida
  com a MESMA `partnerOptionsFor` da tela — sem isso, chamar a action com `partner` reservaria
  day use pago de graça em arena que não aceita parceiro. `partner_checkin_by` não tem FK de
  propósito: uma segunda FK de `dayuse_bookings` para `profiles` deixaria ambíguo o embed
  `profiles(...)` das telas, e o PostgREST recusa a consulta inteira. Não confundir com
  `memberships.partner`, que é o eixo de cobrança das AULAS (webhook do parceiro).
- **Carteira (crédito em DINHEIRO)**: `wallet_transactions` é a verdade e `wallets.balance_cents`
  o cache, mesmo par de `credit_transactions`→`memberships.credits_balance` — mas conta reais,
  não aulas. Escrita **só** pela RPC `wallet_apply` (o `select ... for update` nela é o que
  impede duas compras simultâneas de gastarem o mesmo saldo). Chaveada por
  `(organization_id, student_id)` e **não** em `memberships`, porque o avulso do day use não
  tem vínculo e precisa de saldo igual. Índice parcial por origem torna o lançamento
  idempotente; devolver um débito usa a origem com sufixo `:reversal`, senão o
  `on conflict do nothing` engoliria a devolução. **Crédito em dinheiro não vence** (é valor
  pago), ao contrário do crédito de aula. Divisão saldo/gateway em `splitWithWallet`
  ([lib/wallet/wallet.ts](lib/wallet/wallet.ts)) — tela e cobrança saem dela.
- **Gastar o crédito**: day use, compra de aula avulsa e inscrição de torneio. O abatimento é
  **parcial só no day use** e **tudo-ou-nada** nos outros dois, e a diferença não é capricho:
  a reserva de day use expira em 30 min e `expireStalePendingDayUse` devolve o saldo ao
  expirar. Pagamento de aula avulsa ou de inscrição pendente **não expira nunca** — debitar
  parte e o aluno abandonar o checkout deixaria o dinheiro preso sem nada que o devolvesse.
  Os dois caminhos com saldo reusam a MESMA RPC do caminho pago
  (`record_checkout_credit_purchase`, `record_tournament_entry_checkout_payment`) com
  `gateway: 'wallet'`; reimplementar a concessão abriria espaço para os caminhos divergirem.
  No torneio, o saldo só é gasto pelo **próprio pagador logado**: o token de `/p/[token]` é
  credencial de portador, e quem o tem pode pagar com o dinheiro dele, não com o crédito
  guardado de outra pessoa. Compra paga com saldo **não passa pelo gateway**, então não gera
  `marketplace_fee` — a plataforma não fatura sobre ela.
- **Estorno de day use** (`dayuse_refunds`, um por reserva): cancelamento **da arena** devolve
  sempre; **do aluno**, só dentro da janela (`system_settings.dayuse_refund_window_hours`,
  default = a mesma da aula), reusando `canCancelWithRefund` — duas réguas de "cancelei em
  tempo" fariam o aluno descobrir a diferença no bolso. A regra pura está em
  [lib/dayuse/refundRules.ts](lib/dayuse/refundRules.ts) e a abertura em
  `openRefundForBooking` ([features/dayuse/refunds.ts](features/dayuse/refunds.ts)),
  idempotente pela unicidade de `booking_id`. `amount_cents` cobre só o que entrou por
  **gateway**: o que foi pago com carteira volta para a carteira na hora. Mover dinheiro segue
  humano — o admin anexa o comprovante, o aluno recebe push e **confirma**; nada de chamar a
  API de refund do gateway. **Só o aluno** troca PIX por crédito, e só enquanto `pendente`.
  `deactivateDayUseSlot` passa por `cancelDayUseSlotBookings`: antes ela só marcava
  `is_active = false` e deixava reserva paga órfã, sem aviso e sem devolução.
- `enrollments` = fixed weekly schedule; `session_bookings` = per-session bookings (extra, makeup)
- **Fila de espera é entrada AUTOMÁTICA.** Vaga aberta → `promoteFromWaitlist`
  ([features/aulas/waitlistActions.ts](features/aulas/waitlistActions.ts)) coloca o primeiro
  da fila na aula pela porta normal (`bookSessionAs`, com `orgId` explícito porque a promoção
  roda sem usuário logado) e avisa por in-app/push/e-mail; quem ficou na frente recebe "virou
  o primeiro", **uma vez só** (`waitlists.first_notified_at`). Não existe mais o aviso de
  "abriu vaga" para a fila inteira. Três travas sustentam o desenho: **corte de 1h** antes do
  início ([lib/aulas/waitlistPromotion.ts](lib/aulas/waitlistPromotion.ts)) — promover quem
  não vai ver o aviso em tempo enche a turma no papel e esvazia na quadra, e 1h é a mesma
  janela de `BOOKING_GRACE_MINUTES`, o prazo que o aluno tem para sair sem penalidade;
  **entrar na fila exige poder entrar na aula** (`resolveStudentClassAccess`), senão dava
  para ficar na fila com dívida e descobrir só na promoção; e **quem deixou de poder entrar
  é removido da fila com aviso do motivo** — remover em silêncio deixaria a pessoa esperando
  para sempre por uma vaga que nunca viria. A ordem da fila é `joined_at`, nunca a coluna
  `position` (que não é recalculada). O convite manual por WhatsApp do professor
  (`WaitlistPanel`) continua existindo para quem foi barrado ou está fora do corte de 1h.
- **`resolveStudentClassAccess`** ([features/aulas/classAccessQuery.ts](features/aulas/classAccessQuery.ts))
  é a única coleta de dados de "esse aluno pode entrar nesta aula?" — plano, cota, teto
  diário, dívida, pendência de check-in, férias, cadastro inativo. Usada em três momentos que
  têm de concordar: reservar, entrar na fila e ser promovido pela fila. A regra em si continua
  pura em `resolveClassAccess` ([lib/utils/accessRules.ts](lib/utils/accessRules.ts)).
- **Sem plano e sem crédito: pagar depois é escolha da academia**
  (`system_settings.pay_later_booking_enabled`, em Configurações › Cobrança; `isPayLaterAllowed`
  em `features/aulas/quotaSettings.ts`). O último degrau de `resolveClassAccess` é
  `grant: 'debt'` (entra e a avulsa nasce na presença); com a chave em `false` ele vira
  `denied: 'needs_plan_or_credit'` (`NEEDS_PLAN_OR_CREDIT_MESSAGE`). Chave **ausente = ligada**:
  todo aluno novo nasce `payment_type = per_class` e há academia que vive de cobrar a avulsa
  depois, então desligar por padrão travaria o agendamento delas. Desligada, as aulas seguem
  no calendário para todos, só o "entrar" pede plano ou crédito. Não vale para a volta à aula
  fixa (`skipCostAxes`, já paga pela matrícula) nem para o admin adicionando aluno
  (`addStudentToSession` chama `resolveClassAccess` sem a chave). `buildClassRules` diz a regra
  ao aluno sem plano nos dois casos.
- **Aula experimental cria acesso e vale uma por CPF** (vitrine `/arenas/[slug]`, action
  `createTrialBooking` em `app/arenas/[slug]/actions.ts`, regras puras em
  [lib/arenas/trialForm.ts](lib/arenas/trialForm.ts) e [lib/arenas/trialSchedule.ts](lib/arenas/trialSchedule.ts)).
  A grade mostrada é a das `class_sessions` já geradas (14 dias, `getTrialSchedule`), por dia,
  no horário DAQUELA data (`resolveSession`) e com a aula lotada **na lista**, marcada "Lotado":
  esconder fazia a grade do visitante parecer outra. Visitante cria a conta no próprio
  formulário (nome, e-mail, WhatsApp, sexo, CPF, senha; `admin.createUser` com
  `email_confirm: true` e login na hora); logado só informa o CPF. Ganha membership `student`
  **sem plano** (atleta vira aluno) e a aula vira reserva normal (`book_session_atomic`), com
  `payments` `type: 'trial'` de R$ 0, a mesma pré-declaração da experimental do admin, que é
  o que impede a presença de virar avulsa em aberto. `trial_bookings` ganhou `cpf` e
  `student_id`: índices únicos parciais (org, cpf) e (org, student_id), cancelada fora,
  seguram a corrida, e a linha é gravada ANTES da reserva por isso. A checagem também pega
  e-mail (as experimentais antigas só têm e-mail) e recusa quem já tem reserva na academia.
  A chamada mostra a tag **EXPERIMENTAL** para quem tem `trial_bookings` daquela sessão, sem
  o aviso de "sem plano/crédito"; a experimental posta pelo admin (`reason: 'experimental'`)
  grava a mesma linha. "Excluir" no painel cancela a reserva, apaga a aula grátis e libera o
  CPF; a conta fica. Linha antiga (`student_id` nulo) não tem reserva e ocupa vaga por fora:
  por isso a contagem da vitrine e o teto passado à RPC descontam só essas.
- Students with `memberships.partner: 'wellhub' | 'totalpass'` get check-ins via webhook (not manual). O eixo parceiro saiu de `payment_type` na migração `20260715000000_membership_partner_axis.sql` — `payment_type` hoje só distingue `subscriber` de `per_class`
- **Check-in Wellhub pelo app, com print** ([lib/checkin/appCheckin.ts](lib/checkin/appCheckin.ts)).
  Para a arena SEM a integração do Wellhub: o check-in do aluno nunca chegava ao sistema. Vale
  com três condições (`resolveAppCheckin`): chave `system_settings.wellhub_app_checkin_enabled`
  ligada em Configurações, integração Wellhub (`org_integrations`) **não** conectada — conectada,
  o webhook já faz o check-in e um segundo caminho duplicaria o dia — e aluno com
  `memberships.partner = 'wellhub'`. O aluno usa o `AppCheckinCard` da `/home`, e o print é
  obrigatório: é reduzido no navegador (`lib/utils/compressImage.ts`, porque server action aceita
  1 MB e a Vercel corta em 4,5 MB) e sobe por service role no bucket **privado**
  `checkin-receipts`. O registro passa pelo MESMO `recordResolvedCheckin` do webhook
  (`validation = 'app'`): marca presença na aula reservada, dá baixa em pendência e conta na meta.
  Um por dia, por qualquer caminho, e `external_ref = app:<aluno>:<dia>` trava a corrida.
  **O print é lido automaticamente e de graça**: OCR com Tesseract no próprio servidor
  (`receiptReader.ts`, `tesseract.js` + o modelo `@tesseract.js-data/por` do node_modules —
  nada de API paga nem chave). São duas passadas, porque a tela tem texto claro sobre o rosa e
  escuro sobre o branco: a imagem invertida em cinza (via `sharp`) lê o título e o logo, a
  original é a segunda chance para o cartão. O texto é interpretado com padrões tolerantes a
  erro de OCR (`receiptText.ts`: "Checlctin confirmado", "11h38 + 4 out") e julgado por regras
  puras (`receiptCheck.ts`): tela "Check-in confirmado", data e hora do CARTÃO (nunca o relógio
  da barra de status), data de HOJE, hora não futura e **posterior ao último comprovante do
  aluno** (`receipt_taken_at`). `next.config.js` mantém `tesseract.js` fora do webpack
  (`serverComponentsExternalPackages`, ele sobe um worker_thread) e leva para a função da `/home`
  (`outputFileTracingIncludes`) o modelo de português **e os `.wasm` do motor** — o rastreador da
  Vercel não enxerga nenhum dos dois, e sem o `.wasm` o leitor não sobe e NÃO dá erro: o primeiro
  deploy ficou com o check-in girando sem fim. A análise tem de caber em **10 s** (requisito da
  arena): a leitura tem teto de 6 s (`READ_BUDGET_MS`; estourou, o check-in entra como "conferir"
  e o leitor é descartado), o worker é reaproveitado entre envios na função quente (subir custa
  ~1,2 s, ler ~0,5 s), a imagem vai a 600 px de largura antes do OCR, a segunda passada só roda se
  sobrar tempo, e a action dispara a leitura antes das consultas ao banco. `maxDuration = 20` na
  `/home` só evita o corte na partida a frio.
  No vitest o teste que roda o OCR de verdade precisa de `// @vitest-environment node`: no
  jsdom o tesseract.js tenta carregar o worker por URL. O mesmo arquivo reenviado cai pelo hash
  (`receipt_sha256`, único por academia). Reprovado não vira check-in; academia com nome
  diferente no print entra como `receipt_status = 'review'` (o nome é procurado no texto todo, e
  palavras genéricas como "beach" não contam), e OCR que falhou também — o aluno nunca fica
  travado por falha nossa. O admin confere só os "Conferir" na fila de `/admin/wellhub`
  (`AppCheckinReviewList`), e "Excluir" (`deleteAppCheckin`) desfaz a presença marcada por aquele
  check-in, mas não reabre pendência baixada por ele.
- **Página Parceiros** (`/admin/wellhub`, antes "Controle Wellhub"; a rota ficou porque ~20 links apontam
  para ela): abas **Wellhub | TotalPass** por `?parceiro=` (ausente ou desconhecido abre Wellhub). Cada
  aba tem os KPIs e a fila só do parceiro (`getWellhubOverview(..., partner)`), a situação da integração
  (conectada, ambiente, último check-in; `features/checkin/partnerPageQueries.ts`) e **"Check-ins sem
  aluno"** (`pending_checkins` com o NOME do payload, `partnerMemberName`, e o botão de vincular, que
  grava o código na ficha: os próximos check-ins da pessoa entram sozinhos). Essa fila saiu de
  Integrações, que ficou só para conectar as chaves. O "Notificar todos" cobra a academia inteira (os dois
  parceiros) e por isso conta fora da aba. O print do Wellhub segue só na aba Wellhub.
- **Código do aluno na TotalPass é gravado e buscado em MAIÚSCULAS** (`normalizePartnerId(raw, partner)`):
  o evento traz `EQ2B3FBK` e o Postgres diferencia caixa; o Wellhub (token numérico) não muda.
  Migração `20261218130000_totalpass_id_upper.sql` corrige os já gravados.
- **Mensalista ativo informa o código, mas só REGISTRA check-ins** (`partnerLinkPatch`,
  `lib/checkin/partnerLink.ts`): grava `wellhub_id`/`totalpass_id` e **não** `memberships.partner`.
  Gravar `partner` o faria entrar pelo parceiro em vez do plano e gerar pendência de check-in
  (`ensureMissedCheckin` só age com `partner`), cobrando duas vezes. Vale no autoatendimento
  (`selfSetPartnerId`) e ao vincular da fila (`resolvePendingCheckin`). O webhook casa pela coluna do
  código, independente de `partner`.
- **TotalPass: reconectar atualiza o webhook.** A TotalPass aceita UM webhook CHECKIN por academia; o
  create de quem já tem responde 400 "already exists" e `createTotalpassWebhook` cai no
  `PUT /partner/webhook/update`. O webhook cadastrado usa `getSiteUrl()` (`NEXT_PUBLIC_SITE_URL`): tem de
  ser o endereço FINAL, `https://www.arenahub.website`. O apex responde 308 e a TotalPass não segue
  redirecionamento. Integração homologada em 18/12/2026 (contrato em dev.totalpass.com).
- **Parceiro é o caminho PADRÃO, não o único.** Em `resolveClassAccess` a escolha
  explícita do aluno (`preferCredit`) passa à frente de `partner`: quem tem
  Wellhub/TotalPass **e** crédito avulso decide, no modal da aula, se gasta o check-in
  ou 1 crédito. Sem escolher nada ele entra pelo parceiro, de graça — o cartão do
  parceiro nasce selecionado, porque crédito gasto por engano é dinheiro do aluno. A
  ficha só pergunta quando os dois caminhos existem (`canChoosePayment`), e
  `paymentDefault` diz qual nomear no cartão de cima; para parceiro o rótulo é
  "Check-in Wellhub", nunca "aula do plano". A consequência que **precisa** andar
  junto: `ensureMissedCheckin` não abre pendência quando a reserva daquela sessão tem
  `credit_used` — a aula já foi paga, e cobrar o check-in que faltou cobraria duas
  vezes. O parceiro segue isento de cota e de teto diário, e as negações de situação
  (inativo, dívida, pendência, férias) continuam valendo antes de tudo
- Dependents (`is_dependent: true`) link to a `parent_id` who handles payment
- Aluno **sem e-mail** é cadastro gerenciado pela academia: linha em `profiles` com UUID
  próprio, sem usuário de auth (a FK para `auth.users` caiu em `20260626000300`), e sem login.
  É o mesmo mecanismo do dependente, sem responsável — o caso da criança que não tem e-mail
  nem telefone. Converter depois em conta com login **não é possível** hoje: `createUser` não
  aceita id, então virar login significaria outro id e repontar todo o histórico. Quem tem
  e-mail deve ser cadastrado com ele.
- **WhatsApp é obrigatório nos três cadastros feitos pela própria pessoa** (`/cadastro`,
  `/t/[id]/cadastrar`, `/d/[id]/cadastrar`): é por ele que a arena manda senha, cobrança e
  aviso de horário, e quem chega pelo link do torneio não abre o app todo dia. Validação e
  máscara em [lib/utils/phone.ts](lib/utils/phone.ts) (`parseWhatsApp` / `formatWhatsApp`);
  o número vai para `profiles.phone` pelo metadata do `signUp`, já formatado. Exige DDD e
  aceita fixo de 10 dígitos (WhatsApp Business). A trava é só no cliente, porque o `signUp`
  é chamado do navegador; contas antigas sem telefone continuam existindo.
- `memberships.age_group` (`'adult' | 'kids'`, default `adult`) é a leitura da academia sobre
  o aluno; `classes.type` é a da turma. Cruzar os dois (`lib/aulas/ageGroup.ts`) só **avisa** —
  nunca bloqueia, porque o adolescente na turma de adultos é caso legítimo. Não confundir com
  `setStudentType()` (`features/checkin/actions.ts`), que é o eixo cobrança/parceiro
- `memberships.archived_at` é a **exclusão lógica do aluno por academia** (null = ativo).
  Não confundir com `contract_active`, que é "assinatura ativa" — misturar as duas faria
  reativar a mensalidade ressuscitar um cadastro excluído. Inativar (`features/aulas/archiveStudent.ts`)
  encerra matrículas fixas, cancela reservas futuras com estorno e **cancela a assinatura
  via `adminCancelStudentPlan`** — nunca por update direto, porque aquela função cancela a
  preapproval no Mercado Pago primeiro; sem isso o responsável seguiria sendo cobrado.
  Crédito NÃO é zerado (é valor pago, e a ação é reversível). Toda listagem de aluno filtra
  `archived_at is null`; as exceções deliberadas são a ficha do aluno e a lista de dependentes
  do responsável, que precisam mostrar o inativo para dar caminho de reativação, e o mapa de
  memberships da chamada, porque aula passada continua listando quem saiu. A trava de
  agendamento mora em `resolveClassAccess` (`denied: 'archived'`, antes de parceiro e crédito)
  — necessária porque o crédito guardado, sozinho, concederia acesso.
- Presença tem três origens (`attendance.source`): `manual` (professor na chamada), `wellhub`/`totalpass` (webhook do parceiro) e `self` (aluno confirma pelo app). A confirmação do aluno é gravada em `self_checkins` com a evidência de GPS e só vira `attendance` quando `validated`; `pending` espera o professor aprovar. Ver [docs/superpowers/specs/2026-08-03-confirmacao-presenca-aluno-design.md](docs/superpowers/specs/2026-08-03-confirmacao-presenca-aluno-design.md)

- RLS: policy nenhuma chama `auth.uid()` cru nem `is_org_admin(coluna)` — as duas rodam **por linha**. A forma correta é `(select auth.uid())` e `organization_id in (select auth_admin_org_ids())`, que viram InitPlan (uma avaliação por statement). A migração `20260809000000_escala_rls_e_indices.sql` converteu as existentes e a verificação está no cabeçalho dela; policy nova já deve nascer assim. Medido em 300k linhas: 1.320ms → 44ms.

Migrations live in `supabase/migrations/` and must be applied via `supabase db push`.

### Retrospectiva 2026

Cartões verticais estilo "Wrapped" com a frequência do aluno (`/retrospectiva`) e o equivalente para
o dono (`/admin/retrospectiva`); cada cartão vira um PNG 1080x1920 para o Stories. Sem tabela e sem
retrato congelado: tudo é calculado ao abrir, de `attendance`, `self_checkins` e `checkins`
([features/retrospectiva/queries.ts](features/retrospectiva/queries.ts)), por funções puras de
[lib/retrospectiva/](lib/retrospectiva/). Só a fase 1 (frequência) existe; Liga, torneio e day use
são a fase 2. Spec: [docs/superpowers/specs/2026-12-08-retrospectiva-2026-design.md](docs/superpowers/specs/2026-12-08-retrospectiva-2026-design.md).

- **Janela e título** ([lib/retrospectiva/period.ts](lib/retrospectiva/period.ts)): de
  `ATTENDANCE_TRACKING_START` (22/07/2026, a MESMA constante dos relatórios: `RETRO_WINDOW_START` a
  reexporta) até o menor entre hoje (BRT) e `RETRO_YEAR_END` (31/12). Antes do corte a frequência não
  era rastreada (ninguém conferiu aquelas aulas), então contar para trás seria chute. Por isso o
  título é **"Seu 2026 na {arena}"** e a legenda diz o período ("22 jul a 8 dez"), nunca "seu ano":
  a base começa em julho. A regra vale para todo texto que o aluno lê, inclusive o convite do card
  da `/home` (`RetroEntryCard.test.tsx` barra a palavra "ano" no card).
- **Três números, três definições.** *Presenças* = `attendance.status = 'present'`, de qualquer
  origem. *Check-ins* = `self_checkins` `validated` + `checkins` de parceiro (Wellhub/TotalPass), um
  por linha, **com ou sem aula ligada** (em produção, 555 de 802 check-ins de parceiro não têm aula e
  nunca viram presença). *Treinos* = **dias distintos** com ao menos um dos três: duas linhas no
  mesmo dia são UM treino (check-in e presença da mesma aula somariam duas vezes), a mesma régua de
  `countDistinctCheckinDays` na home. `self_checkins` não tem data e usa a da aula. Na arena,
  `treinos` soma os de cada aluno (aluno-dia) e "alunos que treinaram" inclui quem foi arquivado depois.
  Presença e confirmação em sessão `cancelled` ficam fora (`.neq('class_sessions.status', 'cancelled')`
  nas duas leituras com join de sessão, como nos relatórios; eram 2 das 1.296 presenças da janela). O
  enum `attendance_status` tem `late`, mas nenhuma linha o usa (só `present` e `absent`, conferido
  na base real): `status = 'present'` é a definição inteira.
- **Piso só para o aluno:** `MIN_TREINOS = 3`. Abaixo dele a `/home` não mostra a porta, a página diz
  "Faltam N treinos" e a imagem dá 404. O painel do dono NÃO tem piso. A sequência de semanas só
  vira destaque com `MIN_STREAK_WEEKS = 2`.
- **Porta na `/home`** (`RetroEntryCard`): até `ENTRY_UNTIL` (31/01/2027) e acima do piso
  (`shouldShowEntry`). Passada a data, `getRetroEntryTreinos` nem toca o banco e a rota segue
  respondendo. É enfeite: se a leitura falhar, a home sai sem o card e o erro vai para o log.
- **A imagem se autentica sozinha** (`app/api/retrospectiva/card/[kind]/route.tsx`): o matcher de
  [middleware.ts](middleware.ts) exclui `/api`, então o 401 é a primeira coisa, antes de qualquer
  leitura. A URL não leva id de aluno (só o `kind`): a identidade vem da sessão, e mexer na URL não
  troca de quem é a imagem. `?escopo=arena` (valor exato) exige dono (403); sem ele é o do próprio
  aluno (404 abaixo do piso), e o `kind` tem de existir no deck do escopo. O `ImageResponse` sai com
  `public, immutable` por um ano, o oposto do que serve a uma imagem pessoal: a rota lê o corpo
  dentro do `try` e reembala com `Cache-Control: private, max-age=60` e **`Vary: Cookie`**: a URL é a
  mesma para toda conta e toda academia, e a sessão e a academia ativa moram em cookie, então sem o
  Vary um celular compartilhado servia o cartão da conta anterior (ou da arena anterior) por até 60 s.
  **Esse cache é só do navegador; o custo é do servidor:** cada cartão pedido é uma renderização de
  PNG (Satori) mais uma leitura completa no banco, sem nada compartilhado entre cartões, e o deck
  aquece o atual e o próximo (uma passada são até seis pares). A imagem do dono é a mais cara, varre
  a arena inteira. Aceito na v1: os números mudam até 31/12. O que reduz o custo, por instância e sem
  estado compartilhado: a logo buscada fica lembrada por 10 min (falha, 2 min; até 20 URLs, em
  `logo.ts`), a logo que o Satori recusa é lembrada depois que a segunda tentativa sem ela dá certo
  (os pedidos seguintes renderizam uma vez só) e a rota tem `maxDuration = 20`. **Não existe limite de
  requisições por usuário no código:** quem está logado ainda pode repetir a rota em laço, e a proteção
  recomendada antes de divulgar é uma regra de rate limit do Vercel Firewall em `/api/retrospectiva/*`.
- **Fonte Sora.** O Satori só aceita fonte ESTÁTICA (TTF/OTF/WOFF), então os dois pesos estão em
  `lib/retrospectiva/fonts/` e `loadSoraFonts()` ([features/retrospectiva/fonts.ts](features/retrospectiva/fonts.ts))
  os lê com `fs`. O nome do arquivo sai de um template literal que o rastreador da Vercel não vê: sem
  a chave `'/api/retrospectiva/card/\\[kind\\]'` em `outputFileTracingIncludes`
  ([next.config.js](next.config.js)) a rota funciona no `next dev` e quebra no deploy. Os colchetes
  vão escapados porque é um glob (no Next 14.2.35 a forma sem barra também casa, e casaria até
  `/card/k`). **Como conferir**, depois de um `npm run build`:
  `grep -o "sora-latin-[0-9]*-normal.woff" ".next/server/app/api/retrospectiva/card/[kind]/route.js.nft.json" | sort -u | wc -l`
  tem de dar `2` (o `.nft.json` é uma linha só, então `grep -c` não serve). O nome da arena no
  cabeçalho é cortado por [features/retrospectiva/ellipsize.ts](features/retrospectiva/ellipsize.ts)
  com a tabela REAL de avanços da Sora 600, porque o `textOverflow` do Satori perde as reticências. A
  logo ([features/retrospectiva/logo.ts](features/retrospectiva/logo.ts)) é enfeite: falha vira "sem
  logo", e se o Satori a recusar ao desenhar (SVG sem `viewBox`) a rota tenta de novo sem ela.
- **Cores: azul-marinho e areia da plataforma, NUNCA a cor da arena cliente.** O cartão é da
  ArenaOrbi: fundo `#0b1b33` descendo para `#16305a`, brilho azul no canto, destaque em areia
  `#D9B98C` e texto em `#F3EDE2`. De `organizations.brand_color` não sai nada: `ArenaBrand` só leva
  nome e logo, e o PNG (`cardImage.tsx`) e a tela (`RetroCardView`, `gridStyle.ts`, `RetroStage`) usam os
  mesmos tons. Na tela os tokens `brand-*` seguem as variáveis do ancestral (o layout do aluno e o do
  admin as põem com a cor da academia), então `RetroCardView` e `RetroStage` repõem a escala padrão
  na própria raiz; sem isso o deck e a grade do dono herdavam o azul/verde/laranja da academia.
  Brilho de areia sobre o marinho sai cinza, por isso o canto é azul. O fim do degradê aparece em
  três lugares (`NAVY_DEEP` no PNG, `to-[#16305a]` no deck e na grade): mexer num pede mexer nos
  outros. Fora do cartão a cor da academia segue valendo (a porta `RetroEntryCard` na `/home`, os botões
  e a lista "Mais assíduos" do admin são do tema dela).
- **Logo da arena no topo do cartão** (`ArenaMark` em `cardImage.tsx`): a logo que a academia
  cadastra em Configurações (`organizations.logo_url`) abre o cartão, alinhada à esquerda, com 88 px de
  altura, e o **nome da arena vem EMBAIXO dela** (corpo 32, cortado por `ellipsize`). Sem logo, entra só
  o nome em texto, no corpo 42 (o cartão `treinos` e os demais não repetem o nome na manchete, então
  sem o nome a imagem não diria de qual arena é). Antes a logo substituía o nome. O cabeçalho com logo
  é ~16 px mais alto que o de só nome, e o pior caso (o `resumo` com nome de 60 letras) ainda deixa ~26 px
  até o rodapé, contra ~29 sem logo: `cardImage.test.tsx` mede isso nos pixels, com e sem logo, e
  `MARK_LOGO_HEIGHT`/`MARK_NAME_GAP`/`ARENA_NAME_SIZE_WITH_LOGO` não crescem sem medir de novo. A logo é enfeite e nunca derruba o cartão: URL
  fora do Storage, arquivo grande, tipo errado ou SVG que o Satori recusa viram "sem logo". Em
  produção 2 das 3 logos cadastradas são SVG, então `cardImage.test.tsx` cobre o SVG só com
  `viewBox`. SVG com `<text>` (fonte não convertida em curva) pode sair em branco no Satori, que não
  tem as fontes do sistema.
- **Rodapé de marca na imagem** (`BrandFooter` em `cardImage.tsx`): símbolo da cúpula, "ArenaOrbi"
  em duas cores e o slogan, em TODO cartão. A imagem circula no Stories e no WhatsApp sem a tela do
  app em volta, e sem isso ninguém sabe de onde ela veio. Nome e slogan saem de `lib/brand.ts`; o
  símbolo é um PNG de 6,5 KB embutido como data URI em
  [features/retrospectiva/brandMark.ts](features/retrospectiva/brandMark.ts), e **não** lido de
  `public/` com `fs`: o rastreador da Vercel não vê esse caminho (a mesma armadilha da Sora), então
  o arquivo funcionaria no `next dev` e sumiria no deploy. O rodapé tem ~85 px e a caixa do
  conteúdo (`overflow: hidden`) encolhe para dar lugar a ele; o `resumo` com a arena de 60 letras é o
  pior caso e sobra ~38 px até o rodapé. `cardImage.test.tsx` mede isso nos pixels: rodapé maior
  que o respiro faria o cartão cheio perder a última linha SEM erro nenhum.
- **Nome de aluno só na tela do dono, nunca em imagem:** `buildOrgCards` recebe só números, e os
  nomes existem apenas em `OrgRetro.topStudents` (a lista "Mais assíduos").
- **Palco do deck** ([features/retrospectiva/RetroStage.tsx](features/retrospectiva/RetroStage.tsx))
  sobe por portal para o `<body>`: no app instalado o `PullToRefresh` embrulha a página num `div`
  com `transform`, que vira o bloco de contenção do `position: fixed` (o palco media 375x40) e prende
  o z-index abaixo da `StudentBottomNav`. Como sai do `div` que carrega as variáveis `--brand-*`,
  `accentVars(DEFAULT_BRAND_COLOR)` (a escala padrão, areia da logo, e NÃO a da academia) é reposto na raiz. Aberto, a raiz do layout fica `inert` (modais
  `aria-modal`, como o InstallSheet, ficam de fora), o foco vai para o primeiro controle do deck e
  volta a quem o tinha na saída ([features/retrospectiva/stageIsolation.ts](features/retrospectiva/stageIsolation.ts)).
  O foco de entrada usa `focusSilently` ([features/retrospectiva/programmaticFocus.ts](features/retrospectiva/programmaticFocus.ts)):
  num documento novo o Chromium trata `focus()` de script como `:focus-visible`, e o deck leria isso
  como teclado, pausaria no cartão 1 e emolduraria a tela. **No app instalado o `PullToRefresh`
  remonta a página uma vez** (lido no código dele, não medido): o palco monta duas vezes e o
  aquecimento do cache das imagens pode rodar duas vezes. É inofensivo, o isolamento e o foco soltam
  e retomam limpos.
- **A visão do dono é grade, não deck:** `OrgRetroView` mostra os 5 cartões parados, cada um com o
  seu Compartilhar (`scope="arena"`), porque o dono escolhe o que postar. O deck dimensiona o cartão
  pela altura da janela e reserva ~144 px para os controles sobrepostos; numa caixa 9:16 de 224 a
  480 px isso cortava manchete e estatística em silêncio. `RetroCardView layout="grid"`
  ([features/retrospectiva/gridStyle.ts](features/retrospectiva/gridStyle.ts)) dimensiona pela
  largura da própria caixa (`cqw`, com `--u` fixo de fallback), escalando como imagem.
- **Bancada:** os blocos `retro-card` (3 molduras do deck, de `100dvh` como o deck de verdade) e
  `retro-org` (grade e coluna de 224 px) montam os componentes de produção no pior caso. A asserção
  permanente `conteudoCortado` ([tests/overflow.ts](tests/overflow.ts)) exige `scrollHeight`/`scrollWidth`
  ≤ caixa: é o ponto cego da medição de estouro, que passa em silêncio quando a caixa é
  `overflow-hidden` e some com a manchete. Ela também confere quantos cartões mediu. O deck é medido a
  **568, 701 e 720 px de altura**, e `invasaoDaFaixaReservada` confere que o texto mais baixo fica
  acima da faixa de 96 px do Compartilhar. O degrau compacto do deck é `[@media(max-height:720px)]`
  (em 700, o resumo com arena de 50 letras invadia a faixa a 701-717 px em 400-448 px de largura):
  mexer no número pede mexer nas alturas do spec e nos testes que fixam as classes.
- **Para 2027**, em `lib/retrospectiva/period.ts`: `RETRO_YEAR_END` e `ENTRY_UNTIL` passam para o
  ano novo, e `RETRO_WINDOW_START` deixa de reexportar o corte do rastreio (o motivo era 2026 ter
  dado ruim antes de 22/07): vira `'2027-01-01'`, e aí revise se "seu ano" já é verdade. Não mexa em
  `ATTENDANCE_TRACKING_START`, os relatórios dependem dele. O "2026" escrito à mão nos textos
  (`grep -rn "2026" features/retrospectiva lib/retrospectiva app/api/retrospectiva "app/(dashboard)/retrospectiva" "app/(admin)/admin/retrospectiva"`)
  está em: as quatro manchetes de [lib/retrospectiva/cards.ts](lib/retrospectiva/cards.ts) ("Seu 2026
  na…", "Meu 2026 na…", "O 2026 da…", "Nosso 2026 na…"); `cardImageFilename` em
  [lib/retrospectiva/share.ts](lib/retrospectiva/share.ts); "Sua retrospectiva 2026" e "Veja o seu 2026 na arena…"
  em `RetroEntryCard.tsx`; o `aria-label` de `RetroDeck.tsx` e `RetroStage.tsx`; "para montar o seu
  2026" em `app/(dashboard)/retrospectiva/page.tsx`; e o `<h1>` de `app/(admin)/admin/retrospectiva/page.tsx`.
  O rótulo do menu do admin ("Retrospectiva", em `app/(admin)/layout.tsx`) não leva ano **e não
  expira**: o item continua depois de `ENTRY_UNTIL`. `RetroEntryCard.test.tsx` barra a palavra "ano" no
  card, e `period.test.ts`, `cards.test.ts`, o teste da rota e as fixtures da bancada também carregam o
  ano; o resto do grep são comentários e fixtures de teste.

### Agenda externa (.ics)

O aluno pode assinar a própria agenda de aulas no Google/Outlook/Apple/Android
Calendar via `/perfil` (`features/perfil/CalendarSyncForm.tsx`). Não é OAuth
— é um link pessoal (`memberships.calendar_feed_token`, gerado só na primeira
ativação) que qualquer app de calendário busca periodicamente
(`app/api/calendar/[token]/route.ts`, rota pública, autenticada pelo próprio
token). O `.ics` é remontado do zero a cada busca a partir do estado atual do
banco (`features/aulas/calendarFeedQuery.ts` + `lib/aulas/icsFeed.ts`) — não
existe fila nem evento disparado quando uma aula é criada/cancelada/remarcada:
uma aula cancelada simplesmente some da próxima lista, e a maioria dos apps de
calendário entende UID ausente como "remova este evento". Por isso a
atualização nunca é instantânea (depende de o app do aluno decidir buscar de
novo) e por isso NENHUM código de reserva/cancelamento/remarcação de aula
precisa saber que este recurso existe. Token por `membership` (não por
`profile`): aluno de duas academias tem dois links, um por academia. Aluno
dependente (`is_dependent: true`) não tem login, então não ativa isto sozinho
— o feed cobre só a própria matrícula do aluno logado, não a dos dependentes.

### Espaços e agenda única

Fase 1 de quadras/aluguel ([spec](docs/superpowers/specs/2026-12-08-quadras-aluguel-design.md),
migrações `20261208120000_spaces.sql`, `20261208120100_space_occupancy_mirror.sql` e
`20261208120200_space_occupancy_backfill.sql`, testes em `tests/sql/`). Espaço é o lugar que se
ocupa (quadra, salão, quiosque); a agenda é uma só.

- **As três migrações vão para o banco ANTES do deploy do código.** O código lê `spaces`,
  `space_occupancies` e `tournaments.court_numbers`/`end_time` sem plano B; a única leitura que
  degrada é o rótulo (`getSpaceNames` registra no Sentry e devolve mapa vazio, e tudo cai em
  "Espaço N": ele é lido na página pública do day use, no feed `.ics` e dentro de
  `cancelDayUseSlotBookings`, depois de os estornos abrirem). O backfill
  é arquivo próprio porque `db push` roda cada arquivo numa transação: junto da DDL, o
  `ALTER TABLE tournaments` (ACCESS EXCLUSIVE) e os locks dos triggers durariam a varredura
  inteira.

- **`spaces.number` é a chave.** As tabelas antigas (`classes`, override de sessão,
  `dayuse_slots`, `dayuse_recurrences`) continuam guardando o inteiro `court` e **não**
  ganharam `space_id`: trocar a coluna reescreveria todo escritor legado de uma vez e
  qualquer um que ficasse para trás gravaria sem espaço. Torneio não tinha quadra: ganhou
  `court_numbers int[]` (mais `end_time`), também por número. A migração cria um espaço por
  número em uso e **semeia 1 e 2 em toda academia** (`on conflict do nothing`: rodar de novo
  não desfaz nome nem tipo já mudados), porque os formulários antigos ofereciam
  "Espaço 1/Espaço 2" fixos. Academia criada depois ganha os mesmos dois pelo trigger
  `organizations_seed_default_spaces`, no banco e não na action de cadastro, para valer em
  qualquer caminho que crie academia. O seletor (`SpaceSelect`) só oferece quadra ativa
  (`isCourtOption`, [lib/espacos/spaceOptions.ts](lib/espacos/spaceOptions.ts)) e recebe o
  cadastro INTEIRO, ativos e inativos: sem quadra nenhuma, cai em números livres em vez de
  repetir um que já é de outro espaço. O rótulo padrão é `Espaço N`; tela
  nenhuma imprime o número cru, usa `spaceLabel`/`getSpaceNames` ([lib/espacos/](lib/espacos/),
  [features/espacos/](features/espacos/)). Efeito visível: arena sem nomes cadastrados passa a
  ver "Espaço N" onde o feed `.ics` dizia "Quadra N".
- **`space_occupancies` é a agenda única.** Triggers espelham `class_sessions`, `dayuse_slots`
  e `tournaments` nela; **código de app nunca escreve ali**, senão a tabela e a origem
  divergem. A escrita passa por `put_occupancy` (`security definer`, `EXECUTE` revogado de
  public, anon e authenticated: os triggers rodam como dono, ninguém mais precisa chamar).
- **`forced`, nunca erro e nunca cancelamento.** A constraint é
  `EXCLUDE ... WHERE NOT forced`. O que um escritor legado sobrepõe vira `forced` com
  `forced_reason = 'conflict'`, porque a grade, o cron e os formulários antigos não podem passar
  a falhar, e **nada cancela sozinho** (aluno tem reserva paga). A constraint **não vê** linha
  forçada, então ela sozinha não impede dupla reserva: todo escritor futuro NÃO forçado (o
  aluguel da fase 2) tem de pegar o mesmo
  `pg_advisory_xact_lock(hashtextextended(space_id::text, 0))` de `put_occupancy` **e**
  conferir sobreposição com linhas forçadas antes de gravar. A marca `forced` posta pelo admin
  se perde em cancelar → reabrir (a linha é apagada e recriada).
- **Conflito é checado ANTES de gravar.** `findTemplateConflicts` e `findDateConflicts`
  ([features/espacos/conflictQueries.ts](features/espacos/conflictQueries.ts)) olham 90 dias à
  frente; instância gerada vale mais que a projeção do molde (a mesma data não conta duas
  vezes). `allowConflicts` só é aceito de `isOwner`: professor recebe "Peça ao dono". A checagem
  roda em `createClass`, `updateClass` (só se quadra ou horário mudou), `createDayUseSlot`,
  `createDayUseRecurrence`, `updateTournamentCourts` e **`updateSessionOverride`** (remarcar
  UMA data da aula, só se a quadra ou o horário efetivo mudou; compara pelo `resolveSession`,
  então limpar o override que só repete a turma não conta como mudança), e a tela confirma com
  `useConfirmConflicts` (o mesmo desenho de `useGenerateWithHoliday`). Escritor novo de
  quadra/horário entra nesta lista: o que ficar de fora grava `forced` sem ninguém ver.
  `moveSessionOnAgenda` faz a própria checagem e chama `updateSessionOverride` com
  `allowConflicts: true`. **Conflito com aluguel nunca é forçável** (ver "Aluguel de quadras"): o aluguel
  tem de ser cancelado antes, porque forçar por cima deixaria o locatário pago sem aviso nem estorno.
- **Torneio só ocupa a agenda quando declara quadras E início e fim** (card "Quadras e
  horário"): a data sozinha não diz que quadra nem por quanto tempo, e ocupar o dia inteiro
  de todas travaria a arena. Com quadras marcadas, esse card **é dono** de `start_time`: o
  formulário de conteúdo o mostra só leitura e `updateTournamentContent` recusa valor
  diferente (duas telas gravando o mesmo campo moveriam a ocupação por cima da trava de dono).
  Os números ficam **ordenados** no banco, e `sync_source_occupancies` também ordena (e tira
  repetidos) antes de travar: o trigger toma um lock por espaço, e ordem estável evita
  deadlock entre duas escritas da MESMA origem multi-quadra. O que isso não resolve: um lote
  da grade (várias `class_sessions` num statement) trava na ordem das linhas, então dois lotes
  concorrentes em ordens opostas ainda podem dar deadlock.
- **Agenda `/admin/agenda`** (`getAgendaDay`, [features/espacos/agendaQuery.ts](features/espacos/agendaQuery.ts)).
  `confirmedBySession` espelha as regras de `expectedStudentIds`: mexeu numa, mexa na outra.
  Ocupação de day use conta por `hold_until`, como toda leitura de day use. Coluna `legacy-N`
  é sintética (número sem espaço cadastrado) e **não é id**: nunca vai para link nem mutação.
  Só aula agendada e que ainda não começou arrasta, e só o dono (a action recusa aula
  começada, espaço desativado e espaço que não é quadra; a quadra atual vale mesmo inativa,
  para mudar só o horário); day use não arrasta porque `updateDayUseSlot` nunca muda data,
  horário nem quadra. Soltar abre **"Mover aula?"** com destino e a CONTAGEM de alunos
  avisados (`AgendaBlock.expectedCount`, não os nomes: a lista não cabe em 320px), e cancelar
  devolve o bloco. O mouse arrasta o bloco inteiro; **dedo só pela alça**
  (`data-drag-handle`, único elemento com `touch-none`), senão rolar a página remarcava aula.
  O encaixe de 30 min vale para o DESLOCAMENTO, não para o horário: arrastar só para o lado
  mantém 18:15. O fim do drop é limitado a 23:30 (`'24:00'` quebraria outros parsers), a
  coluna alarga com o número de faixas e o drop mapeia pelas bordas medidas, não por fatias
  iguais. `moveSessionOnAgenda` grava por `updateSessionOverride` e avisa quem está em
  `expectedStudentIds` (tipo `session_moved`). A lista de conflitos carrega sob demanda com
  `?conflitos=1`.

### Aluguel de quadras (fase 2A)

Qualquer pessoa com conta reserva e paga um horário de quadra pelo celular (`/reservar/[slug]`);
a dona configura preço, desconto e cupom, dá baixa, cancela e cria aluguel de balcão pela agenda
([spec](docs/superpowers/specs/2026-12-08-quadras-aluguel-design.md) §6-§8, plano em
`docs/superpowers/plans/2026-12-10-quadras-fase2a-aluguel-reserva-pagamento.md`). O 2B (editor do
mapa, maquete 3D, foto 360°) é outro PR; a reserva mostra só `spaces.photo_url`.

- **As quatro migrações vão para o banco ANTES do deploy, rodadas pelo dono, uma por vez**
  (`20261210120000_courts_addon`, `…120100_payment_type_court_rental`, `…120200_rental_pricing`,
  `…120300_rentals`). A `120100` é arquivo próprio porque valor novo de enum não pode ser usado na
  mesma transação. O código lê `rentals`, `space_prices` e `rental_coupons` sem plano B.
- **Gate = `hasCourtsAddon(orgId)`** ([lib/billing/courtsAddonAccess.ts](lib/billing/courtsAddonAccess.ts),
  regra pura em `courtsAddon.ts`). Até a fase 7 é cortesia ligada pelo painel da plataforma em
  `/super-admin/[id]` (`CourtsAddonToggle`, gravado em `platform_subscriptions` com auditoria); a
  fase 7 troca o interruptor por cobrança usando a MESMA checagem. O estado `none` nunca volta
  depois de ligado. Sem o adicional: `/reservar/[slug]` dá 404, as telas do aluguel mostram o
  bloqueio e as actions de criação recusam com `COURTS_ADDON_REQUIRED_MESSAGE`. **As actions
  administrativas sobre aluguel que já existe (baixa, comprovante, cancelamento) NÃO exigem o
  adicional**: reserva já feita é honrada.
- **`book_rental_atomic` é a única porta de reserva** (online e balcão). Na mesma transação: toma o
  `pg_advisory_xact_lock` do espaço (o mesmo de `put_occupancy`), derruba holds vencidos DAQUELE
  espaço, confere sobreposição contra **todas** as ocupações, inclusive as `forced`, consome o cupom
  (`COUPON_EXHAUSTED` com `max_uses = 1` e duas pessoas) e debita a carteira. Dois cliques no mesmo
  horário: o segundo recebe `SLOT_TAKEN` ("Esse horário acabou de ser reservado"). Ela não confere
  `rental_enabled` nem validade do cupom: o balcão usa o mesmo RPC, e quem confere é a camada TS
  (`quote.ts`, `bookActions`, `adminActions`).
- **A ocupação do aluguel sai de trigger em `rentals`, nunca por `put_occupancy`**, e **nunca é
  `forced`**: sobreposição é recusada, ao contrário do legado da fase 1. Código de app não escreve em
  `space_occupancies`. O hold vive em `space_occupancies.expires_at`, e **toda leitura filtra
  `expires_at > now()`** (disponibilidade, agenda, conflitos): o vencido ainda não varrido não segura
  o horário. A varredura é `expire_rental_holds` (RPC de reserva + cron `complete-past-sessions`,
  `features/aluguel/expire.ts`); páginas que a chamam embrulham em try/catch.
- **Prazo do hold**: 30 min Mercado Pago, 24 h PIX manual (`holdUntilIso`, a régua do day use). **Enviar
  comprovante segura o horário** (zera `hold_until`) até a dona conferir: sem isso quem pagou perdia a
  reserva enquanto a arena não abria o painel. Comprovante em análise bloqueia o cancelamento pelo
  aluno.
- **Pagamento tardio vira estorno**: pagamento do Mercado Pago que chega depois do prazo deixa o
  `payments` pago, a reserva `expired` e abre estorno `arena_cancelou` (o horário pode já ter sido
  vendido). **Isto NÃO cobre pagamento duplicado** de uma mesma reserva: `resumeRentalCheckout` pode
  gerar mais de uma preferência para o mesmo `payments.id`, e o segundo pagamento aprovado colide com
  `unique (rental_id)` do estorno e só alerta o Sentry, sem abrir estorno. Pendência documentada, precisa
  de desenho próprio (devolver pelo `payment_id` do gateway). Mitigação em vigor: a preferência nasce
  com `expires: true` e `expiration_date_to` = `hold_until` (`mpExpirationIso`,
  [lib/billing/mpExpiration.ts](lib/billing/mpExpiration.ts)), então o link morre junto com o horário e
  a retomada só existe dentro do prazo.
- **Aluguel não muda de horário nem de espaço** (trigger recusa): mover = cancelar e criar. Uso de
  cupom volta quando a reserva cai sem ter sido paga (hold vencido ou cancelada em `holding`);
  cancelar reserva confirmada não devolve o uso. Desconto não acumula; crédito de AULA não paga quadra,
  só o saldo em dinheiro da carteira (abatimento parcial, a reserva expira e devolve).
- **Estorno**: `dayuse_refunds` foi generalizada com `rental_id`, **um estorno por aluguel**
  (`unique (rental_id)`; `openRefundForRental` é idempotente). A janela é `getRefundWindowHours` (a do
  day use); a arena cancelando devolve sempre; o saldo da carteira volta na hora. Quem chama
  `openRefundForRental` trata a exceção (ela lança se o insert falha).
- **Pagamento na arena e a baixa.** `on_site` com conta cria linha em `payments` pendente
  (`gateway: 'on_site'`) e a baixa a marca **paga**; por isso `getRentalPayment` EXCLUI
  `gateway = 'on_site'` (o pagamento "online" de um aluguel nunca é a linha da baixa). A baixa nunca
  marca como paga a linha online pendente/falha. **Balcão sem conta não gera `payments`**
  (`payments.student_id` é NOT NULL): a baixa fica em `rentals.payment_status`/`paid_method`.
  **A fase 6 (caixa) tem de ler as DUAS fontes** (`payments` e `rentals`) e tratar o aluguel
  pago na arena e depois cancelado (receita a estornar).
- **Painel só dono/co-dono** (`isOwner`); o professor vê os blocos de
  aluguel na agenda sem tocar. Rotas: `/admin/aluguel` (lista e ficha), `/admin/aluguel/precos`,
  `/admin/aluguel/cupons`; "Novo aluguel" abre ao tocar num horário vazio da agenda
  (`NewRentalDialog`, desconto avulso com motivo só ali). A bancada responsiva cobre `aluguel-*`.
- **Endpoints públicos sem login**: `getAvailabilityAction` e `quoteRental` são server actions
  chamadas por visitante e leem o banco a cada chamada. Antes de divulgar `/reservar/[slug]`, ponha
  uma regra de rate limit do **Vercel Firewall** nelas (a rota `/reservar/*`); não existe limite por
  usuário no código.
- **Aluguel não se encaixa à força.** `conflictOutcome` recusa `allowConflicts` quando QUALQUER conflito é
  aluguel (`ConflictSummary.rental`): o dono recebe `RENTAL_CONFLICT_MESSAGE` mandando cancelar o aluguel
  antes em `/admin/aluguel` (devolve o pagamento e avisa quem reservou). Vale em `createClass`/`updateClass`,
  `createDayUseSlot`/`createDayUseRecurrence`, `updateTournamentCourts`, `updateSessionOverride` e
  `moveSessionOnAgenda`; conflito com aula e day use segue confirmável. Por isso o dono consulta o conflito
  também ao confirmar (só professor com a flag pula a consulta) e o corte de 20 linhas nunca esconde um aluguel.
- **Aula cancelada não libera o horário do aluguel.** A geração noturna REABRE a sessão cancelada, então
  `loadBusyForDate` (a leitura do aluguel) mantém a projeção da turma ativa mesmo com a sessão cancelada, salvo
  feriado; `findDateConflicts` de criação segue tratando cancelada como livre. Do outro lado, `generateGrid`
  NÃO reabre aula cancelada cujo espaço tem aluguel vivo sobreposto: fica cancelada, conta em `rentalBlocked`
  (resposta da geração, texto do botão da grade e do cron, `console.warn`) e o admin decide. Sem isso a
  reabertura gravaria a aula `forced` por cima do aluguel pago, em silêncio. O botão **Reabrir** manual
  (`setSessionCancelled`) tem a mesma trava (`hasLiveRentalOverlap`, pela quadra e horário EFETIVOS da data):
  recusa e manda cancelar o aluguel antes; se a conferência falha, também recusa. Falha na leitura dos
  aluguéis dentro da geração só adia a reabertura (log), não derruba a geração.
- **Detalhes do 2A**: espaço com horário de funcionamento todo `null` vale como não cadastrado
  (`rentalWindow` → `'any'`); `cancelRentalAsArena` recusa cancelar com comprovante em análise (o caminho é
  `rejectRentalReceipt`); `getAvailabilityAction`/`quoteRental`/`bookRental` aplicam `isArenaPublic` em
  `resolveRentalOrg`, a mesma régua da página; registrar o estorno de aluguel (`markRefundPaid`) é só do dono.
- **Pendências conhecidas, sem correção no 2A**: cancelamento pelo próprio aluno de aluguel `on_site` não
  devolve o uso do cupom; comprovante em análise segura o horário sem prazo; enumeração de cupons por
  `quoteRental` (mitigar com o rate limit do Firewall); estorno de aluguel expirado não tem nova tentativa;
  o professor LÊ aluguéis (com telefone do cliente), cupons e preços por RLS (`auth_admin_org_ids` inclui professor): lacuna conhecida, fechar na fase seguinte; pagamento duplicado do Mercado Pago (acima).
- **Pendências**: indicadores do dia na agenda; mensalidade e racha (fases 3+); caixa (fase 6) com as
  duas fontes; cobrança do adicional (fase 7); editor do mapa/3D/360° (2B); lista de conflitos que
  rotula aluguel só como "Aluguel".

### Capacidade e limites de plano

`/super-admin/capacidade` responde "quando preciso subir de plano?" com data, não palpite. O cron diário `capacity-snapshot` grava um retrato (linhas e bytes por tabela, orgs, alunos, MAU, tamanho do banco) em `capacity_snapshots`; a página projeta por mínimos quadrados quando cada teto é cruzado. Regras puras e testadas em [lib/plataforma/capacity.ts](lib/plataforma/capacity.ts).

A mesma página traz mais duas leituras. **Simulação de escala** ([lib/plataforma/projecaoEscala.ts](lib/plataforma/projecaoEscala.ts)) extrapola do consumo real para um alvo (padrão: mil arenas × 300 alunos, ajustável por `?arenas=&alunos=`) — só a parte que cresce com aluno é multiplicada, o overhead fixo entra como parcela, e a projeção se declara não confiável abaixo de 200 alunos em vez de imprimir número bonito e errado. Ela assume o histórico por aluno de hoje, então `avaliarMaturidade` mostra a idade da base ao lado: em operação nova o número é **piso, não teto**. **Diagnóstico de arquitetura** ([lib/plataforma/diagnostico.ts](lib/plataforma/diagnostico.ts)) é um retrato datado dos achados da auditoria, não verificação viva — ao mexer num dos pontos, atualize o item.

O que o painel **não** mede está listado nele mesmo (`LIMITES_EXTERNOS`): CPU/RAM da instância e queries caras ficam no painel do Supabase, invocações e GB-hrs no da Vercel. Os tetos em `LIMITES` vêm dos planos publicados e envelhecem — confira o pricing antes de decidir por eles.

### Confirmação e botões

Confirmação de ação passa por `useConfirm`/`ConfirmDialog`
([components/ui/ConfirmDialog.tsx](components/ui/ConfirmDialog.tsx)), nunca por
`window.confirm`/`window.prompt`: os nativos são do sistema operacional (cabeçalho
"www.arenahub.website diz", botões do Chrome), não deixam destacar valor nem pintar a ação
destrutiva, e `prompt` não explica para que serve o campo. `confirm({...})` devolve
`{ ok, text }` — `text` é o campo opcional (`input`), usado por exemplo no motivo da recusa
de um comprovante.

**Todo botão tem superfície e sombra.** As quatro variantes de
[components/ui/Button.tsx](components/ui/Button.tsx) — inclusive `ghost` — carregam fundo,
borda e sombra. Ação escrita como texto solto no meio da tela não se lê como botão; quando
a ação é um link (`next/link`), embrulhe um `<Button>` dentro do `<Link>` em vez de estilizar
o `<a>`. Dois botões lado a lado com pesos diferentes (abrir/remover) usam a MESMA forma e
mudam só a cor.

### Menus do painel admin

O menu do admin tem **um modelo só**, [lib/nav/adminNav.ts](lib/nav/adminNav.ts) (puro e testado):
14 itens em 4 grupos (Operação, Negócio, Comunidade, Academia), a barra do celular e as 5 abas do
Financeiro (`FINANCEIRO_TABS`, que o `FinanceiroSubnav` também lê). Três consumidores o leem:
`AdminSidebar` (computador), `AdminBottomNav` (celular) e o tour (pelo `data-tour` de cada item).
**Item novo no menu entra ali**, com a `area` que o `canAccessArea` já conhece e, se for da barra,
um `barLabel`; o layout `app/(admin)/layout.tsx` só chama `buildAdminNav({ isOwner, allowed })`.
Esconder item do professor é decisão de `lib/org/permissions.ts`, nunca do modelo. Academia
bloqueada (`allowed: false`) fica sem item nenhum, mas **o Sair não some** (menu lateral e faixa no
celular).

- **Computador (`md`+)** — `components/nav/AdminSidebar.tsx`: `sticky top-0 h-screen`, cabeçalho e
  rodapé fixos (nome da pessoa, papel, Ajuda, Sair, links legais) e só a lista do meio rola. O Sair
  morava no fim de uma coluna longa e exigia rolar a página inteira. Financeiro abre as 5 abas
  quando a rota é `/admin/financeiro*`.
- **Celular (`md:hidden`)** — `components/nav/AdminBottomNav.tsx`: pílula flutuante com Início,
  Alunos, Grade, Quadras + **Mais**, que abre uma folha com Negócio, Comunidade e Academia (Sair no
  cabeçalho, só a grade rola, Ajuda e Ferramentas como atalhos). Topo do celular: só logo e nome da
  academia, sem sino. O hambúrguer (`AdminMobileNav`) foi removido.
- **A folha e o `HelpButton`**: o Ajuda abre modais `fixed inset-0` de dentro da folha, e
  `backdrop-filter` (`glass`), `transform`, `filter`, `contain` ou `will-change` da folha **ou de
  qualquer ancestral** viram o bloco de contenção deles: o modal abriria do tamanho da folha. Por
  isso a folha é **irmã** da pílula (que tem `glass`), nunca filha, e a animação `sheet-up` termina em
  `transform: none`. O `PullToRefresh` só envolve o layout do **aluno**, então o admin não precisa de
  portal (ao contrário do `RetroStage`).
- **Tour**: `TourStep.menu: 'mais'` marca os passos cujo alvo mora na folha (Torneios, Financeiro,
  Configurações). No celular o `element` de cada passo dispara `tour:admin-menu-open` ou
  `tour:admin-menu-close` **antes** de medir o alvo, e a folha reage com `flushSync` para o alvo
  existir no mesmo instante. No computador nenhum evento é disparado.
- **Bancada**: blocos `admin-barra`, `admin-mais` (quadro com `transform`, que faz dele o bloco de
  contenção dos `fixed` e simula a tela; 568px de altura, a do iPhone SE) e `admin-menu-lateral`
  (só `md`+, com um irmão de 2400px para o `sticky` ter o que rolar). O que se mede: alvos de 44px e
  rótulo em uma linha, atalho da folha não cortado, Sair visível com a folha acima da pílula e só a
  grade rolando, nenhum ancestral do Ajuda com `transform`/`filter`/`backdrop-filter`/`contain`
  (estilo calculado, não classe), e o Sair do menu lateral à vista depois de rolar a página.

### Menus do aplicativo do aluno

Mesmo desenho do admin, com **um modelo só**, [lib/nav/studentNav.ts](lib/nav/studentNav.ts) (puro e testado):
`buildStudentNav({ isStudent, isStaff, isPlatformAdmin })` devolve a barra (`bar`) e a folha (`more`), e
`activeStudentIndex` diz qual aba acende (o índice `bar.length` é o Mais; `-1` é nenhuma).
**Item novo no menu entra ali**, e o ícone em `components/nav/studentNavIcons.ts`.

- **Barra** — `components/nav/StudentBottomNav.tsx`: pílula flutuante `glass` (`mx-auto max-w-md`: o
  app do aluno não tem layout `md`, em tela larga ela não estica) com Home, Agenda, Arena, Duelos +
  **Mais** (a Liga fica no Mais: o Duelos é global e serve a quem não tem arena); uma cápsula desliza sob a aba ativa. Rota fora da barra acende o Mais (aluno) ou nada
  (visitante). Montada DEPOIS do `</main>` do layout, irmã do `PullToRefresh` e não filha: o
  `transform` dele viraria o bloco de contenção dos `fixed`. Por isso não precisa de portal.
- **Mais** — folha irmã da pílula (mesmo motivo do admin: nada de `glass`/`transform`/`filter` na
  folha ou num ancestral, senão os modais do `HelpButton` abrem do tamanho dela): cabeçalho com
  "Ver meu perfil" e **Sair**, grade de atalhos que é a única que rola, e rodapé com Ajuda e links
  legais. Fecha ao trocar de rota, Esc, toque no fundo, segundo toque e `tour:replay`.
- **Visitante** (conta sem vínculo de aluno) tem 4 itens (Explorar, Arena, Duelos, Perfil), sem Mais, e a
  barra do TOPO mantém Plataforma/Ferramentas/Ajuda para ele.
- **Agenda** (`/agenda`, `features/agenda/AgendaView.tsx`) saiu da `/home`: semana e mês da arena.
  Home e `/agenda` montam os dados pela mesma `features/agenda/studentAgendaQuery.ts`. Toda action
  que muda reserva, presença ou férias chama `revalidatePath('/agenda')` ao lado de `/home`.
- **Tour do aluno** tem 5 passos (`tour-aluno-agenda`, `-arena`, `-mais`...).
- **Bancada**: blocos `aluno-barra`, `aluno-barra-visitante` e `aluno-mais` (568px, pior caso com
  professor e plataforma). Mede alvos de 44px, rótulo em uma linha, atalhos sem corte, Sair e
  "Ver meu perfil" visíveis, só a grade rolando, ancestrais do Ajuda sem `transform`/`filter`, e a
  pílula de no máximo 448px e centrada a 1280px.

### Agendar e torneio em abas (aluno)

Fase A do pacote "resposta à nova Letzplay" ([spec](docs/superpowers/specs/2026-12-17-pacote-letz-design.md),
plano `docs/superpowers/plans/2026-12-17-pacote-letz-fase-a.md`).

- **Hub "Agendar"** na `/agenda` (`features/agenda/ScheduleHub.tsx`, linhas em
  [lib/agenda/scheduleHub.ts](lib/agenda/scheduleHub.ts)): atalho para onde cada coisa já se agenda
  (Aula → semana, Day use, Torneio). É painel **inline**, não folha `fixed`: a página mora dentro do
  `PullToRefresh`, cujo `transform` vira o bloco de contenção de todo `fixed`, e um portal perderia as
  variáveis `--brand-*`. **`/agendar` continua redirecionando para `/home`**: o hub não é uma segunda
  porta. Só oferece o que a arena tem (Day use só com data futura ativa; grupo vazio some; nada de
  "em breve"). Linha nova entra no modelo.
- **Torneio do aluno em abas** (`/torneios/[id]?aba=`): Sobre (inscrição, pagamento, pódio, mural),
  Classificação (grupos e tabela) e Jogos (chave e confrontos); "Seu próximo jogo" fica acima das abas.
  Modelo em [lib/torneios/studentTabs.ts](lib/torneios/studentTabs.ts): `?aba=` desconhecida cai em
  Sobre, e aba sem conteúdo mostra aviso (`tabEmptyText`), nunca fica em branco. A classificação do
  Super segue escondida até encerrar (`standingsVisible`): a aba mostra o aviso, não a tabela. As fotos
  só são buscadas na aba Sobre.
- Bancada: blocos `torneio-abas` (três rótulos em uma linha, 44px) e `agendar-hub` (painel aberto).

### Agenda unificada e "Passados" (aluno)

Fase B do pacote Letz. A `/agenda` já juntava aula, day use e torneio (`getArenaExtras`); o que faltava
era o **histórico** e a régua do "meu".

- **"Meu" torneio é inscrição CONFIRMADA** (`entry_status = 'confirmed'`): fila de espera e vaga só
  oferecida não são compromisso, e pintar o dia do aluno de "meu" prometia jogo que não existe.
- **Vista "Passados"** (terceira aba de `AgendaView`): presença em aula, day use confirmado e torneio com
  inscrição confirmada, dos últimos 180 dias e nunca antes de `ATTENDANCE_TRACKING_START` (a presença
  anterior não foi conferida). Leitura em `features/agenda/historyQuery.ts`, ordem e agrupamento por mês
  em [lib/agenda/history.ts](lib/agenda/history.ts) (puro e testado); torneio encerrado mostra a
  colocação gravada no fechamento (`winner{1,2,3}_id`/`_partner_id`), os demais "Participou". Não há jogo
  avulso: depende de amistoso, que está fora do pacote. O hub Agendar some nessa aba.
- A página lê o histórico em toda abertura (3 consultas pequenas, teto natural por aluno): a aba é estado
  de cliente, então não dá para buscar só ao abrir. Se pesar, mova para `?vista=`.
- Bancada: blocos `agenda-abas` (3 vistas em uma linha a 320px) e `agenda-passados`.

### Medalhas com nível e raridade (Liga)

Fase C do pacote Letz, **sem migração**. O catálogo já tem uma medalha por corte (10/50/100/250 aulas,
cada uma com linha própria em `liga_medals`), então o "nível" é só o agrupamento delas em **famílias**
([lib/liga/medalTiers.ts](lib/liga/medalTiers.ts): Presença, Sequência, Tempo de casa e os dois de elogio):
nível = quantos cortes o aluno já passou. O corte da família repete o do `check` do catálogo; o teste
confere os dois lados de cada corte, então mexer num e esquecer o outro quebra.

- `MedalsCard` (client) mostra a família como **uma** medalha, no maior nível conquistado ("2/4"), e as
  "Próximas" viram o degrau seguinte com barra ("Faltam 12 aulas"), medida no trecho entre os níveis.
  Os valores vêm de `computeStudentMedalStats` (os mesmos números que concedem a medalha) via
  `familyValues`; se a leitura falhar a Liga abre sem barras.
- **Raridade** ("X% dos alunos da arena têm") é lida **sob demanda**, ao tocar na medalha
  (`loadMedalRarity`: duas contagens `head`, escopo = academia ativa da sessão) e some abaixo de
  `MIN_RARITY_BASE` (20) alunos ativos: 1 de 4 alunos seria "25%". Quem tem a medalha nunca aparece como
  0%. O detalhe abre **na página**, não em folha `fixed` (a Liga mora no `PullToRefresh`).
- Não há data por nível além da `earned_at` de cada medalha. Se quiserem "conquistada em..." por nível
  de uma medalha única, é coluna nova (`tier_reached`/`tier_at`) e migração própria. "N amigos têm" fica
  de fora: não existe grafo de amigos. Medalha continua **sem ponto**.
- Bancada: bloco `liga-medalhas`.

### Nivelamento: avaliação técnica e trava de categoria

Fase D do pacote Letz ([spec](docs/superpowers/specs/2026-12-18-nivelamento-design.md)). **A migração
`20261218120000_student_assessments_and_level_lock.sql` tem de ir para o banco ANTES do deploy**: a ficha do
aluno, `/perfil/avaliacao` e o card do torneio leem `student_assessments` e `tournaments.level_lock` sem plano B.
`npm run test:sql` aplica a migração (`tests/sql/assessments.test.sql`: CHECKs e RLS como `authenticated`).

- **Avaliação** (`student_assessments`): uma linha por avaliação, nunca sobrescrita. Notas 1–5 por
  habilidade da família do esporte ([lib/niveis/skills.ts](lib/niveis/skills.ts), em código como as medalhas).
  Escrita **só** por `saveAssessment` (`requireAdmin`: dono e professor; service role, a tabela não tem policy de
  escrita) e RLS de leitura para o próprio aluno e os admins da academia. Salvar com `level_set` também grava
  `memberships.level` na mesma ação. O aluno lê em Perfil › Minha avaliação (`avaliacao`; dependente não vê
  na v1); o admin na ficha, em "Avaliação técnica" (`AssessmentForm` + `AssessmentList`).
- **Trava de categoria** (`tournaments.level_lock`: `none | exact | at_or_below | at_or_above`, CHECK em texto,
  não enum): opcional por torneio, **nasce `none`**, e só muda com o torneio em `draft`/`open`
  (`updateTournamentLevelLock`). O gating por nível tinha sido removido em 2026-07-09; aqui só volta por
  escolha do admin. A regra pura é [lib/niveis/levelLock.ts](lib/niveis/levelLock.ts); `enforceLevelLock`
  ([features/niveis/enforceLevelLock.ts](features/niveis/enforceLevelLock.ts)) lê o torneio e as memberships e
  é chamada em `registerForTournament`, `registerExternal`, convite e aceite de dupla. Os dois da dupla passam.
  **Os caminhos do admin não aplicam a trava** (inscrever por fora, colocar da fila, importar, mudar de
  categoria): o aviso com confirmação ficou para depois, porque o painel cria a conta antes de saber o nível.
  Escritor novo de inscrição **feito para o aluno** entra nesta lista, ao lado de `validateShirtSize`.
- Bancada: não há bloco novo (a lista de avaliação reusa o desenho de cartões do Perfil); o formulário usa
  `grid-cols-1 xs:grid-cols-2` e alvos de 44px.

### Duelos (`/liga/duelos`)

Desafio entre jogadores de **qualquer arena ou de nenhuma**: simples, dupla e mista, ranking próprio
de pontos acumulados e temporada trimestral (BRT). Módulo **global**: nenhuma tabela leva
`organization_id`. Spec e plano em `docs/superpowers/specs|plans/2026-12-15-duelos*`.

- **Tabelas** (`20261215120000_duelos.sql`): `duel_seasons`, `duel_profiles`, `duels`, `duel_seats`,
  `duel_results`, `duel_points` (extrato, a verdade), `duel_standings` (cache), `duel_blocks`,
  `duel_reports`. RLS ligada **sem nenhuma policy**: só service role. Pontos e standings são escritos
  **só** por RPCs `security definer` com EXECUTE revogado de public/anon/authenticated; o app chama
  por `createAdminClient().rpc`. Pontuação é calculada **no SQL** (12 vitória, 3 derrota, +4 de
  zebra, amistoso 0; teto de 3 duelos valendo por par por mês BRT, acima disso `capped` e 0 ponto).
  A cópia em `lib/duelos/points.ts`/`scoring.ts` existe para a tela e tem teste de paridade com a migração.
- **Ordem de travas** (vale para toda RPC nova): trava a linha de `duels` (`for update`, `order by id`
  se forem vários) **primeiro**, depois vagas e resultado; os advisory locks por jogador de
  `duel_confirm_result` vêm depois do duelo, em ordem de `profile_id`. Aceite reescreve
  `invite_token := 'used:'||token`; vaga só é reivindicável com status `open`/`invited` **e**
  `expires_at` futuro e não nulo (fecha falhando). `duel_refresh_status` estende o prazo do duelo
  para `greatest(expires_at, now()+72h)` quando a B1 aceita e a B2 ainda não (senão o cron expirava o
  duelo antes de o capitão chamar o parceiro).
- **Dupla/mista**: o criador convida A2 e B1; **o capitão adversário (B1) convida o próprio B2**, que
  fica fechado até a B1 aceitar (`duel_invite_seat`, `lib/duelos/mixed.ts`). Mista exige um homem e
  uma mulher por lado. Vaga recusada **ou vencida** reabre, por link ou busca.
- **Consentimento e privacidade**: entrar nos Duelos é opt-in (`enterDuelos`, `DUEL_TERMS_VERSION`, hoje
  `'2026-12-15-rascunho'`: **texto jurídico é rascunho**). `birth_date` é coletada e **nunca** exibida;
  só nome, foto, cidade e esporte aparecem (`DUEL_PUBLIC_FIELDS`). Sem idade mínima por decisão do
  dono: menor de idade exige revisão jurídica (LGPD art. 14) **antes** de divulgar. Busca só entre
  quem entrou, mínimo 3 letras, 20 resultados; 5 duelos pendentes e 20 convites por dia.
- **Notificação**: `notifyDuel` após escrita já gravada é sempre best-effort
  (`.catch((e) => Sentry.captureException(e))`). `notifications.organization_id` agora é nulo.
- **Confronto direto** (`/liga/duelos/confrontos`, `/liga/duelos/confrontos/[adversario]`, card "Meus
  confrontos" na home): vitórias x derrotas contra cada pessoa. A lista vem de `getDuelHistory`
  (`byOpponent`) e o detalhe de `getHeadToHead` (`features/duelos/rankingQueries.ts`: jogos
  confirmados de lados opostos, parceiro não é adversário, amistoso conta, placar do par soma TODOS e
  só a lista de jogos é cortada em 20). Sem mudança no banco. Cada pessoa só vê o próprio histórico: a
  identidade vem da sessão e o id da URL passa por `isUuid`; sem confronto confirmado, ou adversário
  que saiu dos Duelos, é **404** (o id não confirma que a pessoa existe). "Jogador removido" é uma linha
  agregada sem link. Texto e recorte em `lib/duelos/headToHead.ts`. Foto e cartão de compartilhar
  vêm no item seguinte. O botão "Novo duelo" do detalhe leva a `/liga/duelos/novo?adversario=<id>`, que
  pré-marca a pessoa só se `getHeadToHead` a reconhece (id inválido ou sem confronto = formulário em branco). Spec:
  `docs/superpowers/specs/2026-12-17-duelos-confronto-direto-design.md`.
- **Foto do perfil e cartão do confronto**: `profiles.avatar_url` ganhou quem o preenche
  (`/perfil/dados` › `AvatarForm`, `features/perfil/avatarActions.ts`): a imagem é reduzida a 512 px no
  navegador, validada por assinatura (JPEG/PNG/WebP, 1 MB) e sobe por service role para o bucket
  **público** `avatars` em `<profile_id>/<uuid>.jpg` (caminho aleatório, a troca apaga o objeto antigo; migração
  `20261217120000_avatars_bucket.sql`, **rodar antes do deploy**). Aparece no ranking, na busca, no convite e nos
  confrontos (`PlayerAvatar src`, iniciais quando não há foto). Foto de menor cai na mesma revisão jurídica
  pendente (Duelos não tem idade mínima); `permanentlyDeleteStudent` apaga o objeto do bucket (best-effort) antes de zerar `avatar_url`. As regras puras ficam em `lib/perfil/avatarRules.ts`: arquivo `'use server'` só exporta função assíncrona, e o build quebrou por isso. O botão
  **Compartilhar confronto** (`ShareConfrontoButton`) baixa o PNG 1080x1920 de
  `app/api/duelos/confronto/[adversario]/card` (`features/duelos/confrontoCardImage.tsx`, mesma moldura e Sora da
  Retrospectiva; 401 antes de tudo, `isUuid`, 404 sem confronto, `Vary: Cookie`). Fotos entram como data URI pelo
  `loadLogoDataUri` (só Storage do Supabase, PNG/JPEG ≤512 KB; falhou vira iniciais; recusa do Satori refaz sem
  fotos). O perdedor não leva rótulo, só placar e "Você lidera"/"Ele lidera". `next.config.js` tem a chave de
  tracing da rota (a Sora lida do disco, a mesma armadilha da Retrospectiva).
- **Manutenção**: cron diário `duelos-manutencao` (`0 6 * * *`, `features/duelos/maintenance.ts`)
  expira vagas e resultados vencidos, avisa 24h antes e fecha temporada; as mudanças de estado são
  RPCs SQL idempotentes, o TS só envia os avisos. Responde `truncated: true` se estourou o orçamento.
- **Segurança**: `blockPlayer`/`reportDuelPlayer` (denúncias em `/super-admin/duelos`, tabela própria
  `duel_reports`, não a fila de feedback), `removeFromDuelos` do super-admin **não bane** (a pessoa
  volta ao aceitar os termos). Ids vindos do cliente passam por `isUuid` antes de tocar o banco.
- **Exclusão de conta**: a exclusão soft (`permanentlyDeleteStudent`) retira a pessoa dos Duelos e
  apaga `duel_profiles` (birth_date); a exclusão por academia (`platform_delete_organization` e
  `scripts/excluir-academias.sql`) **preserva** quem tem `duel_profiles`. Quem só joga Duelos ainda
  não tem caminho de exclusão total: definir o procedimento.
- **Navegação**: Duelos é página própria, sem seletor Liga | Duelos (o `LigaDuelosTabs` saiu);
  o Duelos é a aba da barra para TODOS (aluno e visitante) e acende em `/liga/duelos*`; a Liga
  vai para o Mais (`lib/nav/studentNav.ts`). Sem item no menu do admin.
- **Decisões aceitas** (ver ledger da revisão): o gênero na mista se deduz da própria regra do formato;
  corrida residual entre bloqueio e aceite no duelo de um terceiro (milissegundos, os dois só
  aparecem no mesmo duelo); busca lê o campo inteiro a cada pesquisa (~60 idas ao banco com 10 mil
  jogadores: mover para view/RPC quando crescer); campeão só entre quem segue ativo.
- **Antes de lançar**: aplicar as migrações `20261215120000` … `120800` com `supabase db push`
  **antes** do deploy; revisão jurídica e versão dos termos; teste de fumaça no Supabase real dos
  filtros com embed (`profiles!inner`, `organizations!inner`) da busca e do ranking; regra de rate
  limit do Vercel Firewall em `searchPlayers` e nas actions de convite; decidir banimento.

### Perfil do aluno em lista (`/perfil`)

A página única de 15 seções empilhadas virou lista agrupada que abre uma tela por seção. Modelo puro e
testado em [lib/perfil/profileNav.ts](lib/perfil/profileNav.ts): `buildProfileGroups({ hasMembership,
isDependent, hasPartner })` (grupos Minha conta, Treino e plano, Mais) e `isProfileSlugAvailable`.
**Seção nova entra ali** e em `app/(dashboard)/perfil/sections.tsx` (`renderProfileSection`, que lê só os
dados da própria seção; antes a página lia tudo para todos).

- Rotas: `/perfil` (cabeçalho, cartão do bônus da Liga, `ProfileList`, Ferramentas, excluir conta e
  **Sair** sempre no fim da lista) e `/perfil/[secao]`.
- Seção que não se aplica ao aluno (`/perfil/dependentes` para dependente, `/perfil/pagamentos` para
  parceiro) dá **404**, nunca tela vazia. Visitante (sem vínculo) só tem as 5 seções de identidade.
- Toda action chama `revalidatePath('/perfil', 'layout')`: o `revalidatePath('/perfil')` simples não
  invalida as rotas filhas, e salvar numa seção mostraria o valor velho ao voltar.
- Bancada: bloco `perfil-lista` (todas as seções, rótulo de 40 letras, valores à direita): linhas de
  44px, texto em até 2 linhas, valor sem empilhar a 320/375/414.

### Configurações em hub (`/admin/configuracoes`)

A página única de 11 blocos virou lista (celular) / sub-menu + bloco (computador). Modelo em
[lib/admin/settingsNav.ts](lib/admin/settingsNav.ts): 6 seções que ficam (Personalização, Vitrine,
Créditos e cancelamento, Grade automática, Presença pelo aluno, Zona de risco) em 3 grupos, e
`MOVED_SETTINGS` com os 5 blocos que mudaram de casa. **Seção nova entra ali** e em
`configuracoes/sections.tsx` (`renderSection`, que lê só as chaves da própria seção).

- Rotas: `/admin/configuracoes` (índice: lista no celular, primeiro bloco no computador, porque
  `redirect` não enxerga o breakpoint) e `/admin/configuracoes/[secao]`. Slug de bloco que mudou
  de casa **redireciona** ao destino (link salvo e PWA antigo); slug desconhecido é 404.
- `requirePlatformAccess` + `requireOwner` ficam no `layout.tsx` **e** em `renderSection`: o layout
  não reexecuta a cada navegação entre filhas.
- **Blocos movidos** (cartões em `configuracoes/MovedCards.tsx`): cobrança → Financeiro › Cobrança;
  check-in Wellhub pelo app → `/admin/wellhub`; vídeo das quadras → Integrações; pesos e cortes da
  Liga → `/admin/liga` (aparece também com a Liga desligada, que é onde se liga); desconto de
  torneios → `/admin/torneios`. Liga, Torneios, Integrações e Wellhub **não são só do dono**: o
  cartão só renderiza para `isOwner`, e as actions (`updateSystemSettings`,
  `updateTournamentDiscountSettings`, `setAppCheckinEnabled`) usam `requireOwnerAction`
  (`features/aulas/authGuards.ts`): antes qualquer `admin`, professor inclusive, gravava chamando
  a action direto.
- `MovedNotice` ("Mudou de lugar") é temporário: remova quando a base já souber os caminhos novos.
  `MOVED_SETTINGS` continua servindo aos redirects.
- Bancada: bloco `config-lista` (alvos de 44px, texto em até 2 linhas, nada cortado a 320px).

### Design System

Tema escuro azul-marinho com areia dourada (identidade da logo da cúpula geodésica:
"Arena" em areia clara #F3EDE2, "Orbi" em areia dourada #D9B98C; nome e slogan em
[lib/brand.ts](lib/brand.ts), ver "Marca ArenaOrbi" abaixo). Key Tailwind tokens:

```
bg-surface        #0b1b33  (page background, azul-marinho)
bg-surface-card   #13284a  (cards/panels)
border-surface-border  #24426b
text-brand-400    #d9b98c  (areia da logo: destaque em texto, o "Orbi" do Logo)
text-brand-500    #a8834f  (dourado: cor-base da escala, default de academia sem cor)
Gradiente de marca: bg-gradient-to-br from-brand-600 to-brand-800 (headers/CTAs de destaque)
```

A escala `brand` default (`:root` em `app/globals.css` e `'#a8834f'` em
`lib/branding/theme.ts`) põe a areia clara no **400** e dourados mais fundos de 500 a 700
de propósito: há botão e chip com texto **branco** em `bg-brand-500/600/700`, e branco sobre
#D9B98C não se lê. O laranja antigo (`#f97316`) continua na allowlist: academia que o
escolheu explicitamente segue laranja; só quem nunca escolheu cor muda.

UI primitives live in [components/ui/](components/ui/): `Button`, `Card`, `Badge`, `Input`. Always use these rather than raw HTML elements for consistency.

`CollapsibleCard` ([components/ui/CollapsibleCard.tsx](components/ui/CollapsibleCard.tsx)) é o
card que abre pelo cabeçalho e **nasce fechado**. É `<details>` nativo, não estado em React:
serve em Server Component e o `open` não é controlado, então o card aberto continua aberto
depois de uma revalidação. Em `/admin/torneios` ele guarda "Páginas de evento" e "Novo
Torneio", que antes empurravam a lista para a segunda rolagem; a lista é agrupada por status
em `groupTournamentsByStatus` ([lib/torneios/statusGroups.ts](lib/torneios/statusGroups.ts)):
em andamento, inscrições abertas, rascunhos e **encerrados sempre por último**.

### Marca ArenaOrbi

O produto se chamava **ArenaHub** e passou a **ArenaOrbi**. O nome, a divisão do logotipo
("Arena" + "Orbi") e o slogan vivem em [lib/brand.ts](lib/brand.ts) (`BRAND`): o `Logo` e a imagem
da Retrospectiva leem dali, e texto novo que cite o produto deve usar `BRAND.name` em vez de
digitar o nome. O slogan ("Gestão de arenas e academias") foi tirado de
`docs/marketing/reels/01-base-de-conhecimento-arenahub.md`; **não há arte nova da marca**, o
símbolo continua sendo a cúpula, então confirme o slogan com o dono antes de divulgar.

A troca foi só no que o usuário **lê**: títulos e `siteName` do `app/layout.tsx`, `manifest.json`,
landing (inclusive o logotipo do cabeçalho e do rodapé), cabeçalhos da Central de Ajuda e das páginas
legais, FAQ, instruções de instalação do PWA, push, mensagens de cobrança do painel da plataforma,
aviso de cookies e o texto do logotipo nos vídeos de `video/`.

**Cuidado com o nome em partes.** O logotipo aparece escrito como `Arena` + `Orbi` em elementos
separados (cores diferentes), e a substituição por "ArenaHub" não o enxerga: a primeira troca
deixou "ArenaHub" no cabeçalho e no rodapé da landing e nos cabeçalhos de ajuda e legal. Esses
pontos agora leem `BRAND.wordmark.light`/`.gold`, e `landingCopy.test.ts` barra o nome digitado à
mão na landing. Ao procurar o nome antigo, procure também `Hub` solto (`grep -rn ">Hub<\|Hub</"`) e as **iniciais**
"AH" desenhadas à mão no avatar do chat da landing e no ícone do tutorial de instalação (viraram
"AO"). O vídeo `docs/marketing/reels/exemplo-abre-a-cortina.mp4` é render antigo de `video/` e
ainda mostra ArenaHub: precisa ser renderizado de novo (Remotion), e a locução em `video/public/audio`
só se troca regravando. Foi feita por substituição que distingue maiúscula
(`ArenaHub` → `ArenaOrbi`), de propósito: domínio, e-mail e identificador estão em minúscula e
ficam de fora sozinhos.

**O que ficou como ArenaHub, de propósito** (cada item muda dado que já existe fora do código ou
quebra uma promessa, e só deve mudar com a decisão tomada junto com os links):

- **Links, domínios e e-mails** (`arenahub.app`, `arenahub.website`, remetente das notificações,
  `mailto:`): o dono vai trocar a parte de links depois. Os modelos de e-mail do Supabase Auth são
  do painel do Supabase, não do repo.
- **Identificadores gravados**: chaves de cookie, `localStorage` e nomes de evento, e o
  `UID`/`PRODID` do feed `.ics` (`lib/aulas/icsFeed.ts`). Trocar o UID faria todo calendário
  assinado duplicar cada aula; trocar cookie/storage derruba preferência e sessão. (O nome do
  arquivo do download, `agenda-arenaorbi.ics`, é só rótulo e foi trocado.)
- **Cobrança no Mercado Pago**: `PLATFORM_PLAN.reason` (`lib/billing/platformPlan.ts`) é o texto
  da assinatura já criada no gateway.
- **Documentos legais** (`docs/legal/`): termos e políticas têm aceite versionado, e mexer no texto
  sem nova versão invalida o aceite. Peça revisão jurídica e suba versão.
- **Prefixo dos contatos do WhatsApp** (`CONTACT_NAME_PREFIX`): é o nome que já está salvo no
  celular de quem importou os contatos de um torneio; mudar partiria a busca em dois nomes.
- **Wellhub/TotalPass**: o texto em `IntegracoesClient` diz como a academia nos acha no portal do
  parceiro, onde o nome continua ArenaHub até o cadastro lá ser trocado.
- **Depoimento de cliente** (`app/page.tsx`): é citação, e não se reescreve a fala de quem a deu.
- **Capturas de tela do FAQ** (`public/faq/images`, cópia idêntica em `docs/faq/images`, servidas
  pela Central de Ajuda): são do **visual antigo** (tema preto e laranja, ícone laranja, "ArenaHub"),
  de antes da identidade azul-marinho. Trocar só o nome nelas não resolveria, as telas inteiras
  estão desatualizadas. Existe o `docs/faq/capture.mjs` (Playwright, percorre os fluxos reais e
  grava em `docs/faq/images/`; depois copie para `public/faq/images/`), mas ele **cria uma academia
  de demonstração nova a cada execução** no banco para o qual o app aponta (`.env.local`), então não
  foi rodado: apontá-lo para produção deixaria dados de teste lá. Rode contra um projeto Supabase de
  teste. A exceção é `instalar-ios.gif` (tutorial de instalação), que sai da página pública
  `/instalar` e **foi regerado** com `scripts/gerar-video-instalacao.mjs` (precisa do app rodando;
  grava nas duas pastas). Nesta máquina o script não acha o Chromium do projeto: rode uma cópia
  com `chromium.launch({ executablePath: '/opt/pw-browsers/chromium' })`.
- **Material de convite impresso** (`docs/marketing/convite-arenas`): peça pronta para a gráfica
  com nome, site, `@` do Instagram e QR do endereço antigo. Regere junto com a troca de links
  (`src/config.js` + `npm run build`): mudar só o nome deixaria a peça com ArenaOrbi e QR para
  arenahub.
- Os ícones do PWA e `arenahub-symbol*.png` são só a cúpula, sem nome, e não precisam mudar (o
  nome do arquivo é caminho, não texto visível). Os do **manifest** (`public/icons/icon-192x192.png`
  e `icon-512x512.png`) têm fundo LISO `#0b1b33`, o próprio `background_color`, gerados por
  `scripts/generate-pwa-icons.mjs` (ver "Abertura animada do app"). `public/brand/arenaorbi-logo.png` (cúpula +
  "ArenaOrbi", fundo transparente, 1400x622) substitui o antigo `arenahub-logo.png` e **não é
  usado pelo app**, só por material de marketing.
- **`public/og.png`** (prévia do link no WhatsApp e nas redes) já é a ArenaOrbi: cúpula do
  `arenaorbi-logo.png` + "ArenaOrbi" em Sora 800, 1200x630. Foi montada à mão, não há arte oficial.
  O `app/layout.tsx` a referencia como `/og.png?v=2`: as redes guardam a prévia pelo endereço da
  imagem, e sem a versão na URL o WhatsApp seguiria mostrando a antiga. **Ao trocar a imagem de
  novo, suba o número do `v`.** Link já compartilhado antes pode continuar com a prévia velha
  (o cache é da rede social).
- **PWA já instalado** guarda o nome antigo até ser reinstalado: é do sistema operacional.
- Specs e planos em `docs/superpowers/` e o material em `docs/marketing/` são históricos.

`scripts/generate-icons.mjs` gera os ícones do app e **não** gera mais a `og.png` (ele desenhava a
OG antiga, laranja, com "ArenaHub"; rodá-lo desfaria a imagem nova).

**Para regenerar o símbolo da Retrospectiva** (`brandMark.ts`), o comando está no cabeçalho do
próprio arquivo.

### Abertura animada do app (`BrandSplash`)

No app **instalado**, depois da tela de abertura do sistema (ícone sobre o azul, que não dá para
animar), roda uma animação de ~2,8 s: a cúpula aparece como fio de luz, acende e enche de branco, um
reflexo de lente corre pela base e desce até embaixo, e "Arena" + "Orbi" entram da esquerda com
rastro. É a animação que o dono mandou (um GIF de 9 quadros, 309x553, ~2 s), **refeita em CSS**: o GIF
esticado para um celular sairia borrado e a 4 quadros por segundo. Componente em
[components/pwa/BrandSplash.tsx](components/pwa/BrandSplash.tsx) com a linha do tempo em
`brandSplash.module.css`; as imagens são `public/brand/arenaorbi-dome.png` (cúpula cheia, branca) e
`arenaorbi-dome-line.png` (só o contorno fino, o "fio de luz"), ambas PNG cinza+alfa de 1200 px de
largura, geradas da cúpula do logotipo.

- **Relógio único de 2800 ms**: as camadas multi-etapa (fio, enchimento, brilhos, reflexo, ponta)
  usam `animation: … 2800ms linear both` com percentual = ms / 28, e a tabela de tempos está no
  cabeçalho do CSS. Os quadros do GIF dão a referência (cada um dura 220 ms): ao mexer, renderize os
  instantes `i*220+60` pausando `document.getAnimations()` (`currentTime = t`) e compare lado a lado
  com o GIF. Anima só `opacity`/`transform`; os brilhos são camadas com `filter: blur` **estático**
  (máscara da própria cúpula + cor de fundo) que só mudam de opacidade; a exceção é o rastro do nome
  (`text-shadow` horizontal que se recolhe, num texto pequeno por ~0,5 s).
- **Cores do GIF** (branco `#fefefe` e dourado `#e3aa57`, fonte Sora 800): são as da arte que o dono
  mandou, e **não** as do componente `Logo` do app (areia `#F3EDE2`/`#D9B98C`). Se a marca for
  uniformizada, é este arquivo e o `Logo` que têm de concordar.

- **Quando aparece** é decidido por [lib/pwa/splash.ts](lib/pwa/splash.ts), num script inline no
  `<body>` do layout raiz que roda ANTES do primeiro desenho (senão o app piscaria e só depois a
  animação o cobriria). Só em `display-mode: standalone` (ou `navigator.standalone` no iPhone) e
  **uma vez por sessão** (`sessionStorage`): voltar do segundo plano não repete, abrir de novo depois
  de fechado sim. No navegador comum nunca (seria um atraso na frente da landing e do login), e o
  `display: none` faz o navegador nem baixar as imagens (são `background-image`/`mask`). O script põe
  `data-splash` no `<html>`, por isso o `suppressHydrationWarning` ali.
- **Pré-visualizar**: `?splash=1` em qualquer página força a animação, mesmo no navegador.
- **A tela de abertura do SISTEMA vem antes e o app não a remove.** No Android instalado, o
  sistema mostra o ícone do manifest sobre o `background_color` até o primeiro desenho do app (o
  quadrado claro que se vê ali é o próprio `icon-512x512.png`, que tem fundo cheio). O que o código
  controla é QUANTO tempo ela fica. O `start_url` é `/inicio` (`app/inicio/page.tsx`), e com
  `redirect()` direto o servidor só respondia depois do Auth, da consulta de vínculos e ainda do
  SSR de `/home`: medido com 250 ms por chamada ao Supabase, a abertura animada aparecia aos
  **~1,7 s**; hoje aparece aos **~100 ms**. A decisão ficou num `<Suspense>` e o destino sai por
  `Redirecionar`, uma navegação do CLIENTE: a casca do layout raiz (com a abertura) é enviada na
  hora e o documento é o mesmo, então a animação segue de onde estava (medido: ao chegar no destino
  o relógio dela estava em 2150 ms, não em 0). **Não volte ao `redirect()` do servidor nessa
  rota**: depois da casca enviada ele vira um `meta refresh` de 1 s que recarrega a página, e o
  `sessionStorage` ("uma vez por sessão") impede a abertura de voltar, então a animação é cortada
  no meio. Como medir de novo: um servidor falso do Supabase que demora N ms por chamada
  (`NEXT_PUBLIC_SUPABASE_URL` apontando para ele, cookie `sb-127-auth-token` com a sessão em
  `base64-`), o `next dev` e o Playwright com `matchMedia` standalone, cronometrando até
  `[data-brand-splash]` ficar visível e conferindo que o mesmo nó sobrevive à troca de página. Para
  suavizar a tela do sistema em si só o ícone ajuda, e isso foi feito: `icon-192x192.png` e
  `icon-512x512.png` têm fundo liso igual ao `background_color` (antes eram um degradê radial,
  `#0c1c36` nas bordas e `#152e55` no centro, que o sistema mostrava como um quadrado mais claro
  sobre o azul). Para regerar, `node scripts/generate-pwa-icons.mjs`: ele reaproveita a cúpula da
  abertura (`arenaorbi-dome.png`, pintada de `#F3EDE2`) na mesma posição de antes, dentro da zona
  segura de ícone maskable, então o mesmo arquivo serve a `any` e `maskable`. O
  `scripts/generate-icons.mjs` está DESATUALIZADO para estes dois (usa `arenahub-symbol.png`) e
  não os reproduz; rodá-lo traria o degradê de volta. Ficaram como estavam, com degradê:
  `app/icon.png`, `app/apple-icon.png` (ícone do iPhone) e `public/favicon-48.png`, que a tela de
  abertura do Android não usa. **Quando o Chrome troca o ícone de um PWA JÁ instalado não foi
  verificado** (a doc do Chrome sobre atualização do manifesto não pôde ser lida): quem já
  instalou pode continuar vendo o ícone antigo na abertura até o app ser atualizado ou
  reinstalado. Só o ícone da tela inicial muda de aparência para quem instala depois.
- **Nunca prende o app**: sai sozinha no fim (`animationend`), um toque a encerra, e o CSS a
  esconde ao fim mesmo que o JavaScript não rode (`splashOut`, com `visibility: hidden`). Quem
  pede **menos movimento** (`prefers-reduced-motion`) vê a cúpula pronta e o nome em fade, 1,4 s,
  sem fio, reflexo nem rastro.
- **Se mexer na linha do tempo**, `splashOut` (2800 ms, some a 85,7%) e `splashOutShort` (1400 ms)
  têm de acompanhar o total, senão a animação some antes de acabar ou fica parada na tela.
- No jsdom o React escuta `webkitAnimationEnd` (não existe `AnimationEvent`); os testes disparam os
  dois nomes. O Chromium não emula `display-mode`: para testar o "instalado" no navegador, troque
  `matchMedia` num `addInitScript`.

### Carregamento na navegação

Todo clique que troca de página tem de dar sinal na hora: sem isso o admin clicava num
aluno, nada acontecia por alguns segundos e a ficha "abria do nada", e a pessoa clicava de
novo. São duas peças que se completam:

- **`loading.tsx` em TODA pasta com `page.tsx`** dos grupos `(admin)`, `(dashboard)` e
  `(super-admin)`, renderizando `PageLoading` ([components/ui/PageLoading.tsx](components/ui/PageLoading.tsx)):
  esqueleto **com "Carregando…" escrito**, porque cinza sozinho não diz que o clique pegou.
  Variante `dashboard` (aluno, traz o `p-4 pb-24`) ou `panel` (admin e plataforma, cujo
  layout já tem margem). Uma por pasta, não só na raiz do grupo: o limite de Suspense
  precisa ser do segmento que muda, senão a navegação entre irmãos não o remonta.
  **Página nova nasce com o seu `loading.tsx`.**
- **`NavigationProgress`** ([components/ui/NavigationProgress.tsx](components/ui/NavigationProgress.tsx)),
  no layout raiz: barra no topo + chip "Carregando…" depois de 300 ms. Cobre o que o
  `loading.tsx` não cobre: o intervalo até o Next buscar o pedaço da rota e a troca de
  filtro (`?status=`) na mesma página. Começa por um listener de clique no documento na
  fase de **captura** (o `<Link>` chama `preventDefault` no próprio onClick, então na bolha
  todo link pareceria cancelado) e termina quando `usePathname`/`useSearchParams` mudam.
  Navegação por código (`router.push` depois de um clique) chama `startNavigation()` antes.

### Versão do app e sessão

Este app **não tem cache de service worker**: o `@ducanh2912/next-pwa` está nas
dependências mas nunca foi ligado no `next.config.js`, e [public/sw.js](public/sw.js) é
escrito à mão só para push — o handler de `fetch` é um no-op presente apenas para o Chrome
considerar o app instalável. Então deploy novo já chega em qualquer carregamento de página;
o que segura código antigo é a janela do PWA aberta há dias.

[components/pwa/VersionGate.tsx](components/pwa/VersionGate.tsx) (montado no layout raiz)
compara a build inlinada no bundle com a de `/api/version`. Voltou de mais de 30 min em
segundo plano → recarrega sozinho; em uso → mostra o aviso, porque recarregar por cima de
uma chamada ou de um formulário meio preenchido destruiria trabalho do professor.

**Para exigir que todos entrem de novo**, bumpe `SESSION_EPOCH` em
[lib/version.ts](lib/version.ts). O `middleware.ts` limpa os cookies de sessão e manda para
o `/login` — no middleware, e não no cliente, para valer também para quem está rodando um
bundle antigo. Deploy de rotina **não** mexe nesse número: subi-lo derruba a base inteira.
Cookie de época ausente é tratado como "em dia", nunca como "precisa reautenticar" — senão o
próprio deploy que introduziu o mecanismo teria expulsado todo mundo.

### Responsividade

O app é usado em celular, e o piso é **320px** (iPhone SE), não 375. Há um breakpoint
extra `xs: 400px` em [tailwind.config.ts](tailwind.config.ts) — os defaults do Tailwind
começam em `sm: 640px`, então sem ele não havia como dizer "só em celular pequeno".
`pb-safe` depende do par `spacing.safe` + `viewportFit: 'cover'` (em [app/layout.tsx](app/layout.tsx));
os dois andam juntos, e sem o segundo `env(safe-area-inset-*)` resolve 0.

Cinco defeitos se repetem — vale conhecer todos antes de escrever linha nova:

1. **`flex justify-between` sem `gap-*` e sem `shrink-0` no chip da direita.** Os dois
   filhos encolhem até o min-content e se encostam. Quando o lado esquerdo é longo,
   empilhe (`flex-col xs:flex-row`) em vez de só `flex-wrap`: com `flex-1` a base é 0,
   então o chip nunca sai da linha e o texto vira uma coluna de uma palavra por linha.
2. **`truncate` em `<td>` de tabela auto-layout.** `truncate` implica `nowrap`, e o
   texto inteiro passa a contar para a largura mínima da tabela: as reticências nunca
   aparecem e um wrapper `overflow-hidden` amputa colunas em silêncio. Use
   `table-fixed` + `max-w-0` na célula.
3. **`truncate` num item flex sem `min-w-0`.** Um filho flex não encolhe abaixo da
   largura do próprio conteúdo por padrão (`min-width: auto`) — `truncate` só reduz
   quando o item já pode ficar menor que o texto. Sem `min-w-0` ao lado de `flex-1
   truncate`, uma URL ou nome comprido em fonte monoespaçada empurra o card (e a
   página inteira) para além da tela em vez de cortar com reticências; foi assim que
   `CoverImageCard.tsx` vazava a fileira de "Ações" inteira para fora da viewport.

4. **Elemento mais largo que a tela tira os modais do lugar.** No Chrome do Android, a
   área de referência do `position: fixed` cresce até o elemento mais largo da página, e
   todo modal `fixed inset-0` centraliza nessa área maior: abre cortado, metade para fora.
   Por isso `html` **e** `body` têm `overflow-x: clip` em `app/globals.css`; só no `html` não
   basta (medido com o Pixel 5 do Playwright).

5. **Grid responsivo sem a coluna do celular.** `grid gap-3 sm:grid-cols-2` não tem coluna
   definida abaixo do `sm`: a coluna implícita cresce até o conteúdo mais largo, e um link
   com UUID em `truncate` deixava o card com 613px numa tela de 361px. Com o `clip` do item
   4, o excesso some sem rolagem (o "Copiar" e o fim das mensagens do torneio sumiram assim).
   Todo grid com `sm:`/`md:`/`lg:grid-cols-*` declara `grid-cols-1` (`minmax(0,1fr)`, a
   mesma coluna que encolhe). `lib/utils/gridBaseColumns.test.ts` barra o que esquecer.

`npm run test:responsive` mede isso em 320/375/414px sobre a bancada
[app/dev/responsivo](app/dev/responsivo/page.tsx) (fixtures fixas, **sem** Supabase — roda
em qualquer lugar). As asserções são três: nada estoura sem ser contido, rótulo de KPI
não passa de 2 linhas e valor de KPI não quebra. As duas últimas existem porque medir
estouro sozinho tem ponto cego: com quebra permitida, um rótulo em caixa estreita não
transborda — ele viborneia em 5 linhas, que é o defeito de verdade. Os screenshots
saem em `tests/.artifacts/bancada-<largura>px.png`. Ao mexer num componente da
bancada, atualize a fixture: ela replica o layout real e um teste sobre marcação
desatualizada passa sem medir nada.

### Planned but Not Yet Implemented

The `features/` directory (aulas, financeiro, torneios) and most dashboard pages are planned for Plan 2+. Most `app/(dashboard)/` pages currently show placeholder text. The spec is at [docs/superpowers/specs/2026-05-31-beach-tennis-app-design.md](docs/superpowers/specs/2026-05-31-beach-tennis-app-design.md). Comunidade (`features/comunidade/`) já está implementada (feed social), mas saiu do menu do aluno — ver [docs/superpowers/specs/2026-07-31-video-cameras-iframe-design.md](docs/superpowers/specs/2026-07-31-video-cameras-iframe-design.md).

A aba "Vídeo" virou **Liga** (`/liga`; `/video` redireciona), com o vídeo como bloco interno. As quatro fases de [docs/superpowers/specs/2026-08-02-liga-gamificacao-aluno-design.md](docs/superpowers/specs/2026-08-02-liga-gamificacao-aluno-design.md) estão implementadas: motor de pontos e divisões, medalhas, elogios + comunidade e mural de fotos. A Liga nasce desligada por academia (`system_settings.liga_enabled`).

- **Camisa do inscrito: tamanho e, quando estampada, o nome**
  (`tournaments.shirt_sizes_enabled` / `shirt_names_enabled` + `tournament_entries.shirt_size`,
  `partner_shirt_size`, `shirt_name`, `partner_shirt_name`; regras em
  [lib/torneios/shirt.ts](lib/torneios/shirt.ts)).
  Fica **por inscrição**, não no perfil: a camisa é feita para AQUELE torneio, e a mesma
  pessoa pede baby look M num evento e tradicional G noutro. Duas colunas pelo mesmo motivo
  de `payment_status`/`partner_payment_status` — em dupla fixa são duas pessoas na mesma
  linha. A chave por torneio existe porque torneio sem brinde não pode passar a exigir um
  campo a mais de quem se inscreve; ligada, o campo é **obrigatório** e `validateShirtSize`
  é chamada nos SEIS caminhos de inscrição (aluno logado, avulso do link público, convite
  por WhatsApp, parceiro aceitando, admin inscrevendo e a fila, que herda o tamanho da
  inscrição original) — um deles sem a validação deixaria entrar sem tamanho justamente no
  torneio que existe para ter a planilha. Quem escolhe parceiro de uma lista responde pelos
  dois; quem convida por WhatsApp responde só pelo próprio, porque o parceiro passa pela
  tela do convite. O resumo na tela e a planilha (.xlsx) saem da MESMA lista (`summarizeShirtSizes` /
  `shirtRowsToSheet`), e a planilha é ordenada por TAMANHO — quem a recebe está separando
  pilhas de camisa, não procurando um nome. A chave do NOME é aninhada na da camisa
  (`shirtConfig` aplica o teto: nome sem camisa não existe), e o nome estampado é coluna
  própria, nunca `full_name` — a estampa diz "Zeca" e a lista de conferência precisa dizer
  "José Carlos", e reaproveitar o cadastro mandaria o nome do documento para a serigrafia.
  `MAX_SHIRT_NAME` é largura de ESTAMPA, não do banco: dito antes de digitar, a pessoa
  escolhe o que cortar; dito depois, o silk corta por ela. **Ligar a camisa depois** é o
  caso normal (o patrocínio fecha com gente já inscrita): `updateTournamentShirts` mexe na
  chave em `/admin/torneios/[id]/editar` e devolve quantos confirmados ficaram sem tamanho.
  Quem já estava dentro tem DOIS caminhos, de propósito — o aluno informa o dele em
  `MyShirtCard` na página do torneio, e o admin preenche por quem falta na lista do
  `ShirtsCard`; depender só do aluno deixaria a encomenda refém de quem não abre o app, e
  só do admin devolveria o WhatsApp um-a-um que o recurso veio matar. Os dois passam por
  `setEntryShirt`, que deriva o lado da inscrição quando quem chama não é admin — receber
  `side` do cliente deixaria alguém escrever a camisa do parceiro
- **Inscrição de torneio: o preço é o preço** ([lib/torneios/entryCharge.ts](lib/torneios/entryCharge.ts)).
  A decisão era `(entry_price_cents ?? 0) > 0 && !!pix_key`, e por isso a arena com Mercado
  Pago conectado que não cadastrou chave PIX criava torneio de R$ 60 em que TODA inscrição
  nascia `free` — o mesmo defeito que o day use teve, pela mesma causa: confundir "tem preço"
  com "tem ESTA forma de receber". `resolveEntryCharge` separa os dois: havendo valor a
  inscrição é cobrada, e o que varia é o método — `mercadopago` (o gateway vence, confirma
  sozinho), `pix_manual` (chave do torneio + comprovante) ou **`on_site`** (sem forma online,
  a inscrição fica pendente e o admin dá baixa em `confirmEntryPayment`). `computePersonPayment`
  lê o token do gateway **dentro** dela, e não por parâmetro: são nove pontos de chamada em
  cinco arquivos, e um que esquecesse devolveria inscrição grátis em torneio pago. A página
  pública e `/p/[token]` usam a mesma régua, e `PAY_ON_SITE_NOTICE` é o texto do caso sem
  pagamento online — mostrar o valor sem ação nenhuma deixava o atleta sem saber o que fazer
- **Inscrição com pagamento pendente se anuncia ao próprio aluno.** Na página logada
  (`/torneios/[id]`), a parte do aluno ainda não paga vira `MyEntryPaymentCard`: tag
  "Pagamento pendente" (ou "em análise", com comprovante enviado) e botão para o link
  pessoal `/p/<token>`, o MESMO que o admin manda na cobrança (`ensureEntryPaymentToken`,
  idempotente). Vale o LADO do aluno (`sideOfEntry` + `chargeFor`), não o status do
  titular, e continua na tela depois que as inscrições fecham. No admin, a mensagem de
  "Enviar acesso" leva o link de pagamento pelo campo `payment` de `buildAccessMessage` (e
  aí deixa de dizer "confirmada"), e `CopyPaymentLinkButton` cobre quem não tem WhatsApp
  cadastrado.
- **Mudar a inscrição de categoria** (`moveEntryToTournament`,
  [features/torneios/moveEntryActions.ts](features/torneios/moveEntryActions.ts); regras puras em
  [lib/torneios/moveEntry.ts](lib/torneios/moveEntry.ts)). Botão "Mudar categoria" em cada
  inscrição de `/admin/torneios/[id]`, só para admin. Existe porque a saída era editar
  `tournament_entries.tournament_id` no SQL Editor, que pulava toda trava, ou apagar e
  reinscrever, que perdia pagamento, comprovante e lugar na fila. É a MESMA linha que muda de
  torneio (o link `/p/<token>` e o convite de parceiro vão junto, porque `tournament_id` deles
  é atualizado). Travas: os dois torneios em `draft`/`open` (depois do sorteio a dupla está
  gravada nas partidas), mesmo `participant_type`, regra de gênero do DESTINO, ninguém da
  inscrição CONFIRMADO lá, e vaga livre para inscrição confirmada (fila de espera e vaga
  oferecida entram na FILA do destino, porque a oferta era de uma vaga da origem). Estar na
  fila ou com vaga oferecida no destino **não** trava: essa entrada da mesma pessoa é
  substituída pela que chega (`resolveTargetConflicts`), e a vaga oferecida dela deixa de
  contar como ocupada. Foi o caso real: confirmado e pago no Avançado, com vaga oferecida no
  Iniciante, e o app dizia "já está inscrito". Só trava se a fila for em dupla com alguém de
  fora da inscrição, que sairia junto. Cobrança: **pago fica pago**
  (e o admin recebe aviso se o preço do destino é outro, a diferença é acertada por fora);
  pendente ou grátis passa ao preço do destino com o **mesmo desconto** que já tinha.
  Recalcular por `computePersonPayment` contaria a própria inscrição como "2º torneio da
  semana". O ponto de participação da Liga sai do torneio antigo e entra no novo, e as
  ofertas vencidas dos dois lados são limpas (`expireStaleOffers`, em
  `features/torneios/waitlistPromotion.ts`, fora do `actions.ts` porque tudo exportado de
  arquivo `'use server'` vira endpoint público).
- **Lista de espera do torneio só existe com vaga ainda não paga, e não anda sozinha**
  (`newEntryStatus` em [lib/torneios/waitlist.ts](lib/torneios/waitlist.ts); servidor em
  `decideNewEntryStatus`, `features/torneios/waitlistPromotion.ts`). Com vaga livre a
  inscrição confirma. Lotado com alguém sem pagar (lado `pending` ou vaga oferecida): entra
  na fila, porque aquela vaga ainda pode virar de outra pessoa. Lotado e tudo pago (ou grátis):
  **esgotado**, a inscrição é recusada (`SOLD_OUT_MESSAGE`) em vez de pôr a pessoa numa fila
  que nunca anda. A mesma decisão nos QUATRO caminhos de inscrição (aluno, avulso do link
  público, convite de dupla e admin), e as telas do aluno dizem "esgotado" ou mostram
  `WAITLIST_SIGNUP_NOTICE`. Ninguém sai da fila automaticamente: a oferta de vaga de 48h foi
  desligada a pedido da arena (segurava vaga para quem nem lembrava do torneio). O admin
  pergunta pelo WhatsApp (`buildWaitlistInterestMessage`) e usa **Colocar na vaga**
  (`placeFromWaitlist`, `features/torneios/waitlistAdminActions.ts`), que exige vaga LIVRE:
  quem não pagou continua dono da vaga até o admin cancelar por falta de pagamento. A
  inscrição sai confirmada com a cobrança calculada, o link `/p/<token>` gerado e o aviso
  pronto no WhatsApp (`buildWaitlistPlacedMessage`). Ofertas `offered` antigas continuam
  valendo até vencer (`confirmWaitlistOffer`).
- **Classificação do Super só para o admin até encerrar** (`standingsVisible`,
  [lib/torneios/formats.ts](lib/torneios/formats.ts)). No americano o parceiro muda a cada
  rodada e a tabela à vista no meio do torneio fazia quem estava atrás desistir. O atleta (e a
  página pública) vê os placares e lança o do próprio jogo; a tabela aparece para todos quando
  o admin encerra. Os outros formatos seguem com a tabela aberta, porque nela está quem passa
  de fase.
- **Super sem dupla masculina** (`tournaments.draw_no_male_pairs`, card "Sorteio das duplas" em
  `/admin/torneios/[id]/editar`, só no formato `americano`; sorteio em
  [lib/torneios/schedule/americanoMixed.ts](lib/torneios/schedule/americanoMixed.ts)). Ligada,
  todo homem joga com uma mulher: duplas MF ou FF, nunca MM, e por isso nunca dois homens
  contra duas mulheres. Coluna própria, e não `allowed_pair_genders`: aquela é regra de
  inscrição, e reutilizá-la faria "sem dupla masculina" recusar a inscrição dos homens. O
  método do círculo de `americano.ts` não serve aqui (ele junta todo mundo com todo mundo),
  então cada rodada é montada por busca: descansa quem jogou mais, forma as duplas sem MM
  minimizando parceiro repetido e casa os confrontos minimizando adversário repetido, no
  mesmo número de rodadas e jogos do Super comum. Várias ordens de desempate são tentadas
  (teto de 1,2 s) e fica a de melhor nota. Medido: 2 homens e 8 mulheres sai sem nenhum
  parceiro repetido; com 3 e 7 cada homem repete uma parceira (8 jogos, 7 mulheres), e as
  repetições que sobram em outros casos são o piso que a própria regra impõe (poucas
  mulheres para muitos homens). A regra **não é quebrada nunca**: gênero em
  branco recusa o sorteio dizendo de quem falta (`generateBracket`), e o admin define ali mesmo,
  na lista de inscritos (`SetGenderButtons` → `setParticipantGender`, que só preenche quem está
  em branco e só para inscrito daquele torneio): a ficha de `/admin/alunos/[id]` não abre para
  ATLETA, e quem chega pelo link do torneio é atleta. E homem demais para as
  vagas de homem em quadra (`mixedDrawProblem`) recusa com a conta, em vez de gerar. Recusa
  também quando os homens que não cabem em quadra descansariam em toda rodada (10 com 6
  homens, 6 com 4, 14 com 8): as mulheres jogariam mais partidas que eles.
- **Super com confrontos do mesmo tipo** (`tournaments.draw_same_type`, terceira opção do
  mesmo card; `generateSameTypeAmericanoSchedule` em `americanoMixed.ts`). Dupla só enfrenta
  dupla do mesmo tipo: MM x MM, FF x FF, misto x misto, nunca 3 homens e 1 mulher na quadra.
  Pedido da arena com 4 homens e 4 mulheres, caso em que sai perfeito: 7 rodadas, 7 jogos
  cada, nenhum parceiro repetido. É **opção escolhida pelo admin**, não detecção automática:
  mudar o sorteio sozinho por causa da contagem de inscritos surpreenderia quem quer o Super
  livre. As duas chaves de gênero são exclusivas (`updateTournamentDrawRules` grava as duas a
  partir de um `rule`). A conta que sustenta a regra: em cada rodada cada tipo de dupla
  aparece um número PAR de vezes, então o número de homens em quadra é par. Por isso
  `sameTypeDrawProblem` recusa homens em número ímpar, salvo com descanso e homens = mulheres
  (aí descansa um de cada); com homens em número par descansam dois do mesmo sexo. Sexo em
  branco recusa como na outra regra. Testado em todas as combinações válidas de 4 a 16.
- **No Super todo mundo joga o mesmo número de partidas** (`superRounds`, em
  `americanoMixed.ts`). A classificação SOMA vitórias e games, então um jogo a mais é
  vantagem. Com N múltiplo de 4 ninguém descansa e são N−1 rodadas (círculo). Com 6, 10 ou
  14 sobram 2 de fora por rodada, e em N−1 rodadas a conta não fecha: com 10 eram 9 × 8 =
  72 vagas para 10 pessoas, e duas jogavam 8 enquanto oito jogavam 7. Por isso esses
  tamanhos têm **N rodadas** (cada um joga N−2), com ou sem a regra de gênero. O Super comum
  nesses tamanhos passa pela mesma busca (`generateBalancedAmericanoSchedule`), porque o
  círculo só cobre N−1 rodadas. Custo aceito: uma rodada a mais de quadra e, no Super comum
  com 10 ou 14, até UMA dupla repetida. A nota do sorteio pesa qualquer diferença de jogos
  acima de tudo, então nenhuma tentativa desigual é escolhida.
  `generateBracket` passou a recusar sortear por cima de partida com placar (antes apagava
  resultado), e a tela do torneio ganhou **Sortear de novo** enquanto nenhum placar existe,
  que é como uma regra ligada depois chega às rodadas já sorteadas.
- **Página pública do evento (`/e/[slug]`) é a que vai no WhatsApp**, e é lida no celular.
  A capa (`tournament_events.cover_image_url`) sobe pelo painel do evento em
  Admin › Torneios › Editar conteúdo (`EventCoverField` → bucket `tournament-images`,
  `updateTournamentEventCover`) e aparece **inteira, na proporção dela**, com o título
  embaixo: a capa real é o FLYER, e recortá-la a 224px com 85% de escurecimento para o
  título caber por cima apagava a arte. Pelo mesmo motivo o OG não declara 1200x630 (o
  WhatsApp recortava o flyer quadrado como faixa). A ordem é título → quando/onde →
  **categorias** → sobre/regulamento: quem chega pelo link já leu o post, e a descrição
  antes empurrava a inscrição para a terceira rolagem. A hora do cabeçalho vem do torneio
  que começa primeiro no primeiro dia (`eventStartTime`), porque o evento não tem hora
  própria. Os números (torneios/abertas/inscritos) só aparecem com pelo menos um inscrito:
  "Inscritos 0" num link recém-divulgado é prova social ao contrário. O nível do torneio
  era cravado em `iniciante` na criação (o card do "Avançado" dizia "Iniciante"); hoje é
  escolhido no formulário e corrigível em `/admin/torneios/[id]/editar`
  (`updateTournamentLevel`).
- **Torneio: como a partida é contada** (`tournaments.scoring_mode`, `'set' | 'fixed_games'`,
  default `set`; regra em [lib/torneios/matchScore.ts](lib/torneios/matchScore.ts)). Em `set`,
  `games_per_set` é o ALVO (ganha quem chega a 6) e a soma dos lados é livre. Em
  `fixed_games` — o Super/Americano que o beach tennis joga de verdade — ele é o TOTAL da
  partida: os 5 games são jogados até o fim e vence quem fizer 3 (`gamesToWin` deriva a
  maioria do total, nunca um campo à parte). A validação recusa soma diferente do total, e
  isso não é rigor: aceitar `3x1` num formato de 5 tira 1 game da contagem dos QUATRO
  jogadores daquela partida. `scoreRuleFrom` é a leitura única — servidor
  (`recordMatchResult`/`reportMatchResult`), card de placar e rótulo público saem dela, e o
  card completa o outro lado sozinho porque o total é fixo. O terceiro modo é **`tiebreak`**, o
  **Super Tiebreak**: a partida é UM tie-break de 7, 10 ou 15 pontos (`TIEBREAK_POINTS`;
  `games_per_set` guarda o alvo e `games1/games2` guardam PONTOS). Vence quem chega ao alvo com
  2 de vantagem (10x8, 12x10); a validação recusa empate, jogo que não chegou ao alvo e
  prorrogação sem os 2 pontos. Não completa o outro lado sozinho (o "1" de "10" viraria 10 x 10).
  Classificação igual (vitórias → pontos ganhos → confronto direto), com `scoreUnit` trocando
  "games" por "pontos" na tabela e no card de placar. Sorteio é o Super comum: todos jogam com
  todos, independente do sexo.
- **Trazer inscritos de outros torneios** (`ImportEntrantsCard` em `/admin/torneios/[id]`,
  actions em [features/torneios/importEntrantsActions.ts](features/torneios/importEntrantsActions.ts)).
  Para o Super Tiebreak montado com quem jogou outro campeonato (aberto ou encerrado): filtra
  por torneio de origem e por nome, marca e inclui. A lista (todo inscrito confirmado da arena)
  é paginada e só carrega ao abrir o card. Cada pessoa passa pela régua normal (gênero da
  categoria, `decideNewEntryStatus`, `computePersonPayment`, ponto da Liga, link de pagamento) e
  quem não passa volta com o motivo, sem derrubar o resto. Só antes da chave e fora de dupla
  fixa, onde a inscrição é da dupla.
- **Grupo do WhatsApp do torneio** (`WhatsAppGroupCard` em `/admin/torneios/[id]`, regras puras em
  [lib/torneios/whatsappGroup.ts](lib/torneios/whatsappGroup.ts), link em
  `tournaments.whatsapp_group_url`). O WhatsApp só deixa adicionar ao grupo quem está salvo
  nos contatos, e mandar convite um por um era o que a arena não queria (e o "Enviar acesso"
  gera senha nova a cada clique). Três saídas em lote: **contatos (.vcf)** só com inscritos
  confirmados com WhatsApp, nomeados **"ArenaHub <nome>"** (`CONTACT_NAME_PREFIX`, pedido da
  arena: buscar "ArenaHub" no "Adicionar participantes" traz todos), torneio em `ORG` e número
  em E.164; **planilha (.xlsx)** com nome, WhatsApp, número com 55, situação e pagamento
  (inscritos primeiro, depois a fila); e o **link de convite** (`normalizeGroupInviteUrl`
  recusa o que não é `chat.whatsapp.com`), que vira o botão "Entrar no grupo" na página do
  torneio para quem está inscrito, nunca na página pública.
- **Ordem da classificação: 1) vitórias, 2) games ganhos, 3) confronto direto**
  ([lib/torneios/standings.ts](lib/torneios/standings.ts)). Começava pelo SALDO, o que punha
  na frente quem venceu pouco e goleou nas poucas vezes. O confronto direto **nunca** é
  comparador global — ele não é ordem total (A ganha de B, B de C, C de A), e um comparador
  circular dentro de `sort` daria tabela diferente a cada execução. Ele é aplicado como
  mini-tabela DENTRO de cada bloco empatado em (vitórias, games), contando só os confrontos
  entre os empatados; parceiros da mesma dupla não contam (não se enfrentaram), e o saldo
  sobrou como último desempate determinístico. `StandingsTable` imprime a ordem embaixo da
  tabela — sem isso, quem está em 3º com mais vitórias que o 2º acha que o app errou a conta.
  Somar em total só é justo porque todos jogam o mesmo número de partidas (`superRounds`).
- Medalha (`liga_medals`) **não dá ponto** e o catálogo vive em código (`lib/liga/medals.ts`), não em tabela: acrescentar medalha é deploy, e a passada diária do cron `liga-streak` concede retroativamente a quem já cumpre o critério.
- Elogio (`liga_kudos`) é a única parte fraudável do sistema. As travas moram no **banco** (`unique (org, from, to, iso_week)`) e em `lib/liga/kudos.ts`; receber vale mais que dar de propósito. Elogio barrado pela trava é gravado assim mesmo, só sem ponto.
- O feed (`features/comunidade/`) voltou ao menu como **seção da Liga**; `/comunidade` redireciona. `posts.is_pinned` é o mural de comunicados do admin.
- Fotos de torneio (`tournament_photos`) vão para um bucket **privado**, servidas por URL assinada — ao contrário de `tournament-images` (capa, pública). Upload só por server action de admin.
- Três crons: `liga-streak` (diário), `liga-season-close` (dia 1º) e `liga-season-alert` (diário, dispara só a 2 dias do fim da temporada).
- Fontes extras de ponto (`features/liga/extraPoints.ts`) premiam comportamento que ajuda a academia: self check-in, cancelar dentro da janela, pegar vaga da fila, agendar com antecedência, cadastro completo (uma vez na vida) e day use. Todas best-effort — a Liga falhando nunca derruba a operação de origem.
- Premiação: `liga_prizes` é o que a academia **promete** (editável enquanto a temporada roda) e `liga_prize_awards` é o que ela **deve**, congelado no fechamento. Sem essa separação, reescrever o prêmio em janeiro mudaria retroativamente o que alguém ganhou em dezembro.
- O fechamento **avisa**: um push por aluno com o que aconteceu com ele (campeão, subiu, caiu), texto em `lib/liga/seasonCloseNotice.ts` e montagem em `buildSeasonCloseNotices`. Quem terminou com 0 ponto não recebe nada — avisar quem não apareceu é cobrança, não notícia. Best-effort: falha de aviso nunca desfaz um fechamento já gravado.
- **Não existe tabela de histórico de temporada** e não deve existir: `liga_standings` é escopado por `season_id` e o fechamento não apaga as linhas da temporada que fechou. `getSeasonHistory()` lê esse passado. "Campeão da temporada" é o 1º da divisão mais alta que teve alguém com ponto — e não o maior número de pontos da academia, que premiaria o volume do Bronze em vez do patamar.
- A régua do **cadastro completo** mora em `lib/liga/profileComplete.ts`, pura, e é usada nos dois lados: `checkProfileComplete` concede o ponto e `getProfileBonusStatus` diz ao aluno o que falta (card no Perfil). Mexer na régua num lugar só faz o app prometer ponto que o motor não paga — foi assim que o defeito original apareceu.
