-- Operário da corrida de CONFIRMAÇÃO em tests/sql/duelos.test.sql (mesmo desenho de
-- duelos.race.sql). NÃO é um teste. Variáveis (-v): run, duel, who (quem confirma) e at (p_now).
-- Avisa que chegou, espera a outra sessão e só então confirma; `race_confirm` registra quantas
-- linhas a RPC devolveu (ou o erro) em `race_log`.
insert into race_ready (run, profile_id) values (:'run', :'who');
select race_wait_ready(:'run', 2);
select race_confirm(:'run', :'duel', :'who', :'at');
