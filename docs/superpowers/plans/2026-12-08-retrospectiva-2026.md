# Retrospectiva 2026 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar a fase 1 da Retrospectiva 2026: deck de cartões do aluno, imagens 9:16 compartilháveis e o "2026 da arena" do dono, só com frequência (treinos, presenças confirmadas, check-ins).

**Architecture:** Funções puras em `lib/retrospectiva/` transformam linhas de `attendance`, `self_checkins` e `checkins` em estatísticas e em uma lista de `RetroCard`. A tela e o PNG (`next/og`, runtime Node) renderizam a mesma lista, então nunca divergem. Leitura ao vivo na abertura, sem migração.

**Tech Stack:** Next 14.2 App Router, TypeScript, Supabase (service role via `createAdminClient`), Vitest, Playwright, `next/og`.

**Spec:** `docs/superpowers/specs/2026-12-08-retrospectiva-2026-design.md`

## Global Constraints

- Janela: de `ATTENDANCE_TRACKING_START` (`'2026-07-22'`, `lib/utils/attendanceReport.ts`) até o menor entre hoje (BRT, `brtToday`) e `'2026-12-31'`.
- Título do aluno: `Seu 2026 na {arena}`, com o período na legenda (`22 jul a 8 dez`). Nunca "seu ano".
- Presenças confirmadas = `attendance.status='present'`, qualquer origem. Check-ins realizados = `self_checkins.status='validated'` + `checkins` (Wellhub/TotalPass, com ou sem aula), contados por linha. Treinos = dias distintos com presença, check-in validado ou check-in de parceiro. Pendentes e recusadas ficam de fora.
- `MIN_TREINOS = 3`. Entrada na home até `'2027-01-31'`. Sequência só aparece com 2 semanas ou mais.
- Imagem: PNG 1080×1920 por `next/og`, `runtime = 'nodejs'`, rota com autenticação própria (o middleware exclui `/api`), **sem id de aluno na URL**, `Cache-Control: private, max-age=60`.
- Fonte Sora **estática** em WOFF/TTF/OTF (variável e WOFF2 não funcionam no Satori), lida por `fs` e listada em `outputFileTracingIncludes`.
- Nenhum nome de terceiro em imagem ou cartão. Rodapé "ArenaHub" discreto. Painel do dono é **só dono**.
- `CLAUDE.md`: identidade só pelos helpers de `lib/supabase/server.ts`; listas que crescem com a arena usam `fetchAllPages`; toda página nova nasce com `loading.tsx`; botões pelo `components/ui/Button`; piso de 320 px e todo grid com breakpoint declara `grid-cols-1`; testes Vitest ao lado do código.
- Arquivo de rota (`route.tsx`, `page.tsx`) só exporta o que o Next permite; helpers ficam em outros módulos.
- Todo commit termina com:
  `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` e `Claude-Session: https://claude.ai/code/session_01YK5ZWKd8UFgDNRvFHA3bFV`.
- Fora do escopo: Liga, torneios, day use, percentil, link público, retrato congelado.

## Review Focus

1. Aluno Wellhub só com check-in sem aula: treinos conta os dias, presenças é 0, sem hora favorita (Task 3).
2. Duas aulas no mesmo dia mais check-in no mesmo dia valem 1 treino (Task 3).
3. Aluno sem nenhum check-in: o cartão e o resumo não mostram "0 check-ins" nem a nota explicativa (Task 5).
4. Imagem pedida sem login, por aluno com `escopo=arena`, ou por kind que não existe no deck: 401, 403, 404 (Task 7).
5. Logo que falha, é WebP ou é grande demais, e nome de arena com 60 caracteres: o PNG sai 200, com o nome em texto (Task 7).

---

### Task 1: Spike do `next/og` com a fonte Sora

Decide se a opção A do spec vale. Se este teste não puder passar, **pare e reporte**: o recuo para canvas (opção C) precisa de aprovação.

**Files:**
- Create: `lib/retrospectiva/fonts/sora-latin-600-normal.woff`, `lib/retrospectiva/fonts/sora-latin-800-normal.woff`, `lib/retrospectiva/fonts/OFL.txt`
- Create: `features/retrospectiva/fonts.ts`, `features/retrospectiva/testing/pngSize.ts`
- Test: `features/retrospectiva/fonts.test.tsx`

**Interfaces:**
- Produces: `loadSoraFonts(): Promise<{ name: 'Sora'; data: ArrayBuffer; weight: 600 | 800; style: 'normal' }[]>` e `readPngSize(buf: ArrayBuffer): { width: number; height: number }`.

- [ ] **Step 1: Instalar dependências.** `npm ci`. Esperado: termina sem erro (o container não tem `node_modules`).
- [ ] **Step 2: Obter a fonte.** Num diretório de rascunho, `npm pack @fontsource/sora`, extrair e copiar `package/files/sora-latin-600-normal.woff`, `sora-latin-800-normal.woff` e a licença para `lib/retrospectiva/fonts/` (a licença como `OFL.txt`). Não adicionar o pacote ao `package.json`.
- [ ] **Step 3: Escrever o teste que falha.** `fonts.test.tsx` com `// @vitest-environment node`:
  - `'carrega as duas pesos da Sora'`: `loadSoraFonts()` devolve 2 itens, pesos `[600, 800]`, `data.byteLength > 1000`.
  - `'gera PNG 1080x1920 com acentos'`: `new ImageResponse(<div style={{ display: 'flex', fontFamily: 'Sora', fontSize: 80 }}>Treinos açaí ção</div>, { width: 1080, height: 1920, fonts })`; `arrayBuffer()` começa com os bytes `89 50 4E 47` e `readPngSize` devolve `{ width: 1080, height: 1920 }`.
- [ ] **Step 4: Rodar e ver falhar.** `npm run test:run -- features/retrospectiva/fonts.test.tsx`. Esperado: FAIL, `loadSoraFonts` não existe.
- [ ] **Step 5: Implementar** `loadSoraFonts` em `fonts.ts` (lê os dois arquivos com `fs/promises` a partir de `process.cwd()`, devolve `ArrayBuffer`, memoiza o resultado no módulo) e `readPngSize` (lê largura e altura big-endian nos offsets 16 e 20 do IHDR).
- [ ] **Step 6: Rodar e ver passar.** Mesmo comando. Esperado: PASS. Se o Vitest não carregar `next/og`, tentar a mesma asserção pelo servidor de desenvolvimento com uma rota temporária e `curl`; se nenhuma funcionar, parar e reportar.
- [ ] **Step 7: Commit.** `git add lib/retrospectiva/fonts features/retrospectiva && git commit -m "feat(retrospectiva): fonte Sora e prova de PNG com next/og"`

---

### Task 2: Janela, constantes e formatação

**Files:**
- Create: `lib/retrospectiva/period.ts`, `lib/retrospectiva/format.ts`
- Test: `lib/retrospectiva/period.test.ts`, `lib/retrospectiva/format.test.ts`

**Interfaces:**
- Produces (`period.ts`): `RETRO_WINDOW_START` (= `ATTENDANCE_TRACKING_START`), `RETRO_YEAR_END = '2026-12-31'`, `ENTRY_UNTIL = '2027-01-31'`, `MIN_TREINOS = 3`, `MIN_STREAK_WEEKS = 2`, `interface RetroWindow { from: string; to: string }`, `retroWindow(today: string): RetroWindow`, `shouldShowEntry(treinos: number, today: string): boolean`.
- Produces (`format.ts`): `WEEKDAY_NAMES: readonly string[]` (índice 0 = `'domingo'`, depois `'segunda-feira'`, `'terça-feira'`, `'quarta-feira'`, `'quinta-feira'`, `'sexta-feira'`, `'sábado'`), `formatWindowLabel(w: RetroWindow): string`, `monthName(ym: string): string`, `hourLabel(hour: number): string`, `formatInt(n: number): string` (pt-BR, milhar com ponto).

- [ ] **Step 1: Testes que falham.**
  - `retroWindow('2026-12-08')` = `{ from: '2026-07-22', to: '2026-12-08' }`; `retroWindow('2027-01-10').to` = `'2026-12-31'`.
  - `shouldShowEntry(3, '2027-01-31')` true; `(3, '2027-02-01')` false; `(2, '2026-12-08')` false.
  - `formatWindowLabel({ from: '2026-07-22', to: '2026-12-08' })` = `'22 jul a 8 dez'` (meses abreviados `jan fev mar abr mai jun jul ago set out nov dez`, tabela própria, sem date-fns).
  - `monthName('2026-09')` = `'setembro'`; `hourLabel(19)` = `'19h'`; `formatInt(1234)` = `'1.234'`.
- [ ] **Step 2: Rodar** `npm run test:run -- lib/retrospectiva`. Esperado: FAIL, módulos não existem.
- [ ] **Step 3: Implementar** os dois módulos com as assinaturas acima. Datas são strings `YYYY-MM-DD`, comparadas lexicograficamente.
- [ ] **Step 4: Rodar.** Esperado: PASS.
- [ ] **Step 5: Commit.** `git add lib/retrospectiva && git commit -m "feat(retrospectiva): janela, constantes e formatação"`

---

### Task 3: Estatísticas do aluno

**Files:**
- Create: `lib/retrospectiva/types.ts`, `lib/retrospectiva/stats.ts`
- Test: `lib/retrospectiva/stats.test.ts`

**Interfaces:**
- Produces (`types.ts`): `AttendanceRow { studentId; sessionId; date; startTime: string | null; className: string | null }`, `SelfCheckinRow { studentId; date }`, `PartnerCheckinRow { studentId; date }`, `RetroRows { attendance; selfCheckins; partnerCheckins }`.
- Produces (`stats.ts`): `StudentStats { presencas; checkins; treinos; firstTrainingDate: string | null; favoriteWeekday: { weekday: number; days: number } | null; favoriteHour: { hour: number; count: number } | null; strongestMonth: { month: string; treinos: number } | null; longestStreakWeeks: number }`, `computeStudentStats(rows: RetroRows, studentId: string): StudentStats`, `longestWeekStreak(dates: string[]): number`.

- [ ] **Step 1: Testes que falham** (`computeStudentStats` com `'a'`; linhas de `'b'` misturadas não contam):
  - só presenças do professor em 09-01, 09-02, 09-03: `presencas 3, checkins 0, treinos 3`.
  - Wellhub sem aula: 3 check-ins de parceiro em dias distintos, nenhuma presença: `presencas 0, checkins 3, treinos 3, favoriteHour null`.
  - duas sessões em 2026-09-01 (19:00 e 20:00) + 1 check-in do app + 1 de parceiro no mesmo dia: `presencas 2, checkins 2, treinos 1`.
  - dia favorito: quartas 2026-09-02 e 09-09 e quinta 09-03 → `{ weekday: 3, days: 2 }`. Empate entre sábado 09-05 e domingo 09-06 → sábado (ordem segunda-primeira: o domingo é o último).
  - hora favorita: `'19:00:00'`, `'19:30:00'`, `'07:00:00'` → `{ hour: 19, count: 2 }`; empate 07h x 19h → 7.
  - mês mais forte: 3 treinos em setembro e 2 em outubro → `{ month: '2026-09', treinos: 3 }`; empate vence o mês anterior.
  - `firstTrainingDate` é a menor data; sem linhas, tudo zera e os opcionais ficam `null`.
  - `longestWeekStreak`: `['2026-09-01','2026-09-08','2026-09-15','2026-09-30']` = 3; `['2026-09-01','2026-09-02']` = 1; `['2026-09-06','2026-09-07']` = 2 (semana começa na segunda); `[]` = 0.
- [ ] **Step 2: Rodar** `npm run test:run -- lib/retrospectiva/stats.test.ts`. Esperado: FAIL.
- [ ] **Step 3: Implementar** `computeStudentStats` e `longestWeekStreak` em `stats.ts`. A semana é calculada com aritmética UTC sobre a string da data (sem fuso). A hora vem de `startTime.slice(0, 2)`. Desempates: dia da semana pela ordem segunda a domingo, hora e mês pelo menor.
- [ ] **Step 4: Rodar.** Esperado: PASS.
- [ ] **Step 5: Commit.** `git add lib/retrospectiva && git commit -m "feat(retrospectiva): estatísticas do aluno"`

---

### Task 4: Estatísticas da arena

**Files:**
- Modify: `lib/retrospectiva/stats.ts`
- Test: `lib/retrospectiva/orgStats.test.ts`

**Interfaces:**
- Consumes: `RetroRows`, `computeStudentStats`.
- Produces: `OrgStats { presencas; checkins; treinos; activeStudents; sessionsHeld; strongestMonth: { month; treinos } | null; busiestWeekday: { weekday; treinos } | null; busiestHour: { hour; presencas } | null; topClass: { name; presencas } | null; topStudents: { studentId: string; treinos: number }[] }`, `computeOrgStats(rows: RetroRows): OrgStats`.

- [ ] **Step 1: Testes que falham.**
  - `'a'` treina 09-01 e 09-02 por presença (sessões `s1`, `s2`); `'b'` tem 1 check-in de parceiro em 09-01: `treinos 3, activeStudents 2, presencas 2, checkins 1, sessionsHeld 2`. `busiestWeekday` = terça (`weekday 2`, `treinos 2`).
  - `topStudents` vem ordenado por treinos decrescente, desempate por `studentId`, com no máximo 5 (alimentar 7 alunos).
  - `topClass`: conta presenças por `className`, ignora `null`, empate vence a ordem alfabética pt-BR.
  - linhas vazias: zeros, `null` e `[]`.
- [ ] **Step 2: Rodar** `npm run test:run -- lib/retrospectiva/orgStats.test.ts`. Esperado: FAIL.
- [ ] **Step 3: Implementar** `computeOrgStats` reaproveitando `computeStudentStats` por aluno; "treinos da arena" é a soma dos treinos de cada aluno (aluno-dia).
- [ ] **Step 4: Rodar.** Esperado: PASS.
- [ ] **Step 5: Commit.** `git add lib/retrospectiva && git commit -m "feat(retrospectiva): estatísticas da arena"`

---

### Task 5: Cartões

**Files:**
- Create: `lib/retrospectiva/cards.ts`
- Test: `lib/retrospectiva/cards.test.ts`

**Interfaces:**
- Consumes: `StudentStats`, `OrgStats`, `formatInt`, `WEEKDAY_NAMES`, `monthName`, `hourLabel`, `MIN_STREAK_WEEKS`.
- Produces: `RetroCardKind` (`'abertura' | 'treinos' | 'presencas_checkins' | 'ritmo' | 'mes_sequencia' | 'resumo' | 'arena_abertura' | 'arena_numeros' | 'arena_alunos' | 'arena_ritmo' | 'arena_resumo'`), `RetroStat { value: string; label: string }`, `RetroCard { kind; eyebrow: string; headline: string; stats: RetroStat[]; note?: string }`, `StudentCardContext { firstName; arenaName; windowLabel }`, `OrgCardContext { arenaName; windowLabel }`, `buildStudentCards(stats, ctx): RetroCard[]`, `buildOrgCards(stats, ctx): RetroCard[]`.

- [ ] **Step 1: Testes que falham.**
  - Aluno completo: `kind`s na ordem `['abertura','treinos','presencas_checkins','ritmo','mes_sequencia','resumo']`; `abertura.headline === 'Seu 2026 na Arena Praia'` e `abertura.note === '22 jul a 8 dez'`.
  - `presencas_checkins.note === 'Check-in: você avisou que chegou. Presença: confirmada na chamada.'`. Com `checkins 0`: só o stat de presenças e `note` indefinida (e o mesmo para `presencas 0`: só check-ins).
  - `ritmo` some sem `favoriteWeekday`; sem `favoriteHour` fica só o stat do dia (`'quarta-feira'`).
  - `mes_sequencia`: o stat de sequência só com `longestStreakWeeks >= 2`; o do mês usa `monthName` (`'setembro'`).
  - `resumo` tem treinos sempre e descarta stats zerados; `resumo.note` e `arena_resumo.note` são o `windowLabel` (os cartões levam a data, e o resumo é o que se compartilha).
  - Arena: `kind`s `['arena_abertura','arena_numeros','arena_alunos','arena_ritmo','arena_resumo']`; `arena_abertura.headline === 'O 2026 da Arena Praia'`; `arena_ritmo` some quando mês, dia, hora e turma são `null`; `treinos 1234` aparece como `'1.234'`.
  - `JSON.stringify(buildOrgCards(...))` não contém nenhum `studentId` de `topStudents`.
- [ ] **Step 2: Rodar** `npm run test:run -- lib/retrospectiva/cards.test.ts`. Esperado: FAIL.
- [ ] **Step 3: Implementar** as duas funções. Cada cartão é decidido por uma função que devolve `null` sem dado; a lista é o `filter` dos não nulos. Os textos finos (`eyebrow`, `headline` além dos fixados acima) ficam a cargo de quem implementa, em pt-BR.
- [ ] **Step 4: Rodar.** Esperado: PASS.
- [ ] **Step 5: Commit.** `git add lib/retrospectiva && git commit -m "feat(retrospectiva): cartões do aluno e da arena"`

---

### Task 6: Leitura no banco e carregadores

**Files:**
- Create: `features/retrospectiva/queries.ts`, `features/retrospectiva/loaders.ts`
- Test: `features/retrospectiva/queries.test.ts`, `features/retrospectiva/loaders.test.ts`

**Interfaces:**
- Consumes: `RetroWindow`, `RetroRows`, `computeStudentStats`, `computeOrgStats`, `buildStudentCards`, `buildOrgCards`, `fetchAllPages`, helpers de `lib/supabase/server.ts`.
- Produces (`queries.ts`): `fetchRetroRows(admin: AdminClient, args: { orgId: string; window: RetroWindow; studentId?: string }): Promise<RetroRows>`, com `type AdminClient = ReturnType<typeof createAdminClient>` como em `features/liga/orgOverview.ts`.
- Produces (`loaders.ts`): `ArenaBrand { name: string; logoUrl: string | null; brandColor: string | null }`, `MyRetro { stats: StudentStats; cards: RetroCard[]; eligible: boolean; arena: ArenaBrand; windowLabel: string }`, `OrgRetro { stats: OrgStats; cards: RetroCard[]; topStudents: { name: string; treinos: number }[]; arena: ArenaBrand; windowLabel: string }`, `loadMyRetro(today?: string): Promise<MyRetro | null>`, `loadOrgRetro(today?: string): Promise<OrgRetro | null>` (null sem usuário ou sem ser dono), `getRetroEntryTreinos(admin, args: { orgId: string; studentId: string; today: string }): Promise<number | null>` (null com a entrada fechada, sem consultar o banco).

- [ ] **Step 1: Testes que falham** (`queries.test.ts`, com um admin falso encadeável que registra filtros e devolve linhas por tabela):
  - lê exatamente `attendance`, `self_checkins` e `checkins`, todas por `organization_id`;
  - `attendance` filtra `status = 'present'`, `self_checkins` filtra `status = 'validated'` (pendente e recusada nunca entram);
  - os limites `from`/`to` valem para `class_sessions.session_date` e para `checkins.checkin_date`;
  - `studentId` só vira filtro quando informado;
  - mapeia `class_sessions` vindo como objeto **ou** array, e `startTime` = `session.start_time ?? classes.start_time ?? null`.
- [ ] **Step 2: Testes de `loaders.test.ts`:** `getRetroEntryTreinos` com `today = '2027-02-01'` devolve `null` com um admin cujo `from` lança; com `today` dentro do prazo devolve os treinos do aluno.
- [ ] **Step 3: Rodar** `npm run test:run -- features/retrospectiva/queries.test.ts features/retrospectiva/loaders.test.ts`. Esperado: FAIL.
- [ ] **Step 4: Implementar.** `fetchRetroRows` usa `fetchAllPages` com `.order('id', { ascending: true })` nas três leituras, e `class_sessions!inner(session_date, start_time, classes(name, start_time))` com filtro nas colunas do embed, como em `features/liga/orgOverview.ts`. Os carregadores usam `getAuthUser`, `getActiveOrgId`, `getCurrentOrg` e `getStaffContext` (nunca `auth.getUser()`), nome do aluno em `profiles.full_name` (primeiro nome para o cartão) e `brtToday(new Date())` como `today` padrão. `eligible = stats.treinos >= MIN_TREINOS`. Nomes dos `topStudents` por uma leitura em `profiles`, em blocos de `IN_CHUNK_SIZE`.
- [ ] **Step 5: Rodar.** Esperado: PASS.
- [ ] **Step 6: Commit.** `git add features/retrospectiva && git commit -m "feat(retrospectiva): leitura no banco e carregadores"`

---

### Task 7: Imagem e rota

**Files:**
- Modify: `lib/branding/theme.ts`, `lib/branding/theme.test.ts`, `next.config.js`
- Create: `features/retrospectiva/logo.ts`, `features/retrospectiva/cardImage.tsx`, `app/api/retrospectiva/card/[kind]/route.tsx`
- Test: `features/retrospectiva/logo.test.ts`, `features/retrospectiva/cardImage.test.tsx`, `app/api/retrospectiva/card/[kind]/route.test.ts`

**Interfaces:**
- Consumes: `RetroCard`, `ArenaBrand`, `loadSoraFonts`, `readPngSize`, `loadMyRetro`, `loadOrgRetro`, `getAuthUser`.
- Produces: `brandHex(color: unknown, stop?: 400 | 500 | 600 | 700 | 800): string` (cor fora da allowlist cai no default), `loadLogoDataUri(url: string | null, fetchImpl?: typeof fetch): Promise<string | null>`, `renderCardImage(card: RetroCard, arena: ArenaBrand): Promise<ImageResponse>`, `GET(req: Request, ctx: { params: { kind: string } }): Promise<Response>` com `runtime = 'nodejs'` e `dynamic = 'force-dynamic'`.

- [ ] **Step 1: Testes que falham.**
  - `theme.test.ts`: `brandHex('#2563eb')` = `'#2563eb'`; `brandHex('#2563eb', 400)` = `'#3b82f6'`; `brandHex('#123456')` = `'#a8834f'`.
  - `logo.test.ts` (fetch falso): PNG ok → string começando em `'data:image/png;base64,'`; 404 → `null`; `image/webp` → `null`; erro de rede → `null`; mais de 512 KB → `null`; `url` nula → `null`. Timeout de 3 s.
  - `cardImage.test.tsx` (`// @vitest-environment node`): renderiza PNG 1080×1920 para um cartão com acentos; sem logo (`logoUrl: null`); com `arena.name` de 60 caracteres; e com `logoUrl` que falha. Todos terminam com o PNG válido.
  - `route.test.ts` (mock de `getAuthUser`, dos carregadores e de `renderCardImage`): sem login → 401; `?escopo=arena` com `loadOrgRetro` nulo → 403; aluno com `eligible: false` → 404; `kind` fora do deck → 404; sucesso → 200, `Content-Type: image/png` e `Cache-Control: private, max-age=60`, e `renderCardImage` chamado com o cartão do `kind` pedido. A URL nunca carrega id de aluno.
- [ ] **Step 2: Rodar** `npm run test:run -- lib/branding features/retrospectiva app/api/retrospectiva`. Esperado: FAIL.
- [ ] **Step 3: Implementar.** `brandHex` lê a tabela `SCALES` de `theme.ts`. `renderCardImage`: fundo azul-marinho `#0b1b33` com degradê para `brandHex(color, 700)`, conteúdo dentro da zona segura (250 px em cima e embaixo), logo (data URI) ou nome da arena em texto com `whiteSpace: 'nowrap'` e reticências, `eyebrow`, `headline`, `stats` e rodapé "ArenaHub". Só `display: 'flex'` e estilos em linha. `cardImage.tsx` importa `ArenaBrand` com `import type`, para não puxar o cliente do Supabase para o módulo (nem para o teste em ambiente `node`). Se o `<img>` acusar a regra `@next/next/no-img-element`, desabilitá-la naquela linha. A rota valida o `kind` procurando o cartão no deck montado para o escopo, e devolve 401 antes de qualquer leitura quando não há usuário.
- [ ] **Step 4: `next.config.js`.** Em `experimental.outputFileTracingIncludes`, acrescentar `'/api/retrospectiva/card/\\[kind\\]': ['./lib/retrospectiva/fonts/**']`. Os colchetes **precisam de escape**: sem ele o glob os lê como classe de caracteres e a fonte não entra no deploy. A Task 12 confere o resultado no `.nft.json`.
- [ ] **Step 5: Rodar.** Esperado: PASS.
- [ ] **Step 6: Commit.** `git add lib/branding features/retrospectiva app/api/retrospectiva next.config.js && git commit -m "feat(retrospectiva): imagem 1080x1920 e rota autenticada"`

---

### Task 8: Compartilhar e deck

**Files:**
- Create: `lib/retrospectiva/share.ts`, `features/retrospectiva/ShareCardButton.tsx`, `features/retrospectiva/RetroCardView.tsx`, `features/retrospectiva/RetroDeck.tsx`
- Test: `lib/retrospectiva/share.test.ts`, `features/retrospectiva/RetroDeck.test.tsx`

**Interfaces:**
- Consumes: `RetroCard`.
- Produces: `ShareResult = 'shared' | 'downloaded' | 'cancelled' | 'error'`, `shareCardImage(url: string, filename: string, deps?: { fetchImpl?: typeof fetch; nav?: Pick<Navigator, 'share' | 'canShare'>; download?: (blob: Blob, filename: string) => void }): Promise<ShareResult>`, `ShareCardButton({ kind, scope })`, `RetroCardView({ card, animate })`, `RetroDeck({ cards, scope })` com `scope: 'aluno' | 'arena'`. A URL do PNG é `/api/retrospectiva/card/${kind}` (mais `?escopo=arena` no escopo da arena) e o arquivo é `retrospectiva-2026-${kind}.png`.

- [ ] **Step 1: Testes de `share.test.ts`:** com `canShare` verdadeiro, `share` recebe `{ files: [File] }` e o resultado é `'shared'`; `share` rejeitando com `AbortError` → `'cancelled'`; sem `canShare` ou com `canShare` falso → `download` chamado e `'downloaded'`; resposta `!ok` → `'error'`.
- [ ] **Step 2: Testes de `RetroDeck.test.tsx`** (Testing Library, `shareCardImage` mockado):
  - mostra o `headline` do primeiro cartão e N segmentos de progresso;
  - `getByRole('button', { name: 'Próximo cartão' })` avança, `'Cartão anterior'` volta, e no último cartão "próximo" não faz nada;
  - com timers falsos, avança sozinho aos 6000 ms; segurar o ponteiro pausa;
  - com `prefers-reduced-motion: reduce` (matchMedia mockado): sem avanço automático e valores numéricos já finais;
  - `getByRole('button', { name: 'Compartilhar este cartão' })` chama `shareCardImage` com a URL do cartão atual.
- [ ] **Step 3: Rodar** `npm run test:run -- lib/retrospectiva/share.test.ts features/retrospectiva/RetroDeck.test.tsx`. Esperado: FAIL.
- [ ] **Step 4: Implementar.** Toque na metade direita avança e na esquerda volta, com os dois botões acessíveis dentro dessas zonas; barras de progresso no topo; contagem animada só para `value` numérico (`/^\d+$/`) e só com `animate`; ao exibir um cartão, `fetch` da sua imagem aquece o cache do navegador (a rota tem `max-age=60`), para o `share` acontecer dentro do gesto do usuário no Safari. Botão pelo `components/ui/Button`.
- [ ] **Step 5: Rodar.** Esperado: PASS.
- [ ] **Step 6: Commit.** `git add lib/retrospectiva features/retrospectiva && git commit -m "feat(retrospectiva): deck de cartões e compartilhamento"`

---

### Task 9: Página do aluno e entrada na home

**Files:**
- Create: `app/(dashboard)/retrospectiva/page.tsx`, `app/(dashboard)/retrospectiva/loading.tsx`, `features/retrospectiva/RetroEntryCard.tsx`
- Modify: `app/(dashboard)/home/page.tsx`
- Test: `features/retrospectiva/RetroEntryCard.test.tsx`

**Interfaces:**
- Consumes: `loadMyRetro`, `getRetroEntryTreinos`, `shouldShowEntry`, `RetroDeck`, `MIN_TREINOS`.
- Produces: `RetroEntryCard({ treinos }: { treinos: number })`.

- [ ] **Step 1: Teste que falha.** `RetroEntryCard`: mostra `Sua retrospectiva 2026` e o número de treinos, e o link aponta para `/retrospectiva` (com `<Button>` dentro do `<Link>`).
- [ ] **Step 2: Rodar** `npm run test:run -- features/retrospectiva/RetroEntryCard.test.tsx`. Esperado: FAIL.
- [ ] **Step 3: Implementar** `RetroEntryCard` e a página: `export const dynamic = 'force-dynamic'`; sem `loadMyRetro` → `redirect('/login')`; sem elegibilidade → `EmptyState` com quantos treinos faltam (`MIN_TREINOS - stats.treinos`) e link para `/home`; elegível → `<RetroDeck cards scope="aluno" />`. `loading.tsx` com `<PageLoading />`.
- [ ] **Step 4: Home.** Em `app/(dashboard)/home/page.tsx`, iniciar `getRetroEntryTreinos(adminClient, { orgId, studentId: user.id, today })` cedo (promessa guardada, aguardada na hora de renderizar) e, depois do bloco `SpotlightRow`, renderizar `<Reveal step={2}><RetroEntryCard treinos={...} /></Reveal>` quando `shouldShowEntry(treinos, today)`.
- [ ] **Step 5: Rodar** o teste novo e `npm run test:run -- features/home`. Esperado: PASS, sem regressão na home.
- [ ] **Step 6: Commit.** `git add "app/(dashboard)" features/retrospectiva && git commit -m "feat(retrospectiva): página do aluno e entrada na home"`

---

### Task 10: Painel do dono

**Files:**
- Modify: `lib/org/permissions.ts`, `lib/org/permissions.test.ts`, `app/(admin)/layout.tsx`
- Create: `app/(admin)/admin/retrospectiva/page.tsx`, `app/(admin)/admin/retrospectiva/loading.tsx`, `features/retrospectiva/OrgRetroView.tsx`
- Test: `features/retrospectiva/OrgRetroView.test.tsx`

**Interfaces:**
- Consumes: `loadOrgRetro`, `RetroCardView`, `ShareCardButton`, `requireOwner`, `requirePlatformAccess`.
- Produces: `AdminArea` ganha `'retrospectiva'`, incluída em `OWNER_ONLY`; `OrgRetroView({ data }: { data: OrgRetro })`.

- [ ] **Step 1: Testes que falham.** `permissions.test.ts`: `canAccessArea('retrospectiva', false)` é `false` e `canAccessArea('retrospectiva', true)` é `true`. `OrgRetroView.test.tsx`: renderiza um `RetroCardView` por cartão e um `ShareCardButton` com `scope="arena"` em cada, e a lista "Mais assíduos" mostra os nomes de `topStudents` (nomes só aqui, nunca nos cartões).
- [ ] **Step 2: Rodar** `npm run test:run -- lib/org/permissions.test.ts features/retrospectiva/OrgRetroView.test.tsx`. Esperado: FAIL.
- [ ] **Step 3: Implementar.** Acrescentar a área e o item `{ href: '/admin/retrospectiva', label: 'Retrospectiva', area: 'retrospectiva' }` depois de Relatórios em `allNav`. A página chama `await requirePlatformAccess()` e `await requireOwner()`, e sem dados devolve `null`. `OrgRetroView` mostra os cartões em grade (`grid grid-cols-1 sm:grid-cols-2 gap-4`) com `animate={false}` e a lista dos 5 mais assíduos.
- [ ] **Step 4: Rodar.** Esperado: PASS.
- [ ] **Step 5: Commit.** `git add lib/org "app/(admin)" features/retrospectiva && git commit -m "feat(retrospectiva): painel do dono"`

---

### Task 11: Responsividade e revisão visual

**Files:**
- Modify: `app/dev/responsivo/page.tsx`, `tests/responsive.spec.ts`

**Interfaces:**
- Consumes: `RetroCardView`, `RetroCard`.

- [ ] **Step 1: Fixtures.** Na bancada, dois blocos: `data-rig="retro-card"` com um cartão no pior caso (arena de 50 caracteres, `value` de 5 dígitos, `'quarta-feira'`) e `data-rig="retro-org"` com a grade do dono. Acrescentar `'retro-card'` e `'retro-org'` a `BLOCOS` em `tests/responsive.spec.ts`.
- [ ] **Step 2: Rodar** `npm run test:responsive`. Esperado: PASS em 320/375/414 px, e os dois blocos presentes (o teste "tem todos os blocos esperados" os exige).
- [ ] **Step 3: Revisão visual.** Abrir `tests/.artifacts/bancada-320px.png`, `-375px.png` e `-414px.png` e conferir os dois blocos; corrigir o que estourar ou quebrar e rodar de novo.
- [ ] **Step 4: Commit.** `git add app/dev tests && git commit -m "test(retrospectiva): cartões na bancada de responsividade"`

---

### Task 12: Documentação e verificação final

**Files:**
- Modify: `CLAUDE.md`, `docs/superpowers/specs/2026-12-08-retrospectiva-2026-design.md`

- [ ] **Step 1: `CLAUDE.md`.** Antes de `### Agenda externa (.ics)`, acrescentar `### Retrospectiva 2026`: a janela começando em `ATTENDANCE_TRACKING_START`, as três definições (e por que treinos são dias), o piso de 3, o motivo de a rota de imagem se autenticar sozinha (o middleware exclui `/api`), a fonte Sora e o `outputFileTracingIncludes`, e o que mudar para 2027 (constantes de `lib/retrospectiva/period.ts`).
- [ ] **Step 2: Spec.** Trocar `**Status:** rascunho, aguardando aprovação` por `**Status:** fase 1 implementada`.
- [ ] **Step 3: Verificar tudo.** `npm run lint`, `npm run test:run`, `npm run build`. Esperado: os três sem erro.
- [ ] **Step 4: Conferir o rastreamento da fonte.** `grep -o "sora-latin-[0-9]*-normal.woff" ".next/server/app/api/retrospectiva/card/[kind]/route.js.nft.json" | sort -u | wc -l`. Esperado: `2` (o `.nft.json` é uma linha só, então `grep -c` não serve). Se vier `0`, o escape do Step 4 da Task 7 está errado.
- [ ] **Step 5: Commit e envio.** `git add CLAUDE.md docs && git commit -m "docs(retrospectiva): documentação e status"`; antes do push, `git fetch origin main` e `git log --oneline FETCH_HEAD..HEAD` para ver só os commits desta tarefa; depois `git push -u origin ccr-1af48129-tm7c3b`.
- [ ] **Step 6: Pendências manuais (reportar ao usuário).** Validar o PNG num preview da Vercel e o compartilhamento num iPhone real; ambos exigem ambiente que este container não tem.
