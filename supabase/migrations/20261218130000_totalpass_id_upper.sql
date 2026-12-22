-- O código do aluno na TotalPass (`user.code` do webhook, ex.: EQ2B3FBK) vem em
-- maiúsculas, e o Postgres compara com diferença de caixa. Códigos digitados
-- em minúsculas nunca casavam e todo check-in do aluno caía na fila de
-- pendentes. A escrita e a busca passam a normalizar em maiúsculas
-- (lib/checkin/partnerId.ts); esta migração corrige os já gravados.
-- Não há índice único em totalpass_id, então dois códigos que só diferiam
-- pela caixa não colidem.
update public.memberships
   set totalpass_id = upper(totalpass_id)
 where totalpass_id is not null
   and totalpass_id <> upper(totalpass_id);
