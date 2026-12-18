-- Operário das corridas de tests/sql/duelos.test.sql. NÃO é um teste (o glob do harness só pega
-- `*.test.sql`): é o roteiro que cada `psql` disparado por `\!` executa, num processo e numa
-- conexão PRÓPRIOS, contra a mesma base do teste. Variáveis (-v): run (nome da corrida), token e
-- who (o perfil que disputa).
--
-- 1. avisa que chegou (autocommit: a linha fica visível para a outra sessão);
-- 2. espera a outra chegar. É a largada: as duas só tentam a vaga depois que as DUAS estão
--    conectadas e prontas, então a disputa é de verdade e não depende de quem abriu primeiro;
-- 3. tenta a vaga. `race_claim` registra o desfecho em `race_log` (tabelas e funções criadas
--    pelo teste), e o teste confere o estado FINAL, nunca o tempo.
insert into race_ready (run, profile_id) values (:'run', :'who');
select race_wait_ready(:'run', 2);
select race_claim(:'run', :'token', :'who');
