# Pacote Letz, Fase A (hub "Agendar" + torneio em abas) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dar ao aluno (1) um atalho "Agendar" na `/agenda` que leva a cada tipo de agendamento e (2) a página do torneio em três abas (Sobre · Classificação · Jogos), em vez de uma rolagem longa.

**Architecture:** Regras puras e testadas em `lib/` (`lib/agenda/scheduleHub.ts`, `lib/torneios/studentTabs.ts`), componentes finos em `features/`, e as páginas só ligam as peças. Abas por `?aba=` (link compartilhável, sem estado de cliente). O hub é um **painel inline** na própria agenda, não uma página.

**Tech Stack:** Next.js 14 App Router, Tailwind, Vitest + Testing Library, Playwright (bancada).

**Spec:** `docs/superpowers/specs/2026-12-17-pacote-letz-design.md` (seções 1 e 2). Padrões de referência: `features/agenda/AgendaView.tsx`, `app/(dashboard)/torneios/[id]/page.tsx`, `components/nav/StudentBottomNav.tsx`.

## Global Constraints

- Piso 320px; botões por `Button`/`buttonClasses`; tokens `brand-*`/`surface-*`, sem hex; comentários em PT-BR explicando o porquê; `loading.tsx` já existe nas duas rotas (nenhuma página nova).
- `/agendar` **continua redirecionando** para `/home`: o hub não cria segunda porta, é atalho dentro de `/agenda`.
- O hub só mostra o que a arena tem: Day use só com data futura ativa; nada de "em breve" (locação de quadra entra na fase 2 de Quadras).
- Classificação do Super só aparece depois de encerrado (`standingsVisible`): na aba, mostrar o aviso, nunca a tabela.
- Aba inválida ou ausente em `?aba=` cai em **Sobre** (PWA e links antigos continuam funcionando).
- Commits com os trailers `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` e `Claude-Session: https://claude.ai/code/session_01YK5ZWJYJisZjeertvER7ny`. Sem PR/merge sem o usuário pedir.

## Review Focus

- Torneio **Super** (americano) com classificação escondida: aba Classificação não pode vazar a tabela nem ficar em branco (aviso).
- Torneio sem chave sorteada (inscrições abertas): aba Jogos mostra "a chave sai depois do sorteio", não tela vazia.
- Torneio **em grupos + mata-mata**: tabelas de grupo vão em Classificação, a chave em Jogos; nada some.
- `?aba=` com lixo, repetido (`?aba=a&aba=b`) ou em maiúscula cai em Sobre sem erro.
- 320px: três abas em uma linha cada, alvos de 44px; painel do hub sem texto estourando.
- Arena sem day use futuro: o hub não oferece Day use.

## Rulings já tomados no plano

- **Painel inline em vez de folha `fixed`** (o spec dizia "folha"): a página mora dentro do `PullToRefresh`, cujo `transform` vira o bloco de contenção de todo `position: fixed` (o mesmo problema que forçou o portal da `RetroStage`). Um portal perderia as variáveis `--brand-*` da academia. Painel inline não tem nenhum dos dois problemas. Custo se estiver errado: o painel empurra a semana para baixo ao abrir, em vez de cobri-la.
- **"Cada aba lê só os dados dela"** vale para as **fotos** (só buscadas na aba Sobre). Inscrições e confrontos são uma consulta compartilhada porque as três abas precisam deles; calcular classificação/chave só roda na aba que as mostra.
- **"Seu próximo jogo"** fica acima das abas, sempre visível: quem abre no meio do evento quer isso primeiro.

---

### Task 1: Modelo das abas do torneio

**Files:**
- Create: `lib/torneios/studentTabs.ts`
- Test: `lib/torneios/studentTabs.test.ts`

**Interfaces:**
- Produces: `type TournamentTabId = 'sobre' | 'classificacao' | 'jogos'`; `TOURNAMENT_TABS: { id: TournamentTabId; label: string }[]` (rótulos "Sobre", "Classificação", "Jogos", nessa ordem); `resolveTournamentTab(raw: string | string[] | undefined): TournamentTabId`; `tabEmptyText(tab: TournamentTabId, s: TabState): string | null` com `TabState = { standingsHidden: boolean; hasStandings: boolean; hasGroupTables: boolean; hasMatches: boolean; hasBracket: boolean }`.

- [ ] **Step 1: Escrever os testes primeiro** (`studentTabs.test.ts`), todos vermelhos:
  - `resolveTournamentTab('jogos')` → `'jogos'`; `undefined`, `''`, `'xyz'`, `'JOGOS'` → `'sobre'`; `['classificacao','jogos']` → `'classificacao'` (primeiro valor).
  - `TOURNAMENT_TABS.map(t => t.label)` igual a `['Sobre','Classificação','Jogos']`.
  - `tabEmptyText('sobre', qualquer)` → `null`.
  - `tabEmptyText('classificacao', { standingsHidden: true, ... })` contém `"encerrado"`.
  - `tabEmptyText('classificacao', { standingsHidden: false, hasStandings: false, hasGroupTables: false, ... })` contém `"resultados"`; com `hasStandings: true` ou `hasGroupTables: true` → `null`.
  - `tabEmptyText('jogos', { hasMatches: false, hasBracket: false, ... })` contém `"sorteio"`; com `hasMatches: true` → `null`.
- [ ] **Step 2: Rodar e ver falhar:** `npm run test:run -- lib/torneios/studentTabs.test.ts` — Expected: FAIL (módulo inexistente).
- [ ] **Step 3: Implementar** `lib/torneios/studentTabs.ts` com as assinaturas acima. Comentário no topo: por que `?aba=` (link compartilhável, funciona sem JS) e por que lixo cai em Sobre. Textos: classificação escondida → "A classificação do Super aparece quando o torneio for encerrado."; sem resultados → "A classificação aparece quando saírem os primeiros resultados."; jogos vazio → "A chave sai depois do sorteio, quando as inscrições fecharem." .
- [ ] **Step 4: Rodar e ver passar:** mesmo comando — Expected: PASS.
- [ ] **Step 5: Commit** `git add lib/torneios/studentTabs*.ts && git commit` ("Torneio do aluno: modelo das abas").

### Task 2: Componente das abas

**Files:**
- Create: `features/torneios/TournamentTabs.tsx`
- Test: `features/torneios/TournamentTabs.test.tsx`

**Interfaces:**
- Consumes: `TOURNAMENT_TABS`, `TournamentTabId` (Task 1).
- Produces: `TournamentTabs({ active }: { active: TournamentTabId })` — Server Component sem hook (renderiza `next/link`).

- [ ] **Step 1: Teste primeiro:** renderiza `<TournamentTabs active="jogos" />`; espera um `nav` com `aria-label="Seções do torneio"`, três links com os rótulos, `href`s `?aba=sobre`, `?aba=classificacao`, `?aba=jogos`; só o ativo com `aria-current="page"`.
- [ ] **Step 2: Rodar e ver falhar:** `npm run test:run -- features/torneios/TournamentTabs.test.tsx` — Expected: FAIL.
- [ ] **Step 3: Implementar:** pílula no desenho do seletor de `AgendaView` (`rounded-full border border-surface-border bg-surface-card p-1`), `grid grid-cols-3` para as três abas dividirem a largura (sem estourar a 320px), cada link `min-h-[44px]`, `flex items-center justify-center`, `text-sm font-semibold`, `whitespace-nowrap`, ativo com `bg-brand-500/20 text-brand-400 ring-1 ring-brand-500/30`. `<Link href=... replace scroll={false} aria-current=...>`. Atributo `data-rig-alvo` não é necessário; a bancada mede os `a`.
- [ ] **Step 4: Rodar e ver passar.**
- [ ] **Step 5: Commit** ("Torneio do aluno: barra de abas").

### Task 3: Ligar as abas na página do torneio

**Files:**
- Modify: `app/(dashboard)/torneios/[id]/page.tsx`

**Interfaces:**
- Consumes: `resolveTournamentTab`, `tabEmptyText` (Task 1), `TournamentTabs` (Task 2).

Sem teste de página (server component, sem `.env.local` aqui): a verificação é `tsc`, lint, o que a Task 6 mede na bancada e o CI.

- [ ] **Step 1:** a página passa a receber `{ params, searchParams }` (`searchParams?: { aba?: string | string[] }`) e calcula `const aba = resolveTournamentTab(searchParams?.aba)`.
- [ ] **Step 2: Reorganizar o JSX** (cada bloco existente é movido, **nenhum reescrito**):
  - Sempre: hero, "Seu próximo jogo", e `<TournamentTabs active={aba} />` logo abaixo do hero (o "próximo jogo" vem depois da barra de abas? **Não**: ordem = hero → próximo jogo → abas → conteúdo da aba).
  - **Sobre:** grupo do WhatsApp, card de inscrição, cartão de pagamento pendente (`t.status !== 'open' && ...`), pódio, mural (`PhotoGallery`).
  - **Classificação:** `GroupTables` (fase de grupos) e `StandingsTable`. Quando `tabEmptyText('classificacao', state)` não é `null`, mostrar só o aviso (`Card` com o texto) no lugar das tabelas.
  - **Jogos:** `BracketView` (chave/mata-mata) e "Todos os confrontos". Quando `tabEmptyText('jogos', state)` não é `null`, mostrar só o aviso.
- [ ] **Step 3: Estado das abas:** montar `state: TabState` antes do `return`: `standingsHidden = Boolean(engine) && !standingsVisible({ format: t.format, status: t.status, isAdmin: false })`, `hasStandings = standings.length > 0`, `hasGroupTables = groupTables.length > 0`, `hasMatches = matches.length > 0`, `hasBracket = bracketColumns.length > 0`.
- [ ] **Step 4: Fotos só na aba Sobre:** em `Promise.all`, trocar `getTournamentPhotos(orgId, params.id)` por `aba === 'sobre' ? getTournamentPhotos(orgId, params.id) : Promise.resolve([])` (conferir o tipo de retorno de `getTournamentPhotos` e tipar o `[]` para casar).
- [ ] **Step 5: Atualizar o comentário do topo** da página: ordem de leitura agora é hero → próximo jogo → abas.
- [ ] **Step 6: Verificar:** `npx tsc --noEmit` (só os 3 erros antigos de `palette.test.ts` ×2 e `theme.test.ts` ×1), `npm run lint` (0 erros), `npm run test:run -- features/torneios lib/torneios` (verde).
- [ ] **Step 7: Commit** ("Torneio do aluno: Sobre, Classificação e Jogos em abas").

### Task 4: Modelo do hub "Agendar"

**Files:**
- Create: `lib/agenda/scheduleHub.ts`
- Test: `lib/agenda/scheduleHub.test.ts`

**Interfaces:**
- Produces: `type HubAction = { kind: 'week' } | { kind: 'link'; href: string }`; `interface HubRow { key: 'aula' | 'dayuse' | 'torneio'; label: string; hint: string; action: HubAction; icon: 'GraduationCap' | 'Sun' | 'Trophy' }`; `interface HubGroup { title: string; rows: HubRow[] }`; `buildScheduleHub(f: { dayUseAvailable: boolean }): HubGroup[]`.

- [ ] **Step 1: Teste primeiro:**
  - Com `dayUseAvailable: true`: grupos `['Evolua','Quadras e espaços','Competições']`; Aula com `action` `{ kind: 'week' }`; Day use com `{ kind: 'link', href: '/agendar/dayuse' }`; Torneio com `{ kind: 'link', href: '/torneios' }`.
  - Com `false`: o grupo "Quadras e espaços" **não existe** (nenhum grupo vazio), sobram `['Evolua','Competições']`.
  - Nenhuma linha com `href` igual a `/agendar` (a rota foi removida de propósito).
- [ ] **Step 2: Falhar:** `npm run test:run -- lib/agenda/scheduleHub.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implementar** com os textos: Aula ("Aula", "Veja as turmas da semana e entre em uma"), Day use ("Day use", "Reserve uma data de day use"), Torneio ("Torneio", "Veja e inscreva-se nas competições"). Comentário: por que o grupo some em vez de ficar vazio e por que não há "em breve".
- [ ] **Step 4: Passar.** **Step 5: Commit** ("Agenda: modelo do hub Agendar").

### Task 5: Painel "Agendar" na agenda

**Files:**
- Create: `features/agenda/ScheduleHub.tsx`
- Test: `features/agenda/ScheduleHub.test.tsx`
- Modify: `features/agenda/AgendaView.tsx`, `app/(dashboard)/agenda/page.tsx`

**Interfaces:**
- Consumes: `HubGroup`, `HubRow` (Task 4).
- Produces: `ScheduleHub({ groups, onPickWeek }: { groups: HubGroup[]; onPickWeek: () => void })`, Client Component: botão "Agendar" (`aria-expanded`, `aria-controls`) e, aberto, o painel inline "O que você quer agendar?" com as linhas. `AgendaView` ganha a prop `hub: HubGroup[]`.

- [ ] **Step 1: Teste primeiro** (`ScheduleHub.test.tsx`):
  - Fechado: só o botão "Agendar", `aria-expanded="false"`, sem os rótulos das linhas.
  - Clicar abre: aparecem "O que você quer agendar?", os títulos de grupo e as linhas; `aria-expanded="true"`; a linha de Torneio é um link para `/torneios`.
  - Clicar na linha "Aula" chama `onPickWeek` e **fecha** o painel.
  - Escape fecha.
- [ ] **Step 2: Falhar:** `npm run test:run -- features/agenda/ScheduleHub.test.tsx` — Expected: FAIL.
- [ ] **Step 3: Implementar** `ScheduleHub`: `useState(open)`; botão `Button variant="secondary"` largura total com ícone `Plus`; painel `section` com `id`, **sem `position: fixed`, sem `glass`** (comentar o porquê: `PullToRefresh` e a variável `--brand-*`); linhas `min-h-[56px]` com ícone, `min-w-0` no texto, chevron `shrink-0`; `Escape` por `useEffect` enquanto aberto. Mapa de ícones local (`GraduationCap`, `Sun`, `Trophy` do lucide).
- [ ] **Step 4: Ligar na `AgendaView`:** nova prop `hub`, `<ScheduleHub groups={hub} onPickWeek={() => setVista('semana')} />` logo abaixo do cabeçalho. Atualizar `AgendaView.test.tsx` (props novas) e conferir que o teste existente continua verde.
- [ ] **Step 5: Ligar em `agenda/page.tsx`:** contar day use futuro ativo: `count exact, head` em `dayuse_slots` com `organization_id = orgId`, `is_active = true`, `date >= today` (conferir o nome das colunas em `features/home/arenaMonthQuery.ts`); `const hub = buildScheduleHub({ dayUseAvailable: (count ?? 0) > 0 })`; passar `hub` à `AgendaView`.
- [ ] **Step 6: Verificar:** `npx tsc --noEmit` (nada novo), `npm run lint`, `npm run test:run -- features/agenda lib/agenda`.
- [ ] **Step 7: Commit** ("Agenda: painel Agendar com atalhos").

### Task 6: Bancada, documentação e verificação final

**Files:**
- Modify: `app/dev/responsivo/page.tsx`, `tests/responsive.spec.ts`, `CLAUDE.md`, `docs/superpowers/specs/2026-12-17-pacote-letz-design.md` (linha de estado)

- [ ] **Step 1: Testes Playwright primeiro** (em `tests/responsive.spec.ts`, no laço de larguras, e os dois blocos em `BLOCOS`):
  - `torneio-abas`: 3 links; cada um com altura ≥ 44px, texto em **1 linha**, nada cortado (`scrollWidth ≤ clientWidth + 1`), nos três tamanhos.
  - `agendar-hub`: painel aberto no pior caso (todas as linhas); linhas ≥ 44px, texto em até 2 linhas, nada cortado.
  Rodar: `npx playwright test -g "torneio-abas|agendar-hub" --trace off` — Expected: FAIL (blocos ainda não existem).
- [ ] **Step 2: Blocos da bancada** em `app/dev/responsivo/page.tsx`: `torneio-abas` com `<TournamentTabs active="classificacao" />`; `agendar-hub` com `<ScheduleHub groups={buildScheduleHub({ dayUseAvailable: true })} onPickWeek={() => {}} />` aberto (aceitar uma prop `initialOpen` só para a bancada e os testes, como `StudentBottomNav`). Rodar o Step 1 de novo — Expected: PASS nos três tamanhos.
- [ ] **Step 3: Mutação de controle:** tirar `whitespace-nowrap` das abas e aumentar a fonte (`text-[22px]`): o teste `torneio-abas` tem de cair; reverter.
- [ ] **Step 4: Documentação:** `CLAUDE.md`, seção nova "Agendar e torneio em abas (aluno)": hub como painel inline (e por que não `fixed`/página), `?aba=` com fallback para Sobre, aviso da classificação do Super; spec com "Fase A no plano 2026-12-17-pacote-letz-fase-a.md".
- [ ] **Step 5: Verificação final:** `npx tsc --noEmit`, `npm run lint`, `npm run test:run` (segundo plano), `npm run test:responsive` (segundo plano, ~3 min).
- [ ] **Step 6: Commit** ("Fase A: bancada e documentação").
