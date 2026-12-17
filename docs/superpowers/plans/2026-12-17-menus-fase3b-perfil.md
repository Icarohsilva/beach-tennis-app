# Menus Fase 3b: Perfil em lista — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar a página `/perfil` (até 15 seções empilhadas) por uma lista agrupada que abre uma tela por seção, com o **Sair** sempre à vista.

**Architecture:** Modelo puro `lib/perfil/profileNav.ts` decide quais seções existem para aquele aluno (dependente, parceiro). `/perfil` vira cabeçalho + cartão do bônus da Liga + lista; `/perfil/[secao]` renderiza UMA seção, lendo só os dados dela (hoje a página lê tudo para todos). Mesmo desenho das Configurações (Fase 3a): `sections.tsx` + `renderSection`.

**Tech Stack:** Next.js 14 App Router, Tailwind, Vitest, Playwright (bancada).

**Spec:** `docs/superpowers/specs/2026-12-15-menus-navegacao-design.md` (seção "Perfil em lista"). Padrão de referência: `app/(admin)/admin/configuracoes/` (SettingsNavList, sections.tsx, [secao]).

## Global Constraints

- Piso 320px; botões por `Button`/`buttonClasses`; tokens `brand-*`/`surface-*`, sem hex; todo `page.tsx` novo com `loading.tsx` (`PageLoading`, variante `dashboard`); comentários em PT-BR explicando o porquê.
- Grupos e seções (a linha só existe se a seção se aplica):
  - **Minha conta**: Dados pessoais (`dados`), Conta e segurança (`seguranca`), Notificações (`notificacoes`), Gênero (`genero`), Ficha médica (`saude`).
  - **Treino e plano**: Plano e créditos (`plano`), Pagamentos (`pagamentos`, não para parceiro), Minha frequência (`frequencia`), Meus esportes (`esportes`), Liga (`liga`), Férias (`ferias`), Acesso por parceiro (`parceiro`, não para dependente), Dependentes (`dependentes`, não para dependente).
  - **Mais**: Agenda externa (`agenda`), e o link para `/ferramentas` (sai como linha-link, não seção).
  - Zona de risco (excluir conta) e **Sair** ficam na própria lista, no fim, nunca dentro de uma seção.
- Seções condicionais de hoje seguem condicionais: parceiro (`membership.partner`) esconde Créditos/Pagamentos; dependente (`is_dependent`) esconde Acesso por parceiro e Dependentes.
- Valor à direita da linha onde ajuda: Plano e créditos ("12 créditos" ou o parceiro), Minha frequência ("N este mês" quando já lido), sem leitura extra cara no índice.
- Commits com os trailers `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` e `Claude-Session: https://claude.ai/code/session_01YK5ZWJYJisZjeertvER7ny`. Sem PR/merge sem o usuário pedir.

## Review Focus

- Dependente e parceiro abrindo por URL uma seção que não se aplica a eles (`/perfil/dependentes`, `/perfil/pagamentos`) recebem 404, não a tela vazia.
- `revalidatePath('/perfil')` espalhado pelas actions (13 pontos) não invalida as rotas filhas: salvar um formulário numa seção não pode mostrar o valor velho ao voltar (Task 3).
- Aluno só com `/perfil` salvo (PWA) continua funcionando; o convite "completar cadastro" da Liga (`ctaHref="/perfil"`) segue levando a um lugar útil.
- 320px: linha com rótulo + valor à direita + chevron não estoura nem empilha uma palavra por linha.
- Aluno sem vínculo (visitante) abrindo `/perfil` (a barra dele tem o item Perfil): lista sem as seções que dependem de membership.

---

### Task 1: Modelo das seções do Perfil

**Files:**
- Create: `lib/perfil/profileNav.ts`, `lib/perfil/profileNav.test.ts`

**Interfaces:**
- Produces: `ProfileSlug` (união dos 13 slugs acima); `ProfileFlags = { hasMembership: boolean; isDependent: boolean; hasPartner: boolean }`; `buildProfileGroups(flags): { title: string; items: { slug: ProfileSlug; label: string; hint: string }[] }[]`; `isProfileSlugAvailable(slug: string, flags): slug is ProfileSlug`.

- [ ] **Step 1: Testes (vermelhos):** com aluno comum, 3 grupos e as 13 seções na ordem acima; `hasPartner` remove `plano`→mantém (mostra o parceiro) mas remove `pagamentos`; `isDependent` remove `parceiro` e `dependentes`; sem `hasMembership` ficam só `dados`, `seguranca`, `notificacoes`, `genero`, `saude` (o que não depende de academia); `isProfileSlugAvailable('dependentes', {isDependent:true,…})` é falso e `'xyz'` é falso; slugs únicos.
- [ ] **Step 2:** `npm run test:run -- lib/perfil/profileNav.test.ts` → FAIL. **Step 3:** implementar. **Step 4:** PASS. **Step 5: Commit** "Modelo das seções do Perfil por tipo de aluno".

### Task 2: Lista e uma rota por seção

**Files:**
- Create: `app/(dashboard)/perfil/ProfileList.tsx` (+`.test.tsx`), `app/(dashboard)/perfil/sections.tsx`, `app/(dashboard)/perfil/[secao]/page.tsx`, `app/(dashboard)/perfil/[secao]/loading.tsx`
- Modify: `app/(dashboard)/perfil/page.tsx`

**Interfaces:**
- Consumes: `buildProfileGroups`, `isProfileSlugAvailable`, `ProfileFlags` (Task 1).
- Produces: `ProfileList({ groups, values? })` (server-safe, só `<Link>`s `/perfil/<slug>` com `min-h-[56px]`, `min-w-0` no texto, chevron `shrink-0`, valor à direita opcional); `renderProfileSection(slug, ctx)` em `sections.tsx`, onde cada `case` carrega SÓ os dados dele a partir do bloco correspondente do `page.tsx` atual (mover, não reescrever formulários).

- [ ] **Step 1: Teste de `ProfileList`:** renderiza os links `/perfil/<slug>` sob os títulos dos grupos; `values` aparece à direita da linha certa; nenhum link fora dos dados.
- [ ] **Step 2:** FAIL → implementar → PASS.
- [ ] **Step 3: `sections.tsx`:** um `case` por slug movendo o bloco e a leitura de hoje: `dados`/`genero` (profiles), `seguranca` (e-mail do auth), `notificacoes`, `saude` (medical_profiles), `plano` (assinatura + plano + créditos extras de `credit_transactions`), `pagamentos` (`payments`), `frequencia` (`getStudentFrequency` mês e ano), `esportes` (`getOrgSports`), `liga` (`LigaOptOutForm`), `ferias` (`listStudentVacations`), `parceiro` (`SelfPartnerForm`, com `isActiveSubscriber`), `dependentes` (consultas de dependentes), `agenda` (`CalendarSyncForm`).
- [ ] **Step 4: `[secao]/page.tsx`:** `getAuthUser` → `/login`; flags da membership ativa; `!isProfileSlugAvailable` → `notFound()`; cabeçalho "← Perfil" + `renderProfileSection`.
- [ ] **Step 5: `page.tsx` do índice:** cabeçalho com nome; `ProfileBonusCard`; `ProfileList`; linha-link "Ferramentas" → `/ferramentas`; zona de risco (`RequestDeletionButton`) e **Sair** (`LogoutButton`) no fim, visíveis sem abrir seção. Só lê identidade, membership e o bônus.
- [ ] **Step 6:** `npx tsc --noEmit` (só os 3 erros antigos), `npm run lint`, `npm run test:run -- "app/(dashboard)"`. **Step 7: Commit**.

### Task 3: Revalidação e referências

**Files:**
- Modify: `features/checkin/actions.ts`, `features/perfil/calendarSyncActions.ts`, `features/perfil/profile-actions.ts`, `features/organizations/actions.ts`, `features/aulas/vacationActions.ts`, `features/aulas/adminActions.ts`, `features/aulas/archiveStudent.ts` (todos os `revalidatePath('/perfil')`), `lib/tour/steps.ts`/`faqs.ts`/`docs/faq/aluno.md` só se citarem o desenho antigo.

- [ ] **Step 1:** trocar cada `revalidatePath('/perfil')` por `revalidatePath('/perfil', 'layout')` (invalida a lista e todas as seções); conferir por `grep -rn "revalidatePath('/perfil'" features` que não sobrou chamada sem o `'layout'`. Verificação por contagem (as actions não têm teste de revalidação); adicionar a asserção `revalidatePath` com `'layout'` em um teste existente de action de perfil se houver mock de `next/cache`.
- [ ] **Step 2:** conferir os textos do tour/FAQ que descrevem o Perfil ("role até...") e ajustar; `ctaHref="/perfil"` da Liga fica (a lista mostra o bônus no topo).
- [ ] **Step 3:** tsc/lint/testes de `lib/tour` e `features`. **Step 4: Commit**.

### Task 4: Bancada e documentação

**Files:**
- Modify: `app/dev/responsivo/page.tsx`, `tests/responsive.spec.ts`, `CLAUDE.md`, spec (linha de estado)

- [ ] **Step 1: Bancada `perfil-lista`** com `ProfileList` no pior caso (todas as seções, `values` longos, rótulo de 40 letras) e testes Playwright **antes**: nada estoura, linhas ≥44px, texto em até 2 linhas, valor à direita não corta nem empilha, nos 3 larguras. Vermelho → bloco → verde. Mutação de controle: tirar `min-w-0` do texto da linha e/ou aumentar a fonte; o teste tem de cair; reverter.
- [ ] **Step 2:** CLAUDE.md: seção "Perfil do aluno em lista" (modelo, rotas, 404 para seção que não se aplica, `revalidatePath('/perfil','layout')`); spec com "Fase 3b no plano ...".
- [ ] **Step 3:** verificação final: `npx tsc --noEmit`, `npm run lint`, `npm run test:run` (segundo plano), `npm run test:responsive`. **Step 4: Commit**.
