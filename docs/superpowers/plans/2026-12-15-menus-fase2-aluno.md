# Menus do aluno (Fase 2 de 3) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar a barra de baixo do aluno por uma pílula flutuante (Home, Agenda, Arena, Liga, Mais) com folha "Mais", enxugar o topo e criar a rota `/agenda` (Semana | Mês), tirando esses dois blocos da Home.

**Architecture:** Um módulo puro (`lib/nav/studentNav.ts`) guarda a barra, os atalhos do Mais e a regra do item ativo; `StudentBottomNav` o desenha (pílula + folha irmã, como o `AdminBottomNav` da Fase 1). A montagem dos dados da agenda sai da Home para `features/agenda/studentAgendaQuery.ts`, que a Home e a nova `/agenda` compartilham. O layout `app/(dashboard)/layout.tsx` só monta o modelo e delega.

**Tech Stack:** Next.js 14 App Router · TypeScript · Tailwind · lucide-react 1.x · Vitest + Testing Library (jsdom) · Playwright (bancada `app/dev/responsivo`) · driver.js (tour)

**Spec:** `docs/superpowers/specs/2026-12-15-menus-navegacao-design.md` (seções "Aluno no app", "Modelo compartilhado", "Riscos"). A Fase 3 (Configurações em hub e Perfil em lista) terá plano próprio; nada dela entra aqui, nem o Perfil como lista (a linha "Ver meu perfil" só aponta para o `/perfil` de hoje).

**Decisões deste plano em relação ao spec** (cada uma entra no PR):
- **Sem portal.** O spec manda montar barra e Mais fora do `div` do `PullToRefresh`. No layout do aluno o `BottomNav` já é irmão do `<main>` (que contém o `PullToRefresh`), então basta **manter** `StudentBottomNav` depois de `</main>`. Portal só seria necessário se ele passasse a morar dentro da página.
- **Visitante sem Mais.** Quem não é aluno fica com 3 itens (Explorar, Arena, Perfil), como o spec manda, e portanto não tem para onde mover Ferramentas, Ajuda e Plataforma: para ele o **topo continua como hoje**. O topo enxuto (academia + sino) vale para quem é aluno.
- **Perfil não é atalho da grade.** A linha "Ver meu perfil" do cabeçalho da folha já leva a `/perfil`; repetir como atalho seria redundância. `/perfil` continua ativando o Mais.
- **Rota fora da barra cai no Mais** (como no admin), não só as cinco do spec: `/retorno-pagamento` ou uma rota futura não deixam a pílula sem lugar. No visitante, rota fora da barra deixa a pílula sem destaque.
- **Tour do aluno com 5 passos**: o passo "Perfil e ajuda" vira "Mais" (a pílula do Mais está sempre à vista; não precisa abrir a folha), entra o passo "Agenda", e a folha fecha quando o tour é reaberto pelo Ajuda (`tour:replay`).
- **Em telas largas a pílula não estica**: o app do aluno não tem layout `md`, então ela ganha `mx-auto max-w-md`.

## Global Constraints

- Piso de **320px**; breakpoint extra `xs: 400px`. Pílula: `glass`, `h-16`, `rounded-full`, `mb-2`, `mx-auto max-w-md`; **5 alvos** no aluno (cada um com ≥ 44px de largura e altura) e 3 no visitante; rótulo em `whitespace-nowrap` e `text-[11px]`.
- Itens do aluno na ordem: **Home** `/home`, **Agenda** `/agenda`, **Arena** `/torneios` (também ativa em `/agendar/dayuse`), **Liga** `/liga`, **Mais**. Visitante: **Explorar** `/explorar`, **Arena**, **Perfil** `/perfil`.
- `data-tour`: Agenda `tour-aluno-agenda`, Arena `tour-aluno-arena` (já existe), botão Mais `tour-aluno-mais`. `tour-aluno-perfil` deixa de existir.
- Folha "Mais": cabeçalho fixo (nome, academia, linha **Ver meu perfil** → `/perfil`, e **Sair**); grade de **3 colunas** com Explorar, Financeiro, Retrospectiva, Ferramentas e, conforme o acesso, **Painel da academia** (`/admin/dashboard`, `isStaff`) e **Plataforma** (`/super-admin`, `isPlatformAdmin`), nessa ordem; **só a grade rola**; Ajuda (`HelpButton variant="aluno" inline label="Ajuda"`) e links legais no rodapé. **Sem `glass`, `backdrop-filter`, `transform` fixo, `filter` nem `contain` na folha nem em ancestral dela** (o `HelpButton` abre modais `fixed` lá dentro); a folha é **irmã** da pílula, nunca filha.
- Topo do aluno: logo + nome da academia (ou `OrgSwitcher` com 2+ vínculos) e o sino. `main` ganha `pb-[calc(6rem+env(safe-area-inset-bottom))]`.
- Cores só por tokens `brand-*`/`surface-*`; botões por `Button`/`buttonClasses`; nada de `window.confirm`. Página nova nasce com `loading.tsx` (`PageLoading`).
- Comentários e textos de interface em português do Brasil, no estilo do repositório (comentário explica o PORQUÊ).
- Todo commit termina com as duas linhas: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` e `Claude-Session: https://claude.ai/code/session_01YK5ZWJYJisZjeertvER7ny`. Não abrir PR sem pedido. Antes de qualquer push: `git fetch origin main && git log --oneline origin/main..HEAD` (CLAUDE.md, "Fluxo de trabalho (git)").
- `npx tsc --noEmit` tem 3 erros antigos (`lib/branding/palette.test.ts` ×2, `theme.test.ts` ×1); o critério é **nenhum erro novo**.

## Review Focus

1. **Visitante**: 3 itens, sem Mais e sem cápsula em rota fora da barra; o topo dele mantém Ferramentas, Ajuda e Plataforma (testes nas Tasks 1, 2; conferência na Task 6).
2. **Atalhos de acesso**: aluno comum não vê "Painel da academia" nem "Plataforma"; staff e dono da plataforma veem (Tasks 1 e 2).
3. **Rota por segmento**: `/agenda2` e `/homework` não marcam Agenda nem Home; `/ferramentas/placar` e `/retorno-pagamento` caem no Mais (Task 1).
4. **Folha e tour**: nenhum ancestral do Ajuda prende `fixed` (classes na Task 2, estilo calculado na Task 7); reabrir o tutorial pelo Ajuda fecha a folha antes do passo 2 (Task 2).
5. **`/agenda` e a Home enxuta**: semana e mês vazios não quebram (teste na Task 3); visitante que digita `/agenda` vai para `/explorar` (guarda da página, conferida na leitura e pelo CI: a página não roda sem Supabase); a Home continua abrindo a ficha da próxima aula e agora tem "Ver agenda"; reserva, cancelamento, fila, day use, férias e confirmação de presença revalidam `/agenda` (Task 4).

---

### Task 1: Modelo de navegação do aluno

**Files:**
- Create: `lib/nav/studentNav.ts`, `lib/nav/studentNav.test.ts`, `components/nav/studentNavIcons.ts`

**Interfaces:**
- Consumes: `isNavActive(href, pathname)` de `lib/nav/adminNav.ts` (casa por segmento; importe, não copie).
- Produces (Tasks 2, 6 e 7 leem):
  - `type StudentNavIconName = 'home' | 'calendar' | 'map' | 'trophy' | 'compass' | 'user' | 'wallet' | 'sparkles' | 'wrench' | 'shield' | 'grid'`
  - `interface StudentNavItem { href: string; label: string; icon: StudentNavIconName; tour?: string; alsoActiveOn?: string[] }`
  - `interface StudentNav { bar: StudentNavItem[]; hasMore: boolean; more: StudentNavItem[] }`
  - `const PROFILE_HREF = '/perfil'`
  - `buildStudentNav(opts: { isStudent: boolean; isStaff: boolean; isPlatformAdmin: boolean }): StudentNav`
  - `activeStudentIndex(nav: StudentNav, pathname: string): number` — índice na `bar`; `bar.length` = Mais; `-1` = nenhum.
  - `STUDENT_NAV_ICONS: Record<StudentNavIconName, LucideIcon>` em `components/nav/studentNavIcons.ts` (House, CalendarDays, MapPin, Trophy, Compass, User, Wallet, Sparkles, Wrench, ShieldCheck, LayoutGrid).

- [ ] **Step 1: Escrever `lib/nav/studentNav.test.ts` (vermelho)**, com estes casos e valores exatos:
  - aluno: `bar` = Home `/home`, Agenda `/agenda`, Arena `/torneios`, Liga `/liga` (rótulos e `tour` `tour-aluno-agenda` / `tour-aluno-arena` nos dois que têm), `hasMore` true.
  - `more` do aluno comum = Explorar `/explorar`, Financeiro `/financeiro`, Retrospectiva `/retrospectiva`, Ferramentas `/ferramentas`, nessa ordem, **sem** `/perfil`.
  - `isStaff` acrescenta "Painel da academia" → `/admin/dashboard`; `isPlatformAdmin` acrescenta "Plataforma" → `/super-admin`; com os dois, nessa ordem, no fim.
  - visitante (`isStudent: false`): `bar` = Explorar, Arena, Perfil; `hasMore` false; `more` `[]` mesmo com `isStaff`/`isPlatformAdmin` verdadeiros.
  - `activeStudentIndex` do aluno (`it.each`): `/home`→0, `/agenda`→1, `/torneios`→2, `/torneios/abc`→2, `/agendar/dayuse`→2, `/liga`→3, `/perfil`→4, `/explorar`→4, `/financeiro`→4, `/retrospectiva`→4, `/ferramentas/placar`→4, `/retorno-pagamento`→4, `/agenda2`→4 (não é Agenda), `/homework`→4 (não é Home).
  - `activeStudentIndex` do visitante: `/explorar`→0, `/torneios`→1, `/perfil`→2, `/liga`→-1.
- [ ] **Step 2: Rodar e ver falhar.** Run: `npm run test:run -- lib/nav/studentNav.test.ts`. Expected: FAIL (`Failed to resolve import './studentNav'`).
- [ ] **Step 3: Implementar `lib/nav/studentNav.ts` e `components/nav/studentNavIcons.ts`.** O módulo é puro e serializável (ícone por NOME), com o mesmo cabeçalho de porquê do `adminNav.ts`. Arena leva `alsoActiveOn: ['/agendar/dayuse']` (o day use é da Arena e hoje não acende nada).
- [ ] **Step 4: Rodar e ver passar.** Run: `npm run test:run -- lib/nav/studentNav.test.ts`. Expected: PASS. Run: `npx tsc --noEmit`. Expected: só os 3 erros antigos.
- [ ] **Step 5: Commit** (`git add lib/nav/studentNav.ts lib/nav/studentNav.test.ts components/nav/studentNavIcons.ts`): "Modelo de navegação do aluno: barra, atalhos do Mais e item ativo".

---

### Task 2: `StudentBottomNav` (pílula e folha Mais)

**Files:**
- Create: `components/nav/StudentBottomNav.tsx`, `components/nav/StudentBottomNav.test.tsx`

**Interfaces:**
- Consumes: `StudentNav`, `activeStudentIndex`, `PROFILE_HREF` (Task 1); `STUDENT_NAV_ICONS`; `LogoutButton`, `LegalFooterLinks`, `buttonClasses`, `HelpButton` (`variant="aluno" inline label="Ajuda"`), `cn`.
- Produces: `StudentBottomNav({ nav, userName, orgName, initialOpen? }: { nav: StudentNav; userName: string; orgName: string | null; initialOpen?: boolean })` — `'use client'`. Eventos que escuta: `tour:replay` (fecha a folha, com `flushSync`).

Espelha `components/nav/AdminBottomNav.tsx` (leia-o antes: `lastPath` para fechar ao trocar de rota, Escape, scrim e folha acima da pílula, `animate-sheet-up motion-reduce:animate-none`, cápsula que desliza por `transform`). Diferenças: `nav aria-label="Menu do aplicativo"`; `grid-cols-5` no aluno e `grid-cols-3` no visitante (a cápsula tem `width: ${100 / colunas}%`, e fica `opacity-0` quando o índice é -1); wrapper `fixed inset-x-0 bottom-0 z-50 px-3 pb-safe` com a pílula `mx-auto max-w-md` e a folha `fixed inset-x-2 mx-auto max-w-md`; a folha só existe quando `nav.hasMore`; o botão Mais leva `data-tour="tour-aluno-mais"`; sem faixa de academia bloqueada (o aluno nunca fica sem barra).

- [ ] **Step 1: Escrever `StudentBottomNav.test.tsx` (vermelho)** com os mesmos mocks do `AdminBottomNav.test.tsx` (`next/navigation`, `LogoutButton`, `HelpButton`) e estes casos:
  - barra do aluno: textos `['Home','Agenda','Arena','Liga','Mais']`; hrefs `['/home','/agenda','/torneios','/liga']`; `data-tour` Agenda/Arena/Mais.
  - cápsula do aluno em `translateX(0%)` na `/home`, `100%` na `/agenda`, `200%` em `/torneios/abc`, `300%` na `/liga`; e `400%` (Mais ativo, `data-active`) em `/perfil`, `/explorar`, `/financeiro`, `/retrospectiva`, `/ferramentas/placar`.
  - visitante: textos `['Explorar','Arena','Perfil']`, sem botão Mais, cápsula `width: 33.3333…%`; em `/liga` a cápsula tem `opacity-0`.
  - Mais abre a folha: `role="dialog"` com o nome ("Maria Souza") e a academia, link "Ver meu perfil" com `href="/perfil"`, botão "Sair", atalhos Explorar, Financeiro, Retrospectiva, Ferramentas (hrefs) e o botão "Ajuda"; **sem** "Painel da academia" nem "Plataforma" para aluno comum.
  - com `isStaff` + `isPlatformAdmin` (modelo construído no teste) aparecem "Painel da academia" → `/admin/dashboard` e "Plataforma" → `/super-admin`.
  - `userName` vazio mostra "Minha conta".
  - fecha por: segundo toque no Mais, Escape, clique no scrim, troca de rota, e `window.dispatchEvent(new Event('tour:replay'))`.
  - a folha e seus ancestrais até a raiz do componente não têm classe `glass`, `backdrop-blur*`, `transform`, `filter*`, `contain-*` nem `will-change-*` (percorra `parentElement`); a pílula (`glass`) **não** é ancestral da folha.
  - `initialOpen` nasce com a folha aberta e sobrevive ao primeiro efeito.
- [ ] **Step 2: Rodar e ver falhar.** Run: `npm run test:run -- components/nav/StudentBottomNav.test.tsx`. Expected: FAIL (`Failed to resolve import './StudentBottomNav'`).
- [ ] **Step 3: Implementar `StudentBottomNav`** como descrito acima. O cabeçalho da folha tem a linha de perfil (um `Link` com superfície, nome em `truncate`, "Ver meu perfil" embaixo, `min-w-0 flex-1`) e o Sair (`buttonClasses({ variant: 'ghost', size: 'sm', className: 'shrink-0 text-red-300' })`, `shrink-0` para o par não se encostar a 320px).
- [ ] **Step 4: Rodar e ver passar.** Run: `npm run test:run -- components/nav/StudentBottomNav.test.tsx`. Expected: PASS. Run: `npx tsc --noEmit`. Expected: só os 3 erros antigos.
- [ ] **Step 5: Commit** (`git add components/nav/StudentBottomNav.tsx components/nav/StudentBottomNav.test.tsx`): "Barra do aluno em pílula, com folha Mais".

---

### Task 3: Rota `/agenda` (Semana | Mês)

**Files:**
- Create: `lib/aulas/planQuota.ts`, `lib/aulas/planQuota.test.ts`, `features/agenda/studentAgendaQuery.ts`, `features/agenda/AgendaView.tsx`, `features/agenda/AgendaView.test.tsx`, `app/(dashboard)/agenda/page.tsx`, `app/(dashboard)/agenda/loading.tsx`

**Interfaces:**
- Produces (a Task 4 reaproveita os dois primeiros):
  - `planQuotaAvailable(a: { hasPlan: boolean; quotaEnforced: boolean; remaining: number | null }): boolean` em `lib/aulas/planQuota.ts` — a regra hoje inline na Home: `hasPlan && (!quotaEnforced || (remaining ?? 0) > 0)`.
  - `getBookingContext(adminClient, a: { orgId: string; userId: string; today: string }): Promise<BookingContext>` e `EMPTY_BOOKING_CONTEXT`, com `BookingContext = { plan; quotaOn: boolean; quota; hasPlanQuota: boolean; selfCheckinEnabled: boolean }`. Move, sem mudar comportamento, o que a Home faz nas linhas ~94–99 (`getActivePlan`, `isQuotaEnforced`, `getQuotaSnapshot` só quando a cota está ligada e há plano) e ~229–238 (`organizations.self_checkin_enabled`, padrão `false`).
  - `loadWeekAgendaSessions({ supabase, adminClient }, a: { orgId; userId; today; partner: CheckinPartner | null; creditsBalance: number; gender: Gender | null; context: BookingContext }): Promise<AgendaSession[]>` — move as linhas ~199–268 da Home (matrículas fixas → `class_sessions` de hoje a `addDaysISO(today, 6)`, `scheduled` e `cancelled` → `buildAgendaSessions`).
  - `loadArenaAgenda(adminClient, a: { orgId; userId; today }): Promise<{ currentMonth: string; weekEvents: ArenaEvent[]; monthEvents: ArenaEvent[]; orgHolidays: { date: string; name: string }[]; weekHolidays: HolidayMap }>` — move as linhas ~286–299 (`getArenaExtras` da semana, `getArenaMonth` do mês corrente, `getOrgHolidayRows` de −62 a +400 dias, `holidaysBetween` da semana).
  - `AgendaView({ todayISO, sessions, weekEvents, weekHolidays, monthEvents, currentMonth, orgHolidays })` — `'use client'`; `ArenaWeek` e `ArenaCalendar` existentes, sem alteração.

- [ ] **Step 1: Testes vermelhos.**
  - `planQuota.test.ts`: sem plano → false (com ou sem cota); plano e cota desligada → true; plano, cota ligada e `remaining` 0 ou `null` → false; plano, cota ligada e `remaining` 3 → true.
  - `AgendaView.test.tsx` (mock de `@/features/home/ArenaWeek` e `@/features/home/ArenaCalendar` por marcadores `data-testid="semana"` / `"mes"`: os dois pesam server actions e já têm cobertura própria; o que se prova aqui é qual vista aparece): abre em Semana com `role="tablist"` e dois `role="tab"` ("Semana" `aria-selected` true, "Mês" false); clicar "Mês" mostra só o calendário e inverte `aria-selected`; voltar a "Semana" restaura; semana sem aula e sem evento mostra "Nada marcado nesta semana" em vez da faixa; mês sem evento mostra "Nada marcado neste mês"; título `h1` "Agenda".
- [ ] **Step 2: Rodar e ver falhar.** Run: `npm run test:run -- lib/aulas/planQuota.test.ts features/agenda/AgendaView.test.tsx`. Expected: FAIL (imports inexistentes).
- [ ] **Step 3: Implementar `planQuota.ts` e `AgendaView.tsx`.** Cabeçalho da vista: `h1` à esquerda e o seletor à direita, `flex items-center justify-between gap-3` com `shrink-0` no seletor (defeito 1 da responsividade). `EmptyState` com `CalendarDays`, como a Home usava.
- [ ] **Step 4: Rodar e ver passar.** Mesmo comando. Expected: PASS.
- [ ] **Step 5: Implementar `studentAgendaQuery.ts`** movendo o código da Home (as 3 funções acima; comentários de porquê vão junto) e usando `planQuotaAvailable`; **a Home ainda não muda nesta task**.
- [ ] **Step 6: Implementar `app/(dashboard)/agenda/page.tsx`** (Server Component) e `loading.tsx` (`PageLoading`, igual ao de `liga`). A página: `getAuthUser` → `redirect('/login')`; `getMemberships` e `!hasStudentAccess` → `redirect('/explorar')` (mesmo guarda da Home: visitante que digita `/agenda` não vê tela vazia); sem `orgId` → `redirect('/explorar')`; lê `profiles.gender`, monta contexto, sessões e agenda da arena em paralelo onde der, e renderiza `<div className="space-y-4 p-4 pb-24"><AgendaView … /></div>`.
- [ ] **Step 7: Verificar.** Run: `npx tsc --noEmit` (só os 3 erros antigos) e `npm run lint` (0 erros). Expected: igual ao que havia.
- [ ] **Step 8: Commit** (`git add lib/aulas/planQuota* features/agenda "app/(dashboard)/agenda"`): "Rota /agenda com Semana e Mês, e a montagem dos dados da agenda em módulo próprio".

---

### Task 4: Home enxuta e revalidação da agenda

**Files:**
- Modify: `app/(dashboard)/home/page.tsx`, `app/(dashboard)/aulas/page.tsx`, `app/(dashboard)/agendar/page.tsx`, `features/aulas/actions.ts`, `features/aulas/waitlistActions.ts`, `features/aulas/vacationActions.ts`, `features/dayuse/actions.ts`, `features/checkin/selfCheckinActions.ts`
- Test: `features/checkin/selfCheckinActions.test.ts`

**Interfaces:**
- Consumes: `getBookingContext`, `EMPTY_BOOKING_CONTEXT`, `loadWeekAgendaSessions` (Task 3); `buttonClasses`.

- [ ] **Step 1: Teste vermelho da revalidação.** Em `features/checkin/selfCheckinActions.test.ts` (que já mocka `next/cache`), no teste existente "valida e marca presença quem está na quadra" (`confirmSelfAttendance` chega ao `revalidatePath('/home')`), importe `revalidatePath` de `next/cache` e acrescente `expect(revalidatePath).toHaveBeenCalledWith('/agenda')`. Run: `npm run test:run -- features/checkin/selfCheckinActions.test.ts`. Expected: FAIL só nessa asserção. (`features/dayuse/actions.test.ts` testa só validação pura e `aulas/actions.ts`, `waitlistActions.ts` e `vacationActions.ts` não têm teste que alcance esses pontos: eles fecham pela contagem do Step 3.)
- [ ] **Step 2: Implementar a revalidação.** Acrescente `revalidatePath('/agenda')` logo depois de cada `revalidatePath('/agendar')` em `features/aulas/actions.ts` (5 pontos) e `waitlistActions.ts` (2), e depois de cada `revalidatePath('/home')` de `features/dayuse/actions.ts` (4), `selfCheckinActions.ts` (1) e `vacationActions.ts` (3). Os três últimos arquivos existiam para a agenda que morava na Home; sem isto a `/agenda` serviria a ficha antiga depois de reservar, cancelar, mudar day use, confirmar presença ou pedir férias.
- [ ] **Step 3: Rodar e ver passar.** Run: `npm run test:run -- features/checkin features/dayuse features/aulas`. Expected: PASS. Conferência por contagem dos arquivos sem teste: `grep -c "revalidatePath('/agenda')" <arquivo>` tem de igualar `grep -c "revalidatePath('/agendar')" <arquivo>` em `features/aulas/actions.ts` (5) e `waitlistActions.ts` (2), e `grep -c "revalidatePath('/home')" <arquivo>` em `features/dayuse/actions.ts` (4), `features/aulas/vacationActions.ts` (3) e `features/checkin/selfCheckinActions.ts` (1).
- [ ] **Step 4: Enxugar a Home.** Em `home/page.tsx`: trocar o cálculo inline de plano, cota, `hasPlanQuota` e `self_checkin_enabled` por `getBookingContext` (com `EMPTY_BOOKING_CONTEXT` quando `orgId` é nulo); trocar o bloco de matrículas + `class_sessions` + `buildAgendaSessions` por `loadWeekAgendaSessions`; **remover** a leitura de extras, mês e feriados e os dois blocos "Agenda da academia" e "Calendário da arena", com os imports que sobrarem sem uso (`ArenaWeek`, `ArenaCalendar`, `getArenaExtras`, `getArenaMonth`, `monthOf`, `getOrgHolidayRows`, `holidaysBetween`, `SectionHeader`, `EmptyState`, `CalendarDays` se nada mais os usar). Logo abaixo do `SpotlightRow` (mesmo `Reveal`), um `Link href="/agenda"` com `buttonClasses({ variant: 'ghost', className: 'w-full gap-2' })`, ícone `CalendarDays` e o texto "Ver agenda": aparece com ou sem próxima aula. O que fica da Home: saudação, check-ins, regras, frequência, retrospectiva, próxima aula e cartão de financeiro.
- [ ] **Step 5: Atualizar os comentários** de `aulas/page.tsx` e `agendar/page.tsx`: a agenda passou a viver em `/agenda`; as duas rotas continuam redirecionando (para `/home`, que segue sendo o destino dos links antigos), e o motivo da mudança original (uma segunda porta com menos informação) não volta, porque a Agenda é uma só.
- [ ] **Step 6: Verificar.** Run: `grep -nE "ArenaWeek|ArenaCalendar|getArenaMonth|getOrgHolidayRows" "app/(dashboard)/home/page.tsx"`. Expected: sem saída. Run: `npx tsc --noEmit` (só os 3 erros antigos), `npm run lint` (0 erros) e `npm run test:run`. Expected: tudo verde.
- [ ] **Step 7: Commit** (`git add -A features app`): "Home sem a agenda (ela vive em /agenda) e revalidação de /agenda nas actions".

---

### Task 5: Tour e textos de ajuda do aluno

**Files:**
- Modify: `lib/tour/steps.ts`, `lib/tour/steps.test.ts`, `lib/tour/faqs.ts`, `docs/faq/aluno.md`

**Interfaces:**
- Consumes: os `data-tour` `tour-aluno-agenda`, `tour-aluno-arena`, `tour-aluno-mais` (Tasks 1 e 2) e `tour-aluno-progresso` (Home, já existe).

- [ ] **Step 1: Atualizar `steps.test.ts` (vermelho).** "aluno tem 5 passos"; os seletores com `element` do aluno, em ordem, são `tour-aluno-agenda`, `tour-aluno-arena`, `tour-aluno-progresso`, `tour-aluno-mais`; nenhum passo do aluno cita `tour-aluno-perfil`; "aluno não usa menu" segue valendo. Acrescente: a descrição do passo da Arena **não** contém `"+"` nem "laranja" (o botão central não existe mais). Run: `npm run test:run -- lib/tour/steps.test.ts`. Expected: FAIL.
- [ ] **Step 2: Implementar em `ALUNO_STEPS`**: boas-vindas; **Agenda** ("As aulas da semana e o calendário do mês ficam aqui. Toque numa aula para entrar, sair ou ver quem vai."); **Arena** ("Os torneios da sua academia e o Day Use (quadra avulsa)."); **Seu progresso** (igual); **Mais** ("Perfil, Financeiro, Ferramentas e a Ajuda (?) ficam no Mais. Na Ajuda você reabre este tutorial e vê as perguntas frequentes.").
- [ ] **Step 3: Corrigir a FAQ "Como agendar uma aula?"** em `lib/tour/faqs.ts` (hoje manda tocar num botão "+" que não existe): "Toque em Agenda na barra de baixo, escolha o dia, toque na aula e confirme a reserva." Em `docs/faq/aluno.md`, acertar a barra ("Home · Agenda · Arena · Liga · Mais"), a frase da Home (a agenda saiu dela), a frase da Arena (as aulas ficam em **Agenda**) e a do Perfil (agora está no **Mais**).
- [ ] **Step 4: Rodar e ver passar.** Run: `npm run test:run -- lib/tour`. Expected: PASS (inclui `faqs.test.ts` e `autostart.test.ts`, que não mudam: o tour do aluno ainda parte da `/home`).
- [ ] **Step 5: Commit** (`git add lib/tour docs/faq/aluno.md`): "Tour e FAQ do aluno acompanham a barra nova".

---

### Task 6: Layout do aluno com a barra nova e o topo enxuto

**Files:**
- Modify: `app/(dashboard)/layout.tsx`
- Delete: `components/ui/BottomNav.tsx`

**Interfaces:**
- Consumes: `buildStudentNav` (Task 1), `StudentBottomNav` (Task 2).

Sem teste de unidade: é Server Component com Supabase (sem `.env.local` no container). A prova é tipo, lint, o CI da PR e a bancada da Task 7; o PR diz isso.

- [ ] **Step 1: Montar o modelo e a barra.** Incluir `full_name` no `select` de `profiles` que o layout já faz (`tour_aluno_seen_at, is_platform_admin`). Trocar `<BottomNav isStudent />` por `<StudentBottomNav nav={buildStudentNav({ isStudent, isStaff, isPlatformAdmin })} userName={tourProfile?.full_name ?? ''} orgName={org?.name ?? null} />`, **depois de `</main>`** (fora do `PullToRefresh`: é o que o spec exige e dispensa portal). `main` passa a `pt-11 pb-[calc(6rem+env(safe-area-inset-bottom))]`.
- [ ] **Step 2: Enxugar o topo para quem é aluno.** Aluno: academia (ou `OrgSwitcher`) e `NotificationBell`; saem o link "Painel", "Plataforma", `ToolsLink` e `HelpButton` (agora no Mais). **Visitante** (`!isStudent`): o topo continua exatamente como hoje, com Plataforma (se for o caso), `ToolsLink`, `HelpButton` e o sino. Remover os imports que ficarem sem uso e manter o `sr-only` de notificações não lidas.
- [ ] **Step 3: Remover `components/ui/BottomNav.tsx`.** Run: `grep -rn "ui/BottomNav" --include=*.ts --include=*.tsx .`. Expected: sem saída.
- [ ] **Step 4: Verificar.** Run: `npx tsc --noEmit` (só os 3 erros antigos), `npm run lint` (0 erros) e `npm run test:run`. Expected: verde.
- [ ] **Step 5: Commit** (`git add -A components app`): "Layout do aluno usa a pílula nova e o topo com só academia e sino".

---

### Task 7: Bancada, Playwright e documentação

**Files:**
- Modify: `app/dev/responsivo/page.tsx`, `tests/responsive.spec.ts`, `CLAUDE.md`, `docs/superpowers/specs/2026-12-15-menus-navegacao-design.md`

**Interfaces:**
- Consumes: `StudentBottomNav`, `buildStudentNav`, `TelaDoCelular`, `Bloco` (já na bancada).

- [ ] **Step 1: Testes vermelhos em `tests/responsive.spec.ts`.** Acrescentar `'aluno-barra'`, `'aluno-barra-visitante'` e `'aluno-mais'` a `BLOCOS` (o teste "a bancada tem todos os blocos esperados" já falha por isso) e, no laço de larguras, espelhando os do admin: (a) `aluno-barra`: 5 alvos com ≥ 44px de largura e altura e rótulo em 1 linha; (b) `aluno-barra-visitante`: 3 alvos, mesmas medidas; (c) `aluno-mais` a 568px de altura: Sair e "Ver meu perfil" dentro do quadro, folha acima da pílula, só a grade rola, 6 atalhos (`ATALHOS_DA_FOLHA_ALUNO = 6`) sem corte e em ≤ 2 linhas; (d) nenhum ancestral do Ajuda tem `transform`, `filter`, `backdrop-filter`, `contain` ou `will-change` calculados até o quadro. Fora do laço, em 1280×720: a pílula do aluno não passa de 448px e está centrada no quadro (diferença entre as folgas esquerda e direita ≤ 1px). Run: `npm run test:responsive`. Expected: FAIL (blocos ausentes).
- [ ] **Step 2: Montar os blocos em `app/dev/responsivo/page.tsx`.** `aluno-barra` (quadro de 260px, `buildStudentNav` de aluno comum), `aluno-barra-visitante` (quadro de 260px, visitante) e `aluno-mais` (quadro de 568px, `initialOpen`, pior caso: `isStaff` e `isPlatformAdmin` ligados, nome com `NOME_LONGO` e academia com `ARENA_60`), todos em `TelaDoCelular` e com `-mx-4`, como os do admin.
- [ ] **Step 3: Rodar e ver passar.** Run: `npm run test:responsive`. Expected: PASS em 320, 375, 414 e no desktop. Abra `tests/.artifacts/bancada-320px.png` e confira o resultado a olho (a barra do aluno e o Mais).
- [ ] **Step 4: Mutações (cada uma deve fazer um teste falhar; desfaça depois):** `px-0 text-[13px]` num atalho da folha (corte a 320px); `backdrop-blur-sm` na folha (ancestral do Ajuda); tirar `max-w-md` da pílula (teste de 1280px). Registre as três no PR.
- [ ] **Step 5: Documentar.** `CLAUDE.md`: tabela de rotas (`BottomNav` → `StudentBottomNav`) e lista de primitivos (sai `BottomNav`); nova seção **"Menus do aplicativo do aluno"** logo depois de "Menus do painel admin": modelo `lib/nav/studentNav.ts`, pílula e Mais, visitante com 3 itens e topo próprio, rota `/agenda` com a montagem em `features/agenda/studentAgendaQuery.ts`, as rotas que revalidam `/agenda`, tour de 5 passos, e que **não** há portal porque a barra já é irmã do `PullToRefresh`. No spec: estado "Fase 1 e Fase 2 nos planos ...".
- [ ] **Step 6: Verificação final.** Run: `npx tsc --noEmit` (só os 3 erros antigos), `npm run lint` (0 erros), `npm run test:run` (tudo verde, incluindo `lib/utils/gridBaseColumns.test.ts`, que varre os `.tsx` novos) e `npm run test:responsive` (tudo verde).
- [ ] **Step 7: Commit** (`git add app/dev tests CLAUDE.md docs`): "Bancada e testes de responsividade da barra do aluno; documenta o modelo de navegação do aluno".
