-- supabase/migrations/20261208120200_space_occupancy_backfill.sql
-- Fase 1 do aluguel de quadras: preenche `space_occupancies` com o que já existia antes dos
-- gatilhos de 20261208120100 (aula, day use e torneio).
--
-- POR QUE EM ARQUIVO PRÓPRIO. `supabase db push` roda cada arquivo numa transação só, e todo
-- lock tomado nela vale até o COMMIT. A migração anterior cria gatilhos em `class_sessions`,
-- `classes`, `dayuse_slots` e `tournaments` e altera `tournaments` (ACCESS EXCLUSIVE: barra até
-- leitura). Com o backfill no mesmo arquivo, esses locks durariam a varredura inteira e a
-- arena ficaria sem gerar grade, remarcar aula, criar day use e até abrir torneio enquanto
-- ela roda. Separado, a DDL confirma em milissegundos e o backfill roda só com o que ele
-- mesmo escreve. O que sobra: `put_occupancy` toma um lock por espaço até o fim DESTA
-- transação, então uma escrita do app que espelhe num espaço já varrido espera o backfill
-- terminar — espera, não falha, e a janela de 30 dias limita a duração.
--
-- Os gatilhos já estão valendo quando este arquivo roda: o que o app gravar no intervalo é
-- espelhado por eles e espelhado de novo aqui, sem efeito (cada espelhamento deixa a origem
-- igual ao estado dela).
--
-- De 30 dias atrás em diante: só o futuro colide com encaixe novo, o passado recente dá
-- contexto à agenda, e o histórico antigo só alongaria a migração. Idempotente: rodar de
-- novo deixa cada origem igual. Ordem fixa (aulas, day use, torneios; por data) para o
-- resultado não depender da ordem física: numa sobreposição que já existia, a primeira a ser
-- gravada fica livre e a outra vira `conflict`.
do $$
declare
  v_from date := (now() at time zone 'America/Sao_Paulo')::date - 30;
  v_id uuid;
begin
  for v_id in
    select id from class_sessions where session_date >= v_from order by session_date, id
  loop
    perform mirror_class_session(v_id);
  end loop;

  for v_id in
    select id from dayuse_slots where date >= v_from order by date, start_time, id
  loop
    perform mirror_dayuse_slot(v_id);
  end loop;

  for v_id in
    select id from tournaments where date >= v_from order by date, id
  loop
    perform mirror_tournament(v_id);
  end loop;
end $$;
