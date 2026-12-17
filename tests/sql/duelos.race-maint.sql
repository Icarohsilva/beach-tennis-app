-- Operário da corrida CONFIRMAR x EXPIRAR em tests/sql/duelos_manutencao.test.sql (mesmo desenho
-- de duelos.race-confirm.sql). NÃO é um teste. Variáveis (-v): run, op ('confirm' ou 'expire'),
-- duel, who (quem confirma; quem expira usa o mesmo id só como marca) e at (p_now).
insert into race_ready (run, profile_id) values (:'run', :'who');
select race_wait_ready(:'run', 2);
select race_maint(:'run', :'op', :'duel', :'who', :'at');
