# Menus e navegação: aluno e admin, app e computador

Data: 2026-12-15 · Estado: **aprovado em 2026-12-15**; Fase 1 e Fase 2 nos planos docs/superpowers/plans/2026-12-15-menus-fase1-admin.md e 2026-12-15-menus-fase2-aluno.md; Fase 3a (Configurações) em 2026-12-16-menus-fase3-configuracoes.md; Fase 3b (Perfil) em 2026-12-17-menus-fase3b-perfil.md

Desenhos das opções (tema do app, 5 pranchas): <https://claude.ai/artifact/Ckf9piM8VXYsTDvYF51qmu>.
Eles são referência de forma e de agrupamento, não de pixel: as cores saem da cor da academia
(`brand-*`), não do laranja usado no desenho.

## Intenção

Os menus ficaram pesados e desiguais. O admin no celular abre um hambúrguer de 14 itens em
lista e o Sair mora no fim; no computador são 14 links em texto puro, sem ícone nem grupo, e o
Sair fica no rodapé de uma coluna que cresce com a página (`aside` com `min-h-screen`, sem
`sticky`), então sair exige rolar a página inteira. Configurações empilha 11 blocos numa página
só; o Perfil do aluno, até 15 seções. A barra de cima do aluno junta Painel, Plataforma,
ferramentas, ajuda e sino; no print que originou este trabalho, de uma conta que também é da
plataforma, o sino nem aparece. O botão Home sobe da barra de baixo e fica desalinhado.

Objetivo: cada tela mostra pouco e mostra bem; o que é de uso eventual vai para um **Mais**; o
Sair e a ajuda ficam sempre à vista; Configurações e Perfil viram lista que abre uma tela por
assunto.

## Metas, não-metas e anti-metas

**Metas**
- Admin e aluno, celular e computador, com a mesma lógica de grupos nos dois tamanhos.
- Sair, Ajuda e o nome de quem está logado visíveis sem rolar.
- Configurações com 6 blocos em 3 áreas (hoje 11 numa página); Perfil em lista.
- Aba Agenda para o aluno; o resto da Home fica leve.
- Piso de 320px mantido (ver `CLAUDE.md`, "Responsividade").

**Não-metas**
- Painel da plataforma (`app/(super-admin)/`): já tem a própria navegação.
- Menu recolhível por grupo, busca de comandos, barra que encolhe ao rolar: ficam para depois.
- Mudar o conteúdo das telas (formulários, regras de negócio): só mudam de lugar.

**Anti-metas** (falha mesmo que "funcione")
- Qualquer configuração de dono aparecendo para professor ao mudar de casa.
- O tour guiado quebrar ou apontar para um botão escondido.
- Um item de menu sumir para quem tem acesso a ele (professor continua vendo só o que vê hoje).

## Abordagens consideradas e o que foi escolhido

| Área | Escolhida | Descartadas (por quê) |
|---|---|---|
| Barra do aluno | **A · pílula flutuante** (Home, Agenda, Arena, Liga, Mais) | B barra fina (não dá "vida"); C Home central menor (destaque de um item só) |
| Admin celular | **Barra de baixo + Mais** (Início, Alunos, Grade, Quadras, Mais) | Gaveta agrupada: tudo escondido e a dois toques, até o de uso diário |
| Admin computador | **Menu lateral agrupado**, com ícones e rodapé fixo | Trilho de ícones + painel: tudo vira dois cliques e o tour precisaria ser refeito |
| Configurações | **Sub-menu** no computador, **lista que abre tela** no celular | Manter página única com cartões recolhidos: continua pesada e longa |

O Explorar sai da barra do aluno e vai para o Mais. Ele estava na barra de propósito (descobrir
torneio em outra arena); a escolha de seguir a proposta aceita isso.

## Modelo compartilhado: uma lista, três consumidores

Hoje a lista de itens do admin está escrita no `app/(admin)/layout.tsx`. Passa a ser **um módulo
puro e testado**, `lib/nav/adminNav.ts`, lido pelo menu do computador, pela barra do celular e pelo
Mais:

- **Operação**: Dashboard, Alunos, Grade de aulas, Agenda de quadras
- **Negócio**: Financeiro, Relatórios, Controle Wellhub
- **Comunidade**: Torneios, Liga, Retrospectiva, Notificações
- **Academia**: Integrações, Configurações, Equipe

Cada item leva `href`, rótulo, `AdminArea`, ícone e, se vai para a barra do celular, `bar: true`
(Início, Alunos, Grade e Quadras). O filtro continua sendo `canAccessArea(area, isOwner)`:
grupo que fica sem item some. Os quatro da barra não são exclusivos do dono, então a barra é igual
para professor e dono; o Mais do professor só mostra o que ele já vê hoje. Academia bloqueada
(`!access.allowed`) continua sem menu nenhum.

O Mais do aluno é a mesma ideia em `lib/nav/studentNav.ts`: Perfil, Explorar, Financeiro,
Retrospectiva, Ferramentas, Ajuda, e, conforme o acesso, "Painel da academia" (`isStaff`) e
"Plataforma" (`isPlatformAdmin`).

## Admin no computador

- Coluna `sticky top-0 h-screen` com três partes: cabeçalho da academia, meio com `overflow-y-auto`
  e rodapé fixo (nome, **Ajuda**, **Sair**, links legais). O Sair deixa de depender da altura da
  página.
- Ícones, título de cada grupo, item ativo marcado (hoje nenhum item sabe que é o ativo).
- Financeiro abre e mostra as 5 abas que já existem (`FinanceiroSubnav`) quando a rota é
  `/admin/financeiro*`. As abas no topo da página continuam (no celular não há menu lateral).
- Largura `w-64` como hoje.

## Admin no celular

- Sai o `AdminMobileNav` (topbar com hambúrguer e lista). Entra: topo só com o nome da academia, e
  **barra de baixo em pílula** (a mesma do aluno) com Início, Alunos, Grade, Quadras e Mais.
- **Mais** é uma folha que sobe de baixo: cabeçalho fixo com nome da academia e **Sair**, e abaixo,
  em grade de 3 colunas, os grupos Negócio, Comunidade e Academia; Ajuda e Ferramentas como
  atalhos; links legais no fim. Só a grade rola; o cabeçalho não.
- O sino **não** existe no painel admin hoje ("Notificações" é a tela de enviar avisos), e o
  desenho o mostrou por engano no topo: o topo fica só com o nome da academia.
- `main` ganha respiro embaixo (`pb-24` + `pb-safe`) por causa da barra.
- **Tour guiado**: os eventos `tour:admin-menu-open` / `-close` passam a abrir e fechar o Mais. Os
  passos Dashboard e Alunos apontam para a barra; Torneios, Financeiro e Configurações, para os
  atalhos dentro do Mais. `data-tour` existe nos dois lugares e `resolveVisible` já escolhe o
  visível. `lib/tour/steps.test.ts` segue valendo.

## Aluno no app

- **Barra** (`BottomNav`): pílula flutuante com Home, Agenda, Arena, Liga e Mais; a pílula do item
  ativo desliza de um botão para o outro (CSS, `transform`; respeita `prefers-reduced-motion`).
  "Arena" continua apontando para `/torneios`. **Mais** fica ativo em `/perfil`, `/explorar`,
  `/financeiro`, `/retrospectiva` e `/ferramentas`.
- **Quem não é aluno** (conta livre ou só atleta) continua com 3 itens, Explorar, Arena e Perfil,
  no mesmo visual, porque Home, Agenda e Liga seriam telas vazias para ele.
- **Topo**: academia (ou `OrgSwitcher` com 2+ vínculos) e sino. Painel, Plataforma, ferramentas e
  ajuda saem do topo e vão para o Mais.
- **Mais**: folha com cabeçalho (nome, "Ver meu perfil" e **Sair**) e atalhos em grade.
- **Agenda** em rota **nova, `/agenda`**. Não dá para reaproveitar `/aulas` e `/agendar`: ambas são
  redirecionamentos de propósito para `/home` (links antigos, PWA com URL salva e
  `revalidatePath('/agendar')` espalhado pelas actions). A página recebe os dois blocos que hoje
  moram na Home, "Agenda da academia" (`ArenaWeek`) e "Calendário da arena" (`ArenaCalendar`),
  com um seletor **Semana | Mês** por cima dos dois componentes existentes. A Home mantém saudação,
  próxima aula, check-ins, regras, frequência, retrospectiva e o cartão de financeiro, e a
  próxima aula ganha "Ver agenda". Isso desfaz em parte o que os comentários de `aulas/page.tsx`
  e `agendar/page.tsx` registram ("a agenda vive na Home"); o motivo daquela mudança, uma segunda
  porta com menos informação, não volta, porque a Agenda continua sendo uma só.
- **Perfil em lista** (`/perfil`): cabeçalho com nome e plano, linhas agrupadas (Minha conta,
  Treino e plano) com valor à direita onde ajuda ("2 este mês"), e **Sair** visível. Cada linha abre
  `/perfil/[secao]` com o formulário que existe hoje. As seções condicionais de hoje (acesso por
  parceiro, dependentes, créditos) continuam condicionais: a linha só existe se a seção existe.

## Configurações do admin

Áreas e blocos que **ficam** (6): **Academia** (Personalização, Vitrine pública), **Aulas e
presença** (Créditos e cancelamento, Grade automática, Presença pelo aluno), **Conta** (Zona de
risco, separada e no fim).

Blocos que **mudam de casa** (5), cada um para uma tela que já existe no menu:

| Bloco | Destino |
|---|---|
| Cobrança de aulas avulsas | Financeiro › Cobrança |
| Check-in Wellhub pelo app | Controle Wellhub |
| Vídeo das quadras | Integrações |
| Pesos e cortes da Liga | Liga |
| Desconto progressivo de torneios | Torneios |

- Rotas: `/admin/configuracoes` (lista) e `/admin/configuracoes/[secao]`. No computador, um
  `layout.tsx` mostra o sub-menu à esquerda e o bloco à direita (o índice abre o primeiro bloco);
  no celular, o índice é a lista e cada bloco abre em tela com "voltar".
- **Ponto de segurança**: Liga, Torneios, Integrações e Controle Wellhub **não são exclusivas do
  dono** (`OWNER_ONLY` em `lib/org/permissions.ts` só tem financeiro, configurações, equipe e
  retrospectiva); hoje o bloco só chega ao professor se ele conseguir abrir Configurações, que é
  barrado por `requireOwner()`. Ao mudar de casa, cada página destino só renderiza o cartão para o
  dono (`isOwner`), como a página do Wellhub já faz com `WellhubSettingsCard`. Os guards das actions não mudam, mas o plano
  deve conferir cada uma (`setAppCheckinEnabled` usa `requireAdmin`, não dono).
- Aviso de mudança: um bloco no fim da lista, "Mudou de lugar", com os 5 links, por algumas
  semanas, em vez de deixar quem sabia o caminho antigo procurando.

## Ordem de entrega

Três fases, cada uma entregável sozinha:

1. **Admin**: modelo compartilhado (`lib/nav/adminNav.ts`), menu do computador, barra + Mais no
   celular, tour adaptado.
2. **Aluno**: barra em pílula, topo enxuto, Mais, aba Agenda.
3. **Configurações em hub** (com as mudanças de casa) e **Perfil em lista**; as duas podem ser
   entregues separadas.

## Riscos e o que quem constrói precisa respeitar

- **320px**: o piso do app. A barra tem 5 alvos de ~56px dentro de 296px úteis; rótulo em
  `whitespace-nowrap` e 11px. A bancada (`app/dev/responsivo`) e `npm run test:responsive` precisam
  ganhar a barra, o Mais e as telas de lista; a fixture tem de replicar o layout real.
- **Cores**: `brand-*` e as variáveis da academia, nunca hexadecimal fixo do desenho. Texto sobre
  o laranja da academia usa o par de contraste já validado nos botões do app.
- **Primitivos**: botões pelo `Button`, confirmações por `useConfirm` (nada de `window.confirm`).
- **Navegação**: toda página nova nasce com `loading.tsx` (`PageLoading`); a troca de seção dentro
  de Configurações e Perfil passa pelo `NavigationProgress` como qualquer link.
- **PWA e `fixed`**: `PullToRefresh` embrulha a página num `div` com `transform`, que vira o bloco
  de contenção do `position: fixed`. A barra e o Mais precisam montar fora desse `div` (mesmo
  cuidado do `RetroStage`, que sobe por portal para o `<body>`). **Só o layout do aluno** tem o
  `PullToRefresh`: o admin não tem esse `div`, então a barra e a folha do admin dispensam portal
  (Fase 1). O cuidado que sobra no admin é outro: a folha não pode ter `glass`, `transform`,
  `filter` nem `contain`, porque o `HelpButton` abre modais `fixed` lá dentro.
- **Testes que mudam**: `AdminMobileNav.test.tsx` (o componente sai), `lib/tour/steps.test.ts` e o
  texto dos passos do tour do aluno (o passo do "botão laranja +" já está desatualizado e o do
  Perfil aponta para um botão que sai da barra), `lib/utils/gridBaseColumns.test.ts` para as
  telas novas. Novos: o modelo de navegação por papel, o item ativo da barra, o Mais abrir/fechar
  com o Sair sempre visível.
- **Verificação**: depois de implementar, rodar o fluxo no navegador (Playwright) em 320, 375 e
  414px, como dono e como professor.

## Chamadas minhas (para você conferir)

1. Os quatro itens da barra do admin (Início, Alunos, Grade, Quadras) e o nome "Negócio" para
   Financeiro, Relatórios e Wellhub.
2. Sem sino no topo do admin; o desenho o mostrou por engano.
3. Seletor Semana | Mês sobre os dois componentes que já existem, sem refazê-los.
4. Rota nova `/agenda` (e não `/aulas`).
5. Financeiro no menu lateral só abre as abas, sem grupos recolhíveis.
6. Quem não é aluno continua com 3 itens no visual novo.
7. Aviso "Mudou de lugar" temporário na lista de Configurações.
