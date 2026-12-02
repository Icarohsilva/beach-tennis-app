# Repasse de professor por turma

## Contexto

Pesquisa competitiva no Opivô: na criação de turma eles têm um bloco "Repasse" — chips
de percentual (35/40/50/60% + custom) com resumo "Professor 50% · Arena 50%". ArenaHub
não tem nenhum conceito de comissionamento de professor hoje.

Achados no código antes de desenhar:

- "Professor" já existe como persona: `memberships.role = 'admin'` que **não** é o
  `owner_id` da organização (ver [app/(admin)/admin/equipe/page.tsx](../../../app/(admin)/admin/equipe/page.tsx)).
  Não é preciso criar papel novo.
- `classes` (`types/index.ts`) não tem nenhum campo que ligue a turma a um professor
  específico — é a lacuna que este projeto fecha.
- `class_sessions.status` já distingue `'completed'` (chamada feita) de `'scheduled'`/`'cancelled'` —
  é a base natural de "aula dada" para o cálculo.
- `lib/org/permissions.ts` define `financeiro` como área **owner-only**, mas `relatorios`
  não é — importa porque o professor precisa ver o próprio repasse sem entrar em
  Financeiro.

## Decisões (confirmadas com o usuário)

1. **Base de cálculo = valor fixo por aula dada**, não proporção da receita real. A
   academia mistura assinatura/crédito/avulsa por turma; ratear isso por sessão seria
   complexo e cheio de caso de borda (mensalista que faltou metade do mês, etc.). O admin
   define um "valor da aula" por turma, desacoplado de como o aluno pagou.
2. **Só relatório nesta versão** — sem marcar repasse como pago, sem histórico de
   pagamento. Pagar continua por fora do app.
3. **Professor vê o próprio valor**, owner vê de todos.

## Design

### Dados novos em `classes`

```
teacher_id                uuid null   -- memberships.user_id (staff não-owner da org)
teacher_class_value_cents integer null -- "valor da aula" fixado pelo admin
teacher_split_percent     numeric null -- 0-100, % que fica com o professor
```

Todos opcionais: turma sem `teacher_id` simplesmente não entra em nenhum cálculo de
repasse — não é erro, é "essa turma não tem repasse configurado" (ex: turma dada pelo
próprio dono).

Novo em `system_settings`: `default_teacher_split_percent` (numeric, default sugerido
50) — prefill do campo ao criar turma nova, do mesmo jeito que o Opivô tem um default
global ("50% fica com a arena") sobreposto por turma.

### Formulário de turma

Bloco "Repasse", em `/admin/grade/nova-turma` e na edição de turma, **visível só para
`isOwner`** — mesmo que o resto do formulário de turma já seja editável por staff com
acesso à área `aulas`. É dado de compensação do próprio professor: deixar um professor
editar o próprio percentual ou "valor da aula" é conflito de interesse direto.

Campos: seletor de professor (lista os `memberships` staff da org, mesma query que já
existe em `/admin/equipe`, excluindo o owner), chips de percentual (35/40/50/60% + campo
"outro %", prefill do `default_teacher_split_percent`), campo de valor da aula em reais,
resumo em texto ("Professor recebe R$ X por aula · Arena fica com R$ Y").

### Cálculo

Nova função pura, testável: `lib/financeiro/teacherPayout.ts`

```ts
function computeTeacherPayout(
  completedSessions: number,
  classValueCents: number,
  splitPercent: number,
): number // centavos que o professor recebe
```

A consulta que alimenta essa função soma `class_sessions` com `status = 'completed'` no
período (mês escolhido), agrupadas por `class_id` → `teacher_id`, cruzando com
`teacher_class_value_cents` e `teacher_split_percent` de cada turma.

### Relatório — `/admin/relatorios/repasse`

Nova aba ao lado de "Frequência" em `/admin/relatorios` (mesma área `relatorios`,
já não owner-only — por isso não precisa de área nova nem de mudança em
`lib/org/permissions.ts`). Reaproveita o seletor de período mês/semana→ **só mês** (repasse
é sempre mensal, diferente da frequência) e a navegação `anterior/seguinte` que a página
de frequência já tem, via `lib/utils/monthWindow.ts`.

Conteúdo depende de quem está logado:

- **Owner**: tabela com uma linha por professor que tem pelo menos 1 turma com
  `teacher_id` configurado — nome, turmas, aulas dadas no mês, total a receber. Soma geral
  no topo (StatCard "Total de repasse do mês").
- **Professor (staff não-owner)**: só a própria linha, detalhada por turma. **O filtro
  usa sempre o `user_id` de quem está autenticado no servidor — nunca um parâmetro de
  URL** (evita um professor ver o repasse calculado de outro trocando query string).

## Fora de escopo

- Marcar repasse como pago / histórico de pagamentos.
- Ratear receita real (assinatura/crédito/avulsa) por sessão.
- Professor configurar o próprio percentual ou valor da aula.
- Qualquer integração de transferência bancária/PIX automática.

## Testes

- `lib/financeiro/teacherPayout.ts` ganha `.test.ts` cobrindo: zero aulas completed,
  split 0%/100%, valor em centavos arredondando certo.
- Verificação manual: professor logado só vê a própria linha mesmo tentando acessar
  `/admin/relatorios/repasse?professor=<outro-id>` (se esse tipo de parâmetro existir —
  o ponto é confirmar que o servidor ignora qualquer id vindo do cliente).
