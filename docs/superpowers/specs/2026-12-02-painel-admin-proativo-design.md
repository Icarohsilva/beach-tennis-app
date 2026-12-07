# Painel do admin mais proativo

## Contexto

Pesquisa competitiva no Opivô mostrou um dashboard que empurra o admin pra agir: checklist
de implantação pós-cadastro, fila de pendências no nível da academia, e um nudge pra
preencher vagas ociosas. Conferindo [app/(admin)/admin/dashboard/page.tsx](../../../app/(admin)/admin/dashboard/page.tsx)
e as peças em `features/painel/`, o ArenaHub já tem bastante disso:

- `AdminHero` + `StatCard`s + `DayTimeline` (agenda do dia com marcador "agora" e
  ocupação por turma) + `OccupancyPanel` (% do dia, turma mais cheia/mais vazia) +
  `AdminCalendar` (mês).
- Um card de pendência, mas estreito: só `trial_bookings` pendentes.

Faltam quatro coisas, confirmadas no código (não é achismo):

1. Nenhum checklist de setup depois do cadastro — `app/onboarding/page.tsx` roda uma vez
   (endereço/esportes/WhatsApp) e marca `organizations.onboarding_completed`; depois disso
   não há mais nenhum empurrão.
2. A fila de pendência é só experimentais — comprovante de day use a conferir, check-in
   Wellhub incerto e day use sem pagamento já têm telas próprias (`/admin/grade/dayuse`,
   `/admin/wellhub`), mas nenhuma aparece resumida no dashboard.
3. `DayTimeline` lê só `class_sessions` — reserva de day use do dia não aparece na agenda.
4. Não existe sinal de "sobrou horário livre hoje, divulga" — `OccupancyPanel` fala de
   ocupação de TURMA, não de vaga de day use.

**Achado que muda o escopo**: o Opivô tem "turma sem professor" na fila deles porque eles
atribuem 1 professor por turma. `types/index.ts` → `Class` não tem esse campo — ArenaHub
não guarda professor↔turma hoje. Esse sinal fica fora deste projeto; é pré-requisito do
projeto de repasse de professor (que precisa dessa coluna de qualquer forma).

## Escopo

### 1. Checklist "Implantação da arena"

Novo componente `features/painel/SetupChecklist.tsx`, renderizado no dashboard logo
depois do `AdminHero`, só quando pelo menos um item estiver pendente (desaparece sozinho
quando os 5 baterem — sem botão de dispensar, não tem por que esconder antes de resolver):

| Item | Como verifica | Link |
|---|---|---|
| Criar a primeira turma | `classes` com `organization_id` = org, `is_active = true`, count > 0 | `/admin/grade/nova-turma` |
| Gerar a grade | `class_sessions` da org, count > 0 | `/admin/grade` |
| Cadastrar alunos | `memberships` role=student, org, `archived_at is null`, count > 0 | `/admin/alunos` |
| Definir valores de plano | `plan_billing_options` com `organization_id` = org (via join em `subscription_plans`), count > 0 | `/admin/financeiro/planos` |
| Convidar alunos pro app | pelo menos 1 `membership` student com `user_id` que já tem login (ou simplesmente: count de students > 0 — mesma condição do item 3, então na prática este item é "compartilhar o código" com link direto pro código, sempre clicável) | `/admin/equipe` (onde já mostra o `invite_code`) |

Cada verificação é uma query `count: 'exact', head: true` a mais, rodando em paralelo
com as que o dashboard já faz (`Promise.all` existente). Sem tabela nova, sem flag de
"completo" gravada — é sempre recalculado, então nunca fica dessincronizado do estado real
(ex: se alguém apagar a única turma, o item volta a aparecer).

### 2. "Precisa de você" — fila unificada

Novo componente `features/painel/AttentionQueue.tsx`, logo depois dos `StatCard`s,
substituindo o card solto "Aulas experimentais pendentes" que existe hoje
(linhas 260-283 de `page.tsx`). Cada linha = ícone + texto + contador + botão "Ver":

- **Aulas experimentais pendentes** — já existe (`trial_bookings` status pending);
  só muda de lugar/visual, reaproveitando `TrialCardActions`.
- **Comprovante de day use a conferir** — sinal NOVO: hoje a revisão de comprovante
  (`features/dayuse/receiptActions.ts`) é vista slot por slot em `/admin/grade/dayuse`;
  precisa de uma consulta nova que cruze todos os slots futuros/de hoje da organização e
  conte reservas com comprovante pendente de revisão.
- **Check-in Wellhub "Conferir"** — reaproveita `getAppCheckinsForReview`
  (`features/checkin/appCheckinQueries.ts`), só soma o total pra mostrar o contador aqui
  e linka pra `/admin/wellhub`.
- **Day use confirmado sem pagamento** — sinal NOVO: consulta cruzando slots da
  organização por reservas `confirmed`/`on_site` sem baixa de pagamento, pra linkar pra
  `/admin/grade/dayuse` (ações de cobrar/cancelar já existem lá, via
  `cancelDayUseBookingAsAdmin`).

Cada linha só aparece se o contador for > 0. Card inteiro some se todos os contadores
forem 0 (texto "Tudo em dia" opcional — a decidir na implementação, não crítico pro spec).

### 3. Day use na "Agenda de hoje"

`DayTimeline` (`features/painel/DayTimeline.tsx`) ganha uma segunda fonte de dados: além
das `class_sessions` de hoje, a página busca também os `dayuse_slots` de hoje com reserva
confirmada, e monta itens no mesmo formato `TimelineSession` (reaproveitando o campo
`kids` como `false` sempre, já que day use não distingue infantil/adulto). Um campo novo
(`kind: 'turma' | 'day_use'`) diferencia visualmente o item (badge/ícone diferente do
badge "KIDS" que já existe), mantendo ordenação por horário e o marcador "agora" igual.

### 4. "Horários vagos hoje"

Novo componente `features/painel/OpenSlotsCard.tsx`, empilhado abaixo do `OccupancyPanel`
na coluna "Resumo". Só renderiza se a academia tiver day use ativo (mesma condição que já
gate outras telas de day use) **e** houver pelo menos 1 slot de hoje sem reserva. Mostra
"N vagas livres hoje" e um botão que monta o link de WhatsApp
(`https://wa.me/?text=...`) com a URL pública da página de day use da academia
(`dayuse_pages` publicada, ou o link direto de um slot se não houver página) — mesmo
padrão de montagem de mensagem que o resto do app já usa para links de WhatsApp.

## Fora de escopo

- Sinal "turma sem professor" (sem campo professor↔turma no schema — ver projeto de
  repasse).
- Botão de "dispensar" o checklist antes de completar.
- Mudar `AdminCalendar` ou `StatCard`s existentes.
- Incluir torneio na "Agenda de hoje" (só turma + day use).
- Comprovante de torneio na fila "Precisa de você" — não existe fluxo de revisão de
  comprovante para torneio hoje (confirmado: não há função equivalente a
  `rejectDayUseReceipt` para `tournament_entries`); ficaria sem link de ação real.

## Testes

- Funções puras novas (se a lógica de "quais itens faltam" for extraída pra uma função
  testável, ex: `lib/painel/setupChecklist.ts`) ganham `.test.ts`, no padrão do resto do
  repo.
- Consultas novas (comprovante cross-slot, day use sem pagamento) não precisam de teste de
  integração novo — reaproveitam o padrão de `fetchAllPages`/contagem já testado em outras
  partes do código.
- Verificação manual: academia nova (poucos dados) mostra o checklist; academia com dados
  mostra a fila só quando houver pendência real; `DayTimeline` mistura turma e day use sem
  quebrar ordenação.
