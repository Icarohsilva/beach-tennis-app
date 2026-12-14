# De onde vêm os números do deck

Consultas feitas no banco de produção em **14/12/2026**, somente leitura. Rode de novo antes de
enviar o deck em outra data e atualize o slide 7 (e o slide 10, que repete 48 alunos e 255 testes).

| Número no deck | Consulta |
|---|---|
| 13 arenas cadastradas | `select count(*) from organizations` |
| 2 arenas em operação contínua, cerca de 80 alunos | alunos ativos por arena: `select organization_id, count(*) filter (where archived_at is null) from memberships group by 1`. As duas com aulas geradas e check-ins recentes têm 52 e 28 |
| 1.366 presenças registradas | `select count(*) from attendance where status = 'present'` |
| 302 presenças em 30 dias, de 48 alunos | mesma tabela, juntando `class_sessions` com `session_date` entre hoje menos 30 dias e hoje (`count(*)` e `count(distinct student_id)`) |
| 841 check-ins Wellhub e TotalPass | `select count(*) from checkins` |
| 406 confirmações pelo app (GPS) | `select count(*) from self_checkins` (304 têm `status = 'validated'`) |
| 6 torneios, 33 inscrições | `select count(*) from tournaments` e `select count(*) from tournament_entries` |
| 11 reservas de day use | `select count(*) from dayuse_bookings` |
| Sem receita recorrente | `select status, is_comped, count(*) from platform_subscriptions group by 1, 2`: 2 `active` com `is_comped = true` (cortesia) e 11 `trialing` |
| 142 migrações | `ls supabase/migrations \| wc -l` |
| 255 arquivos de teste | `find . -name '*.test.ts' -o -name '*.test.tsx'` fora de `node_modules` |
| R$ 69,90 e 1º mês grátis | `lib/billing/platformPlan.ts` |
| R$ 39,90 (add-on Quadras e Aluguel) | `docs/superpowers/specs/2026-12-08-quadras-aluguel-design.md` (design, ainda não vendido) |

Observações:

- "Arenas cadastradas" inclui contas de teste e de demonstração: das 13, só 2 têm operação contínua e
  1 sediou torneios (5 categorias, 31 das 33 inscrições). O deck separa as três coisas.
- `class_sessions` inclui aulas futuras já geradas pela grade, por isso o deck não usa esse total.
- Nenhum nome de arena ou de aluno aparece no deck. As consultas por arena usam só os 6 primeiros
  caracteres do id.
