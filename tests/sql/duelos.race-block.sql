-- Operário da corrida BLOQUEIO x ACEITE em tests/sql/duelos.test.sql (mesmo desenho de
-- duelos.race.sql). NÃO é um teste. Variáveis (-v): run, by (quem bloqueia) e target.
-- Avisa que chegou, espera a outra sessão e só então bloqueia; `race_block` registra o desfecho
-- em `race_log`.
insert into race_ready (run, profile_id) values (:'run', :'by');
select race_wait_ready(:'run', 2);
select race_block(:'run', :'by', :'target');
