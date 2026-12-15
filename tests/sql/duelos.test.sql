set timezone = 'UTC';
-- `select pg_temp.expect_state(...)` devolve uma linha vazia por chamada: sem isto a saída
-- do teste ficaria cheia delas. Erro e `assert` que falha vão para stderr e continuam à vista.
\o /dev/null

-- Ajudantes só desta sessão. `u('d1')` é o uuid fixo das pessoas da semente
-- (d1 a d4); o resto dos ids é montado do mesmo jeito. `expect_state` roda um comando que TEM de
-- falhar com aquele SQLSTATE (23505 unique, 23514 check, 23503 FK, 23502 not null).
create function pg_temp.u(h text) returns uuid language sql immutable as
  $$ select ('00000000-0000-0000-0000-0000000000' || h)::uuid $$;

create function pg_temp.expect_state(stmt text, want text) returns void language plpgsql as $$
declare ok boolean := false;
begin
  begin
    execute stmt;
  exception when others then
    if sqlstate = want then
      ok := true;
    else
      raise exception 'esperava SQLSTATE %, veio % (%): %', want, sqlstate, sqlerrm, stmt;
    end if;
  end;
  if not ok then
    raise exception 'deveria ter falhado com %: %', want, stmt;
  end if;
end $$;

-- as 9 tabelas existem, com RLS ligada e ZERO policies (leitura de outras pessoas só por
-- service role; escrita de pontos só pelas RPCs)
do $$
declare
  t text;
  tabelas text[] := array['duel_seasons','duel_profiles','duels','duel_seats','duel_results',
                          'duel_points','duel_standings','duel_blocks','duel_reports'];
begin
  foreach t in array tabelas loop
    assert to_regclass('public.' || t) is not null, 'falta a tabela ' || t;
    assert (select relrowsecurity from pg_class where oid = ('public.' || t)::regclass),
      'RLS desligada em ' || t;
  end loop;
  assert (select count(*) from pg_policies where schemaname = 'public' and tablename = any(tabelas)) = 0,
    'os Duelos não têm policy: a leitura é por service role';
end $$;

-- semente do teste: uma temporada, dois duelos (simples e dupla) e um terceiro para a exclusão
insert into duel_seasons (id, starts_on, ends_on) values (pg_temp.u('a1'), '2026-10-01', '2026-12-31');
insert into duel_profiles (profile_id, sports, birth_date, consented_at, terms_version) values
  (pg_temp.u('d1'), array['padel'], '1990-05-01', now(), '2026-12-15'),
  (pg_temp.u('d2'), array['padel','tenis'], '1992-08-20', now(), '2026-12-15');

insert into duels (id, sport, format, created_by) values
  (pg_temp.u('c1'), 'padel', 'singles', pg_temp.u('d1')),
  (pg_temp.u('c2'), 'padel', 'doubles', pg_temp.u('d1'));

-- singles: o criador já ocupa a vaga A1 (sem token), a B1 está aberta com token.
-- dupla: criador na A1; A2, B1 e B2 abertas.
insert into duel_seats (id, duel_id, side, seat, role, profile_id, invite_token, status, invited_by) values
  (pg_temp.u('b1'), pg_temp.u('c1'), 'A', 1, 'captain', pg_temp.u('d1'), null,    'accepted', null),
  (pg_temp.u('b2'), pg_temp.u('c1'), 'B', 1, 'captain', null,            'tok-b2', 'open',     pg_temp.u('d1')),
  (pg_temp.u('b3'), pg_temp.u('c2'), 'A', 1, 'captain', pg_temp.u('d1'), null,    'accepted', null),
  (pg_temp.u('b4'), pg_temp.u('c2'), 'A', 2, 'partner', null,            'tok-b4', 'open',     pg_temp.u('d1')),
  (pg_temp.u('b5'), pg_temp.u('c2'), 'B', 1, 'captain', null,            'tok-b5', 'open',     pg_temp.u('d1')),
  (pg_temp.u('b6'), pg_temp.u('c2'), 'B', 2, 'partner', null,            'tok-b6', 'open',     pg_temp.u('d1'));

insert into duel_results (id, duel_id, submitted_by, score_a, score_b, confirm_by)
  values (pg_temp.u('e1'), pg_temp.u('c1'), pg_temp.u('d1'), 6, 3, now() + interval '72 hours');

insert into duel_points (id, season_id, profile_id, sport, format, duel_id, points, reason) values
  (pg_temp.u('f1'), pg_temp.u('a1'), pg_temp.u('d1'), 'padel', 'singles', pg_temp.u('c1'), 12, 'win'),
  (pg_temp.u('f2'), pg_temp.u('a1'), pg_temp.u('d2'), 'padel', 'singles', pg_temp.u('c1'), 3,  'loss');
insert into duel_standings (season_id, profile_id, sport, format, points, wins, losses) values
  (pg_temp.u('a1'), pg_temp.u('d1'), 'padel', 'singles', 12, 1, 0),
  (pg_temp.u('a1'), pg_temp.u('d2'), 'padel', 'singles', 3,  0, 1);
insert into duel_blocks (blocker_id, blocked_id) values (pg_temp.u('d3'), pg_temp.u('d4'));
insert into duel_reports (reporter_id, reported_id, duel_id, reason)
  values (pg_temp.u('d2'), pg_temp.u('d1'), pg_temp.u('c1'), 'Não compareceu');

-- defaults
do $$ begin
  assert (select (status, ranked, scoring_mode, scoring_target) from duels where id = '00000000-0000-0000-0000-0000000000c1')
         = ('pending_seats'::text, true, 'set'::text, 6), 'default do duelo';
  assert (select created_at is not null from duels where id = '00000000-0000-0000-0000-0000000000c1');
  assert (select status from duel_seasons where id = '00000000-0000-0000-0000-0000000000a1') = 'active';
  assert (select status from duel_results where id = '00000000-0000-0000-0000-0000000000e1') = 'pending';
  assert (select (capped, created_at is not null) from duel_points where id = '00000000-0000-0000-0000-0000000000f1')
         = (false, true);
  assert (select status from duel_reports) = 'novo';
  assert (select array_agg(sports[1] order by profile_id) from duel_profiles) = array['padel','padel'];
  assert (select left_at from duel_profiles where profile_id = '00000000-0000-0000-0000-0000000000d1') is null;
end $$;

-- RLS sem policy: nem a própria pessoa lê ou escreve pelo PostgREST. A semente do stub dá
-- todos os privilégios a anon/authenticated, então quem barra aqui é a RLS e não a falta de GRANT.
set test.uid = '00000000-0000-0000-0000-0000000000d1';
set role authenticated;
do $$
declare
  t text; n int;
  tabelas text[] := array['duel_seasons','duel_profiles','duels','duel_seats','duel_results',
                          'duel_points','duel_standings','duel_blocks','duel_reports'];
begin
  foreach t in array tabelas loop
    execute format('select count(*) from %I', t) into n;
    assert n = 0, 'authenticated leu ' || t;
    execute format('delete from %I', t);
    get diagnostics n = row_count;
    assert n = 0, 'authenticated apagou ' || t;
  end loop;
  update duel_points set points = 99;
  get diagnostics n = row_count;
  assert n = 0, 'authenticated alterou duel_points';
  update duel_standings set points = 99;
  get diagnostics n = row_count;
  assert n = 0, 'authenticated alterou duel_standings';
  begin
    insert into duel_points (season_id, profile_id, sport, format, duel_id, points, reason)
      values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000d3',
              'padel', 'singles', '00000000-0000-0000-0000-0000000000c1', 12, 'win');
    assert false, 'authenticated inseriu em duel_points';
  exception when insufficient_privilege then null; end;
  begin
    insert into duel_standings (season_id, profile_id, sport, format, points)
      values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000d3', 'padel', 'singles', 999);
    assert false, 'authenticated inseriu em duel_standings';
  exception when insufficient_privilege then null; end;
  begin
    insert into duels (sport, format, created_by)
      values ('padel', 'singles', '00000000-0000-0000-0000-0000000000d1');
    assert false, 'authenticated inseriu em duels';
  exception when insufficient_privilege then null; end;
  begin
    insert into duel_profiles (profile_id, sports, birth_date, consented_at, terms_version)
      values ('00000000-0000-0000-0000-0000000000d3', array['padel'], '1990-05-01', now(), 'x');
    assert false, 'authenticated inseriu em duel_profiles';
  exception when insufficient_privilege then null; end;
end $$;
set role anon;
do $$
declare n int;
begin
  select count(*) into n from duel_profiles;
  assert n = 0, 'anon leu duel_profiles';
  select count(*) into n from duel_points;
  assert n = 0, 'anon leu duel_points';
end $$;
reset role;
set test.uid = '';
do $$ begin
  assert (select count(*) from duel_points) = 2 and (select count(*) from duel_standings) = 2
     and (select count(*) from duels) = 2, 'a RLS não deveria ter deixado ninguém mexer nos dados';
end $$;

-- índice único parcial: ninguém ocupa duas vagas do mesmo duelo, mas várias vagas abertas
-- (profile_id nulo) convivem
do $$ begin
  assert exists (select 1 from pg_indexes where tablename = 'duel_seats'
                 and indexdef ~ 'UNIQUE INDEX .*\(duel_id, profile_id\) WHERE \(profile_id IS NOT NULL\)'),
    'falta o índice único parcial (duel_id, profile_id) em duel_seats';
  assert (select count(*) from duel_seats where duel_id = '00000000-0000-0000-0000-0000000000c2'
                                            and profile_id is null) = 3, 'vagas abertas convivem';
end $$;
select pg_temp.expect_state(
  format('update duel_seats set profile_id = %L, status = ''accepted'' where id = %L',
         pg_temp.u('d1'), pg_temp.u('b4')), '23505');
-- a mesma pessoa em OUTRO duelo é livre; outra pessoa na vaga aberta também
update duel_seats set profile_id = pg_temp.u('d2'), status = 'accepted' where id = pg_temp.u('b4');
update duel_seats set profile_id = pg_temp.u('d2'), status = 'accepted' where id = pg_temp.u('b2');
do $$ begin
  assert (select count(*) from duel_seats where profile_id = '00000000-0000-0000-0000-0000000000d2') = 2;
end $$;
-- volta ao estado da semente
update duel_seats set profile_id = null, status = 'open'
  where id in ('00000000-0000-0000-0000-0000000000b4', '00000000-0000-0000-0000-0000000000b2');

-- vaga: (duel_id, side, seat) e invite_token únicos; side, seat e role fechados
select pg_temp.expect_state(
  format('insert into duel_seats (duel_id, side, seat, role) values (%L, ''A'', 1, ''captain'')', pg_temp.u('c1')),
  '23505');
select pg_temp.expect_state(
  format('insert into duel_seats (duel_id, side, seat, role, invite_token) values (%L, ''A'', 2, ''partner'', ''tok-b2'')', pg_temp.u('c1')),
  '23505');
select pg_temp.expect_state(
  format('insert into duel_seats (duel_id, side, seat, role) values (%L, ''C'', 2, ''partner'')', pg_temp.u('c1')), '23514');
select pg_temp.expect_state(
  format('insert into duel_seats (duel_id, side, seat, role) values (%L, ''A'', 3, ''partner'')', pg_temp.u('c1')), '23514');
select pg_temp.expect_state(
  format('insert into duel_seats (duel_id, side, seat, role) values (%L, ''A'', 2, ''boss'')', pg_temp.u('c1')), '23514');
select pg_temp.expect_state(
  format('insert into duel_seats (duel_id, side, seat, role) values (%L, null, 2, ''partner'')', pg_temp.u('c1')), '23502');
-- o token que o convite usa tem índice (a busca por token é a porta pública do convite)
do $$ begin
  assert exists (select 1 from pg_indexes where tablename = 'duel_seats' and indexdef like '%(invite_token)%'),
    'falta índice em duel_seats.invite_token';
end $$;
-- vagas sem token convivem (a do criador): unique ignora nulos
do $$ begin
  assert (select count(*) from duel_seats where invite_token is null) = 2;
end $$;

-- duel_points: a segunda linha de (duel_id, profile_id) é recusada (concessão idempotente)
select pg_temp.expect_state(
  format('insert into duel_points (season_id, profile_id, sport, format, duel_id, points, reason) values (%L, %L, ''padel'', ''singles'', %L, 12, ''win'')',
         pg_temp.u('a1'), pg_temp.u('d1'), pg_temp.u('c1')), '23505');
select pg_temp.expect_state(
  format('insert into duel_points (season_id, profile_id, sport, format, duel_id, points, reason) values (%L, %L, ''padel'', ''singles'', %L, 12, ''draw'')',
         pg_temp.u('a1'), pg_temp.u('d3'), pg_temp.u('c1')), '23514');
select pg_temp.expect_state(
  format('insert into duel_points (season_id, profile_id, sport, format, duel_id, points, reason) values (%L, %L, ''padel'', ''singles'', %L, -1, ''loss'')',
         pg_temp.u('a1'), pg_temp.u('d3'), pg_temp.u('c1')), '23514');
-- teto por par: linha capped é SEMPRE de zero ponto
select pg_temp.expect_state(
  format('insert into duel_points (season_id, profile_id, sport, format, duel_id, points, reason, capped) values (%L, %L, ''padel'', ''singles'', %L, 12, ''win'', true)',
         pg_temp.u('a1'), pg_temp.u('d3'), pg_temp.u('c1')), '23514');
insert into duel_points (season_id, profile_id, sport, format, duel_id, points, reason, capped)
  values (pg_temp.u('a1'), pg_temp.u('d3'), 'padel', 'singles', pg_temp.u('c1'), 0, 'win', true);
delete from duel_points where profile_id = pg_temp.u('d3');
-- o extrato referencia temporada e duelo existentes
select pg_temp.expect_state(
  format('insert into duel_points (season_id, profile_id, sport, format, duel_id, points, reason) values (%L, %L, ''padel'', ''singles'', %L, 12, ''win'')',
         pg_temp.u('99'), pg_temp.u('d3'), pg_temp.u('c1')), '23503');
-- e o duelo com ponto lançado não se apaga: o extrato é a verdade
select pg_temp.expect_state(format('delete from duels where id = %L', pg_temp.u('c1')), '23503');

-- duel_standings: chave (season_id, profile_id, sport, format) e índice do ranking
select pg_temp.expect_state(
  format('insert into duel_standings (season_id, profile_id, sport, format) values (%L, %L, ''padel'', ''singles'')',
         pg_temp.u('a1'), pg_temp.u('d1')), '23505');
insert into duel_standings (season_id, profile_id, sport, format)
  values (pg_temp.u('a1'), pg_temp.u('d1'), 'padel', 'doubles');
do $$ begin
  assert (select (points, wins, losses) from duel_standings
          where profile_id = '00000000-0000-0000-0000-0000000000d1' and format = 'doubles') = (0, 0, 0);
  assert exists (select 1 from pg_indexes where tablename = 'duel_standings'
                 and indexdef like '%(season_id, sport, format, points DESC)%'),
    'falta o índice do ranking em duel_standings';
end $$;
delete from duel_standings where format = 'doubles';

-- status fechados em todas as tabelas: o valor errado é recusado, todos os certos passam
do $$
declare v text;
begin
  foreach v in array array['pending_seats','scheduled','awaiting_confirmation','finished','contested','expired','cancelled'] loop
    update duels set status = v where id = '00000000-0000-0000-0000-0000000000c2';
  end loop;
  foreach v in array array['open','invited','accepted','declined','expired'] loop
    update duel_seats set status = v where id = '00000000-0000-0000-0000-0000000000b6';
  end loop;
  foreach v in array array['pending','confirmed','contested','expired'] loop
    update duel_results set status = v where id = '00000000-0000-0000-0000-0000000000e1';
  end loop;
  foreach v in array array['active','closed'] loop
    update duel_seasons set status = v where id = '00000000-0000-0000-0000-0000000000a1';
  end loop;
  foreach v in array array['novo','lido','resolvido'] loop
    update duel_reports set status = v;
  end loop;
end $$;
update duels set status = 'pending_seats' where id = pg_temp.u('c2');
update duel_seats set status = 'open' where id = pg_temp.u('b6');
update duel_results set status = 'pending' where id = pg_temp.u('e1');
update duel_seasons set status = 'active' where id = pg_temp.u('a1');
update duel_reports set status = 'novo';
select pg_temp.expect_state('update duels set status = ''foo''', '23514');
select pg_temp.expect_state('update duel_seats set status = ''foo''', '23514');
select pg_temp.expect_state('update duel_results set status = ''foo''', '23514');
select pg_temp.expect_state('update duel_seasons set status = ''foo''', '23514');
select pg_temp.expect_state('update duel_reports set status = ''foo''', '23514');
select pg_temp.expect_state('update duels set status = null', '23502');

-- duelo: formato e modo de contagem fechados (o esporte é validado no app, a lista cresce)
select pg_temp.expect_state(
  format('insert into duels (sport, format, created_by) values (''padel'', ''trios'', %L)', pg_temp.u('d1')), '23514');
select pg_temp.expect_state(
  format('insert into duels (sport, format, scoring_mode, created_by) values (''padel'', ''singles'', ''foo'', %L)', pg_temp.u('d1')), '23514');
select pg_temp.expect_state(
  format('insert into duels (sport, format, scoring_target, created_by) values (''padel'', ''singles'', 0, %L)', pg_temp.u('d1')), '23514');
-- cada modo de contagem do torneio é aceito
insert into duels (sport, format, scoring_mode, scoring_target, created_by) values
  ('padel', 'singles', 'fixed_games', 5, pg_temp.u('d1')),
  ('padel', 'singles', 'tiebreak', 10, pg_temp.u('d1'));
delete from duels where scoring_mode in ('fixed_games', 'tiebreak');

-- temporada: starts_on único e intervalo coerente
select pg_temp.expect_state(
  'insert into duel_seasons (starts_on, ends_on) values (''2026-10-01'', ''2026-12-31'')', '23505');
select pg_temp.expect_state(
  'insert into duel_seasons (starts_on, ends_on) values (''2027-01-01'', ''2027-01-01'')', '23514');

-- resultado: um por duelo, placar sem empate e sem negativo
select pg_temp.expect_state(
  format('insert into duel_results (duel_id, submitted_by, score_a, score_b, confirm_by) values (%L, %L, 6, 2, now())',
         pg_temp.u('c1'), pg_temp.u('d1')), '23505');
select pg_temp.expect_state(
  format('insert into duel_results (duel_id, submitted_by, score_a, score_b, confirm_by) values (%L, %L, 4, 4, now())',
         pg_temp.u('c2'), pg_temp.u('d1')), '23514');
select pg_temp.expect_state(
  format('insert into duel_results (duel_id, submitted_by, score_a, score_b, confirm_by) values (%L, %L, -1, 4, now())',
         pg_temp.u('c2'), pg_temp.u('d1')), '23514');

-- bloqueio: chave (blocker_id, blocked_id), sem auto-bloqueio, e o sentido inverso tem índice
-- (a busca exclui bloqueados nos DOIS sentidos)
select pg_temp.expect_state(
  format('insert into duel_blocks (blocker_id, blocked_id) values (%L, %L)', pg_temp.u('d3'), pg_temp.u('d4')), '23505');
select pg_temp.expect_state(
  format('insert into duel_blocks (blocker_id, blocked_id) values (%L, %L)', pg_temp.u('d3'), pg_temp.u('d3')), '23514');
do $$ begin
  assert exists (select 1 from pg_indexes where tablename = 'duel_blocks' and indexdef like '%(blocked_id)%'),
    'falta índice em duel_blocks.blocked_id';
end $$;

-- denúncia: motivo de 1 a 500 caracteres, denunciado obrigatório, duelo opcional
select pg_temp.expect_state(
  format('insert into duel_reports (reporter_id, reported_id, reason) values (%L, %L, '''')', pg_temp.u('d2'), pg_temp.u('d1')), '23514');
select pg_temp.expect_state(
  format('insert into duel_reports (reporter_id, reported_id, reason) values (%L, %L, %L)', pg_temp.u('d2'), pg_temp.u('d1'), repeat('x', 501)), '23514');
select pg_temp.expect_state(
  format('insert into duel_reports (reporter_id, reason) values (%L, ''x'')', pg_temp.u('d2')), '23502');
insert into duel_reports (reporter_id, reported_id, reason)
  values (pg_temp.u('d2'), pg_temp.u('d1'), repeat('x', 500));
do $$ begin
  assert (select count(*) from duel_reports) = 2;
end $$;

-- apagar uma conta leva só o que é DELA (perfil de duelo, extrato, cache, bloqueios,
-- denúncias); o duelo e o que o adversário ganhou ficam, e a vaga vira "jogador removido"
-- (profile_id nulo, status accepted)
insert into profiles (id, full_name) values (pg_temp.u('d5'), 'Quem vai sair');
insert into duel_profiles (profile_id, sports, birth_date, consented_at, terms_version)
  values (pg_temp.u('d5'), array['padel'], '1995-01-01', now(), '2026-12-15');
insert into duels (id, sport, format, created_by, status)
  values (pg_temp.u('c3'), 'padel', 'singles', pg_temp.u('d5'), 'finished');
insert into duel_seats (duel_id, side, seat, role, profile_id, status, invited_by) values
  (pg_temp.u('c3'), 'A', 1, 'captain', pg_temp.u('d5'), 'accepted', null),
  (pg_temp.u('c3'), 'B', 1, 'captain', pg_temp.u('d2'), 'accepted', pg_temp.u('d5'));
insert into duel_results (duel_id, submitted_by, score_a, score_b, confirm_by, status, confirmed_by)
  values (pg_temp.u('c3'), pg_temp.u('d5'), 6, 4, now(), 'confirmed', pg_temp.u('d2'));
insert into duel_points (season_id, profile_id, sport, format, duel_id, points, reason) values
  (pg_temp.u('a1'), pg_temp.u('d5'), 'padel', 'singles', pg_temp.u('c3'), 12, 'win'),
  (pg_temp.u('a1'), pg_temp.u('d2'), 'padel', 'singles', pg_temp.u('c3'), 3,  'loss');
insert into duel_standings (season_id, profile_id, sport, format, points, wins) values
  (pg_temp.u('a1'), pg_temp.u('d5'), 'padel', 'doubles', 12, 1);
insert into duel_blocks (blocker_id, blocked_id) values (pg_temp.u('d5'), pg_temp.u('d1')), (pg_temp.u('d1'), pg_temp.u('d5'));
insert into duel_reports (reporter_id, reported_id, duel_id, reason)
  values (pg_temp.u('d5'), pg_temp.u('d2'), pg_temp.u('c3'), 'x'), (pg_temp.u('d2'), pg_temp.u('d5'), pg_temp.u('c3'), 'y');

delete from profiles where id = pg_temp.u('d5');
do $$
declare d5 uuid := '00000000-0000-0000-0000-0000000000d5';
begin
  assert not exists (select 1 from duel_profiles where profile_id = d5);
  assert not exists (select 1 from duel_points where profile_id = d5);
  assert not exists (select 1 from duel_standings where profile_id = d5);
  assert not exists (select 1 from duel_blocks where blocker_id = d5 or blocked_id = d5);
  assert not exists (select 1 from duel_reports where reporter_id = d5 or reported_id = d5);
  -- o que é dos outros fica
  assert (select count(*) from duel_points where duel_id = '00000000-0000-0000-0000-0000000000c3') = 1;
  assert (select points from duel_points where duel_id = '00000000-0000-0000-0000-0000000000c3') = 3;
  assert (select created_by from duels where id = '00000000-0000-0000-0000-0000000000c3') is null;
  assert (select status from duels where id = '00000000-0000-0000-0000-0000000000c3') = 'finished';
  assert (select count(*) from duel_seats where duel_id = '00000000-0000-0000-0000-0000000000c3') = 2;
  assert (select status from duel_seats where duel_id = '00000000-0000-0000-0000-0000000000c3' and side = 'A') = 'accepted';
  assert (select profile_id from duel_seats where duel_id = '00000000-0000-0000-0000-0000000000c3' and side = 'A') is null;
  assert (select invited_by from duel_seats where duel_id = '00000000-0000-0000-0000-0000000000c3' and side = 'B') is null;
  assert (select submitted_by from duel_results where duel_id = '00000000-0000-0000-0000-0000000000c3') is null;
  assert (select count(*) from duel_blocks) = 1;
  assert (select count(*) from duel_reports) = 2;
end $$;

-- `notifications` sem organização obrigatória: quem não tem arena também recebe aviso. O stub
-- não tem a tabela, então a migração tem de aplicar mesmo sem ela (já provado pelo harness,
-- que roda todas as migrações em todas as bases); aqui ela existe como na produção.
create table notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  user_id uuid not null references profiles(id) on delete cascade,
  type text not null, title text not null, body text not null
);
select pg_temp.expect_state(
  format('insert into notifications (user_id, type, title, body) values (%L, ''duel_challenge'', ''t'', ''b'')', pg_temp.u('d1')),
  '23502');
\ir ../../supabase/migrations/20261215120100_notifications_org_nullable.sql
do $$ begin
  assert (select is_nullable from information_schema.columns
          where table_schema = 'public' and table_name = 'notifications' and column_name = 'organization_id') = 'YES';
end $$;
insert into notifications (user_id, type, title, body)
  values (pg_temp.u('d1'), 'duel_challenge', 'Você foi desafiado', 'b');
-- rodar de novo não muda nada (idempotente) e o resto da tabela segue obrigatório
\ir ../../supabase/migrations/20261215120100_notifications_org_nullable.sql
select pg_temp.expect_state(
  format('insert into notifications (user_id, type, title, body) values (%L, null, ''t'', ''b'')', pg_temp.u('d1')), '23502');
do $$ begin
  assert (select count(*) from notifications where organization_id is null) = 1;
end $$;

-- a migração dos Duelos roda de novo sem apagar dado nem policy (idempotente)
\ir ../../supabase/migrations/20261215120000_duelos.sql
do $$
declare
  t text;
  tabelas text[] := array['duel_seasons','duel_profiles','duels','duel_seats','duel_results',
                          'duel_points','duel_standings','duel_blocks','duel_reports'];
begin
  assert (select count(*) from duels) = 3 and (select count(*) from duel_seats) = 8
     and (select count(*) from duel_points) = 3 and (select count(*) from duel_standings) = 2;
  foreach t in array tabelas loop
    assert (select relrowsecurity from pg_class where oid = ('public.' || t)::regclass), 'RLS desligada em ' || t;
  end loop;
  assert (select count(*) from pg_policies where schemaname = 'public' and tablename = any(tabelas)) = 0;
end $$;
