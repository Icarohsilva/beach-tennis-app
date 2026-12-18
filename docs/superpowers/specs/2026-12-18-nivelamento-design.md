# Nivelamento, avaliação técnica e trava de categoria — design

Data: 2026-12-18 · Estado: **aprovado em bloco** ("pode fazer todas as fases") · Fase D do
[pacote Letz](2026-12-17-pacote-letz-design.md), seção 5.

## O que existe e o que muda

- `memberships.level` (`iniciante < D < C < B < A`, `LEVEL_ORDER`) existe e hoje só o admin edita
  (`updateStudentLevel`). O gating por nível foi **removido** na spec de 2026-07-09 (generalizar
  multi-modalidade); este desenho o traz de volta **só como opção por torneio**, nunca por padrão.
- `tournaments.level` já é a categoria do torneio.
- Novo: **avaliação técnica** (professor/dono registra notas por habilidade; o aluno lê) e **trava de
  categoria opcional por torneio**.

## 1. Avaliação técnica

Tabela `student_assessments` (migração `20261218120000`): uma linha por avaliação, nunca sobrescrita
(histórico é o que mostra evolução).

| coluna | |
|---|---|
| `organization_id`, `student_id` | de quem e onde (nível é por academia) |
| `evaluator_id` | quem avaliou (`on delete set null`: sair da academia não apaga a avaliação) |
| `sport` | modalidade avaliada |
| `assessed_on` | data |
| `scores` | `jsonb` `{ "saque": 4, "forehand": 3 }`, notas 1–5 |
| `notes` | texto curto (até 500) |
| `level_set` | nível definido NESTA avaliação (nulo = só nota, não mexeu no nível) |

- Habilidades por **família de esporte** (`lib/niveis/skills.ts`, em código como as medalhas e a camisa:
  acrescentar é deploy). Raquete: saque, forehand, backhand, voleio, smash, posicionamento. Geral: técnica,
  condicionamento, tática, trabalho em equipe.
- Quem escreve: `requireAdmin` (dono e professor). Escrita **só** por server action com service role; RLS
  libera leitura ao próprio aluno e aos admins da academia, e nenhuma escrita ao `authenticated`.
- Salvar com `level_set` também grava `memberships.level` (um passo, uma fonte): a avaliação é a causa da
  mudança de nível e fica registrada. Sem `level_set`, o nível não muda.
- O aluno lê em **Perfil › Minha avaliação** (seção nova de `profileNav`): última avaliação por modalidade
  (notas, texto, nível, data) e as anteriores em lista. Dependente não vê (não tem login; o responsável
  vê pela ficha na v1: fora).
- **Fair play** (avaliação entre jogadores) continua fora.

## 2. Trava de categoria por torneio

`tournaments.level_lock` (`'none' | 'exact' | 'at_or_below' | 'at_or_above'`, default `none`):

| valor | quem pode se inscrever (torneio nível T, aluno nível N) |
|---|---|
| `none` | todos |
| `exact` | N = T |
| `at_or_below` | N ≤ T (a categoria de iniciantes não recebe quem é mais forte) |
| `at_or_above` | N ≥ T (a categoria avançada não recebe quem ainda não chegou lá) |

A spec do pacote dizia "só o nível / nível e acima". Foi **ampliada** para os dois sentidos: "e acima" sozinho
deixaria o jogador A entrar na categoria de iniciantes, que é justamente o que a trava existe para barrar.

- Lógica pura em `lib/niveis/levelLock.ts` (`checkLevelLock`); a mensagem diz o nível exigido, o do aluno
  e o caminho ("peça à arena para atualizar o seu nível").
- **Nível de quem não é aluno**: o atleta avulso ganha membership `athlete` com o nível padrão
  (`iniciante`) e é julgado por ele até a arena avaliá-lo; quem não tem membership nenhuma é barrado
  (a trava não pode virar "passa" por falta de dado). A mensagem manda pedir à arena para ajustar o cadastro.
- **Admin**: os caminhos do painel (inscrever por fora, colocar da fila, importar de outro torneio, mudar
  de categoria) **não aplicam a trava** na v1: o admin é a exceção. O aviso com confirmação ("este aluno
  é Nível A, inscrever mesmo assim?") ficou de fora porque o painel cria a conta antes de saber o nível;
  o card "Nível" de `/admin/torneios/[id]/editar` diz que o admin não é barrado.
- Caminhos que BARRAM (os que o próprio aluno percorre): aluno logado (`registerForTournament`, com o
  parceiro escolhido), avulso do link público (`registerExternal`), convite de dupla (quem convida) e
  aceite do convite (quem aceita). A fila herda a inscrição original e não revalida. Dupla: os dois passam.
- Configuração em `/admin/torneios/[id]/editar` (card "Nível"), a trava só muda com torneio em `draft`/`open`.

## Fora

Aprovação automática de nível por nota, ranking por avaliação, avaliação de dependente, trava por
modalidade múltipla.

## Decisões para você conferir

1. Trava nos dois sentidos (`at_or_below` / `at_or_above`), e não só "nível e acima".
2. Sem nível conhecido (sem membership) = barrado quando há trava; atleta avulso vale como iniciante.
3. Salvar avaliação com nível novo atualiza `memberships.level` na mesma ação.
4. Dependente não vê avaliação na v1.
5. Admin isento da trava na v1 (sem o aviso com confirmação).
