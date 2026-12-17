# Menus do admin (Fase 1 de 3) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar os menus do painel admin por um modelo único de navegação, lido por um menu lateral fixo e agrupado no computador e por uma barra de baixo com folha "Mais" no celular, com o tour guiado adaptado.

**Architecture:** Um módulo puro (`lib/nav/adminNav.ts`) guarda os 14 itens, os 4 grupos, a barra do celular e o filtro por papel; três consumidores o leem (`AdminSidebar`, `AdminBottomNav`, `TourProvider` via `data-tour`). O layout `app/(admin)/layout.tsx` só monta os dados e delega. O `AdminMobileNav` (hambúrguer) é removido.

**Tech Stack:** Next.js 14 App Router · TypeScript · Tailwind · lucide-react 1.x · Vitest + Testing Library (jsdom) · Playwright (bancada `app/dev/responsivo`) · driver.js (tour)

**Spec:** `docs/superpowers/specs/2026-12-15-menus-navegacao-design.md` (seções "Modelo compartilhado", "Admin no computador", "Admin no celular", "Riscos"). Fases 2 (aluno) e 3 (Configurações e Perfil) terão plano próprio; nada delas entra aqui.

**Decisões deste plano em relação ao spec:**
- `PullToRefresh` só existe no layout do **aluno**; o admin não tem o `div` com `transform`, então a barra e a folha do admin **não** precisam de portal. O spec generalizou o cuidado do `RetroStage`; aqui ele vira outro (ver Global Constraints, "folha").
- O tour abre a folha **só nos passos cujo alvo mora nela** (flag `menu: 'mais'`), em vez de mantê-la aberta o tour inteiro.
- Rodapé do menu lateral mostra o **nome da pessoa** (`profiles.full_name`, já na mesma consulta do tour) e o papel (`Dono`/`Professor`).

## Global Constraints

- Piso de **320px**; breakpoint extra `xs: 400px`; barra e folha são `md:hidden` (o corte do desktop é `md` = 768px, o mesmo de `TourProvider`: `(max-width: 767px)`).
- Barra de baixo: 5 alvos, rótulo em `whitespace-nowrap` e `text-[11px]`; itens **Início, Alunos, Grade, Quadras** + **Mais**, iguais para dono e professor.
- Cores só por tokens `brand-*`/`surface-*`; nenhum hexadecimal. Botões pelo `Button`/`buttonClasses` (`components/ui/Button.tsx`); confirmações por `useConfirm` (não há confirmação nova nesta fase).
- Filtro de acesso continua `canAccessArea(area, isOwner)` (`lib/org/permissions.ts`); **professor vê exatamente os 10 itens de hoje**; grupo sem item some; academia bloqueada (`!access.allowed`) fica **sem itens de menu**.
- Menu lateral: `w-64`, `sticky top-0 h-screen`, cabeçalho + meio `overflow-y-auto` + rodapé fixo (nome, Ajuda, Sair, links legais). Financeiro mostra as 5 abas existentes quando a rota é `/admin/financeiro*`.
- Folha "Mais": cabeçalho fixo com nome da academia e **Sair**; grade de **3 colunas** com os grupos Negócio, Comunidade e Academia; **só a grade rola**; Ajuda e Ferramentas como atalhos; links legais no fim. **Sem `glass`, `backdrop-filter`, `transform` fixo, `filter` nem `contain` na folha nem em ancestral dela**: o `HelpButton` abre modais `fixed` lá dentro e qualquer um desses os prende à caixa da folha.
- Topo do admin no celular: só logo e nome da academia. **Sem sino** (o admin não tem sino; "Notificações" é a tela de enviar avisos).
- `main` ganha respiro embaixo por causa da barra: `pb-[calc(6rem+env(safe-area-inset-bottom))]` no celular.
- Comentários e textos de interface em português do Brasil, no estilo do repositório (comentário explica o PORQUÊ).
- Todo commit termina com as duas linhas: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` e `Claude-Session: https://claude.ai/code/session_01YK5ZWJYJisZjeertvER7ny`. Não abrir PR sem pedido. Antes de qualquer push: `git fetch origin main && git log --oneline origin/main..HEAD` (CLAUDE.md, "Fluxo de trabalho (git)"): se o PR da branch já foi mergeado, recomece da main.

## Review Focus

1. **Professor × itens de dono**: Financeiro, Retrospectiva, Configurações e Equipe não aparecem no menu lateral nem no Mais do professor (testes nas Tasks 1, 3 e 4).
2. **Academia bloqueada**: sem item nenhum, mas o **Sair continua à mão** no computador e no celular (a barra some, então a Task 4 deixa uma faixa só com o Sair; testes nas Tasks 1, 3 e 4).
3. **Rota aninhada e prefixo**: `/admin/alunos/123` marca Alunos; `/admin/financeiro/integracoes` **não** marca Integrações; `/admin/liga2` não marca Liga (teste na Task 1).
4. **Tour**: no celular o passo da barra fecha a folha e o do Mais a abre **antes** de medir o alvo; no computador nada é disparado; alvo ausente (professor sem Financeiro) não quebra (teste na Task 5).
5. **Modal do Ajuda dentro da folha**: nenhum ancestral do botão cria bloco de contenção para `fixed` (teste de classes na Task 4 e medição de estilo computado na Task 7).

---

### Task 1: Modelo de navegação do admin

**Files:**
- Create: `lib/nav/adminNav.ts`
- Test: `lib/nav/adminNav.test.ts`
- Modify: `app/(admin)/admin/financeiro/FinanceiroSubnav.tsx`

**Interfaces:**
- Consumes: `canAccessArea`, `AdminArea` de `@/lib/org/permissions`.
- Produces (módulo puro, serializável, sem React):
  ```ts
  export type AdminNavGroupId = 'operacao' | 'negocio' | 'comunidade' | 'academia'
  export type AdminNavIconName = 'home' | 'users' | 'grid' | 'calendar' | 'wallet' | 'chart' | 'heart'
    | 'trophy' | 'medal' | 'sparkles' | 'bell' | 'plug' | 'settings' | 'shield'
  export interface AdminNavChild { href: string; label: string }
  export interface AdminNavItem {
    href: string; label: string; area: AdminArea; group: AdminNavGroupId; icon: AdminNavIconName
    barLabel?: string          // presente = o item mora na barra do celular
    tour?: string              // valor do data-tour
    children?: AdminNavChild[] // abas que o menu lateral abre quando a rota está no item
  }
  export interface AdminNavGroup { id: AdminNavGroupId; label: string; items: AdminNavItem[] }
  export interface AdminNav { groups: AdminNavGroup[]; bar: AdminNavItem[] }
  export const FINANCEIRO_TABS: AdminNavChild[]
  export function buildAdminNav(opts: { isOwner: boolean; allowed: boolean }): AdminNav
  export function isNavActive(href: string, pathname: string): boolean
  export function isFinanceiroTabActive(href: string, pathname: string): boolean
  export function activeBarHref(bar: AdminNavItem[], pathname: string): string | null
  ```

- [ ] **Step 1: Preparar a árvore.** Rodar `git fetch origin main && git log --oneline origin/main..HEAD` (esperado: só `1adda57`, o commit do desenho; se vier vazio, o PR foi mergeado: `git checkout -B claude/wonderful-allen-p3ndvr origin/main`). Se `node_modules` não existir: `npm ci --ignore-scripts`.

- [ ] **Step 2: Escrever os testes que falham** em `lib/nav/adminNav.test.ts`:

  ```ts
  const TODOS = ['/admin/dashboard','/admin/alunos','/admin/grade','/admin/agenda','/admin/financeiro','/admin/relatorios',
    '/admin/wellhub','/admin/torneios','/admin/liga','/admin/retrospectiva','/admin/notificacoes','/admin/integracoes',
    '/admin/configuracoes','/admin/equipe']
  const flat = (n: AdminNav) => n.groups.flatMap((g) => g.items)

  it('dono: 4 grupos na ordem do desenho e os 14 itens', () => {
    const n = buildAdminNav({ isOwner: true, allowed: true })
    expect(n.groups.map((g) => g.label)).toEqual(['Operação', 'Negócio', 'Comunidade', 'Academia'])
    expect(flat(n).map((i) => i.href)).toEqual(TODOS)
    expect(flat(n).map((i) => i.label)).toEqual(['Dashboard','Alunos','Grade de aulas','Agenda de quadras','Financeiro',
      'Relatórios','Controle Wellhub','Torneios','Liga','Retrospectiva','Notificações','Integrações','Configurações','Equipe'])
  })
  it('professor vê exatamente o que via antes: os 14 menos financeiro, retrospectiva, configuracoes e equipe', () => {
    const hrefs = flat(buildAdminNav({ isOwner: false, allowed: true })).map((i) => i.href)
    expect(hrefs).toEqual(TODOS.filter((h) => !['/admin/financeiro','/admin/retrospectiva','/admin/configuracoes','/admin/equipe'].includes(h)))
    expect(hrefs).toHaveLength(10)
  })
  it('academia bloqueada: sem grupos e sem barra, para dono e professor', () => {
    for (const isOwner of [true, false]) expect(buildAdminNav({ isOwner, allowed: false })).toEqual({ groups: [], bar: [] })
  })
  it('a barra é Início, Alunos, Grade e Quadras, igual para dono e professor, com rótulo de até 7 letras', () => {
    for (const isOwner of [true, false]) {
      const bar = buildAdminNav({ isOwner, allowed: true }).bar
      expect(bar.map((i) => [i.barLabel, i.href])).toEqual([['Início','/admin/dashboard'],['Alunos','/admin/alunos'],['Grade','/admin/grade'],['Quadras','/admin/agenda']])
      bar.forEach((i) => expect(i.barLabel!.length).toBeLessThanOrEqual(7))
    }
  })
  it('as 5 chaves do tour de hoje seguem nos mesmos itens', () => {
    const por = Object.fromEntries(flat(buildAdminNav({ isOwner: true, allowed: true })).filter((i) => i.tour).map((i) => [i.href, i.tour]))
    expect(por).toEqual({ '/admin/dashboard':'tour-admin-dashboard','/admin/alunos':'tour-admin-cadastro','/admin/torneios':'tour-admin-torneios','/admin/financeiro':'tour-admin-financeiro','/admin/configuracoes':'tour-admin-config' })
  })
  it('Financeiro carrega as 5 abas que já existem', () => {
    expect(FINANCEIRO_TABS.map((t) => t.href)).toEqual(['/admin/financeiro','/admin/financeiro/cobranca','/admin/financeiro/day-use','/admin/financeiro/planos','/admin/financeiro/integracoes'])
  })
  it('isNavActive respeita a fronteira de segmento (rota aninhada sim, prefixo parecido não)', () => {
    expect(isNavActive('/admin/alunos', '/admin/alunos/abc')).toBe(true)
    expect(isNavActive('/admin/liga', '/admin/liga2')).toBe(false)
    expect(isNavActive('/admin/integracoes', '/admin/financeiro/integracoes')).toBe(false)
  })
  it('isFinanceiroTabActive: a visão geral só casa na raiz; as outras casam por segmento', () => {
    expect(isFinanceiroTabActive('/admin/financeiro', '/admin/financeiro/cobranca')).toBe(false)
    expect(isFinanceiroTabActive('/admin/financeiro/cobranca', '/admin/financeiro/cobranca/x')).toBe(true)
  })
  it('activeBarHref: rota da barra devolve o item; rota fora da barra devolve null (o Mais assume)', () => {
    const { bar } = buildAdminNav({ isOwner: true, allowed: true })
    expect(activeBarHref(bar, '/admin/alunos/9')).toBe('/admin/alunos')
    expect(activeBarHref(bar, '/admin/torneios')).toBeNull()
  })
  ```

- [ ] **Step 3: Rodar e ver falhar.** `npx vitest run lib/nav/adminNav.test.ts` → FAIL (módulo inexistente).

- [ ] **Step 4: Implementar `lib/nav/adminNav.ts`.** Uma tabela `ITEMS` com os 14 itens (`area` como no `allNav` atual do layout: `grade` e `agenda` usam `'aulas'`; ícones: dashboard `home`, alunos `users`, grade `grid`, agenda `calendar`, financeiro `wallet`, relatorios `chart`, wellhub `heart`, torneios `trophy`, liga `medal`, retrospectiva `sparkles`, notificacoes `bell`, integracoes `plug`, configuracoes `settings`, equipe `shield`); `barLabel`: Início/Alunos/Grade/Quadras; `tour` nos 5 acima; `children: FINANCEIRO_TABS` no Financeiro. `buildAdminNav` agrupa na ordem de `GROUPS`, filtra por `canAccessArea` e descarta grupo vazio; `allowed: false` devolve `{ groups: [], bar: [] }`; `bar` é a lista dos itens com `barLabel` que passaram no filtro, na ordem da tabela. `isNavActive` = `pathname === href || pathname.startsWith(href + '/')`. `isFinanceiroTabActive` usa `===` para `/admin/financeiro` e `isNavActive` para as demais (comportamento atual do `FinanceiroSubnav`).

- [ ] **Step 5: Rodar e ver passar.** `npx vitest run lib/nav/adminNav.test.ts` → PASS.

- [ ] **Step 6: `FinanceiroSubnav` passa a ler o modelo** (uma fonte só para as abas): importar `FINANCEIRO_TABS` e `isFinanceiroTabActive`, apagar a lista e a lógica locais; o markup não muda. Rodar `npx tsc --noEmit` → sem erro.

- [ ] **Step 7: Commit.**
  ```bash
  git add lib/nav app/\(admin\)/admin/financeiro/FinanceiroSubnav.tsx
  git commit -m "Modelo único de navegação do admin (grupos, barra do celular, filtro por papel)"
  ```

---

### Task 2: `HelpButton` com rótulo

**Files:**
- Modify: `components/tour/HelpButton.tsx`
- Test: `components/tour/HelpButton.test.tsx`

**Interfaces:**
- Consumes: `buttonClasses` de `@/components/ui/Button`.
- Produces: `HelpButton` ganha `label?: string`. Com `label`: o gatilho é um botão largo (`buttonClasses({ variant: 'ghost', className: 'w-full gap-2' })`) com o ícone `HelpCircle` e o texto, o contêiner é `relative min-w-0 flex-1` e o menu abre **para cima, ancorado à esquerda** (`bottom-full mb-2 left-0`). Sem `label`: nada muda (círculo de 36px, `aria-label="Central de Ajuda"`, menu `top-full mt-2 right-0`).

- [ ] **Step 1: Testes que falham** em `components/tour/HelpButton.test.tsx` (mockar `./FaqModal` e `@/components/feedback/FeedbackModal` com componentes nulos):
  ```ts
  it('sem label: botão redondo com aria-label e menu para baixo, à direita', () => {
    render(<HelpButton variant="admin" inline />)
    fireEvent.click(screen.getByRole('button', { name: 'Central de Ajuda' }))
    const menu = screen.getByText('Perguntas frequentes').closest('div.absolute')!
    expect(menu.className).toContain('top-full'); expect(menu.className).toContain('right-0')
  })
  it('com label: mostra o texto e o menu abre para cima, à esquerda', () => {
    render(<HelpButton variant="admin" inline label="Ajuda" />)
    fireEvent.click(screen.getByRole('button', { name: 'Ajuda' }))
    const menu = screen.getByText('Perguntas frequentes').closest('div.absolute')!
    expect(menu.className).toContain('bottom-full'); expect(menu.className).toContain('left-0')
    expect(menu.className).not.toContain('right-0')
  })
  ```
- [ ] **Step 2:** `npx vitest run components/tour/HelpButton.test.tsx` → o segundo teste FALHA.
- [ ] **Step 3: Implementar** `label` em `components/tour/HelpButton.tsx` conforme o bloco "Produces" (ajustar `wrapperClass`, a classe do gatilho e `menuPosClass`/âncora; manter `data-tour="tour-help-button"`).
- [ ] **Step 4:** mesmo comando → PASS.
- [ ] **Step 5: Commit** (`components/tour/HelpButton.tsx components/tour/HelpButton.test.tsx`): "HelpButton aceita rótulo e abre o menu para cima".

---

### Task 3: Menu lateral do computador (`AdminSidebar`)

**Files:**
- Create: `components/nav/adminNavIcons.ts`, `components/nav/AdminSidebar.tsx`
- Test: `components/nav/AdminSidebar.test.tsx`

**Interfaces:**
- Consumes: `AdminNav`, `AdminNavIconName`, `isNavActive`, `isFinanceiroTabActive`, `buildAdminNav` (Task 1); `HelpButton label` (Task 2); `LogoutButton`, `Logo`, `PoweredBy`, `LegalFooterLinks`, `ToolsLink`.
- Produces:
  ```ts
  // components/nav/adminNavIcons.ts
  export const ADMIN_NAV_ICONS: Record<AdminNavIconName, LucideIcon>
  // home→House, users→Users, grid→LayoutGrid, calendar→CalendarDays, wallet→Wallet, chart→ChartColumn,
  // heart→HeartPulse, trophy→Trophy, medal→Medal, sparkles→Sparkles, bell→Bell, plug→Plug, settings→Settings, shield→ShieldCheck
  // components/nav/AdminSidebar.tsx  ('use client')
  export function AdminSidebar(props: { nav: AdminNav; orgName: string; orgSlug: string; logoUrl: string | null; personName: string | null; roleLabel: string }): JSX.Element
  ```

- [ ] **Step 1: Testes que falham** em `components/nav/AdminSidebar.test.tsx`. Mocks: `next/navigation` (`usePathname` lendo uma variável `vi.hoisted`), `@/components/ui/LogoutButton` (botão com `children`), `@/components/tour/HelpButton` (`({ label }) => <button>{label}</button>`), `@/features/ferramentas/ToolsLink`, `@/components/ui/Logo`, `@/components/ui/PoweredBy` (nulos). Casos:
  - `'dono: 4 títulos de grupo e 14 links de item'` (`getAllByRole('heading', { level: 3 })` ou o elemento escolhido para título; links dentro de `nav` = 14).
  - `'professor: nenhum link de Financeiro, Retrospectiva, Configurações ou Equipe'` (`queryByRole('link', { name })` nulo nos 4).
  - `'item da rota atual tem aria-current="page"'` com pathname `/admin/alunos/abc` (Alunos sim, Grade não).
  - `'Financeiro mostra as 5 abas só dentro de /admin/financeiro, com a aba da rota marcada'`: em `/admin/financeiro/cobranca`, link "Cobrança" com `aria-current="page"` e "Visão geral" sem; em `/admin/alunos`, nenhum link "Cobrança".
  - `'rodapé fixo: Sair e Ajuda ficam fora da região que rola'`: `nav.contains(Sair)` é `false`; `aside.className` contém `sticky`, `top-0`, `h-screen`, `w-64`; `nav.className` contém `overflow-y-auto`; o rodapé tem `shrink-0`.
  - `'academia bloqueada: nenhum link dentro do nav, e o Sair continua'` (nav de `buildAdminNav({ isOwner: true, allowed: false })`).
  - `'o link leva data-tour quando o modelo traz'` (Dashboard → `tour-admin-dashboard`).
  - `'o aside não usa glass'`: `aside.className` não contém `glass` (backdrop-filter prende os modais `fixed` do Ajuda).
  - `'o rodapé mostra o nome da pessoa e o papel'` (`personName: 'Ícaro Silva'`, `roleLabel: 'Dono'`; sem nome, mostra só o papel).
- [ ] **Step 2:** `npx vitest run components/nav/AdminSidebar.test.tsx` → FAIL.
- [ ] **Step 3: Implementar** `adminNavIcons.ts` (mapa acima) e `AdminSidebar.tsx`: `<aside aria-label="Menu do painel">` com `hidden md:flex w-64 shrink-0 self-start sticky top-0 z-30 h-screen flex-col border-r border-white/[0.07] bg-surface-card/70` (sem `glass`); **cabeçalho** (`shrink-0`, gradiente `from-brand-600 to-brand-800` como hoje: `Logo variant="icon" size="sm"` + nome da academia em `truncate` + "Painel Admin"); **`<nav class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2">`** com, por grupo, um título em `<h3>` (`text-[11px] uppercase tracking-wider text-slate-500`) e links `h-10` com ícone de 18px (`ADMIN_NAV_ICONS`), `aria-current="page"` e destaque `bg-brand-500/15 text-brand-400` quando `isNavActive`; o item com `children` ativo desenha as abas logo abaixo (recuadas, `isFinanceiroTabActive`); `data-tour={item.tour}`; **rodapé `shrink-0 border-t`**: linha com nome/papel (`min-w-0 truncate`) e `ToolsLink area="admin"`, linha com `HelpButton variant="admin" inline label="Ajuda" orgName orgSlug` e o `LogoutButton` (`buttonClasses({ variant: 'ghost', className: 'flex-1 text-red-300' })`, texto "Sair"), depois `PoweredBy` e `LegalFooterLinks`.
- [ ] **Step 4:** mesmo comando → PASS.
- [ ] **Step 5: Commit** (`components/nav`): "Menu lateral do admin: agrupado, com ícones, item ativo e rodapé fixo".

---

### Task 4: Barra de baixo e folha "Mais" (`AdminBottomNav`)

**Files:**
- Create: `components/nav/AdminBottomNav.tsx`
- Test: `components/nav/AdminBottomNav.test.tsx`
- Modify: `tailwind.config.ts`

**Interfaces:**
- Consumes: `AdminNav`, `isNavActive`, `activeBarHref`, `buildAdminNav` (Task 1); `ADMIN_NAV_ICONS` (Task 3); `HelpButton label` (Task 2); `LogoutButton`, `LegalFooterLinks`, `buttonClasses`, `toolsBase('admin')` de `@/features/ferramentas/tools`.
- Produces:
  ```ts
  // components/nav/AdminBottomNav.tsx  ('use client')
  export function AdminBottomNav(props: { nav: AdminNav; orgName: string; orgSlug: string; roleLabel: string; initialOpen?: boolean }): JSX.Element | null
  ```
  Eventos que ouve: `tour:admin-menu-open` / `tour:admin-menu-close` (mesmos nomes de hoje). Marcadores de DOM para teste e bancada: `[data-capsule]` (a pílula que desliza), `[data-scrim]`, `[role="dialog"]` (a folha) e `[data-sheet-scroll]` (a grade que rola).
- `tailwind.config.ts`: keyframe `sheet-up` (de `translateY(16px)` com opacidade 0 até `none`) e animação `sheet-up` de ~220ms; uso sempre com `motion-reduce:animate-none`. O quadro final é `transform: none`, então a folha **não fica com `transform`** depois de abrir.

- [ ] **Step 1: Testes que falham** em `components/nav/AdminBottomNav.test.tsx` (mesmos mocks da Task 3; `HelpButton` stub com o `label`). Casos:
  - `'a barra tem Início, Alunos, Grade, Quadras e Mais, nessa ordem'` (links com os `href` do modelo + botão "Mais" com `aria-expanded="false"` e `aria-controls`).
  - `'o item da rota atual fica data-active e o Mais assume rota fora da barra'`: `/admin/alunos/9` → Alunos `data-active="true"`; `/admin/torneios` → Mais `data-active="true"`.
  - `'a pílula acompanha o índice ativo'`: `[data-capsule]` com `style.transform === 'translateX(100%)'` em Alunos e `'translateX(400%)'` em `/admin/torneios`; a classe contém `motion-reduce:transition-none`.
  - `'a folha começa fechada; Mais a abre; o Sair está no cabeçalho, fora da grade que rola'`: `within(dialog).getByRole('button', { name: 'Sair' })`; `[data-sheet-scroll]` não o contém e tem `overflow-y-auto`.
  - `'a folha lista Negócio, Comunidade e Academia (Operação não: está na barra)'`.
  - `'dono vê Financeiro, Retrospectiva, Configurações e Equipe; professor não'` (dois `nav`).
  - `'Ajuda e Ferramentas são atalhos na folha'` (botão "Ajuda" do stub; link "Ferramentas" com `href="/admin/ferramentas"`) e `'os links legais estão na folha'`.
  - `'tocar num atalho fecha a folha'`, `'Esc fecha'`, `'clicar em [data-scrim] fecha'`.
  - `'os eventos do tour abrem e fecham, e abrir é síncrono'`: dentro de **um** `act(() => { window.dispatchEvent(new Event('tour:admin-menu-open')); expect(screen.queryByRole('dialog')).not.toBeNull() })` (prova o `flushSync`: o tour mede o alvo logo depois do `dispatchEvent`); depois `tour:admin-menu-close` fecha.
  - `'atalhos da folha levam data-tour'` (Torneios → `tour-admin-torneios`) e `'a barra leva data-tour'` (Início → `tour-admin-dashboard`, Alunos → `tour-admin-cadastro`).
  - `'academia bloqueada: sem barra e sem Mais, mas o Sair continua'` (nav de `allowed: false`: nenhum link `/admin/*`, botão "Sair" presente, wrapper `md:hidden`).
  - `'a folha não prende elementos fixos: sem glass, backdrop, transform nem filter nas classes dela e da barra'` (regex `/glass|backdrop|transform|translate|filter/` não casa com `dialog.className`; a animação `animate-sheet-up` é permitida).
  - `'geometria: barra e folha escondidas no desktop e acima da pílula'`: wrapper da barra com `md:hidden fixed inset-x-0 bottom-0 pb-safe`; `nav` com `grid-cols-5`; itens com `whitespace-nowrap` e `text-[11px]`; folha e scrim com `bottom-[calc(5.25rem+env(safe-area-inset-bottom))]` (scrim e folha **não cobrem a pílula**, que continua clicável); folha com `max-h-[calc(100dvh-9rem-env(safe-area-inset-bottom))]`; z-index `z-50` (barra), `z-[55]` (scrim), `z-[60]` (folha).
- [ ] **Step 2:** `npx vitest run components/nav/AdminBottomNav.test.tsx` → FAIL.
- [ ] **Step 3: Implementar** `AdminBottomNav` e a animação no Tailwind. Pontos que não são óbvios: com `nav.bar` vazio devolve só uma faixa `fixed inset-x-0 bottom-0 z-50 p-3 pb-safe md:hidden` com o `LogoutButton` (a barra some para academia bloqueada e o Sair não pode sumir junto); a pílula é `<nav aria-label="Menu do painel" class="glass relative mb-2 grid h-16 grid-cols-5 rounded-full ...">` (o `glass` é permitido aqui porque a **folha é irmã** da pílula, nunca filha dela) com a `[data-capsule]` absoluta, `w-1/5`, `transition-transform duration-300`; o índice ativo é o da barra, ou 4 (Mais) quando `activeBarHref` é `null` ou a folha está aberta; `useEffect` fecha a folha quando `usePathname()` muda; os listeners do tour usam `flushSync(() => setOpen(...))`; o cabeçalho da folha é `min-w-0 flex-1 truncate` (nome) + `shrink-0` (Sair), com a linha "Painel Admin · {roleLabel}"; a grade `grid-cols-3 gap-2` mostra **só itens fora da barra**, por grupo (título + atalhos), sem `break-words` nos rótulos (palavra comprida deve estourar e ser pega pela bancada, não quebrar no meio); os atalhos (Ferramentas como `Link` com `buttonClasses({ variant: 'ghost' })` e ícone `Wrench`; Ajuda como `HelpButton label="Ajuda"`) e os links legais ficam num rodapé **fora** de `[data-sheet-scroll]`.
- [ ] **Step 4:** mesmo comando → PASS. Rodar também `npx vitest run lib/utils/gridBaseColumns.test.ts` (o grid da folha é `grid-cols-3` sem prefixo responsivo, então deve seguir verde).
- [ ] **Step 5: Commit** (`components/nav/AdminBottomNav.tsx components/nav/AdminBottomNav.test.tsx tailwind.config.ts`): "Barra de baixo em pílula e folha Mais para o admin no celular".

---

### Task 5: Tour adaptado

**Files:**
- Modify: `lib/tour/steps.ts`, `lib/tour/steps.test.ts`, `components/tour/TourProvider.tsx`
- Test: `components/tour/TourProvider.test.tsx`

**Interfaces:**
- Consumes: eventos `tour:admin-menu-open` / `tour:admin-menu-close` (Task 4).
- Produces: `TourStep.menu?: 'mais'`, presente **só** nos passos de Torneios, Financeiro e Configurações. Textos novos: o passo do Dashboard diz "O Início (Dashboard) traz a visão geral dos números da sua academia."; o de cadastros diz "Em Alunos e Grade você cadastra novos alunos e monta as turmas."

- [ ] **Step 1: Testes que falham.**
  - Em `lib/tour/steps.test.ts`: `'admin: só os passos cujo alvo mora na folha do Mais pedem a folha'` → os seletores dos passos com `menu === 'mais'` são exatamente `tour-admin-torneios`, `tour-admin-financeiro` e `tour-admin-config`; `'aluno não usa menu'`.
  - `components/tour/TourProvider.test.tsx`: mockar `driver.js` (`driver: (cfg) => { captured = cfg; return { drive: vi.fn() } }`), `driver.js/dist/driver.css`, `next/navigation` (`usePathname`) e `@/lib/tour/actions`; `window.matchMedia` configurável; renderizar `<TourProvider variant="admin" seenAt="2026-01-01" />` e disparar `tour:replay` dentro de `act`. Ouvir os dois eventos de menu com `vi.fn`. Casos: `'celular: o passo da barra fecha a folha e o do Mais a abre antes de resolver o alvo'` (`captured.steps[0].element()` → um `tour:admin-menu-close`; `steps[2].element()` → um `tour:admin-menu-open`, e devolve o `<a data-tour="tour-admin-torneios">` posto no documento); `'computador: nenhum evento de menu'` (matchMedia falso); `'alvo ausente não quebra'` (sem o elemento no DOM, `steps[3].element()` não lança); `'ao encerrar no celular, fecha a folha'` (`captured.onDestroyed()` → `tour:admin-menu-close`).
- [ ] **Step 2:** `npx vitest run lib/tour components/tour/TourProvider.test.tsx` → FAIL.
- [ ] **Step 3: Implementar.** `steps.ts`: campo `menu` e os textos. `TourProvider.runTour`: remover o `open` inicial e o `setTimeout(start, 150)`; o `element` de cada passo vira `() => { if (needsMobileMenu) window.dispatchEvent(new Event(s.menu === 'mais' ? 'tour:admin-menu-open' : 'tour:admin-menu-close')); return resolveVisible(s.element!) }`; o `onDestroyed` continua fechando a folha. Atualizar o comentário de `resolveVisible` (agora o alvo duplicado é menu lateral × barra/folha).
- [ ] **Step 4:** mesmo comando → PASS.
- [ ] **Step 5: Commit** (`lib/tour components/tour`): "Tour do admin abre a folha Mais só nos passos que moram nela".

---

### Task 6: Ligar tudo no layout e remover o hambúrguer

**Files:**
- Modify: `app/(admin)/layout.tsx`
- Delete: `components/ui/AdminMobileNav.tsx`, `components/ui/AdminMobileNav.test.tsx`

**Interfaces:**
- Consumes: `buildAdminNav` (Task 1), `AdminSidebar` (Task 3), `AdminBottomNav` (Task 4).
- Produces: o layout deixa de montar lista de itens e de `tourTargets`; nada depende dele.

- [ ] **Step 1: Editar `app/(admin)/layout.tsx`:** (a) apagar `allNav`, `navLinks`, `tourTargets` e os imports que ficam órfãos (`AdminMobileNav`, `LogoutButton`, `ToolsLink`, `HelpButton`, `PoweredBy`, `LegalFooterLinks`, `canAccessArea`, `AdminArea`; manter `Logo`, `Link`, `Sparkles`, `Clock`); (b) a consulta de `profiles` passa a `.select('tour_admin_seen_at, full_name')`; (c) `const nav = buildAdminNav({ isOwner, allowed: access.allowed })` e `const roleLabel = isOwner ? 'Dono' : 'Professor'`; (d) montar `<AdminSidebar nav orgName={org?.name ?? 'Painel Admin'} orgSlug={org?.slug ?? ''} logoUrl={org?.logo_url ?? null} personName={tourProfile?.full_name ?? null} roleLabel />`; (e) topo do celular no próprio layout: `<header className="sticky top-0 z-30 flex h-12 items-center gap-2 border-b border-surface-border bg-surface-card px-4 md:hidden">` com `Logo variant="icon" size="sm"` e o nome da academia em `truncate`, **sem sino, sem Ajuda, sem Ferramentas**; (f) `<AdminBottomNav nav orgName orgSlug roleLabel />` depois do `main`; (g) `main` passa a `className="min-w-0 flex-1 p-4 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-6 md:pb-6"` (sem `mt-14 md:mt-0`) e o comentário do padding é mantido e estendido: o `sm:p-6` antigo zeraria o respiro da barra entre 640 e 767px, onde a barra ainda aparece, por isso `sm:px-6 sm:pt-6`.
- [ ] **Step 2: Remover** os dois arquivos do `AdminMobileNav` (`git rm`). Conferir que nada mais os importa: `grep -rn "AdminMobileNav" --include=*.ts --include=*.tsx .` não devolve nada fora de `docs/`.
- [ ] **Step 3: Verificar.** `npx tsc --noEmit` e `npm run lint` sem erro; `npm run test:run` verde (suíte inteira). Se houver `.env.local`, `npm run build` também.
- [ ] **Step 4: Commit** (`git add -A app components`): "Layout do admin usa o menu lateral novo e a barra de baixo; sai o hambúrguer".

---

### Task 7: Bancada, medição em 320/375/414px e documentação

**Files:**
- Modify: `app/dev/responsivo/page.tsx`, `tests/responsive.spec.ts`, `CLAUDE.md`, `docs/superpowers/specs/2026-12-15-menus-navegacao-design.md`

**Interfaces:**
- Consumes: `AdminBottomNav`, `AdminSidebar`, `buildAdminNav`.
- Produces: blocos `data-rig` `admin-barra`, `admin-mais`, `admin-menu-lateral` (este só em desktop).

- [ ] **Step 1: Blocos na bancada** (`app/dev/responsivo/page.tsx`), com `buildAdminNav({ isOwner: true, allowed: true })` (o Mais mais cheio: 10 atalhos) e nome de academia de 60 letras, o pior caso: `admin-barra` e `admin-mais` dentro de um quadro `relative overflow-hidden [transform:translateZ(0)]` (altura 260px e 568px; o `transform` faz do quadro o bloco de contenção dos `fixed`, que é o jeito de simular a tela do celular na bancada), o segundo com `initialOpen`; `admin-menu-lateral` num `hidden md:flex` com a barra lateral ao lado de um `div` de 2400px de altura (para o `sticky` ter o que rolar). Atualizar a fixture junto de qualquer mudança no componente (CLAUDE.md, "Responsividade").
- [ ] **Step 2: Testes de bancada que falham** em `tests/responsive.spec.ts`. Em `BLOCOS` entram `'admin-barra'` e `'admin-mais'`; no laço de larguras:
  - `'barra do admin: cinco alvos de pelo menos 44px e rótulo em uma linha'` (caixa de cada link/botão da pílula ≥ 44 de largura e de altura; `linhasDeTexto(page, '[data-rig="admin-barra"] nav span')` todos `1`; contar 5).
  - `'Mais do admin: rótulo de atalho nunca é cortado nem quebra a palavra'` (para cada `[data-sheet-scroll] a span`: `scrollWidth <= clientWidth` e `linhasDeTexto` ≤ 2; contar 10 atalhos, para o teste não passar sobre nada).
  - `'Mais do admin: Sair visível, folha acima da pílula e só a grade rola'` (caixa do Sair dentro de `[0, innerWidth]` e acima do pé do quadro; `bottom` da folha ≤ `top` da pílula; `[data-sheet-scroll]` com `scrollHeight > clientHeight`, enquanto o `[role="dialog"]` não rola: `scrollHeight <= clientHeight + 1`, isto é, o cabeçalho e o rodapé ficam parados).
  - `'Mais do admin: nenhum ancestral do Ajuda prende elementos fixos'` (esperar ~400ms da animação; do botão "Ajuda" subindo até o quadro, exclusive, `getComputedStyle` com `transform`, `filter` e `backdropFilter` iguais a `'none'` e `contain` sem `paint`/`layout`).
  - Fora do laço, `test.describe('admin no computador (1280x720)')`: `page.setViewportSize({ width: 1280, height: 720 })`; `'o menu lateral existe e o Sair aparece sem rolar a página'` (um `[data-rig="admin-menu-lateral"]`; caixa do botão "Sair" dentro de `[0, 720]`); `'depois de rolar a página até o fim o Sair continua à vista'` (`window.scrollTo(0, document.body.scrollHeight)`, mesma checagem: é a prova do `sticky top-0 h-screen`); `'a lista do meio rola quando não cabe'` (`nav` do menu com `scrollHeight > clientHeight` a 720px de altura).
- [ ] **Step 3:** `npm run test:responsive` → tudo verde nas três larguras e no desktop. Abrir `tests/.artifacts/bancada-320px.png` e conferir à vista a pílula e a folha; se um rótulo de atalho for cortado (ex.: "Configurações" a 320px), ajustar tipografia/padding em `AdminBottomNav` e rodar de novo. Para provar que a medição enxerga o defeito, reduzir o `px` do atalho para `px-0` e `text-[13px]` por um instante e ver o teste de rótulo FALHAR; desfazer.
- [ ] **Step 4: Documentação.** No `CLAUDE.md`, nova seção curta "Menus do painel admin" (depois de "Confirmação e botões"): o modelo único em `lib/nav/adminNav.ts` (item novo no menu entra **ali**, com `area` e, se é da barra, `barLabel`), o filtro por `canAccessArea`, a barra + folha `md:hidden`, a regra de que a folha não pode ter `glass`/`transform`/`filter` por causa dos modais do `HelpButton`, o flag `menu: 'mais'` do tour, e os blocos da bancada. No spec: trocar `Estado: **aguardando aprovação** (nada foi construído)` por `Estado: **aprovado em 2026-12-15**; Fase 1 no plano docs/superpowers/plans/2026-12-15-menus-fase1-admin.md`, e no bullet "PWA e `fixed`" acrescentar que o `PullToRefresh` só envolve o layout do aluno (o admin não precisa de portal).
- [ ] **Step 5: Verificação final.** `npx tsc --noEmit`; `npm run lint`; `npm run test:run`; `npm run test:responsive` — tudo verde. Sem `.env.local`, registrar no relato que o fluxo real (login, tour no celular, dono × professor) **não** foi exercitado e que a bancada cobre o layout; com `.env.local`, rodar `npm run dev` e percorrer a 375px como dono e como professor: abrir Mais, tocar num atalho, Sair, e o tour (Replay pelo Ajuda).
- [ ] **Step 6: Commit** (`app/dev tests CLAUDE.md docs`): "Bancada e testes de responsividade do menu do admin; documenta o modelo de navegação". Antes de qualquer push, repetir a checagem de PR mergeado (Global Constraints).
