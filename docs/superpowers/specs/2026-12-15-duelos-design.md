# Duelos — Design

Data: 2026-12-15
Status: decisões fechadas em conversa com o dono. Resta a **revisão jurídica** antes de lançar
(Termos, Política e tratamento de menores; §9 e §11).
Telas de referência: [2026-12-15-duelos-mockups.html](2026-12-15-duelos-mockups.html) (wireframes, dados de exemplo).

## 1. Intenção

Um jogador desafia outro para uma partida **valendo ranking**, em simples, dupla ou mista.
O adversário é achado numa busca na base inteira (de qualquer arena ou sem arena) ou
convidado por um **link de WhatsApp**, e quem não tem conta se cadastra e aceita pelo
próprio link. Os resultados alimentam um **ranking global de duelos**, por pontos, com
temporada que zera.

Por quê (leitura do dono, a confirmar): dar ao jogador um motivo para abrir o app fora da
aula e do torneio, e trazer gente nova para a plataforma pelo convite. O convite por link é
também um funil de aquisição: a pessoa chega sem arena e vê o Explorar.

## 2. Objetivos, não-objetivos e anti-objetivos

**Objetivos**
- Desafiar por busca ou por link, em simples, dupla e mista, com confirmação do placar pelo adversário.
- Ranking por esporte e formato, global, com recortes por Brasil, cidade e arena.
- Funcionar para quem **não tem arena** (conta livre) e para quem tem.
- Temporada trimestral com campeão e histórico, e retrospecto de sempre no perfil.

**Não-objetivos (v1)**
- A arena **não** administra, aprova nem recebe nada do duelo. Não há painel de arena para duelos.
- Sem integração com a agenda de quadras, day use ou aluguel. "Quando e onde" é texto livre.
- Sem pontos na Liga da arena. Sem nível/rating tipo Elo.
- Sem chat, sem revanche com um toque, sem prêmios e sem cartão de compartilhar o ranking (candidatos a depois).

**Anti-objetivos (seria falha mesmo funcionando)**
- Expor dados de quem não consentiu: ninguém é achado sem ter entrado nos Duelos.
- Ranking inflado por amigos combinando placar.
- Fazer a conta sem arena parecer um app quebrado (telas vazias).
- Qualquer vazamento entre arenas: o módulo é global, mas **nenhuma** leitura existente passa a cruzar arenas.

## 3. Decisões do dono (conversa de 2026-12-15)

| Tema | Decisão |
|---|---|
| Formatos | Simples, dupla e mista |
| Achar o adversário | Busca na base inteira **ou** link de WhatsApp (quem não tem conta se cadastra e aceita) |
| O que o duelo gera | Ranking próprio |
| Como mede | **Pontos acumulados** (não nível/Elo) |
| Período | **Temporada que zera** |
| Quem aparece na busca | **Só quem entrou nos Duelos** (consentimento) |
| Dupla | **O adversário traz o próprio parceiro** |
| Menu | Seletor **Liga \| Duelos** dentro da aba Liga (opção A) |
| Construção | **Módulo global novo** |
| Idade | **Qualquer idade**, sem corte mínimo (o tratamento de menores é revisão jurídica, §9) |

## 4. Abordagens consideradas

1. **Módulo global novo — escolhida.** Tabelas próprias, sem `organization_id`, com a mecânica da
   Liga (extrato é a verdade, classificação é cache, escrita só por função atômica) e temporada
   global. Reaproveita regras puras existentes. Custo: reescrever a parte de temporada, que na
   Liga é mensal e presa a uma arena.
2. **Pendurar nas estruturas existentes** (duelo como "torneio de uma partida" numa arena interna,
   pontos na Liga dela). Mais rápido, mas o app inteiro assume dado-pertence-a-uma-arena; a arena
   interna entraria nas contas do painel da plataforma e pediria exceção em várias regras. Descartada.

## 5. Restrições do código (o que o construtor precisa saber)

- **Isolamento por arena é a invariante central.** Hoje nenhuma leitura cruza arenas, exceto o
  Explorar (que depende do consentimento da arena, `organizations.is_listed`). Os duelos são a
  segunda exceção e dependem do consentimento da **pessoa**. Os nomes de outros jogadores só saem
  por service role (a RLS de `profiles` impede o aluno de lê-los; mesmo motivo de
  `features/torneios/playerStatsQueries.ts`), e só para quem tem perfil de duelo ativo.
- **Escrita de pontos só por RPC `security definer`**, com `EXECUTE` revogado de public/anon/authenticated
  (molde de `put_occupancy` e de `liga_award_points`), chamada por server action via service role.
- **RLS:** tabelas novas com RLS ligada e **sem policy pública**; quando houver policy, `(select auth.uid())`
  e `organization_id in (select auth_admin_org_ids())` nunca cru. (Aqui não há `organization_id`.)
- **Esporte da pessoa vive em `memberships.sports`**, por arena. Quem não tem arena não tem esporte
  declarado, então os esportes de duelo ficam no **perfil de duelo**. A lista vem de `lib/arenas/sports.ts`.
- **Gênero:** `profiles.gender` é `'M' | 'F' | null`. Mista exige os quatro com valor.
- **Conta sem arena** (zero memberships) já usa o menu `VISITOR_NAV` (Explorar, Arena, Perfil) em
  `components/ui/BottomNav.tsx`, e `/home` a manda para `/explorar`. A barra do aluno usa 5 itens em
  ~298 dos 320 px: **não cabe um sexto item**.
- **Sem login não aceita nem confirma:** dependentes (`is_dependent`) e cadastros gerenciados sem
  e-mail ficam fora de busca, convite e ranking.
- **Cadastro por link:** WhatsApp é obrigatório nos cadastros feitos pela própria pessoa
  (`parseWhatsApp`, `lib/utils/phone.ts`); o link do convite cria conta pelo mesmo caminho de
  `/d/[id]/cadastrar` (conta só do aplicativo, **sem** vínculo com arena).
- **Leitura de lista que cresce** passa por `fetchAllPages`; contar com `{ count: 'exact', head: true }`.
- **Migrações** em `supabase/migrations/`, aplicadas **antes** do deploy do código que lê as tabelas novas.
- **Documentos legais têm aceite versionado** (`docs/legal/`): termos e política precisam de versão nova.
- **Responsivo:** piso 320 px, `grid-cols-1` base em todo grid com breakpoint, `loading.tsx` em toda
  pasta com `page.tsx`, confirmação por `useConfirm` (nunca `window.confirm`), botões com superfície.
- **Cron:** o padrão é uma rota em `app/api/cron/` declarada em `vercel.json`, idempotente, com
  orçamento de tempo e `truncated: true` se não terminar.

## 6. Modelo conceitual

Nomes e colunas finais ficam para o plano; o que importa é a forma.

- **`duel_profiles`** — um por pessoa que entrou: `profile_id`, `sports[]` (esportes em que aceita
  duelo), `birth_date` (obrigatória no aceite, **nunca exibida**), `consented_at`, `terms_version`,
  `left_at`. Só linha ativa (`left_at is null`) é achável.
- **`duel_seasons`** — global: `starts_on`, `ends_on`, `status`. Trimestre civil (jan–mar, abr–jun,
  jul–set, out–dez), em horário de Brasília, criada sob demanda e fechada por cron
  (`unique (starts_on)` segura a corrida). Molde: `features/liga/season.ts`, mas trimestral e sem org.
- **`duels`** — `id`, `sport`, `format` (`singles | doubles | mixed`), `ranked` (valendo ou amistoso),
  `scoring_mode` + alvo (mesmos modos de `tournaments.scoring_mode`), `when_where` (texto livre,
  opcional), `created_by`, `status`, `created_at`, `expires_at`. **Sem `season_id`:** a temporada é a
  da **confirmação** do placar (dia em BRT), gravada em `duel_points`, para um duelo criado no fim
  de um trimestre e confirmado no seguinte não ficar ambíguo.
- **`duel_seats`** — as **vagas**: `duel_id`, `side` (A/B), `seat` (1/2), `role` (capitão/parceiro),
  `profile_id` (nulo enquanto aberta), `invite_token` (32 bytes hex, único), `status`
  (`open | invited | accepted | declined | expired`). Simples tem 2 vagas, dupla e mista têm 4.
- **`duel_results`** — `duel_id`, `submitted_by`, placar de cada lado, `status`
  (`pending | confirmed | contested | expired`), `confirm_by` (72h), `confirmed_by`.
- **`duel_points`** — **extrato**, a verdade: `season_id`, `profile_id`, `sport`, `format`, `duel_id`,
  `points`, `reason`. Único por `(duel_id, profile_id)` para a concessão ser idempotente.
- **`duel_standings`** — **cache**: `(season_id, profile_id, sport, format)` → pontos, vitórias, derrotas.
  Escrito só pela RPC de concessão, no mesmo statement do extrato. O fechamento da temporada não
  apaga as linhas (o histórico é lido delas, sem tabela de histórico, como na Liga).
- **`duel_blocks`** — `(blocker_id, blocked_id)`.

**Estados do duelo:** `pending_seats` (vagas abertas ou convidadas) → `scheduled` (todas aceitas) →
`awaiting_confirmation` (placar lançado) → `finished` | `contested` | `expired`; também `cancelled`.
Só `finished` e `ranked` pontua.

## 7. Regras

**Elegibilidade.** Esportes com duelo: beach tennis, padel, tênis, futevôlei e vôlei de praia.
Dupla/mista exigem 4 vagas aceitas. **Mista:** cada lado com um homem e uma mulher (mesma ideia de
`canPairUp` em `lib/torneios/pairRules.ts`), logo os quatro precisam de gênero preenchido; a busca
da vaga de mista só mostra o gênero que falta e quem não tem gênero é convidado a preencher.

**Busca.** Mínimo de 3 caracteres, no máximo 20 resultados, só perfil de duelo ativo, filtra pelo
esporte do duelo e **exclui bloqueados em qualquer direção** e a própria pessoa. Nunca devolve
telefone nem e-mail. Mostra: nome, foto, cidade, esportes, arenas em que treina (só as ativas e
`is_listed`) e posição/pontos no ranking do esporte e formato do duelo. Sem navegar a lista inteira
(anti-raspagem).

**Convite por link.** Cada vaga a convidar tem token próprio. O link vale para **quem abrir
primeiro** e aceitar: a posse da vaga é um `update ... where profile_id is null` atômico. Expira em
72h; o criador pode reenviar (token novo). Quem abre vê a página pública `/duelo/[token]`; sem
conta, cria uma (nome, WhatsApp, sexo, senha) **e** consente em aparecer nos Duelos no mesmo
passo; com conta, entra e aceita. Ninguém ocupa duas vagas do mesmo duelo nem aceita o próprio
desafio. Quem recebe por **busca** é avisado por notificação no app e push.

**Dupla e mista.** O desafiador escolhe o próprio parceiro (busca ou link) e desafia **uma
pessoa**, que é o capitão adversário; ela traz o parceiro dela pelo mesmo mecanismo. O duelo só
passa a `scheduled` com as 4 vagas aceitas. Um parceiro pode recusar: a vaga reabre. Todos os
quatro precisam estar nos Duelos (o ranking é individual).

**Cancelar.** O criador cancela até o placar ser lançado; depois que todos aceitaram, qualquer
jogador pode cancelar até o lançamento, e o cancelamento avisa os demais. Cancelado não pontua.

**Placar.** Qualquer jogador lança o resultado, validado pelas regras de `lib/torneios/matchScore.ts`
(sets, games fixos, super tie-break) no modo que o duelo definiu. **Um jogador do outro lado**
confirma ou contesta. Sem resposta em 72h o duelo expira e **não pontua**. Contestar anula, sem
pontos para ninguém: não existe árbitro, porque a pessoa pode nem ter arena.

**Pontos** (valores iniciais, num único módulo puro com testes; calibrar depois):
- Vitória **12**, derrota **3**, para cada jogador do lado. Dupla não divide.
- **Bônus +4** na vitória sobre lado cuja média de pontos na temporada (naquele esporte e formato)
  é maior que a do vencedor. Quem ainda não tem linha conta 0.
- **Amistoso não pontua**, mas entra no retrospecto.
- **Teto por par:** o jogador P **não pontua** num duelo se algum adversário daquele duelo já
  tiver 3 duelos valendo confirmados contra P no mês corrente (BRT). O duelo continua válido e
  aparece no retrospecto; só o ponto é zerado. Calculado **dentro** da RPC, para ser atômico.
- A concessão é idempotente (`unique (duel_id, profile_id)`): confirmar duas vezes não paga duas.

**Ranking.** Um por esporte × formato. Aparece quem tem ao menos 1 duelo valendo confirmado na
temporada. Recortes: Brasil, cidade (`profiles.city`) e arena (vínculo ativo, não arquivado, arena
`is_listed`). Quem treina em duas arenas aparece nas duas. **Campeão** da temporada exige 5 duelos
valendo confirmados (para ninguém ganhar com um duelo só).

**Temporada.** Trimestre civil. Um cron **diário**, `duelos-manutencao` (mesmo ritmo de `liga-streak`),
faz três coisas idempotentes: marca como expirados os convites e placares vencidos (a expiração
também é avaliada na leitura, então a tela nunca mostra vaga vencida como aberta), avisa 24h antes
de vencer e, no primeiro dia de um trimestre, fecha a temporada anterior, cria a nova e avisa. O perfil guarda o **retrospecto de sempre** (vitórias, derrotas e confronto
direto por adversário, valendo e amistoso separados), então zerar a temporada não apaga histórico.

**Moderação e abuso.**
- **Recusar** e **bloquear**: bloqueado some da busca nos dois sentidos e não consegue desafiar.
- **Denunciar** um jogador ou duelo: entra na fila de feedback do painel da plataforma (categoria
  nova; confirmar o desenho em `features/feedback/actions.ts`). A plataforma pode tirar um jogador
  dos Duelos.
- Limites: no máximo **5 duelos pendentes** por criador e **20 convites por dia**.
- **Limite conhecido:** o teto por par não impede uma pessoa de criar **contas múltiplas** para
  pontuar contra si mesma. Aceito na v1; a defesa é a denúncia e a remoção pela plataforma. Se virar
  problema real, a saída é exigir WhatsApp verificado, não regra nova de pontos.

**Sair dos Duelos.** A pessoa some da busca e do ranking na hora e os duelos abertos dela são
cancelados. Nos retrospectos dos outros ela aparece como "Jogador removido" (sem nome nem foto).
Exclusão total segue o fluxo de exclusão de conta existente. **Revisão jurídica** deve confirmar
o que o extrato pode reter.

**Notificações** (in-app + push, pelo `notifyUsers` de `lib/notifications/dispatch.ts`): desafio
recebido, aceito, vaga recusada, placar para confirmar, confirmado (com pontos), contestado,
vencendo em 24h. **WhatsApp é só o link que a própria pessoa compartilha** (`buildWhatsAppShareUrl`,
`lib/utils/whatsappLink.ts`); o sistema nunca expõe o telefone de ninguém.

## 8. Telas e rotas

Seletor **Liga | Duelos** no topo da aba Liga. As rotas moram sob `/liga/duelos/*` para o item
"Liga" da barra continuar ativo (`pathname.startsWith`). Conta sem arena ganha o **quarto item
"Duelos"** (`href=/liga/duelos`) em `VISITOR_NAV`; a barra do aluno não muda.

| Rota | Conteúdo |
|---|---|
| `/liga/duelos` | Minha temporada, botão Desafiar, "precisa de você" (convites e placares a confirmar), ranking filtrável |
| `/liga/duelos/novo` | Esporte, formato, valendo ou amistoso, contagem, quando e onde, vagas (busca ou link) |
| `/liga/duelos/[id]` | Estado de cada vaga, reenviar link, cancelar, lançar e confirmar placar |
| `/liga/duelos/entrar` | Primeira vez: o que ficará público, esportes, data de nascimento e aceite |
| `/duelo/[token]` | Página **pública** do convite (liberar em `middleware.ts`), cadastro e aceite |

Cada pasta com `page.tsx` leva o seu `loading.tsx`. Referência visual: o arquivo de mockups.

## 9. Segurança e privacidade

- Tokens: `randomBytes(32).toString('hex')`, como em `tournament_partner_invites`; sem policy pública
  na tabela, a rota autentica pelo próprio token via service role.
- A posse da vaga e a concessão de pontos são **atômicas no banco**; nenhum caminho de app escreve
  `duel_points` ou `duel_standings`.
- O que é público para outros jogadores está listado em "Busca" e no texto do aceite; telefone,
  e-mail, dados de saúde e vínculo de arena **não listada** nunca saem.
- O consentimento grava `consented_at` e `terms_version`; sem aceite da versão corrente, o perfil
  não é achável.
- Termos de Uso e Política de Privacidade hoje não preveem exibir o perfil de uma pessoa a
  desconhecidos de outras arenas e proíbem acessar dados de outros usuários sem autorização:
  **precisam de versão nova com aceite**, com revisão jurídica. É pré-requisito de **lançar**,
  não de construir.
- **Idade: o dono escolheu não impor corte** (qualquer idade). `profiles` não guarda nascimento
  (só a ficha médica tem `birth_date`, opcional), e uma declaração de idade não se verifica. Sem
  corte, a busca mostra nome, foto e cidade de menores a desconhecidos, então o **tratamento de
  menores é item obrigatório da revisão jurídica antes de lançar**. Para a revisão ter alavanca
  sem refazer nada, o aceite coleta a **data de nascimento**, gravada em `duel_profiles` e usada
  só por regra, nunca exibida. **A v1 não aplica nenhuma regra diferente por idade**; o que a
  revisão decidir (por exemplo aceite do responsável, ocultar cidade e arena, ficar fora da
  busca) entra como ajuste sobre esse dado. Dependentes (`is_dependent`) e cadastros sem login
  continuam de fora, porque não têm como aceitar.

## 10. Testes e entrega

- **Puro (Vitest, ao lado do código):** pontos e bônus, teto por par, limites de temporada em BRT,
  regra de mista, estados do convite, máquina de estados do duelo.
- **SQL (`npm run test:sql`, `tests/sql/`):** RPC de concessão idempotente, teto por par, corrida
  pela posse da vaga (duas aceitações simultâneas), temporada única por trimestre.
- **Bancada responsiva:** as telas novas entram em `app/dev/responsivo` com fixtures a 320/375/414 px.
- **Entregas (minha decisão, em levas):** (1) perfil e aceite, simples, busca, link, placar, ranking,
  temporada e cron; (2) dupla e mista com as vagas (o **modelo já nasce com vagas** na leva 1, só a
  interface de dupla vem depois); (3) refinamentos e candidatos a depois. O plano detalha.
- **Documentação:** acrescentar a seção "Duelos" a `CLAUDE.md` (regras de pontos, teto, extrato→cache,
  consentimento) assim que a leva 1 existir.

## 11. Em aberto

- **Tratamento de menores (revisão jurídica).** O dono decidiu não impor idade mínima. Falta a
  revisão dizer o que muda para menores (§9). **Trava o lançamento**, não a construção.
- **Texto final dos Termos, da Política e do aceite**, também da revisão jurídica.

## 12. O que fica para o construtor

Colunas, índices e nomes finais; a forma da RPC de concessão e de posse da vaga; textos e gatilhos
de notificação; calibragem dos pontos; layout fino das telas dentro do que os mockups mostram;
categoria de denúncia na fila existente.

## 13. Decisões minhas (não vieram do dono)

Temporada de 3 meses (trimestre civil); esportes habilitados; pontos 12/3/+4; teto de 3 por par/mês;
72h para expirar link e confirmação; campeão exige 5 duelos; busca de 20 resultados com mínimo
de 3 caracteres; limites de 5 pendentes e 20 convites/dia; rotas sob `/liga/duelos`; denúncia na
fila de feedback; "Jogador removido" ao sair; entrega em levas; `duel_profiles.sports`; coleta da
**data de nascimento** no aceite (sem regra por idade na v1); cron diário único `duelos-manutencao`;
pontos da temporada da **confirmação**; contas múltiplas como limite aceito.
