# Menus Fase 3a: Configurações em hub — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar a página única de 11 blocos em `/admin/configuracoes` por um hub: lista no celular, sub-menu + bloco no computador, e mover 5 blocos para as telas a que pertencem.

**Architecture:** Modelo puro `lib/admin/settingsNav.ts` (seções, ordem, destino dos blocos que mudam de casa). `/admin/configuracoes` vira lista (celular) / redireciona ao primeiro bloco (computador, via layout com sub-menu); `/admin/configuracoes/[secao]` renderiza UM bloco, com a leitura de dados só daquele bloco. Os 5 formulários que mudam de casa passam a ser renderizados pelas páginas destino, só para o dono.

**Tech Stack:** Next.js 14 App Router, Tailwind, Vitest, Playwright (bancada `app/dev/responsivo`).

**Spec:** `docs/superpowers/specs/2026-12-15-menus-navegacao-design.md` (seção "Configurações do admin"). Perfil em lista é a Fase 3b, plano à parte.

## Global Constraints

- Piso 320px; botões por `Button`/`buttonClasses`; tokens `brand-*`/`surface-*`, nunca hex; toda página nova nasce com `loading.tsx` (`PageLoading`, variante `panel`); comentários em PT-BR explicando o porquê; confirmações por `useConfirm`.
- Blocos que FICAM (6): Personalização, Vitrine pública (área **Academia**); Créditos e cancelamento, Grade automática, Presença pelo aluno (área **Aulas e presença**); Zona de risco (área **Conta**, no fim).
- Blocos que MUDAM de casa (5): Cobrança de aulas avulsas → `/admin/financeiro/cobranca`; Check-in Wellhub pelo app → `/admin/wellhub`; Vídeo das quadras → `/admin/integracoes`; Pesos e cortes da Liga → `/admin/liga`; Desconto progressivo de torneios → `/admin/torneios`.
- Liga, Torneios, Integrações e Wellhub NÃO são exclusivas do dono: cada cartão movido só renderiza para `isOwner`, e cada action tem o guard conferido (ver Task 3).
- Commits com os trailers `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` e `Claude-Session: https://claude.ai/code/session_01YK5ZWJYJisZjeertvER7ny`. Sem PR/merge sem o usuário pedir.

## Review Focus

- Professor (não dono) abrindo `/admin/liga`, `/admin/torneios`, `/admin/integracoes`, `/admin/wellhub` NÃO vê o cartão movido (teste na Task 3).
- Link antigo/PWA salvo em `/admin/configuracoes` continua funcionando (lista no celular, primeiro bloco no computador).
- `[secao]` desconhecida → `notFound()`; seção movida em `[secao]` → redireciona ao destino novo (favoritos antigos não quebram).
- 320px: linha da lista com valor à direita não estoura nem empilha em 1 palavra por linha.
- Salvar um bloco continua revalidando a página onde ele mora agora (`revalidatePath` do destino).

---

### Task 1: Modelo das Configurações

**Files:**
- Create: `lib/admin/settingsNav.ts`, `lib/admin/settingsNav.test.ts`

**Interfaces:**
- Produces: `SettingsSlug` (`'creditos' | 'grade' | 'presenca' | 'personalizacao' | 'vitrine' | 'conta'`); `SETTINGS_GROUPS: { title: string; items: { slug: SettingsSlug; label: string; hint: string }[] }[]` na ordem Academia, Aulas e presença, Conta; `MOVED_SETTINGS: { label: string; href: string; slug: string }[]` (5 itens, com `slug` antigo de bloco: `cobranca`, `wellhub-app`, `video`, `liga`, `torneios`); `isSettingsSlug(s): s is SettingsSlug`; `movedDestination(slug): string | null`; `DEFAULT_SETTINGS_SLUG = 'personalizacao'`.

- [ ] **Step 1: Testes (vermelhos)** em `settingsNav.test.ts`: 3 grupos nesta ordem, 6 itens no total, Conta por último; slugs únicos; `isSettingsSlug('liga')` falso; `movedDestination('liga') === '/admin/liga'` e as outras 4 destinações da tabela acima; `movedDestination('creditos') === null`; todo `href` de `MOVED_SETTINGS` começa com `/admin/`.
- [ ] **Step 2:** `npm run test:run -- lib/admin/settingsNav.test.ts` → FAIL (módulo ausente).
- [ ] **Step 3:** Implementar o módulo (dados + 2 funções puras).
- [ ] **Step 4:** mesmo comando → PASS. **Step 5: Commit** "Modelo das Configurações: seções que ficam e blocos que mudam de casa".

### Task 2: Hub (layout, lista e uma seção por rota)

**Files:**
- Create: `app/(admin)/admin/configuracoes/layout.tsx`, `SettingsNavList.tsx` (+`.test.tsx`), `[secao]/page.tsx`, `[secao]/loading.tsx`, `sections.tsx`
- Modify: `app/(admin)/admin/configuracoes/page.tsx`, `loading.tsx`

**Interfaces:**
- Consumes: `SETTINGS_GROUPS`, `isSettingsSlug`, `movedDestination` (Task 1).
- Produces: `SettingsNavList({ activeSlug?: string })` (client, `usePathname`): linhas `<Link>` com rótulo, `hint` e chevron, alvo ≥44px; `renderSection(slug: SettingsSlug, ctx)` em `sections.tsx` — cada seção lê SÓ as chaves de `system_settings`/`organizations` de que precisa (hoje `page.tsx` lê tudo para todos).

- [ ] **Step 1: Teste** de `SettingsNavList`: renderiza os 6 itens agrupados sob 3 títulos; `activeSlug` marca `aria-current="page"` na linha; todos os links são `/admin/configuracoes/<slug>`.
- [ ] **Step 2:** rodar → FAIL. **Step 3:** implementar `SettingsNavList`; rodar → PASS.
- [ ] **Step 4:** `layout.tsx` (Server): `await requirePlatformAccess(); await requireOwner()` (os guards saem de `page.tsx` e passam ao layout, cobrindo todas as rotas filhas). Em `md+`: grade `grid-cols-[14rem,1fr]` com `SettingsNavList` à esquerda e `{children}` à direita; no celular, `{children}` sozinho (a lista é o `page.tsx`).
- [ ] **Step 5:** `page.tsx` do índice: no celular renderiza título + `SettingsNavList` (`md:hidden`); no computador `redirect` não serve (precisa responder ao `md`), então o bloco `hidden md:block` mostra o conteúdo de `DEFAULT_SETTINGS_SLUG` via `renderSection`. Documentar o porquê no comentário.
- [ ] **Step 6:** `[secao]/page.tsx`: `movedDestination(secao)` → `redirect(destino)`; `!isSettingsSlug` → `notFound()`; senão cabeçalho com "← Configurações" (`md:hidden`) + `renderSection`. `sections.tsx` reaproveita os formulários existentes sem mudar suas props.
- [ ] **Step 7:** `npx tsc --noEmit` (só os 3 erros antigos), `npm run lint`, `npm run test:run -- app/\(admin\)`. **Step 8: Commit**.

### Task 3: Os 5 blocos nas casas novas (só dono)

**Files:**
- Modify: `app/(admin)/admin/financeiro/cobranca/page.tsx`, `app/(admin)/admin/wellhub/page.tsx`, `app/(admin)/admin/integracoes/page.tsx`, `app/(admin)/admin/liga/page.tsx`, `app/(admin)/admin/torneios/page.tsx`, actions citadas abaixo
- Test: um teste por guard de action alterada

**Interfaces:** consome os formulários existentes (`CobrancaForm`, `AppCheckinForm`, `VideoFeedUrlForm`, `LigaSettingsForm`, `TournamentDiscountForm`) e as leituras hoje em `configuracoes/page.tsx` (`getLigaSettings`, `isWellhubIntegrationConnected`, mapa de `system_settings`); mova as leituras para a página destino, atrás do `isOwner`.

- [ ] **Step 1: Conferir cada guard** e ledger o resultado: `updateSystemSettings` (cobrança, vídeo, liga), `setAppCheckinEnabled` (`requireAdmin`), `updateTournamentDiscountSettings` (só `getUser`+org, sem papel). Onde a action aceitar professor, trocar por guard de dono (padrão `requireOwner`/`isOwner` já usado em `features/financeiro`). Teste vermelho por action: chamada como professor devolve `{ error }` e NÃO grava.
- [ ] **Step 2:** em cada uma das 5 páginas destino, renderizar o cartão abaixo do conteúdo existente, dentro de `{isOwner && ...}` (padrão do `WellhubSettingsCard`), com título/descrição que hoje estão em `configuracoes/page.tsx`. Cobrança é owner-only por inteiro (a página já chama `requireOwner`).
- [ ] **Step 3:** trocar o `revalidatePath('/admin/configuracoes')` das actions para também revalidar o destino novo.
- [ ] **Step 4:** testes verdes; tsc/lint. **Step 5: Commit**.

### Task 4: Aviso "Mudou de lugar", bancada e documentação

**Files:**
- Create: `app/(admin)/admin/configuracoes/MovedNotice.tsx` (+`.test.tsx`)
- Modify: `app/dev/responsivo/page.tsx`, `tests/responsive.spec.ts`, `CLAUDE.md`, spec (linha de estado)

- [ ] **Step 1: Teste** de `MovedNotice`: lista os 5 itens de `MOVED_SETTINGS` como links com os `href` do modelo; texto menciona que é um aviso temporário. Vermelho → implementar (bloco no fim da lista, recolhido por padrão se `CollapsibleCard` servir) → verde. Comentário no arquivo: remover quando a base já conhecer os novos caminhos (a data fica no CLAUDE.md).
- [ ] **Step 2: Bancada** (`config-lista`, 320/375/414, com `hint` longo e valor à direita) e testes Playwright vermelhos antes: nenhum elemento estoura, alvo ≥44px, rótulo ≤2 linhas; então o bloco na bancada → verde. Mutação: tirar `min-w-0` da linha → teste cai; reverter.
- [ ] **Step 3:** CLAUDE.md: seção "Menus do painel admin" ganha "Configurações em hub" (modelo, rotas, `layout` com guards, blocos movidos e o `isOwner`), e a spec ganha "Fase 3a no plano ...".
- [ ] **Step 4:** verificação final: `npx tsc --noEmit`, `npm run lint`, `npm run test:run` (em segundo plano), `npm run test:responsive`. **Step 5: Commit**.
