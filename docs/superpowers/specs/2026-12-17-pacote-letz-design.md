# Pacote "resposta à nova Letzplay" — design

Data: 2026-12-17 · Estado: **aprovado**; Fase A no plano 2026-12-17-pacote-letz-fase-a.md · Origem: PDF "Um novo capítulo — Letzplay"
(pré-lançamento em janeiro de 2027, versão para todos em **29/01/2027**).

## Intenção e por quê

A Letzplay vai mostrar ao aluno um app mais interativo. O aluno das nossas arenas pode comparar.
Não vamos copiar a rede deles (2 milhões de jogadores, chat, IA, smartwatch). Vamos copiar o que
funciona **dentro de uma arena**, sobre dados que já temos. O material deles é marketing: as telas
são direção, não especificação.

## Metas / não-metas / anti-metas

- Metas: o aluno acha o que quer agendar em um toque; vê o torneio em abas; vê tudo o que tem
  marcado numa agenda só; tem medalhas com progresso; a arena nivela o aluno com critério.
- Não-metas: chat e grupos, IA, smartwatch, vídeo/análise, matchmaking entre arenas, amistosos
  (ficam para uma segunda rodada: são a maior mudança de dados).
- Anti-metas: recriar a "segunda porta" de agendamento (ver abaixo); medalha que dá ponto (a Liga
  proíbe); trava de nível que impeça o admin de decidir.

## Restrições do código que moldam o desenho

- `/agendar` foi **removido de propósito** (hoje redireciona para `/home`): era uma segunda porta
  para a mesma agenda, com menos informação. O hub não pode voltar como página paralela.
- Medalha é regra em código (`lib/liga/medals.ts`); `liga_medals` guarda só o conquistado, com
  índice único (org, aluno, `medal_key`, esporte): **uma linha por medalha**.
- `memberships.level` já existe (`'A'|'B'|'C'|'D'|'iniciante'`) e `tournaments.level` também.
- Agenda do aluno: `features/agenda/studentAgendaQuery.ts` + `AgendaView.tsx`; Home e `/agenda`
  compartilham a montagem. Toda action que mexe em reserva já revalida `/agenda`.
- Piso de 320px, `loading.tsx` por página, `Button`/tokens, PT-BR nos comentários.

## 1. Hub "Agendar" (não é página)

**Abordagens.** (a) Página `/agendar` de volta: reabre a segunda porta, descartada. (b) Folha
aberta pelo **"+" da `/agenda`**: uma só agenda, o "+" é só atalho. (c) Item novo na barra:
a barra já tem 5 abas. **Escolha: (b).**

- Folha "O que você quer agendar?" com grupos como os da Letz, mas só com o que a arena **tem
  ligado**: Aula (vai para a semana da agenda), Day use (`/agendar/dayuse`), Torneio
  (`/torneios`), Aula experimental/reposição quando existirem. Locação de quadra entra quando a
  fase 2 de Quadras existir; até lá a linha **não aparece** (nada de "em breve").
- Modelo puro e testado `lib/agenda/scheduleHub.ts`: `buildScheduleHub({ dayUseOn, tournamentsOn,
  ... })` devolve grupos e linhas; o componente só desenha. Folha irmã, sem `glass`/`transform`
  (mesma regra das folhas de menu).
- Bancada: bloco `agendar-hub` (alvos 44px, texto em até 2 linhas, 320/375/414).

## 2. Torneio do aluno em abas

`/torneios/[id]` (530 linhas, uma rolagem) vira **Sobre · Classificação · Jogos**, como na Letz.

- Abas por `?aba=` (link compartilhável, funciona sem JS, e o PWA salvo continua abrindo em Sobre).
  Cada aba lê só os dados dela; Classificação respeita `standingsVisible` (Super escondido até
  encerrar: mostra o aviso, nunca a tabela).
- Modelo puro `lib/torneios/studentTabs.ts` (quais abas existem para aquele torneio e estado:
  sem chave sorteada, "Jogos" mostra "a chave sai depois do sorteio").
- Bancada: bloco `torneio-abas`.

## 3. Agenda unificada

`/agenda` hoje mostra aulas. Passa a mostrar também **day use reservado** e **torneios em que o
aluno está inscrito** (confirmado), no mesmo desenho de cartão, com tipo e situação.

- Fonte única `features/agenda/studentAgendaQuery.ts` ganha as duas leituras; tipo de evento
  novo na união já usada pela semana/mês (`ArenaEvent`/`AgendaSession`: decidir na implementação
  se estende ou se cria `AgendaItem`).
- **Histórico** ("revisite seus jogos"): aba/lista "Passados" só com o que já existe (aulas com
  presença, day use, torneios com colocação). Sem jogos avulsos: dependem dos amistosos.
- `.ics` **não muda** (UID/PRODID são identificadores gravados). Day use e torneio no feed é
  decisão à parte, fora deste pacote.

## 4. Medalhas com níveis e raridade

- **Níveis calculados, sem mudar a tabela:** a medalha ganha `tiers` no catálogo (ex.: 10/50/100
  aulas = níveis 1/2/3) e o nível atual sai de `MedalStats`. `liga_medals` continua com uma linha
  por medalha (a do nível 1); data de cada nível não é guardada na v1 (a Letz mostra "conquistado
  em…"; nós só mostramos o nível atual e quanto falta). **Custo se quiserem a data por nível:**
  coluna `tier_reached` + `tier_at`, migração própria.
- **Raridade** "X% dos alunos da arena têm": contagem por `medal_key` ÷ alunos ativos, calculada
  ao abrir o detalhe (leitura com `count exact, head`), escondida abaixo de 20 alunos na arena
  (percentual de 4 pessoas engana).
- **"N amigos têm"** fica de fora: não existe grafo de amigos.
- Medalha continua **sem ponto**. Regras puras em `lib/liga/medals.ts`, testadas.

## 5. Nivelamento e avaliação do professor (etapa própria)

A mais pesada, e a que mais vale para a arena.

- Base: `memberships.level` já existe e hoje só o admin edita. Adicionar **avaliação técnica**
  (`student_assessments`: aluno, avaliador, esporte, data, itens por habilidade com nota 1–5 e
  texto curto) feita por professor/dono, visível ao aluno em "Minha avaliação".
- **Trava de categoria no torneio** como regra **opcional por torneio**
  (`tournaments.level_lock`: nenhuma / só o nível / nível e acima): barrar inscrição de aluno com
  nível incompatível, com mensagem clara e **exceção do admin** ao inscrever. Aviso, nunca bloqueio
  silencioso, em todos os caminhos de inscrição (são seis; mesma lista da camisa).
- **Fair play** (avaliação entre jogadores) fica **fora**: depende de jogo avulso e abre moderação.
- Escopo detalhado e migração só depois do OK desta etapa (spec própria, é a Fase 2 do pacote).

## Ordem e tamanho

| Fase | Conteúdo | Tamanho | Migração |
|---|---|---|---|
| A | 1 Hub + 2 Abas do torneio | pequeno | não |
| B | 3 Agenda unificada | médio | não |
| C | 4 Medalhas com níveis/raridade | pequeno-médio | não |
| D | 5 Nivelamento | grande, spec própria | sim |

Cada fase é um PR (mesmo ritmo dos menus: plano → execução → PR). A, B e C chegam antes de 29/01.

## Decisões minhas (marcadas para você conferir)

1. Hub como folha do "+", e não página: por causa do `/agendar` removido.
2. Abas por `?aba=` e não por estado de cliente.
3. Níveis de medalha calculados, sem data por nível na v1.
4. Raridade escondida em arena com menos de 20 alunos.
5. Torneios e day use ficam fora do `.ics` neste pacote.

## O que fica para o construtor

Estender o tipo de evento da agenda ou criar `AgendaItem`; textos exatos; quais medalhas ganham
`tiers` e com que cortes; lista de habilidades por esporte na avaliação.
