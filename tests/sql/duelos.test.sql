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

-- ===========================================================================================
-- RPCs de vaga: duel_claim_seat, duel_respond_seat e a interna duel_refresh_status
-- (supabase/migrations/20261215120200_duelos_seat_rpcs.sql, aplicada pelo harness)
-- ===========================================================================================

-- como expect_state, mas confere a MENSAGEM: as RPCs levantam `raise exception 'DUEL_...'`, e é
-- esse texto que o app lê (o SQLSTATE é sempre P0001)
create function pg_temp.expect_error(stmt text, want text) returns void language plpgsql as $$
declare ok boolean := false;
begin
  begin
    execute stmt;
  exception when others then
    if sqlerrm = want then
      ok := true;
    else
      raise exception 'esperava a exceção %, veio % (SQLSTATE %): %', want, sqlerrm, sqlstate, stmt;
    end if;
  end;
  if not ok then
    raise exception 'deveria ter levantado %: %', want, stmt;
  end if;
end $$;

create function pg_temp.claim_sql(tok text, who text) returns text language sql as
  $$ select format('select * from duel_claim_seat(%L, %L)', tok, pg_temp.u(who)) $$;
create function pg_temp.respond_sql(seat uuid, who text, accept text) returns text language sql as
  $$ select format('select * from duel_respond_seat(%L, %L, %s)', seat, pg_temp.u(who), accept) $$;
-- a vaga (side, seat) do duelo
create function pg_temp.seat_id(d text, sd text, st int) returns uuid language sql as
  $$ select id from duel_seats where duel_id = pg_temp.u(d) and side = sd and seat = st $$;

-- duelo de `padel` com todas as vagas: a A1 é do criador (aceita, sem token) e as outras estão
-- abertas, com token `tok-<duelo>-<lado><vaga>` válido por 72 h
create function pg_temp.mk_duel(d text, fmt text, creator text) returns void language plpgsql as $$
begin
  insert into duels (id, sport, format, created_by) values (pg_temp.u(d), 'padel', fmt, pg_temp.u(creator));
  insert into duel_seats (duel_id, side, seat, role, profile_id, invite_token, status, invited_by, invited_at, expires_at)
  select pg_temp.u(d), x.side, x.seat, x.role,
         case when x.side = 'A' and x.seat = 1 then pg_temp.u(creator) end,
         case when x.side = 'A' and x.seat = 1 then null else 'tok-' || d || '-' || x.side || x.seat end,
         case when x.side = 'A' and x.seat = 1 then 'accepted' else 'open' end,
         case when x.side = 'A' and x.seat = 1 then null else pg_temp.u(creator) end,
         now(),
         case when x.side = 'A' and x.seat = 1 then null else now() + interval '72 hours' end
    from (values ('A', 1, 'captain'), ('A', 2, 'partner'), ('B', 1, 'captain'), ('B', 2, 'partner')) x(side, seat, role)
   where fmt <> 'singles' or x.seat = 1;
end $$;

-- 11 = criador; 12, 13, 14, 17, 18 = jogadores; 15 saiu dos Duelos (left_at); 16 nunca entrou
insert into profiles (id, full_name)
  select pg_temp.u(h), 'Jogador ' || h from unnest(array['11','12','13','14','15','16','17','18']) h;
insert into duel_profiles (profile_id, sports, birth_date, consented_at, terms_version)
  select pg_temp.u(h), array['padel'], '1990-01-01', now(), '2026-12-15'
    from unnest(array['11','12','13','14','15','17','18']) h;
update duel_profiles set left_at = now() where profile_id = pg_temp.u('15');

-- (a) aceite normal: a vaga fica `accepted` e é de quem aceitou, o link morre, e com todas as
-- vagas aceitas o duelo vira `scheduled`
select pg_temp.mk_duel('10', 'singles', '11');
do $$
declare r record;
begin
  select * into r from duel_claim_seat('tok-10-B1', pg_temp.u('12'));
  assert r.duel_id = pg_temp.u('10'), 'devolve o duelo';
  assert r.seat_id = pg_temp.seat_id('10', 'B', 1), 'devolve a vaga';
  assert r.scheduled, 'simples: criador + adversário = todas aceitas';
  assert (select (status, profile_id) from duel_seats where id = r.seat_id) = ('accepted'::text, pg_temp.u('12')),
    'vaga aceita e do jogador';
  assert (select status from duels where id = pg_temp.u('10')) = 'scheduled', 'duelo agendado';
  -- o token do aceite é invalidado: nenhuma vaga volta a responder a ele
  assert not exists (select 1 from duel_seats where invite_token = 'tok-10-B1'), 'token do aceite invalidado';
  assert (select invite_token from duel_seats where id = r.seat_id) is not null, 'o token invalidado continua único e não nulo';
end $$;

-- dupla: só a quarta vaga aceita agenda o duelo (a ordem do aceite não importa)
select pg_temp.mk_duel('20', 'doubles', '11');
do $$
declare r record;
begin
  select * into r from duel_claim_seat('tok-20-A2', pg_temp.u('13'));
  assert not r.scheduled and (select status from duels where id = pg_temp.u('20')) = 'pending_seats', 'falta 2';
  select * into r from duel_claim_seat('tok-20-B1', pg_temp.u('12'));
  assert not r.scheduled and (select status from duels where id = pg_temp.u('20')) = 'pending_seats', 'falta 1';
  select * into r from duel_claim_seat('tok-20-B2', pg_temp.u('14'));
  assert r.scheduled and (select status from duels where id = pg_temp.u('20')) = 'scheduled', 'as 4 aceitas agendam';
  assert (select count(*) from duel_seats where duel_id = pg_temp.u('20') and status = 'accepted') = 4;
end $$;

-- (b) o segundo claim no mesmo token: vaga ocupada (e nada muda)
select pg_temp.expect_error(pg_temp.claim_sql('tok-10-B1', '13'), 'DUEL_SEAT_TAKEN');
do $$ begin
  assert (select profile_id from duel_seats where id = pg_temp.seat_id('10', 'B', 1)) = pg_temp.u('12'),
    'o segundo claim não tira a vaga do primeiro';
end $$;
-- quem aceitou e reabre o próprio link já está no duelo (a tela o leva para o duelo)
select pg_temp.expect_error(pg_temp.claim_sql('tok-10-B1', '12'), 'DUEL_ALREADY_IN');

-- (c) vencido: expires_at no passado, status `expired` ou sem prazo (sem prazo não vale)
select pg_temp.mk_duel('31', 'doubles', '11');
update duel_seats set expires_at = now() - interval '1 minute' where id = pg_temp.seat_id('31', 'A', 2);
update duel_seats set status = 'expired' where id = pg_temp.seat_id('31', 'B', 1);
update duel_seats set expires_at = null where id = pg_temp.seat_id('31', 'B', 2);
select pg_temp.expect_error(pg_temp.claim_sql('tok-31-A2', '12'), 'DUEL_SEAT_EXPIRED');
select pg_temp.expect_error(pg_temp.claim_sql('tok-31-B1', '12'), 'DUEL_SEAT_EXPIRED');
select pg_temp.expect_error(pg_temp.claim_sql('tok-31-B2', '12'), 'DUEL_SEAT_EXPIRED');
do $$ begin
  assert (select count(*) from duel_seats where duel_id = pg_temp.u('31') and profile_id is null) = 3,
    'vaga vencida segue sem dono';
  assert (select status from duel_seats where id = pg_temp.seat_id('31', 'A', 2)) = 'open', 'e não é alterada';
end $$;

-- (d) quem já tem outra vaga do duelo: aceita antes OU convidada por busca (profile_id já gravado)
select pg_temp.mk_duel('40', 'doubles', '11');
do $$ begin perform duel_claim_seat('tok-40-A2', pg_temp.u('12')); end $$;
select pg_temp.expect_error(pg_temp.claim_sql('tok-40-B1', '12'), 'DUEL_ALREADY_IN');
update duel_seats set profile_id = pg_temp.u('13'), status = 'invited' where id = pg_temp.seat_id('40', 'B', 2);
select pg_temp.expect_error(pg_temp.claim_sql('tok-40-B1', '13'), 'DUEL_ALREADY_IN');
-- vaga convidada por busca tem dono: o token dela não serve a outra pessoa
select pg_temp.expect_error(pg_temp.claim_sql('tok-40-B2', '14'), 'DUEL_SEAT_TAKEN');
do $$ begin
  assert (select profile_id from duel_seats where id = pg_temp.seat_id('40', 'B', 1)) is null, 'B1 segue aberta';
  assert (select (profile_id, status) from duel_seats where id = pg_temp.seat_id('40', 'B', 2)) = (pg_temp.u('13'), 'invited'::text),
    'o convite por busca não foi tomado';
end $$;

-- (e) o criador não aceita o próprio desafio, nem a vaga do próprio parceiro
select pg_temp.mk_duel('50', 'singles', '11');
select pg_temp.expect_error(pg_temp.claim_sql('tok-50-B1', '11'), 'DUEL_SELF_CHALLENGE');
select pg_temp.mk_duel('51', 'doubles', '11');
select pg_temp.expect_error(pg_temp.claim_sql('tok-51-A2', '11'), 'DUEL_SELF_CHALLENGE');
do $$ begin
  assert (select count(*) from duel_seats where duel_id in (pg_temp.u('50'), pg_temp.u('51')) and profile_id is null) = 4,
    'nada foi ocupado';
end $$;

-- token que não existe (ou não veio)
select pg_temp.expect_error(pg_temp.claim_sql('tok-nao-existe', '12'), 'DUEL_SEAT_NOT_FOUND');
select pg_temp.expect_error(pg_temp.claim_sql('', '12'), 'DUEL_SEAT_NOT_FOUND');
select pg_temp.expect_error(format('select * from duel_claim_seat(null, %L)', pg_temp.u('12')), 'DUEL_SEAT_NOT_FOUND');

-- duelo cancelado ou expirado não aceita mais ninguém
select pg_temp.mk_duel('60', 'singles', '11');
update duels set status = 'cancelled' where id = pg_temp.u('60');
select pg_temp.mk_duel('61', 'singles', '11');
update duels set status = 'expired' where id = pg_temp.u('61');
select pg_temp.expect_error(pg_temp.claim_sql('tok-60-B1', '12'), 'DUEL_NOT_JOINABLE');
select pg_temp.expect_error(pg_temp.claim_sql('tok-61-B1', '12'), 'DUEL_NOT_JOINABLE');
do $$ begin
  assert (select count(*) from duel_seats where duel_id in (pg_temp.u('60'), pg_temp.u('61')) and profile_id is null) = 2;
  assert (select status from duels where id = pg_temp.u('60')) = 'cancelled', 'cancelado segue cancelado';
end $$;

-- sem perfil ativo nos Duelos (nunca entrou, saiu, ou nem veio o perfil): PROFILE_REQUIRED
select pg_temp.mk_duel('70', 'singles', '11');
select pg_temp.expect_error(pg_temp.claim_sql('tok-70-B1', '16'), 'DUEL_PROFILE_REQUIRED');
select pg_temp.expect_error(pg_temp.claim_sql('tok-70-B1', '15'), 'DUEL_PROFILE_REQUIRED');
select pg_temp.expect_error('select * from duel_claim_seat(''tok-70-B1'', null)', 'DUEL_PROFILE_REQUIRED');
do $$ begin
  assert (select profile_id from duel_seats where id = pg_temp.seat_id('70', 'B', 1)) is null, 'nada foi ocupado';
end $$;

-- vaga `invited` sem dono (link já enviado) é tão aceitável quanto a `open`
select pg_temp.mk_duel('71', 'singles', '11');
update duel_seats set status = 'invited' where id = pg_temp.seat_id('71', 'B', 1);
do $$
declare r record;
begin
  select * into r from duel_claim_seat('tok-71-B1', pg_temp.u('12'));
  assert r.scheduled and (select status from duel_seats where id = r.seat_id) = 'accepted';
end $$;

-- profile_id nulo significa "aberta" E "jogador removido" (`on delete set null`): a vaga aceita
-- de quem apagou a conta NUNCA volta a ser reclamável, nem pelo token invalidado nem por um
-- token que sobrou (o filtro de status sozinho já a protege)
select pg_temp.mk_duel('80', 'doubles', '11');
do $$ begin perform duel_claim_seat('tok-80-A2', pg_temp.u('17')); end $$;
delete from profiles where id = pg_temp.u('17');
do $$ begin
  assert (select (profile_id is null, status) from duel_seats where id = pg_temp.seat_id('80', 'A', 2)) = (true, 'accepted'::text),
    'vaga do jogador removido: sem perfil, aceita';
end $$;
select pg_temp.expect_error(pg_temp.claim_sql('tok-80-A2', '12'), 'DUEL_SEAT_TAKEN');
update duel_seats set invite_token = 'tok-80-A2' where id = pg_temp.seat_id('80', 'A', 2);
select pg_temp.expect_error(pg_temp.claim_sql('tok-80-A2', '12'), 'DUEL_SEAT_TAKEN');
do $$ begin
  assert (select (profile_id is null, status) from duel_seats where id = pg_temp.seat_id('80', 'A', 2)) = (true, 'accepted'::text),
    'a vaga do removido não foi ocupada';
  -- e com uma vaga aceita SEM jogador o duelo não agenda, mesmo com as outras três ocupadas
  perform duel_claim_seat('tok-80-B1', pg_temp.u('12'));
  assert not (select scheduled from duel_claim_seat('tok-80-B2', pg_temp.u('13'))), 'vaga de removido não conta como aceita';
  assert (select status from duels where id = pg_temp.u('80')) = 'pending_seats';
end $$;

-- duel_refresh_status (interna): verdadeiro só quando o duelo está agendado depois da chamada
do $$ begin
  assert not duel_refresh_status(pg_temp.u('80')), 'com vaga de removido: não agenda';
  assert duel_refresh_status(pg_temp.u('10')), 'duelo já agendado: verdadeiro';
  assert not duel_refresh_status(pg_temp.u('60')), 'cancelado: falso';
  assert (select status from duels where id = pg_temp.u('60')) = 'cancelled', 'e não muda o status';
  assert not duel_refresh_status(pg_temp.u('50')), 'com vaga aberta: falso';
  assert not duel_refresh_status(pg_temp.u('99')), 'duelo que não existe: falso';
end $$;
-- só agenda com o número de vagas do formato: uma dupla com duas vagas (montagem incompleta)
-- não vira scheduled só porque as duas existentes foram aceitas
insert into duels (id, sport, format, created_by) values (pg_temp.u('81'), 'padel', 'doubles', pg_temp.u('11'));
insert into duel_seats (duel_id, side, seat, role, profile_id, status) values
  (pg_temp.u('81'), 'A', 1, 'captain', pg_temp.u('11'), 'accepted'),
  (pg_temp.u('81'), 'B', 1, 'captain', pg_temp.u('12'), 'accepted');
do $$ begin
  assert not duel_refresh_status(pg_temp.u('81')), 'dupla com 2 vagas não agenda';
end $$;

-- (g) duel_respond_seat: recusar deixa a vaga `declined` e o duelo em `pending_seats`
select pg_temp.mk_duel('90', 'doubles', '11');
update duel_seats set profile_id = pg_temp.u('12'), status = 'invited' where id = pg_temp.seat_id('90', 'B', 1);
-- só a vaga CONVIDADA e DA PESSOA responde: outra pessoa e vaga que não existe são "não encontrada"
select pg_temp.expect_error(pg_temp.respond_sql(pg_temp.seat_id('90', 'B', 1), '13', 'false'), 'DUEL_SEAT_NOT_FOUND');
select pg_temp.expect_error(pg_temp.respond_sql(pg_temp.u('99'), '12', 'false'), 'DUEL_SEAT_NOT_FOUND');
select pg_temp.expect_error(pg_temp.respond_sql(pg_temp.seat_id('90', 'A', 2), '12', 'false'), 'DUEL_SEAT_NOT_FOUND');
select pg_temp.expect_error(pg_temp.respond_sql(pg_temp.seat_id('90', 'B', 1), '12', 'null'), 'DUEL_ANSWER_REQUIRED');
do $$ begin
  assert (select status from duel_seats where id = pg_temp.seat_id('90', 'B', 1)) = 'invited', 'tentativas inválidas não mexem na vaga';
end $$;
do $$
declare r record;
begin
  select * into r from duel_respond_seat(pg_temp.seat_id('90', 'B', 1), pg_temp.u('12'), false);
  assert r.duel_id = pg_temp.u('90') and not r.scheduled, 'recusa devolve o duelo e scheduled falso';
  assert (select status from duel_seats where id = pg_temp.seat_id('90', 'B', 1)) = 'declined', 'vaga recusada';
  assert (select status from duels where id = pg_temp.u('90')) = 'pending_seats', 'duelo segue esperando vagas';
end $$;
-- já respondida: não há mais convite pendente (nem por token, a vaga recusada não é reclamável)
select pg_temp.expect_error(pg_temp.respond_sql(pg_temp.seat_id('90', 'B', 1), '12', 'true'), 'DUEL_SEAT_NOT_FOUND');
select pg_temp.expect_error(pg_temp.claim_sql('tok-90-B1', '13'), 'DUEL_SEAT_TAKEN');

-- a vaga recusada REABRE pelo app (features/duelos/duelActions.ts, createSeatLink): um update guardado
-- pelo estado lido (`declined` + quem recusou) a devolve aberta, sem dono, com token e prazo novos.
-- As RPCs aceitam a vaga reaberta como qualquer outra: outra pessoa reclama pelo link novo, e o
-- token antigo continua morto.
do $$
declare n int;
begin
  update duel_seats
     set status = 'open', profile_id = null, invite_token = 'tok-90-B1-novo',
         invited_by = pg_temp.u('11'), invited_at = now(), expires_at = now() + interval '72 hours'
   where id = pg_temp.seat_id('90', 'B', 1) and duel_id = pg_temp.u('90')
     and status = 'declined' and profile_id = pg_temp.u('12');
  get diagnostics n = row_count;
  assert n = 1, 'reabre a vaga recusada';
end $$;
select pg_temp.expect_error(pg_temp.claim_sql('tok-90-B1', '13'), 'DUEL_SEAT_NOT_FOUND');
do $$
declare r record;
begin
  select * into r from duel_claim_seat('tok-90-B1-novo', pg_temp.u('13'));
  assert r.seat_id = pg_temp.seat_id('90', 'B', 1) and not r.scheduled, 'terceiro jogador fica com a vaga reaberta';
  assert (select profile_id from duel_seats where id = pg_temp.seat_id('90', 'B', 1)) = pg_temp.u('13');
  assert (select status from duel_seats where id = pg_temp.seat_id('90', 'B', 1)) = 'accepted';
end $$;

-- aceitar: com todas as vagas aceitas o duelo agenda; só o último aceite agenda
select pg_temp.mk_duel('91', 'singles', '11');
update duel_seats set profile_id = pg_temp.u('12'), status = 'invited' where id = pg_temp.seat_id('91', 'B', 1);
do $$
declare r record;
begin
  select * into r from duel_respond_seat(pg_temp.seat_id('91', 'B', 1), pg_temp.u('12'), true);
  assert r.duel_id = pg_temp.u('91') and r.scheduled, 'aceite que completa o duelo agenda';
  assert (select status from duel_seats where id = pg_temp.seat_id('91', 'B', 1)) = 'accepted';
  assert (select status from duels where id = pg_temp.u('91')) = 'scheduled';
  -- a vaga convidada por busca também carregava o token do link: o aceite o invalida
  assert not exists (select 1 from duel_seats where invite_token = 'tok-91-B1'), 'token invalidado no aceite';
end $$;
select pg_temp.expect_error(pg_temp.respond_sql(pg_temp.seat_id('91', 'B', 1), '12', 'true'), 'DUEL_SEAT_NOT_FOUND');
select pg_temp.mk_duel('92', 'doubles', '11');
update duel_seats set profile_id = pg_temp.u('13'), status = 'invited' where id = pg_temp.seat_id('92', 'A', 2);
do $$ begin
  assert not (select scheduled from duel_respond_seat(pg_temp.seat_id('92', 'A', 2), pg_temp.u('13'), true)),
    'faltam três vagas: não agenda';
  assert (select status from duels where id = pg_temp.u('92')) = 'pending_seats';
end $$;

-- convite vencido (prazo ou status), duelo cancelado e quem saiu dos Duelos
select pg_temp.mk_duel('93', 'doubles', '11');
update duel_seats set profile_id = pg_temp.u('12'), status = 'invited', expires_at = now() - interval '1 minute'
  where id = pg_temp.seat_id('93', 'B', 1);
update duel_seats set profile_id = pg_temp.u('13'), status = 'expired' where id = pg_temp.seat_id('93', 'B', 2);
select pg_temp.expect_error(pg_temp.respond_sql(pg_temp.seat_id('93', 'B', 1), '12', 'true'), 'DUEL_SEAT_EXPIRED');
select pg_temp.expect_error(pg_temp.respond_sql(pg_temp.seat_id('93', 'B', 2), '13', 'true'), 'DUEL_SEAT_EXPIRED');
select pg_temp.mk_duel('94', 'singles', '11');
update duel_seats set profile_id = pg_temp.u('12'), status = 'invited' where id = pg_temp.seat_id('94', 'B', 1);
update duels set status = 'cancelled' where id = pg_temp.u('94');
select pg_temp.expect_error(pg_temp.respond_sql(pg_temp.seat_id('94', 'B', 1), '12', 'true'), 'DUEL_NOT_JOINABLE');
select pg_temp.mk_duel('95', 'singles', '11');
update duel_seats set profile_id = pg_temp.u('15'), status = 'invited' where id = pg_temp.seat_id('95', 'B', 1);
select pg_temp.expect_error(pg_temp.respond_sql(pg_temp.seat_id('95', 'B', 1), '15', 'true'), 'DUEL_PROFILE_REQUIRED');
do $$ begin
  assert (select status from duel_seats where id = pg_temp.seat_id('93', 'B', 1)) = 'invited', 'vencido não é aceito';
  assert (select status from duel_seats where id = pg_temp.seat_id('94', 'B', 1)) = 'invited', 'cancelado não é aceito';
  assert (select status from duel_seats where id = pg_temp.seat_id('95', 'B', 1)) = 'invited', 'sem perfil não é aceito';
  -- recusar não exige estar nos Duelos: quem saiu ainda pode dizer não
  perform duel_respond_seat(pg_temp.seat_id('95', 'B', 1), pg_temp.u('15'), false);
  assert (select status from duel_seats where id = pg_temp.seat_id('95', 'B', 1)) = 'declined';
end $$;
-- reabrir por BUSCA (inviteSeatBySearch): a recusada vira `invited` com o novo alvo e prazo novo,
-- e o novo alvo aceita pela RPC de sempre (singles: o duelo agenda)
do $$
declare r record;
begin
  update duel_seats
     set status = 'invited', profile_id = pg_temp.u('12'), invited_by = pg_temp.u('11'),
         invited_at = now(), expires_at = now() + interval '72 hours'
   where id = pg_temp.seat_id('95', 'B', 1) and status = 'declined' and profile_id = pg_temp.u('15');
  select * into r from duel_respond_seat(pg_temp.seat_id('95', 'B', 1), pg_temp.u('12'), true);
  assert r.duel_id = pg_temp.u('95') and r.scheduled, 'vaga reaberta por busca aceita e agenda';
end $$;

-- as três funções: security definer, search_path fixo e EXECUTE só do dono. O stub dá EXECUTE a
-- anon/authenticated por padrão (como o Supabase), então um `revoke` que faltasse apareceria aqui.
do $$
declare f text;
begin
  foreach f in array array['duel_claim_seat(text, uuid)', 'duel_respond_seat(uuid, uuid, boolean)',
                           'duel_refresh_status(uuid)'] loop
    assert (select prosecdef from pg_proc where oid = f::regprocedure), f || ' não é security definer';
    assert (select proconfig from pg_proc where oid = f::regprocedure) @> array['search_path=public'],
      f || ' sem search_path = public';
    assert not has_function_privilege('anon', f, 'execute'), 'anon executa ' || f;
    assert not has_function_privilege('authenticated', f, 'execute'), 'authenticated executa ' || f;
    assert not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                        where p.oid = f::regprocedure and a.grantee = 0),
      'PUBLIC executa ' || f;
  end loop;
end $$;
set role authenticated;
do $$
begin
  begin
    perform duel_claim_seat('tok-50-B1', '00000000-0000-0000-0000-000000000012');
    assert false, 'authenticated chamou duel_claim_seat';
  exception when insufficient_privilege then null; end;
  begin
    perform duel_respond_seat('00000000-0000-0000-0000-000000000099', '00000000-0000-0000-0000-000000000012', true);
    assert false, 'authenticated chamou duel_respond_seat';
  exception when insufficient_privilege then null; end;
  begin
    perform duel_refresh_status('00000000-0000-0000-0000-000000000050');
    assert false, 'authenticated chamou duel_refresh_status';
  exception when insufficient_privilege then null; end;
end $$;
set role anon;
do $$
begin
  begin
    perform duel_claim_seat('tok-50-B1', '00000000-0000-0000-0000-000000000012');
    assert false, 'anon chamou duel_claim_seat';
  exception when insufficient_privilege then null; end;
  begin
    perform duel_respond_seat('00000000-0000-0000-0000-000000000099', '00000000-0000-0000-0000-000000000012', true);
    assert false, 'anon chamou duel_respond_seat';
  exception when insufficient_privilege then null; end;
  begin
    perform duel_refresh_status('00000000-0000-0000-0000-000000000050');
    assert false, 'anon chamou duel_refresh_status';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  assert (select profile_id from duel_seats where id = pg_temp.seat_id('50', 'B', 1)) is null, 'as chamadas barradas não ocuparam nada';
end $$;

-- (f) CORRIDAS. Um .test.sql não abre sessões, então `\!` dispara dois `psql` de verdade em
-- paralelo (`&` + `wait` num único comando), cada um uma conexão própria, e o teste confere o
-- estado FINAL, nunca o tempo: valer só um desfecho é verdade para qualquer intercalação.
-- O roteiro de cada sessão é duelos.race.sql: as duas só tentam depois que AS DUAS chegaram
-- (largada conjunta) e quem ganha segura a transação aberta por 0,3 s, então quem perde bate
-- no bloqueio e espera, em vez de só rodar depois. Precisa do ambiente do tests/sql/run.sh.
\getenv race_psql PSQL
\if :{?race_psql}
\else
  do $$ begin raise exception 'rode pelo tests/sql/run.sh (PSQL, SQL_DIR e PGHOST/PGPORT/PGUSER/PGDATABASE exportados)'; end $$;
\endif

create table race_ready (run text not null, profile_id uuid not null);
create table race_log (run text not null, profile_id uuid not null, outcome text not null);
create function race_wait_ready(p_run text, p_n int) returns void language plpgsql as $$
declare t0 timestamptz := clock_timestamp();
begin
  -- cada comando do laço enxerga o que a outra sessão já gravou (read committed)
  while (select count(*) from race_ready where run = p_run) < p_n loop
    if clock_timestamp() - t0 > interval '20 seconds' then
      raise exception 'a outra sessão da corrida % não chegou', p_run;
    end if;
    perform pg_sleep(0.01);
  end loop;
end $$;
create function race_claim(p_run text, p_token text, p_profile uuid) returns void language plpgsql as $$
begin
  begin
    perform duel_claim_seat(p_token, p_profile);
    perform pg_sleep(0.3);
    insert into race_log values (p_run, p_profile, 'ok');
  exception when others then
    insert into race_log values (p_run, p_profile, sqlerrm);
  end;
end $$;

-- 1) o MESMO link ao mesmo tempo: exatamente uma pessoa fica com a vaga, a outra recebe TAKEN
select pg_temp.mk_duel('a2', 'singles', '11');
\! "$PSQL" -X -q -o /dev/null -v ON_ERROR_STOP=1 -v run=mesmo-link -v token=tok-a2-B1 -v who=00000000-0000-0000-0000-000000000012 -f "$SQL_DIR/duelos.race.sql" & "$PSQL" -X -q -o /dev/null -v ON_ERROR_STOP=1 -v run=mesmo-link -v token=tok-a2-B1 -v who=00000000-0000-0000-0000-000000000013 -f "$SQL_DIR/duelos.race.sql" & wait
do $$ begin
  assert (select count(*) from race_ready where run = 'mesmo-link') = 2, 'as duas sessões largaram';
  assert (select count(*) from race_log where run = 'mesmo-link') = 2, 'as duas sessões terminaram';
  assert (select count(*) from race_log where run = 'mesmo-link' and outcome = 'ok') = 1, 'exatamente uma venceu';
  assert (select count(*) from race_log where run = 'mesmo-link' and outcome = 'DUEL_SEAT_TAKEN') = 1, 'a outra recebeu TAKEN';
  assert (select count(*) from duel_seats where duel_id = pg_temp.u('a2') and status = 'accepted'
                                            and profile_id in (pg_temp.u('12'), pg_temp.u('13'))) = 1,
    'exatamente uma vaga aceita entre os dois';
  assert (select profile_id from race_log where run = 'mesmo-link' and outcome = 'ok')
       = (select profile_id from duel_seats where duel_id = pg_temp.u('a2') and side = 'B'),
    'quem a corrida diz que ganhou é o dono da vaga';
  assert (select status from duels where id = pg_temp.u('a2')) = 'scheduled';
end $$;

-- 2) DUAS vagas diferentes do mesmo duelo ao mesmo tempo, as duas últimas: o duelo tem de acabar
-- agendado. Sem o lock do duelo cada sessão não enxergaria a vaga da outra (ainda não gravada) e
-- as duas deixariam o duelo em pending_seats com as quatro vagas aceitas.
select pg_temp.mk_duel('a3', 'doubles', '11');
do $$ begin perform duel_claim_seat('tok-a3-A2', pg_temp.u('13')); end $$;
\! "$PSQL" -X -q -o /dev/null -v ON_ERROR_STOP=1 -v run=ultimas-vagas -v token=tok-a3-B1 -v who=00000000-0000-0000-0000-000000000012 -f "$SQL_DIR/duelos.race.sql" & "$PSQL" -X -q -o /dev/null -v ON_ERROR_STOP=1 -v run=ultimas-vagas -v token=tok-a3-B2 -v who=00000000-0000-0000-0000-000000000014 -f "$SQL_DIR/duelos.race.sql" & wait
do $$ begin
  assert (select count(*) from race_log where run = 'ultimas-vagas' and outcome = 'ok') = 2, 'as duas aceitaram';
  assert (select count(*) from duel_seats where duel_id = pg_temp.u('a3') and status = 'accepted') = 4;
  assert (select status from duels where id = pg_temp.u('a3')) = 'scheduled', 'o último aceite agendou o duelo';
end $$;
drop function race_claim(text, text, uuid);
drop function race_wait_ready(text, int);
drop table race_log, race_ready;

-- rodar a migração de novo não muda nada (idempotente): as RPCs seguem fechadas e funcionando
\ir ../../supabase/migrations/20261215120200_duelos_seat_rpcs.sql
do $$
declare f text;
begin
  foreach f in array array['duel_claim_seat(text, uuid)', 'duel_respond_seat(uuid, uuid, boolean)',
                           'duel_refresh_status(uuid)'] loop
    assert not has_function_privilege('anon', f, 'execute') and not has_function_privilege('authenticated', f, 'execute'),
      'revoke perdido ao reaplicar ' || f;
  end loop;
end $$;
select pg_temp.expect_error(pg_temp.claim_sql('tok-10-B1', '13'), 'DUEL_SEAT_TAKEN');

-- ===========================================================================================
-- RPCs de placar e pontos: duel_submit_result, duel_confirm_result, duel_contest_result
-- (supabase/migrations/20261215120300_duelos_result_rpcs.sql, aplicada pelo harness)
-- ===========================================================================================

-- Ids desta seção num espaço próprio (quarto grupo 0003): `x('01')` a `x('2f')` são pessoas e
-- `x('40')` em diante são duelos. Cada cenário usa pessoas próprias para o teto por par e o
-- ranking de um não contaminarem o outro.
create function pg_temp.x(h text) returns uuid language sql immutable as
  $$ select ('00000000-0000-0000-0003-0000000000' || h)::uuid $$;
insert into profiles (id, full_name)
  select pg_temp.x(lpad(to_hex(i), 2, '0')), 'Placar ' || i from generate_series(1, 47) i;

-- duelo JÁ AGENDADO (todas as vagas aceitas), direto na tabela: a posse da vaga é da seção
-- anterior. a2/b2 nulos = simples.
create function pg_temp.mk_match(d text, fmt text, ranked boolean, sport text,
                                 a1 text, a2 text, b1 text, b2 text) returns void language plpgsql as $$
begin
  insert into duels (id, sport, format, ranked, created_by, status)
    values (pg_temp.x(d), sport, fmt, ranked, pg_temp.x(a1), 'scheduled');
  insert into duel_seats (duel_id, side, seat, role, profile_id, status)
  select pg_temp.x(d), v.side, v.seat, v.role, pg_temp.x(v.who), 'accepted'
    from (values ('A', 1, 'captain', a1), ('A', 2, 'partner', a2),
                 ('B', 1, 'captain', b1), ('B', 2, 'partner', b2)) v(side, seat, role, who)
   where v.who is not null;
end $$;
create function pg_temp.submit_sql(d text, who text, sa int, sb int) returns text language sql as
  $$ select format('select duel_submit_result(%L, %L, %s, %s)', pg_temp.x(d), pg_temp.x(who), sa, sb) $$;
create function pg_temp.confirm_sql(d text, who text, at timestamptz) returns text language sql as
  $$ select format('select * from duel_confirm_result(%L, %L, %L)', pg_temp.x(d), pg_temp.x(who), at) $$;
create function pg_temp.contest_sql(d text, who text) returns text language sql as
  $$ select format('select duel_contest_result(%L, %L)', pg_temp.x(d), pg_temp.x(who)) $$;
-- lança o placar pela RPC e abre a janela de confirmação até depois de `at`: os cenários usam
-- datas de 2027 (p_now explícito), e o `confirm_by` da RPC é now() + 72 h
create function pg_temp.submit_until(d text, who text, sa int, sb int, at timestamptz) returns void language plpgsql as $$
begin
  execute pg_temp.submit_sql(d, who, sa, sb);
  update duel_results set confirm_by = at + interval '1 hour' where duel_id = pg_temp.x(d);
end $$;
-- o que o extrato diz de (duelo, pessoa): pontos, motivo, capped e o início da temporada
create function pg_temp.pt(d text, who text) returns text language sql as $$
  select dp.points || '/' || dp.reason || '/' || dp.capped || '/' || s.starts_on
    from duel_points dp join duel_seasons s on s.id = dp.season_id
   where dp.duel_id = pg_temp.x(d) and dp.profile_id = pg_temp.x(who) $$;
-- o cache: pontos/vitórias/derrotas de uma pessoa (esporte, formato, temporada pelo início)
create function pg_temp.st(who text, sport text, fmt text, season date) returns text language sql as $$
  select ds.points || '/' || ds.wins || '/' || ds.losses
    from duel_standings ds join duel_seasons s on s.id = ds.season_id
   where ds.profile_id = pg_temp.x(who) and ds.sport = sport and ds.format = fmt and s.starts_on = season $$;

-- ---------- duel_submit_result ----------
-- só duelo AGENDADO recebe placar: com vaga aberta, ou inexistente, NOT_SCHEDULED
select pg_temp.mk_match('7e', 'singles', true, 'padel', '01', null, '02', null);
update duels set status = 'pending_seats' where id = pg_temp.x('7e');
select pg_temp.expect_error(pg_temp.submit_sql('7e', '01', 6, 3), 'DUEL_NOT_SCHEDULED');
select pg_temp.expect_error(pg_temp.submit_sql('7f', '01', 6, 3), 'DUEL_NOT_SCHEDULED');
select pg_temp.mk_match('40', 'singles', true, 'padel', '01', null, '02', null);
-- quem não é jogador do duelo (ou não veio) não lança
select pg_temp.expect_error(pg_temp.submit_sql('40', '03', 6, 3), 'DUEL_NOT_A_PLAYER');
select pg_temp.expect_error(format('select duel_submit_result(%L, null, 6, 3)', pg_temp.x('40')), 'DUEL_NOT_A_PLAYER');
-- placar empatado, negativo ou faltando
select pg_temp.expect_error(pg_temp.submit_sql('40', '01', 4, 4), 'DUEL_SCORE_TIE');
select pg_temp.expect_error(pg_temp.submit_sql('40', '01', -1, 3), 'DUEL_SCORE_INVALID');
select pg_temp.expect_error(format('select duel_submit_result(%L, %L, null, 3)', pg_temp.x('40'), pg_temp.x('01')), 'DUEL_SCORE_INVALID');
do $$ begin
  assert not exists (select 1 from duel_results where duel_id = pg_temp.x('40')), 'placar recusado não grava';
  assert (select status from duels where id = pg_temp.x('40')) = 'scheduled';
end $$;
-- lançado: resultado pendente por 72 h, o LADO de quem lançou gravado, duelo aguardando
select pg_temp.expect_error(pg_temp.confirm_sql('40', '02', now()), 'DUEL_NOT_AWAITING'); -- ainda sem placar
do $$
declare r record;
begin
  perform duel_submit_result(pg_temp.x('40'), pg_temp.x('01'), 6, 3);
  select * into r from duel_results where duel_id = pg_temp.x('40');
  assert r.status = 'pending' and r.score_a = 6 and r.score_b = 3, 'resultado pendente com o placar';
  assert r.submitted_by = pg_temp.x('01') and r.submitted_side = 'A', 'quem lançou e o lado dele';
  assert r.confirm_by = now() + interval '72 hours', 'confirmação em 72 h';
  assert r.confirmed_by is null and r.resolved_at is null;
  assert (select status from duels where id = pg_temp.x('40')) = 'awaiting_confirmation';
end $$;
-- segundo lançamento: o duelo não está mais agendado
select pg_temp.expect_error(pg_temp.submit_sql('40', '02', 3, 6), 'DUEL_NOT_SCHEDULED');
do $$ begin
  assert (select (score_a, score_b, submitted_by) from duel_results where duel_id = pg_temp.x('40'))
       = (6, 3, pg_temp.x('01')), 'o segundo lançamento não sobrescreve o primeiro';
end $$;
-- quem não está no duelo nem confirma nem contesta
select pg_temp.expect_error(pg_temp.confirm_sql('40', '03', now()), 'DUEL_NOT_A_PLAYER');
select pg_temp.expect_error(pg_temp.contest_sql('40', '03'), 'DUEL_NOT_A_PLAYER');
select pg_temp.expect_error(pg_temp.confirm_sql('7f', '02', now()), 'DUEL_NOT_AWAITING');

-- ---------- (a) vitória 12 e derrota 3, para os dois lados ----------
-- 40: A (01) vence 6x3, confirmado por B (02) em fev/2027
do $$
declare n int; v_p int; v_c boolean;
begin
  update duel_results set confirm_by = '2027-02-10 16:00+00' where duel_id = pg_temp.x('40');
  select count(*) into n from duel_confirm_result(pg_temp.x('40'), pg_temp.x('02'), '2027-02-10 15:00+00');
  assert n = 2, 'devolve uma linha por jogador';
  select c.points, c.capped into v_p, v_c from duel_confirm_result(pg_temp.x('40'), pg_temp.x('02'), '2027-02-10 15:00+00') c;
  assert v_p is null, 'a segunda chamada devolve zero linhas';
  assert pg_temp.pt('40', '01') = '12/win/false/2027-01-01', 'vencedor: ' || coalesce(pg_temp.pt('40', '01'), 'nada');
  assert pg_temp.pt('40', '02') = '3/loss/false/2027-01-01', 'perdedor: ' || coalesce(pg_temp.pt('40', '02'), 'nada');
  assert (select ends_on from duel_seasons where starts_on = '2027-01-01') = '2027-03-31', 'trimestre jan–mar';
  assert pg_temp.st('01', 'padel', 'singles', '2027-01-01') = '12/1/0';
  assert pg_temp.st('02', 'padel', 'singles', '2027-01-01') = '3/0/1';
  assert (select (status, confirmed_by, resolved_at) from duel_results where duel_id = pg_temp.x('40'))
       = ('confirmed'::text, pg_temp.x('02'), '2027-02-10 15:00+00'::timestamptz), 'resultado confirmado';
  assert (select status from duels where id = pg_temp.x('40')) = 'finished';
end $$;
-- o lado B vence (placar 4x6), lançado por B e confirmado por A
select pg_temp.mk_match('41', 'singles', true, 'padel', '03', null, '04', null);
select pg_temp.submit_until('41', '04', 4, 6, '2027-02-10 15:00+00');
do $$
declare r record;
begin
  for r in select * from duel_confirm_result(pg_temp.x('41'), pg_temp.x('03'), '2027-02-10 15:00+00') loop
    assert (r.profile_id, r.points, r.capped) in ((pg_temp.x('04'), 12, false), (pg_temp.x('03'), 3, false)),
      'linha devolvida ' || r::text;
  end loop;
  assert pg_temp.pt('41', '04') = '12/win/false/2027-01-01';
  assert pg_temp.pt('41', '03') = '3/loss/false/2027-01-01';
end $$;

-- ---------- (b) bônus +4 só sobre lado de média MAIOR ----------
-- tênis simples no 1º tri de 2027: 05 tem 30 pontos, 06 tem 10
insert into duel_standings (season_id, profile_id, sport, format, points, wins, losses)
  select s.id, pg_temp.x(v.who), 'tenis', 'singles', v.pts, 1, 0
    from duel_seasons s, (values ('05', 30), ('06', 10)) v(who, pts) where s.starts_on = '2027-01-01';
select pg_temp.mk_match('42', 'singles', true, 'tenis', '05', null, '06', null);
select pg_temp.submit_until('42', '06', 3, 6, '2027-02-11 15:00+00');
select duel_confirm_result(pg_temp.x('42'), pg_temp.x('05'), '2027-02-11 15:00+00');
do $$ begin
  assert pg_temp.pt('42', '06') = '16/win/false/2027-01-01', '06 (10) venceu 05 (30): 12 + 4';
  assert pg_temp.pt('42', '05') = '3/loss/false/2027-01-01', 'derrota não tem bônus';
  assert pg_temp.st('06', 'tenis', 'singles', '2027-01-01') = '26/2/0';
  assert pg_temp.st('05', 'tenis', 'singles', '2027-01-01') = '33/1/1';
end $$;
-- agora 05 (33) vence 06 (26): média do adversário MENOR, sem bônus
select pg_temp.mk_match('43', 'singles', true, 'tenis', '05', null, '06', null);
select pg_temp.submit_until('43', '05', 6, 1, '2027-02-11 16:00+00');
select duel_confirm_result(pg_temp.x('43'), pg_temp.x('06'), '2027-02-11 16:00+00');
do $$ begin
  assert pg_temp.pt('43', '05') = '12/win/false/2027-01-01', 'sobre média menor: só os 12';
  assert pg_temp.pt('43', '06') = '3/loss/false/2027-01-01';
end $$;
-- média IGUAL também não dá bônus (os dois sem linha = 0 x 0): já coberto em (a), 12 sem bônus

-- ---------- (c) amistoso não pontua ----------
select pg_temp.mk_match('44', 'singles', false, 'padel', '07', null, '08', null);
select pg_temp.submit_until('44', '07', 6, 0, '2027-02-12 15:00+00');
do $$
declare n int;
begin
  select count(*) into n from duel_confirm_result(pg_temp.x('44'), pg_temp.x('08'), '2027-02-12 15:00+00');
  assert n = 0, 'amistoso não devolve pontos';
  assert not exists (select 1 from duel_points where duel_id = pg_temp.x('44')), 'amistoso não grava extrato';
  assert not exists (select 1 from duel_standings where profile_id in (pg_temp.x('07'), pg_temp.x('08'))),
    'amistoso não mexe no ranking';
  assert (select status from duel_results where duel_id = pg_temp.x('44')) = 'confirmed';
  assert (select status from duels where id = pg_temp.x('44')) = 'finished', 'mas o duelo vale no retrospecto';
end $$;

-- ---------- (d) teto por par: 3 duelos valendo no mês BRT, o 4º grava capped ----------
-- 09 x 0a. Duelos anteriores, direto na tabela, com resolved_at explícito. Contam: os duelos
-- `finished` + `ranked` + confirmados, com os dois em lados OPOSTOS, no mês de fevereiro em BRT.
create function pg_temp.prior(d text, ranked boolean, dstatus text, rstatus text, resolved timestamptz,
                              a1 text, a2 text, b1 text, b2 text) returns void language plpgsql as $$
begin
  perform pg_temp.mk_match(d, case when a2 is null then 'singles' else 'doubles' end, ranked, 'padel', a1, a2, b1, b2);
  update duels set status = dstatus where id = pg_temp.x(d);
  insert into duel_results (duel_id, submitted_by, submitted_side, score_a, score_b, status, confirm_by, resolved_at)
    values (pg_temp.x(d), pg_temp.x(a1), 'A', 6, 2, rstatus, resolved + interval '1 day', resolved);
end $$;
select pg_temp.prior('48', true,  'finished',  'confirmed', '2027-02-05 12:00+00', '09', null, '0a', null); -- conta
select pg_temp.prior('49', true,  'finished',  'confirmed', '2027-03-01 02:00+00', '0a', null, '09', null); -- conta: 28/02 23:00 BRT
select pg_temp.prior('4a', true,  'finished',  'confirmed', '2027-02-01 02:00+00', '09', null, '0a', null); -- 31/01 23:00 BRT: janeiro
select pg_temp.prior('4b', false, 'finished',  'confirmed', '2027-02-06 12:00+00', '09', null, '0a', null); -- amistoso
select pg_temp.prior('4c', true,  'contested', 'contested', '2027-02-07 12:00+00', '09', null, '0a', null); -- contestado
select pg_temp.prior('4d', true,  'finished',  'confirmed', '2027-02-08 12:00+00', '09', '0a', '0b', '0c'); -- mesmo lado
select pg_temp.prior('4e', true,  'finished',  'confirmed', '2027-02-09 12:00+00', '09', null, '0b', null); -- outro adversário
-- 2 anteriores que contam: o 3º ainda paga (28/02 23:30 BRT)
select pg_temp.mk_match('4f', 'singles', true, 'padel', '09', null, '0a', null);
select pg_temp.submit_until('4f', '09', 6, 4, '2027-03-01 02:30+00');
select duel_confirm_result(pg_temp.x('4f'), pg_temp.x('0a'), '2027-03-01 02:30+00');
do $$ begin
  assert pg_temp.pt('4f', '09') = '12/win/false/2027-01-01', 'com 2 no mês ainda paga: ' || pg_temp.pt('4f', '09');
  assert pg_temp.pt('4f', '0a') = '3/loss/false/2027-01-01';
end $$;
-- 3 anteriores no mês: o 4º vale, mas os DOIS gravam capped com 0, e o ranking conta o jogo
select pg_temp.mk_match('50', 'singles', true, 'padel', '0a', null, '09', null);
select pg_temp.submit_until('50', '0a', 6, 4, '2027-03-01 02:40+00');
do $$
declare r record; n int := 0;
begin
  for r in select * from duel_confirm_result(pg_temp.x('50'), pg_temp.x('09'), '2027-03-01 02:40+00') loop
    assert r.points = 0 and r.capped, 'linha capped devolvida ' || r::text;
    n := n + 1;
  end loop;
  assert n = 2;
  assert pg_temp.pt('50', '0a') = '0/win/true/2027-01-01', 'vencedor no teto: ' || pg_temp.pt('50', '0a');
  assert pg_temp.pt('50', '09') = '0/loss/true/2027-01-01';
  assert pg_temp.st('0a', 'padel', 'singles', '2027-01-01') = '3/1/1', 'a vitória conta, os pontos não';
  assert pg_temp.st('09', 'padel', 'singles', '2027-01-01') = '12/1/1';
  assert (select status from duels where id = pg_temp.x('50')) = 'finished', 'o duelo continua válido';
end $$;
-- em dupla: 09 com 0d contra 0a com 0e. 09 e 0a estão no teto entre si; 0d e 0e não têm nada
-- contra ninguém e recebem o valor cheio
select pg_temp.mk_match('51', 'doubles', true, 'padel', '09', '0d', '0a', '0e');
select pg_temp.submit_until('51', '0e', 6, 3, '2027-03-01 02:50+00');
select duel_confirm_result(pg_temp.x('51'), pg_temp.x('0d'), '2027-03-01 02:50+00');
do $$ begin
  assert pg_temp.pt('51', '09') = '0/win/true/2027-01-01', 'teto vale em dupla';
  assert pg_temp.pt('51', '0d') = '12/win/false/2027-01-01', 'o parceiro sem teto ganha cheio';
  assert pg_temp.pt('51', '0a') = '0/loss/true/2027-01-01';
  assert pg_temp.pt('51', '0e') = '3/loss/false/2027-01-01';
end $$;
-- em março (outro mês em BRT) o teto zera
select pg_temp.mk_match('52', 'singles', true, 'padel', '09', null, '0a', null);
select pg_temp.submit_until('52', '09', 6, 4, '2027-03-01 03:10+00');
select duel_confirm_result(pg_temp.x('52'), pg_temp.x('0a'), '2027-03-01 03:10+00');
do $$ begin
  assert pg_temp.pt('52', '09') = '12/win/false/2027-01-01', 'mês novo em BRT, teto novo';
end $$;

-- ---------- (e) confirmar duas vezes não paga duas ----------
do $$
declare n int;
begin
  select count(*) into n from duel_confirm_result(pg_temp.x('40'), pg_temp.x('02'), '2027-02-10 15:30+00');
  assert n = 0, 'confirmado: zero linhas';
  -- qualquer chamada sobre o confirmado é inofensiva, até a de quem lançou
  select count(*) into n from duel_confirm_result(pg_temp.x('40'), pg_temp.x('01'), '2027-02-10 15:30+00');
  assert n = 0;
  assert (select count(*) from duel_points where duel_id = pg_temp.x('40')) = 2, 'extrato sem duplicata';
  assert pg_temp.st('01', 'padel', 'singles', '2027-01-01') = '12/1/0', 'cache contado uma vez';
  assert pg_temp.st('02', 'padel', 'singles', '2027-01-01') = '3/0/1';
  assert (select resolved_at from duel_results where duel_id = pg_temp.x('40')) = '2027-02-10 15:00+00', 'nada muda';
end $$;
-- contestar o que já foi confirmado: não aguarda mais nada
select pg_temp.expect_error(pg_temp.contest_sql('40', '02'), 'DUEL_NOT_AWAITING');

-- ---------- (f) quem lançou, e o parceiro dele, não confirmam nem contestam ----------
select pg_temp.mk_match('53', 'singles', true, 'padel', '0b', null, '0c', null);
select pg_temp.submit_until('53', '0b', 6, 4, '2027-02-13 15:00+00');
select pg_temp.expect_error(pg_temp.confirm_sql('53', '0b', '2027-02-13 15:00+00'), 'DUEL_SAME_SIDE');
select pg_temp.expect_error(pg_temp.contest_sql('53', '0b'), 'DUEL_SAME_SIDE');
-- dupla (beach tennis): A = 0f (40 pontos) + 10 (sem linha); B = 11 (20) + 12 (30)
insert into duel_standings (season_id, profile_id, sport, format, points, wins, losses)
  select s.id, pg_temp.x(v.who), 'beach_tennis', 'doubles', v.pts, 1, 0
    from duel_seasons s, (values ('0f', 40), ('11', 20), ('12', 30)) v(who, pts) where s.starts_on = '2027-01-01';
select pg_temp.mk_match('54', 'doubles', true, 'beach_tennis', '0f', '10', '11', '12');
select pg_temp.submit_until('54', '11', 2, 6, '2027-02-13 15:00+00');
select pg_temp.expect_error(pg_temp.confirm_sql('54', '11', '2027-02-13 15:00+00'), 'DUEL_SAME_SIDE');
select pg_temp.expect_error(pg_temp.confirm_sql('54', '12', '2027-02-13 15:00+00'), 'DUEL_SAME_SIDE');
select pg_temp.expect_error(pg_temp.contest_sql('54', '12'), 'DUEL_SAME_SIDE');
do $$
declare n int;
begin
  assert (select status from duel_results where duel_id = pg_temp.x('54')) = 'pending', 'as recusas não mexeram';
  -- o lado A confirma. B venceu; média de A = (40 + 0) / 2 = 20, menor que a de B = 25: sem bônus
  -- (contando 10 como ausente a média de A seria 40 e daria bônus: "sem linha conta 0")
  select count(*) into n from duel_confirm_result(pg_temp.x('54'), pg_temp.x('10'), '2027-02-13 15:00+00');
  assert n = 4, 'os quatro pontuam';
  assert pg_temp.pt('54', '11') = '12/win/false/2027-01-01', 'dupla não divide: ' || pg_temp.pt('54', '11');
  assert pg_temp.pt('54', '12') = '12/win/false/2027-01-01';
  assert pg_temp.pt('54', '0f') = '3/loss/false/2027-01-01';
  assert pg_temp.pt('54', '10') = '3/loss/false/2027-01-01';
  assert pg_temp.st('10', 'beach_tennis', 'doubles', '2027-01-01') = '3/0/1', 'quem não tinha linha ganha uma';
  assert pg_temp.st('12', 'beach_tennis', 'doubles', '2027-01-01') = '42/2/0';
end $$;
-- dupla com bônus: 13 + 14 (sem linha, média 0) vencem 0f (43) + 10 (3), média 23: +4 a CADA um
select pg_temp.mk_match('55', 'doubles', true, 'beach_tennis', '13', '14', '0f', '10');
select pg_temp.submit_until('55', '0f', 6, 2, '2027-02-14 15:00+00');
select duel_confirm_result(pg_temp.x('55'), pg_temp.x('14'), '2027-02-14 15:00+00');
do $$ begin
  assert pg_temp.pt('55', '13') = '16/win/false/2027-01-01', 'bônus de dupla para cada jogador';
  assert pg_temp.pt('55', '14') = '16/win/false/2027-01-01';
  assert pg_temp.pt('55', '0f') = '3/loss/false/2027-01-01';
end $$;

-- ---------- (g) 23:30 BRT do último dia do trimestre: temporada de BRT ----------
select pg_temp.mk_match('56', 'singles', true, 'padel', '15', null, '16', null);
select pg_temp.submit_until('56', '15', 6, 4, '2027-04-01 02:30+00');
select duel_confirm_result(pg_temp.x('56'), pg_temp.x('16'), '2027-04-01 02:30+00');
do $$ begin
  assert pg_temp.pt('56', '15') = '12/win/false/2027-01-01', 'UTC já é abril, BRT ainda é 31/03: ' || pg_temp.pt('56', '15');
  assert not exists (select 1 from duel_seasons where starts_on = '2027-04-01'), 'não abriu o trimestre seguinte';
end $$;
-- uma hora depois (00:30 BRT de 01/04) é o 2º trimestre, criado sob demanda
select pg_temp.mk_match('57', 'singles', true, 'padel', '15', null, '16', null);
select pg_temp.submit_until('57', '15', 6, 4, '2027-04-01 03:30+00');
select duel_confirm_result(pg_temp.x('57'), pg_temp.x('16'), '2027-04-01 03:30+00');
do $$ begin
  assert pg_temp.pt('57', '15') = '12/win/false/2027-04-01';
  assert (select (ends_on, status) from duel_seasons where starts_on = '2027-04-01') = ('2027-06-30'::date, 'active'::text);
  assert pg_temp.st('15', 'padel', 'singles', '2027-04-01') = '12/1/0', 'ranking novo na temporada nova';
  assert pg_temp.st('15', 'padel', 'singles', '2027-01-01') = '12/1/0', 'e o antigo fica';
end $$;

-- ---------- (h) confirmação vencida ----------
select pg_temp.mk_match('58', 'singles', true, 'padel', '17', null, '18', null);
select pg_temp.submit_until('58', '17', 6, 4, '2027-02-15 15:00+00');
update duel_results set confirm_by = '2027-02-15 15:00+00' where duel_id = pg_temp.x('58');
-- confirm_by = p_now já venceu (a janela é "antes de confirm_by")
select pg_temp.expect_error(pg_temp.confirm_sql('58', '18', '2027-02-15 15:00+00'), 'DUEL_RESULT_EXPIRED');
select pg_temp.expect_error(pg_temp.confirm_sql('58', '18', '2027-02-16 15:00+00'), 'DUEL_RESULT_EXPIRED');
-- contestar também tem prazo (contra now(): a RPC de contestar não recebe p_now)
update duel_results set confirm_by = now() - interval '1 minute' where duel_id = pg_temp.x('58');
select pg_temp.expect_error(pg_temp.contest_sql('58', '18'), 'DUEL_RESULT_EXPIRED');
do $$ begin
  assert (select status from duel_results where duel_id = pg_temp.x('58')) = 'pending', 'quem expira é o cron';
  assert (select status from duels where id = pg_temp.x('58')) = 'awaiting_confirmation';
  assert not exists (select 1 from duel_points where duel_id = pg_temp.x('58')), 'vencido não pontua';
end $$;
-- e o que o cron expirou não se confirma mais
update duel_results set status = 'expired', confirm_by = '2027-12-31' where duel_id = pg_temp.x('58');
update duels set status = 'expired' where id = pg_temp.x('58');
select pg_temp.expect_error(pg_temp.confirm_sql('58', '18', '2027-02-15 14:00+00'), 'DUEL_NOT_AWAITING');

-- ---------- (i) contestar anula, sem pontos ----------
select pg_temp.mk_match('59', 'singles', true, 'padel', '19', null, '1a', null);
select duel_submit_result(pg_temp.x('59'), pg_temp.x('19'), 6, 4);
do $$ begin
  perform duel_contest_result(pg_temp.x('59'), pg_temp.x('1a'));
  assert (select (status, resolved_at is not null, confirmed_by) from duel_results where duel_id = pg_temp.x('59'))
       = ('contested'::text, true, null::uuid), 'resultado contestado';
  assert (select status from duels where id = pg_temp.x('59')) = 'contested';
  assert not exists (select 1 from duel_points where duel_id = pg_temp.x('59'));
  assert not exists (select 1 from duel_standings where profile_id in (pg_temp.x('19'), pg_temp.x('1a')));
  -- contestar de novo (duplo clique) não faz nada; confirmar o contestado não aguarda mais nada
  perform duel_contest_result(pg_temp.x('59'), pg_temp.x('1a'));
  assert (select status from duel_results where duel_id = pg_temp.x('59')) = 'contested';
end $$;
select pg_temp.expect_error(pg_temp.confirm_sql('59', '1a', now()), 'DUEL_NOT_AWAITING');

-- ---------- jogador removido (conta apagada) ----------
-- dupla: 1b + 1c contra 1d + 1e; 1d lança e APAGA a conta. submitted_by e a vaga dele viram
-- nulos, mas o lado gravado no lançamento diz que o placar é do lado B
select pg_temp.mk_match('5a', 'doubles', true, 'futevolei', '1b', '1c', '1d', '1e');
select pg_temp.submit_until('5a', '1d', 3, 6, '2027-02-16 15:00+00');
delete from profiles where id = pg_temp.x('1d');
do $$ begin
  assert (select submitted_by from duel_results where duel_id = pg_temp.x('5a')) is null;
  assert (select (status, profile_id) from duel_seats where duel_id = pg_temp.x('5a') and side = 'B' and seat = 1)
       = ('accepted'::text, null::uuid), 'vaga de jogador removido';
end $$;
-- o parceiro de quem lançou continua sendo do mesmo lado
select pg_temp.expect_error(pg_temp.confirm_sql('5a', '1e', '2027-02-16 15:00+00'), 'DUEL_SAME_SIDE');
do $$
declare n int;
begin
  select count(*) into n from duel_confirm_result(pg_temp.x('5a'), pg_temp.x('1b'), '2027-02-16 15:00+00');
  assert n = 3, 'só quem ainda existe pontua';
  assert pg_temp.pt('5a', '1e') = '12/win/false/2027-01-01', 'o parceiro do removido ganha cheio';
  assert pg_temp.pt('5a', '1b') = '3/loss/false/2027-01-01';
  assert (select count(*) from duel_points where duel_id = pg_temp.x('5a')) = 3, 'sem linha para o removido';
  assert (select status from duels where id = pg_temp.x('5a')) = 'finished';
end $$;
-- resultado SEM lado gravado (anterior à coluna): o lado sai da vaga de quem lançou...
select pg_temp.mk_match('5b', 'singles', true, 'padel', '1f', null, '20', null);
update duels set status = 'awaiting_confirmation' where id = pg_temp.x('5b');
insert into duel_results (duel_id, submitted_by, score_a, score_b, confirm_by)
  values (pg_temp.x('5b'), pg_temp.x('1f'), 6, 1, '2027-02-17 16:00+00');
select pg_temp.expect_error(pg_temp.confirm_sql('5b', '1f', '2027-02-17 15:00+00'), 'DUEL_SAME_SIDE');
select duel_confirm_result(pg_temp.x('5b'), pg_temp.x('20'), '2027-02-17 15:00+00');
do $$ begin assert pg_temp.pt('5b', '1f') = '12/win/false/2027-01-01'; end $$;
-- ...e sem lado nem autor (quem lançou apagou a conta), ninguém prova que é do outro lado: recusa
select pg_temp.mk_match('5c', 'singles', true, 'padel', '21', null, '22', null);
update duels set status = 'awaiting_confirmation' where id = pg_temp.x('5c');
insert into duel_results (duel_id, submitted_by, score_a, score_b, confirm_by)
  values (pg_temp.x('5c'), null, 6, 1, '2027-02-17 16:00+00');
select pg_temp.expect_error(pg_temp.confirm_sql('5c', '21', '2027-02-17 15:00+00'), 'DUEL_SAME_SIDE');
select pg_temp.expect_error(pg_temp.confirm_sql('5c', '22', '2027-02-17 15:00+00'), 'DUEL_SAME_SIDE');
select pg_temp.expect_error(pg_temp.contest_sql('5c', '22'), 'DUEL_SAME_SIDE');
do $$ begin
  assert not exists (select 1 from duel_points where duel_id = pg_temp.x('5c'));
end $$;

-- ---------- segurança: security definer, search_path fixo, EXECUTE só do dono ----------
do $$
declare f text;
begin
  foreach f in array array['duel_submit_result(uuid, uuid, int, int)',
                           'duel_confirm_result(uuid, uuid, timestamptz)',
                           'duel_contest_result(uuid, uuid)',
                           'duel_assert_opponent(uuid, uuid)'] loop
    assert (select prosecdef from pg_proc where oid = f::regprocedure), f || ' não é security definer';
    assert (select proconfig from pg_proc where oid = f::regprocedure) @> array['search_path=public'],
      f || ' sem search_path = public';
    assert not has_function_privilege('anon', f, 'execute'), 'anon executa ' || f;
    assert not has_function_privilege('authenticated', f, 'execute'), 'authenticated executa ' || f;
    assert not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                        where p.oid = f::regprocedure and a.grantee = 0),
      'PUBLIC executa ' || f;
  end loop;
end $$;
select pg_temp.mk_match('5d', 'singles', true, 'padel', '23', null, '24', null);
select duel_submit_result(pg_temp.x('5d'), pg_temp.x('23'), 6, 0);
set role authenticated;
do $$
begin
  begin
    perform duel_submit_result('00000000-0000-0000-0003-00000000005d', '00000000-0000-0000-0003-000000000024', 0, 6);
    assert false, 'authenticated chamou duel_submit_result';
  exception when insufficient_privilege then null; end;
  begin
    perform duel_confirm_result('00000000-0000-0000-0003-00000000005d', '00000000-0000-0000-0003-000000000024');
    assert false, 'authenticated chamou duel_confirm_result';
  exception when insufficient_privilege then null; end;
  begin
    perform duel_contest_result('00000000-0000-0000-0003-00000000005d', '00000000-0000-0000-0003-000000000024');
    assert false, 'authenticated chamou duel_contest_result';
  exception when insufficient_privilege then null; end;
end $$;
set role anon;
do $$
begin
  begin
    perform duel_submit_result('00000000-0000-0000-0003-00000000005d', '00000000-0000-0000-0003-000000000024', 0, 6);
    assert false, 'anon chamou duel_submit_result';
  exception when insufficient_privilege then null; end;
  begin
    perform duel_confirm_result('00000000-0000-0000-0003-00000000005d', '00000000-0000-0000-0003-000000000024');
    assert false, 'anon chamou duel_confirm_result';
  exception when insufficient_privilege then null; end;
  begin
    perform duel_contest_result('00000000-0000-0000-0003-00000000005d', '00000000-0000-0000-0003-000000000024');
    assert false, 'anon chamou duel_contest_result';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  assert (select status from duel_results where duel_id = pg_temp.x('5d')) = 'pending', 'as chamadas barradas não mexeram';
  assert not exists (select 1 from duel_points where duel_id = pg_temp.x('5d'));
end $$;

-- ---------- CORRIDA: duas confirmações do MESMO placar ao mesmo tempo ----------
-- Mesma técnica da corrida da vaga: dois `psql` de verdade em paralelo, largada conjunta, e quem
-- ganha segura a transação 0,3 s (duelos.race-confirm.sql). Confere o estado FINAL: uma sessão
-- paga as 4 linhas, a outra recebe zero linhas (o confirmado é idempotente, não erro), e o
-- extrato e o cache contam o jogo uma vez só.
create table race_ready (run text not null, profile_id uuid not null);
create table race_log (run text not null, profile_id uuid not null, outcome text not null);
create function race_wait_ready(p_run text, p_n int) returns void language plpgsql as $$
declare t0 timestamptz := clock_timestamp();
begin
  while (select count(*) from race_ready where run = p_run) < p_n loop
    if clock_timestamp() - t0 > interval '20 seconds' then
      raise exception 'a outra sessão da corrida % não chegou', p_run;
    end if;
    perform pg_sleep(0.01);
  end loop;
end $$;
create function race_confirm(p_run text, p_duel uuid, p_profile uuid, p_at timestamptz) returns void language plpgsql as $$
declare n int;
begin
  begin
    select count(*) into n from duel_confirm_result(p_duel, p_profile, p_at);
    perform pg_sleep(0.3);
    insert into race_log values (p_run, p_profile, 'rows:' || n);
  exception when others then
    insert into race_log values (p_run, p_profile, sqlerrm);
  end;
end $$;

-- 1) os dois do lado B confirmam juntos (dupla: 25 + 26 lançaram, 27 e 28 confirmam)
select pg_temp.mk_match('5e', 'doubles', true, 'volei_praia', '25', '26', '27', '28');
select pg_temp.submit_until('5e', '25', 6, 3, '2027-02-18 15:00+00');
\! "$PSQL" -X -q -o /dev/null -v ON_ERROR_STOP=1 -v run=dois-confirmam -v duel=00000000-0000-0000-0003-00000000005e -v who=00000000-0000-0000-0003-000000000027 -v at='2027-02-18 15:00+00' -f "$SQL_DIR/duelos.race-confirm.sql" & "$PSQL" -X -q -o /dev/null -v ON_ERROR_STOP=1 -v run=dois-confirmam -v duel=00000000-0000-0000-0003-00000000005e -v who=00000000-0000-0000-0003-000000000028 -v at='2027-02-18 15:00+00' -f "$SQL_DIR/duelos.race-confirm.sql" & wait
-- 2) duplo clique: a MESMA pessoa duas vezes (simples: 29 lançou, 2a confirma)
select pg_temp.mk_match('5f', 'singles', true, 'volei_praia', '29', null, '2a', null);
select pg_temp.submit_until('5f', '29', 6, 3, '2027-02-18 15:00+00');
\! "$PSQL" -X -q -o /dev/null -v ON_ERROR_STOP=1 -v run=duplo-clique -v duel=00000000-0000-0000-0003-00000000005f -v who=00000000-0000-0000-0003-00000000002a -v at='2027-02-18 15:00+00' -f "$SQL_DIR/duelos.race-confirm.sql" & "$PSQL" -X -q -o /dev/null -v ON_ERROR_STOP=1 -v run=duplo-clique -v duel=00000000-0000-0000-0003-00000000005f -v who=00000000-0000-0000-0003-00000000002a -v at='2027-02-18 15:00+00' -f "$SQL_DIR/duelos.race-confirm.sql" & wait
do $$
declare r record;
begin
  for r in select * from (values ('dois-confirmam', '5e', 4), ('duplo-clique', '5f', 2)) v(run, d, players) loop
    assert (select count(*) from race_ready where run = r.run) = 2, r.run || ': as duas sessões largaram';
    assert (select count(*) from race_log where run = r.run) = 2, r.run || ': as duas sessões terminaram';
    assert (select count(*) from race_log where run = r.run and outcome = 'rows:' || r.players) = 1,
      r.run || ': exatamente uma pagou ' || (select string_agg(outcome, ',') from race_log where run = r.run);
    assert (select count(*) from race_log where run = r.run and outcome = 'rows:0') = 1,
      r.run || ': a outra recebeu zero linhas';
    assert (select count(*) from duel_points where duel_id = pg_temp.x(r.d)) = r.players,
      r.run || ': uma linha de extrato por jogador';
    assert (select status from duels where id = pg_temp.x(r.d)) = 'finished';
    assert (select confirmed_by from duel_results where duel_id = pg_temp.x(r.d))
         = (select profile_id from race_log where run = r.run and outcome = 'rows:' || r.players),
      r.run || ': quem pagou é quem ficou como confirmador (a perdedora não sobrescreve)';
  end loop;
  assert (select string_agg(pg_temp.st(w, 'volei_praia', 'doubles', '2027-01-01'), ',' order by w)
            from unnest(array['25','26','27','28']) w) = '12/1/0,12/1/0,3/0/1,3/0/1', 'dupla: cache contado uma vez';
  assert (select string_agg(pg_temp.st(w, 'volei_praia', 'singles', '2027-01-01'), ',' order by w)
            from unnest(array['29','2a']) w) = '12/1/0,3/0/1', 'duplo clique: cache contado uma vez';
end $$;
drop function race_confirm(text, uuid, uuid, timestamptz);
drop function race_wait_ready(text, int);
drop table race_log, race_ready;

-- rodar a migração de novo não muda nada (idempotente): coluna, check e privilégios intactos
\ir ../../supabase/migrations/20261215120300_duelos_result_rpcs.sql
do $$
declare f text;
begin
  foreach f in array array['duel_submit_result(uuid, uuid, int, int)', 'duel_confirm_result(uuid, uuid, timestamptz)',
                           'duel_contest_result(uuid, uuid)', 'duel_assert_opponent(uuid, uuid)'] loop
    assert not has_function_privilege('anon', f, 'execute') and not has_function_privilege('authenticated', f, 'execute'),
      'revoke perdido ao reaplicar ' || f;
  end loop;
  assert (select count(*) from pg_constraint where conrelid = 'duel_results'::regclass and contype = 'c'
            and pg_get_constraintdef(oid) like '%submitted_side%') = 1, 'um check só para submitted_side';
  assert (select count(*) from duel_points where duel_id = pg_temp.x('40')) = 2;
end $$;
select pg_temp.expect_state(format('update duel_results set submitted_side = %L where duel_id = %L', 'C', pg_temp.x('40')), '23514');

-- índices das contagens do app e das varreduras do cron (20261215120350): limite de convites por
-- dia, limite de duelos pendentes, vagas e placares a vencer. Reaplicar não duplica nada.
\ir ../../supabase/migrations/20261215120350_duelos_seat_indexes.sql
do $$ begin
  assert exists (select 1 from pg_indexes where tablename = 'duel_seats'
                 and indexdef like '%(invited_by, invited_at) WHERE (invited_by IS NOT NULL)%'),
    'falta índice parcial duel_seats (invited_by, invited_at)';
  assert exists (select 1 from pg_indexes where tablename = 'duel_seats'
                 and indexdef like '%(expires_at) WHERE (status = ANY (ARRAY[''open''::text, ''invited''::text]))%'),
    'falta índice parcial duel_seats (expires_at) das vagas que vencem';
  assert exists (select 1 from pg_indexes where tablename = 'duel_results'
                 and indexdef like '%(status, confirm_by)%'),
    'falta índice duel_results (status, confirm_by)';
  assert exists (select 1 from pg_indexes where tablename = 'duels'
                 and indexdef like '%(created_by, status)%'),
    'falta índice duels (created_by, status)';
  assert (select count(*) from pg_indexes where indexname in
            ('duel_seats_invited_by_at_idx', 'duel_seats_expiring_idx',
             'duel_results_status_confirm_by_idx', 'duels_created_by_status_idx')) = 4,
    'os quatro índices, uma vez cada';
end $$;

-- ===========================================================================================
-- Bloqueio: DUEL_BLOCKED no aceite e a RPC duel_block_player
-- (supabase/migrations/20261215120400_duelos_blocked_check.sql). As seções acima reaplicam
-- 20261215120200 para provar a idempotência, o que devolve as versões SEM a checagem de bloqueio:
-- reaplicar a migração do bloqueio aqui também prova que ela roda de novo sem erro.
-- ===========================================================================================
\ir ../../supabase/migrations/20261215120400_duelos_blocked_check.sql

-- Ids num espaço próprio (grupo 0004): `z('01')` a `z('2f')` pessoas, `z('40')` em diante duelos.
create function pg_temp.z(h text) returns uuid language sql immutable as
  $$ select ('00000000-0000-0000-0004-0000000000' || h)::uuid $$;
insert into profiles (id, full_name)
  select pg_temp.z(lpad(to_hex(i), 2, '0')), 'Bloqueio ' || i from generate_series(1, 32) i;
insert into duel_profiles (profile_id, sports, birth_date, consented_at, terms_version)
  select pg_temp.z(lpad(to_hex(i), 2, '0')), array['padel'], '1990-01-01', now(), '2026-12-15'
    from generate_series(1, 32) i;

-- duelo aberto: o criador na A1 (aceita), as outras vagas abertas com token `tok-z<d>-<lado><vaga>`
create function pg_temp.mk_zduel(d text, fmt text, creator text) returns void language plpgsql as $$
begin
  insert into duels (id, sport, format, created_by) values (pg_temp.z(d), 'padel', fmt, pg_temp.z(creator));
  insert into duel_seats (duel_id, side, seat, role, profile_id, invite_token, status, invited_by, invited_at, expires_at)
  select pg_temp.z(d), x.side, x.seat, x.role,
         case when x.side = 'A' and x.seat = 1 then pg_temp.z(creator) end,
         case when x.side = 'A' and x.seat = 1 then null else 'tok-z' || d || '-' || x.side || x.seat end,
         case when x.side = 'A' and x.seat = 1 then 'accepted' else 'open' end,
         case when x.side = 'A' and x.seat = 1 then null else pg_temp.z(creator) end,
         now(),
         case when x.side = 'A' and x.seat = 1 then null else now() + interval '72 hours' end
    from (values ('A', 1, 'captain'), ('A', 2, 'partner'), ('B', 1, 'captain'), ('B', 2, 'partner')) x(side, seat, role)
   where fmt <> 'singles' or x.seat = 1;
end $$;
create function pg_temp.zseat(d text, sd text, st int) returns uuid language sql as
  $$ select id from duel_seats where duel_id = pg_temp.z(d) and side = sd and seat = st $$;
create function pg_temp.zclaim_sql(d text, sd text, st int, who text) returns text language sql as
  $$ select format('select * from duel_claim_seat(%L, %L)', 'tok-z' || d || '-' || sd || st, pg_temp.z(who)) $$;
create function pg_temp.zrespond_sql(d text, sd text, st int, who text, accept text) returns text language sql as
  $$ select format('select * from duel_respond_seat(%L, %L, %s)', pg_temp.zseat(d, sd, st), pg_temp.z(who), accept) $$;

-- ---------- DUEL_BLOCKED no claim e no respond, nos dois sentidos ----------
-- 01 bloqueou 02. 03 e 04 não têm nada com ninguém.
insert into duel_blocks (blocker_id, blocked_id) values (pg_temp.z('01'), pg_temp.z('02'));

-- quem foi bloqueado não aceita o link de quem bloqueou...
select pg_temp.mk_zduel('40', 'singles', '01');
select pg_temp.expect_error(pg_temp.zclaim_sql('40', 'B', 1, '02'), 'DUEL_BLOCKED');
-- ...nem quem bloqueou aceita o link de quem foi bloqueado
select pg_temp.mk_zduel('41', 'singles', '02');
select pg_temp.expect_error(pg_temp.zclaim_sql('41', 'B', 1, '01'), 'DUEL_BLOCKED');
-- o bloqueio vale contra quem já ACEITOU uma vaga, não só contra o criador (dupla de um terceiro)
select pg_temp.mk_zduel('42', 'doubles', '03');
do $$ begin perform duel_claim_seat('tok-z42-A2', pg_temp.z('01')); end $$;
select pg_temp.expect_error(pg_temp.zclaim_sql('42', 'B', 1, '02'), 'DUEL_BLOCKED');
-- e no outro sentido: quem foi bloqueado já está dentro, quem bloqueou tenta entrar
select pg_temp.mk_zduel('43', 'doubles', '03');
do $$ begin perform duel_claim_seat('tok-z43-A2', pg_temp.z('02')); end $$;
select pg_temp.expect_error(pg_temp.zclaim_sql('43', 'B', 1, '01'), 'DUEL_BLOCKED');
-- quem não tem bloqueio com ninguém do duelo entra normalmente, nos mesmos duelos
do $$
declare r record;
begin
  select * into r from duel_claim_seat('tok-z40-B1', pg_temp.z('04'));
  assert r.duel_id = pg_temp.z('40') and r.scheduled, 'sem bloqueio o aceite segue';
  perform duel_claim_seat('tok-z42-B1', pg_temp.z('04'));
  assert (select status from duel_seats where id = pg_temp.zseat('42', 'B', 1)) = 'accepted';
  assert (select profile_id from duel_seats where id = pg_temp.zseat('41', 'B', 1)) is null, 'o bloqueado não levou a vaga';
  assert (select profile_id from duel_seats where id = pg_temp.zseat('43', 'B', 1)) is null, 'o bloqueado não levou a vaga';
end $$;

-- respond: o convite por busca também esbarra no bloqueio, nos dois sentidos; RECUSAR continua livre
select pg_temp.mk_zduel('44', 'singles', '01');
update duel_seats set profile_id = pg_temp.z('02'), status = 'invited' where id = pg_temp.zseat('44', 'B', 1);
select pg_temp.expect_error(pg_temp.zrespond_sql('44', 'B', 1, '02', 'true'), 'DUEL_BLOCKED');
select pg_temp.mk_zduel('45', 'singles', '02');
update duel_seats set profile_id = pg_temp.z('01'), status = 'invited' where id = pg_temp.zseat('45', 'B', 1);
select pg_temp.expect_error(pg_temp.zrespond_sql('45', 'B', 1, '01', 'true'), 'DUEL_BLOCKED');
select pg_temp.mk_zduel('46', 'singles', '01');
update duel_seats set profile_id = pg_temp.z('03'), status = 'invited' where id = pg_temp.zseat('46', 'B', 1);
do $$
declare r record;
begin
  assert (select status from duel_seats where id = pg_temp.zseat('44', 'B', 1)) = 'invited', 'bloqueado não aceitou';
  assert (select status from duel_seats where id = pg_temp.zseat('45', 'B', 1)) = 'invited', 'bloqueado não aceitou';
  perform duel_respond_seat(pg_temp.zseat('44', 'B', 1), pg_temp.z('02'), false);
  assert (select status from duel_seats where id = pg_temp.zseat('44', 'B', 1)) = 'declined', 'recusar não é barrado';
  -- quem não tem bloqueio aceita o convite de quem bloqueou outra pessoa
  select * into r from duel_respond_seat(pg_temp.zseat('46', 'B', 1), pg_temp.z('03'), true);
  assert r.scheduled, 'sem bloqueio o convite aceito agenda';
end $$;

-- ---------- duel_block_player ----------
create function pg_temp.block_sql(by_ text, target text) returns text language sql as
  $$ select format('select * from duel_block_player(%L, %L)', pg_temp.z(by_), pg_temp.z(target)) $$;
-- a si mesmo, alvo inexistente ou nulo
select pg_temp.expect_error(pg_temp.block_sql('06', '06'), 'DUEL_SELF_BLOCK');
select pg_temp.expect_error(format('select * from duel_block_player(%L, %L)', pg_temp.z('06'), pg_temp.z('ff')), 'DUEL_PLAYER_NOT_FOUND');
select pg_temp.expect_error(format('select * from duel_block_player(%L, null)', pg_temp.z('06')), 'DUEL_PLAYER_NOT_FOUND');

-- 06 bloqueia 07. 08 e 09 são terceiros.
-- 50: agendado 06 x 07 -> cancela, avisa 07
select pg_temp.mk_zduel('50', 'singles', '06');
do $$ begin perform duel_claim_seat('tok-z50-B1', pg_temp.z('07')); end $$;
-- 51: dupla aguardando vagas, criada por 07, com 09 aceito e 06 CONVIDADO no prazo -> cancela,
--     avisa 07 e 09 (não 06, que bloqueou)
select pg_temp.mk_zduel('51', 'doubles', '07');
do $$ begin perform duel_claim_seat('tok-z51-A2', pg_temp.z('09')); end $$;
update duel_seats set profile_id = pg_temp.z('06'), status = 'invited' where id = pg_temp.zseat('51', 'B', 1);
-- 52: placar lançado (awaiting_confirmation) 06 x 07 -> fica: confirmar, contestar ou expirar
select pg_temp.mk_zduel('52', 'singles', '06');
do $$ begin perform duel_claim_seat('tok-z52-B1', pg_temp.z('07')); end $$;
update duels set status = 'awaiting_confirmation' where id = pg_temp.z('52');
-- 53: agendado 06 x 08 (terceiro) -> fica
select pg_temp.mk_zduel('53', 'singles', '06');
do $$ begin perform duel_claim_seat('tok-z53-B1', pg_temp.z('08')); end $$;
-- 54: criado por 06, 07 convidado mas com o convite VENCIDO -> não é participação, fica
select pg_temp.mk_zduel('54', 'singles', '06');
update duel_seats set profile_id = pg_temp.z('07'), status = 'invited', expires_at = now() - interval '1 minute'
  where id = pg_temp.zseat('54', 'B', 1);
-- 55: agendado 08 x 09 (sem nenhum dos dois) -> fica
select pg_temp.mk_zduel('55', 'singles', '08');
do $$ begin perform duel_claim_seat('tok-z55-B1', pg_temp.z('09')); end $$;
do $$
declare
  got text;
begin
  select string_agg(r.cancelled_duel::text || '=' ||
           (select string_agg(u::text, '|' order by u) from unnest(r.notify_ids) u), ',' order by r.cancelled_duel)
    into got from duel_block_player(pg_temp.z('06'), pg_temp.z('07')) r;
  assert got = pg_temp.z('50')::text || '=' || pg_temp.z('07')::text || ','
             || pg_temp.z('51')::text || '=' || pg_temp.z('07')::text || '|' || pg_temp.z('09')::text,
    'cancela 50 e 51 e diz quem avisar: ' || coalesce(got, '(nada)');
  assert exists (select 1 from duel_blocks where blocker_id = pg_temp.z('06') and blocked_id = pg_temp.z('07'));
  assert (select status from duels where id = pg_temp.z('50')) = 'cancelled';
  assert (select status from duels where id = pg_temp.z('51')) = 'cancelled';
  assert (select status from duels where id = pg_temp.z('52')) = 'awaiting_confirmation', 'placar lançado fica';
  assert (select status from duels where id = pg_temp.z('53')) = 'scheduled', 'duelo com terceiro fica';
  assert (select status from duels where id = pg_temp.z('54')) = 'pending_seats', 'convite vencido não conta';
  assert (select status from duels where id = pg_temp.z('55')) = 'scheduled', 'duelo de outros fica';
  -- as vagas ficam como estavam (mesmo efeito de cancelDuel): o duelo cancelado é o registro
  assert (select status from duel_seats where id = pg_temp.zseat('50', 'B', 1)) = 'accepted';
  assert (select status from duel_seats where id = pg_temp.zseat('51', 'B', 1)) = 'invited';

  -- repetir não duplica nem falha, e não há mais nada a cancelar
  assert (select count(*) from duel_block_player(pg_temp.z('06'), pg_temp.z('07'))) = 0, 'segundo bloqueio: nada novo';
  assert (select count(*) from duel_blocks where blocker_id = pg_temp.z('06') and blocked_id = pg_temp.z('07')) = 1;
  -- o sentido inverso é outra linha (cada um pode ter bloqueado o outro)
  perform duel_block_player(pg_temp.z('07'), pg_temp.z('06'));
  assert (select count(*) from duel_blocks
           where (blocker_id, blocked_id) in ((pg_temp.z('06'), pg_temp.z('07')), (pg_temp.z('07'), pg_temp.z('06')))) = 2;
end $$;

-- segurança: security definer, search_path fixo e EXECUTE só do dono, nas três funções
do $$
declare f text;
begin
  foreach f in array array['duel_claim_seat(text, uuid)', 'duel_respond_seat(uuid, uuid, boolean)',
                           'duel_block_player(uuid, uuid)'] loop
    assert (select prosecdef from pg_proc where oid = f::regprocedure), f || ' não é security definer';
    assert (select proconfig from pg_proc where oid = f::regprocedure) @> array['search_path=public'],
      f || ' sem search_path = public';
    assert not has_function_privilege('anon', f, 'execute'), 'anon executa ' || f;
    assert not has_function_privilege('authenticated', f, 'execute'), 'authenticated executa ' || f;
    assert not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                        where p.oid = f::regprocedure and a.grantee = 0),
      'PUBLIC executa ' || f;
  end loop;
end $$;
set role authenticated;
do $$
begin
  perform duel_block_player('00000000-0000-0000-0004-000000000010', '00000000-0000-0000-0004-000000000011');
  assert false, 'authenticated chamou duel_block_player';
exception when insufficient_privilege then null;
end $$;
reset role;

-- ---------- CORRIDA: aceite x bloqueio ----------
-- Quem cria o duelo bloqueia a pessoa que está aceitando o link dele, ao mesmo tempo (dois `psql`
-- de verdade, largada conjunta, quem ganha segura a transação 0,3 s). Qualquer ordem tem de acabar
-- coerente: ou o aceite veio antes e o bloqueio cancelou o duelo, ou o bloqueio veio antes e o
-- aceite levou DUEL_BLOCKED. Nunca os dois juntos num duelo aberto com o bloqueio gravado.
create table race_ready (run text not null, profile_id uuid not null);
create table race_log (run text not null, profile_id uuid not null, outcome text not null);
create function race_wait_ready(p_run text, p_n int) returns void language plpgsql as $$
declare t0 timestamptz := clock_timestamp();
begin
  while (select count(*) from race_ready where run = p_run) < p_n loop
    if clock_timestamp() - t0 > interval '20 seconds' then
      raise exception 'a outra sessão da corrida % não chegou', p_run;
    end if;
    perform pg_sleep(0.01);
  end loop;
end $$;
create function race_claim(p_run text, p_token text, p_profile uuid) returns void language plpgsql as $$
begin
  begin
    perform duel_claim_seat(p_token, p_profile);
    perform pg_sleep(0.3);
    insert into race_log values (p_run, p_profile, 'ok');
  exception when others then
    insert into race_log values (p_run, p_profile, sqlerrm);
  end;
end $$;
create function race_block(p_run text, p_by uuid, p_target uuid) returns void language plpgsql as $$
declare n int;
begin
  begin
    select count(*) into n from duel_block_player(p_by, p_target);
    perform pg_sleep(0.3);
    insert into race_log values (p_run, p_by, 'cancelled:' || n);
  exception when others then
    insert into race_log values (p_run, p_by, sqlerrm);
  end;
end $$;

-- três rodadas, cada uma com um par e um duelo próprios (criador 1x bloqueia 2x no duelo 6x)
select pg_temp.mk_zduel('60', 'singles', '10');
select pg_temp.mk_zduel('61', 'singles', '12');
select pg_temp.mk_zduel('62', 'singles', '14');
\! "$PSQL" -X -q -o /dev/null -v ON_ERROR_STOP=1 -v run=bloq-1 -v token=tok-z60-B1 -v who=00000000-0000-0000-0004-000000000011 -f "$SQL_DIR/duelos.race.sql" & "$PSQL" -X -q -o /dev/null -v ON_ERROR_STOP=1 -v run=bloq-1 -v by=00000000-0000-0000-0004-000000000010 -v target=00000000-0000-0000-0004-000000000011 -f "$SQL_DIR/duelos.race-block.sql" & wait
\! "$PSQL" -X -q -o /dev/null -v ON_ERROR_STOP=1 -v run=bloq-2 -v by=00000000-0000-0000-0004-000000000012 -v target=00000000-0000-0000-0004-000000000013 -f "$SQL_DIR/duelos.race-block.sql" & "$PSQL" -X -q -o /dev/null -v ON_ERROR_STOP=1 -v run=bloq-2 -v token=tok-z61-B1 -v who=00000000-0000-0000-0004-000000000013 -f "$SQL_DIR/duelos.race.sql" & wait
\! "$PSQL" -X -q -o /dev/null -v ON_ERROR_STOP=1 -v run=bloq-3 -v token=tok-z62-B1 -v who=00000000-0000-0000-0004-000000000015 -f "$SQL_DIR/duelos.race.sql" & "$PSQL" -X -q -o /dev/null -v ON_ERROR_STOP=1 -v run=bloq-3 -v by=00000000-0000-0000-0004-000000000014 -v target=00000000-0000-0000-0004-000000000015 -f "$SQL_DIR/duelos.race-block.sql" & wait
do $$
declare r record;
begin
  for r in select * from (values ('bloq-1', '60', '10', '11'), ('bloq-2', '61', '12', '13'), ('bloq-3', '62', '14', '15'))
             v(run, d, by_, target) loop
    assert (select count(*) from race_ready where run = r.run) = 2, r.run || ': as duas sessões largaram';
    assert (select count(*) from race_log where run = r.run) = 2, r.run || ': as duas sessões terminaram';
    assert exists (select 1 from duel_blocks where blocker_id = pg_temp.z(r.by_) and blocked_id = pg_temp.z(r.target)),
      r.run || ': o bloqueio foi gravado';
    -- nunca: o bloqueado com vaga aceita num duelo que segue aberto
    assert not exists (select 1 from duels d join duel_seats s on s.duel_id = d.id
                        where d.id = pg_temp.z(r.d) and d.status in ('pending_seats', 'scheduled')
                          and s.profile_id = pg_temp.z(r.target) and s.status = 'accepted'),
      r.run || ': bloqueado ficou num duelo aberto: ' || (select string_agg(outcome, ',') from race_log where run = r.run);
    -- e os desfechos batem com o estado: aceitou -> o bloqueio cancelou; barrado -> nada a cancelar
    if exists (select 1 from race_log where run = r.run and profile_id = pg_temp.z(r.target) and outcome = 'ok') then
      assert (select status from duels where id = pg_temp.z(r.d)) = 'cancelled', r.run || ': aceitou e não foi cancelado';
      assert exists (select 1 from race_log where run = r.run and outcome = 'cancelled:1'), r.run || ': o bloqueio cancelou um';
    else
      assert exists (select 1 from race_log where run = r.run and outcome = 'DUEL_BLOCKED'),
        r.run || ': desfecho inesperado ' || (select string_agg(outcome, ',') from race_log where run = r.run);
      assert (select status from duels where id = pg_temp.z(r.d)) = 'pending_seats', r.run || ': a vaga segue aberta';
    end if;
  end loop;
end $$;
drop function race_block(text, uuid, uuid);
drop function race_claim(text, text, uuid);
drop function race_wait_ready(text, int);
drop table race_log, race_ready;

-- a auditoria da plataforma aceita `remove_from_duelos` (o stub não tem a tabela: a migração a
-- guarda com to_regclass). Aqui ela existe como na produção, com a constraint antiga.
drop table if exists platform_admin_audit_log;  -- o stub do aluguel traz uma versão reduzida
create table platform_admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references profiles(id),
  organization_id uuid,
  action text not null constraint platform_admin_audit_log_action_check
    check (action in ('suspend_org','reactivate_org','extend_trial','grant_comp','revoke_comp','message_org','delete_org')),
  details jsonb not null default '{}'::jsonb,
  note text,
  created_at timestamptz not null default now()
);
select pg_temp.expect_state(format('insert into platform_admin_audit_log (actor_id, action) values (%L, %L)',
  pg_temp.z('01'), 'remove_from_duelos'), '23514');
\ir ../../supabase/migrations/20261215120400_duelos_blocked_check.sql
do $$ begin
  insert into platform_admin_audit_log (actor_id, action, details)
    values (pg_temp.z('01'), 'remove_from_duelos', jsonb_build_object('target_id', pg_temp.z('02')));
  insert into platform_admin_audit_log (actor_id, action) values (pg_temp.z('01'), 'delete_org');
end $$;
select pg_temp.expect_state(format('insert into platform_admin_audit_log (actor_id, action) values (%L, %L)',
  pg_temp.z('01'), 'outra_coisa'), '23514');

-- ===========================================================================================
-- duel_invite_seat: quem convida cada vaga de dupla/mista, B2 só depois de B1, e a reabertura de
-- vaga recusada ou vencida (supabase/migrations/20261215120600_duelos_captain_flow.sql)
-- ===========================================================================================
create function pg_temp.y(h text) returns uuid language sql immutable as
  $$ select ('00000000-0000-0000-0006-0000000000' || h)::uuid $$;
insert into profiles (id, full_name)
  select pg_temp.y(lpad(to_hex(i), 2, '0')), 'Capitão ' || i from generate_series(1, 9) i;
insert into duel_profiles (profile_id, sports, birth_date, consented_at, terms_version)
  select pg_temp.y(lpad(to_hex(i), 2, '0')), array['padel'], '1990-01-01', now(), '2026-12-15'
    from generate_series(1, 9) i;

-- dupla 90: criador y01 na A1 (aceita); A2, B1 e B2 abertas SEM token e SEM prazo (como o app cria)
insert into duels (id, sport, format, created_by) values (pg_temp.y('90'), 'padel', 'doubles', pg_temp.y('01'));
insert into duel_seats (duel_id, side, seat, role, profile_id, status)
select pg_temp.y('90'), x.side, x.seat, x.role,
       case when x.side = 'A' and x.seat = 1 then pg_temp.y('01') end,
       case when x.side = 'A' and x.seat = 1 then 'accepted' else 'open' end
  from (values ('A', 1, 'captain'), ('A', 2, 'partner'), ('B', 1, 'captain'), ('B', 2, 'partner')) x(side, seat, role);
create function pg_temp.yseat(sd text, st int) returns uuid language sql as
  $$ select id from duel_seats where duel_id = pg_temp.y('90') and side = sd and seat = st $$;
-- convite: por busca (p_profile) ou por link (p_token); `who` convida
create function pg_temp.yinv_sql(sd text, st int, who text, target text, tok text) returns text language sql as
  $$ select format('select * from duel_invite_seat(%L, %L, %L, %L, now())', pg_temp.yseat(sd, st), pg_temp.y(who),
                   case when target is null then null else pg_temp.y(target) end, tok) $$;

-- segurança: security definer, search_path fixo, ninguém fora do servidor executa
do $$
declare f text := 'duel_invite_seat(uuid, uuid, uuid, text, timestamptz)';
begin
  assert (select prosecdef from pg_proc where oid = f::regprocedure), f || ' não é security definer';
  assert (select proconfig from pg_proc where oid = f::regprocedure) @> array['search_path=public'], f || ' sem search_path';
  assert not has_function_privilege('anon', f, 'execute'), 'anon executa ' || f;
  assert not has_function_privilege('authenticated', f, 'execute'), 'authenticated executa ' || f;
end $$;

-- A1 é do criador: não se convida. Busca E link ao mesmo tempo (ou nenhum dos dois) é inválido.
select pg_temp.expect_error(pg_temp.yinv_sql('A', 1, '01', '02', null), 'DUEL_SEAT_TAKEN');
select pg_temp.expect_error(pg_temp.yinv_sql('A', 2, '01', '02', 'tok-y-x'), 'DUEL_INVITE_INVALID');
select pg_temp.expect_error(pg_temp.yinv_sql('A', 2, '01', null, null), 'DUEL_INVITE_INVALID');
-- quem não é o criador não convida A2 nem B1; ninguém convida a si mesmo
select pg_temp.expect_error(pg_temp.yinv_sql('A', 2, '05', '02', null), 'DUEL_NOT_INVITER');
select pg_temp.expect_error(pg_temp.yinv_sql('B', 1, '05', null, 'tok-y-b1'), 'DUEL_NOT_INVITER');
select pg_temp.expect_error(pg_temp.yinv_sql('A', 2, '01', '01', null), 'DUEL_SELF_CHALLENGE');
-- B2 não abre antes de B1 aceitar, nem para o criador
select pg_temp.expect_error(pg_temp.yinv_sql('B', 2, '01', null, 'tok-y-b2'), 'DUEL_PARTNER_SEAT_CLOSED');
select pg_temp.expect_error(pg_temp.yinv_sql('B', 2, '01', '03', null), 'DUEL_PARTNER_SEAT_CLOSED');

-- o criador convida o adversário (B1) por link: aberta, com token, prazo de 72 h e lembrete zerado
do $$ begin
  update duel_seats set reminded_at = now() - interval '1 day' where id = pg_temp.yseat('B', 1);
  perform * from duel_invite_seat(pg_temp.yseat('B', 1), pg_temp.y('01'), null, 'tok-y-b1', now());
  assert (select status = 'open' and profile_id is null and invite_token = 'tok-y-b1' and invited_by = pg_temp.y('01')
                 and invited_at = now() and expires_at = now() + interval '72 hours' and reminded_at is null
            from duel_seats where id = pg_temp.yseat('B', 1)), 'link da B1 não gravou como esperado';
end $$;
-- B1 convidada por link mas ainda não aceita: B2 segue fechada
select pg_temp.expect_error(pg_temp.yinv_sql('B', 2, '01', null, 'tok-y-b2'), 'DUEL_PARTNER_SEAT_CLOSED');
-- y02 aceita o link da B1
do $$ begin perform * from duel_claim_seat('tok-y-b1', pg_temp.y('02')); end $$;
-- agora B2 abre, mas só para o capitão adversário (y02), nunca para o criador
select pg_temp.expect_error(pg_temp.yinv_sql('B', 2, '01', '03', null), 'DUEL_NOT_INVITER');
-- quem já está no duelo não é convidado para outra vaga
select pg_temp.expect_error(pg_temp.yinv_sql('B', 2, '02', '01', null), 'DUEL_ALREADY_IN');
do $$
declare r record;
begin
  select * into r from duel_invite_seat(pg_temp.yseat('B', 2), pg_temp.y('02'), pg_temp.y('03'), null, now());
  assert r.duel_id = pg_temp.y('90') and r.reopened = false, 'retorno do convite por busca';
  assert (select status = 'invited' and profile_id = pg_temp.y('03') and invited_by = pg_temp.y('02')
                 and expires_at = now() + interval '72 hours'
            from duel_seats where id = pg_temp.yseat('B', 2)), 'B2 não ficou convidada por y02';
end $$;
-- convite no prazo não é substituído
select pg_temp.expect_error(pg_temp.yinv_sql('B', 2, '02', '04', null), 'DUEL_SEAT_TAKEN');
select pg_temp.expect_error(pg_temp.yinv_sql('B', 2, '02', null, 'tok-y-b2'), 'DUEL_SEAT_TAKEN');

-- y03 recusa: a vaga fica recusada com o registro de quem recusou; y02 reabre por link
do $$ begin perform * from duel_respond_seat(pg_temp.yseat('B', 2), pg_temp.y('03'), false); end $$;
do $$
declare r record;
begin
  assert (select status = 'declined' and profile_id = pg_temp.y('03') from duel_seats where id = pg_temp.yseat('B', 2)),
    'a recusa não ficou registrada';
  select * into r from duel_invite_seat(pg_temp.yseat('B', 2), pg_temp.y('02'), null, 'tok-y-b2', now());
  assert r.reopened, 'reabrir a recusada devolve reopened';
  assert (select status = 'open' and profile_id is null and invite_token = 'tok-y-b2' and invited_by = pg_temp.y('02')
            from duel_seats where id = pg_temp.yseat('B', 2)), 'a recusada não reabriu';
end $$;

-- vaga vencida reabre: a A2 com link vencido (cron ainda não passou) e depois marcada `expired`
do $$
declare r record;
begin
  update duel_seats set invite_token = 'tok-y-a2-velho', invited_at = now() - interval '4 days',
                        expires_at = now() - interval '1 day'
   where id = pg_temp.yseat('A', 2);
  select * into r from duel_invite_seat(pg_temp.yseat('A', 2), pg_temp.y('01'), null, 'tok-y-a2', now());
  assert (select status = 'open' and invite_token = 'tok-y-a2' and expires_at = now() + interval '72 hours'
            from duel_seats where id = pg_temp.yseat('A', 2)), 'link vencido não foi trocado';
  update duel_seats set status = 'expired', expires_at = now() - interval '1 hour' where id = pg_temp.yseat('A', 2);
  select * into r from duel_invite_seat(pg_temp.yseat('A', 2), pg_temp.y('01'), pg_temp.y('04'), null, now());
  assert r.reopened, 'vaga expired reabre';
  -- reabrir por busca mata o link antigo: ele não pode reviver com outro dono
  assert (select status = 'invited' and profile_id = pg_temp.y('04') and invite_token is null
            from duel_seats where id = pg_temp.yseat('A', 2)), 'a expirada não reabriu para y04';
  -- convite por busca vencido (ainda `invited`, antes do cron) também reabre
  update duel_seats set expires_at = now() - interval '1 minute' where id = pg_temp.yseat('A', 2);
  select * into r from duel_invite_seat(pg_temp.yseat('A', 2), pg_temp.y('01'), pg_temp.y('05'), null, now());
  assert r.reopened and (select profile_id from duel_seats where id = pg_temp.yseat('A', 2)) = pg_temp.y('05'),
    'convite vencido não reabriu';
end $$;

-- as quatro aceitas: o duelo agenda; e duelo que não espera jogadores não aceita convite
do $$ begin
  perform * from duel_respond_seat(pg_temp.yseat('A', 2), pg_temp.y('05'), true);
  perform * from duel_claim_seat('tok-y-b2', pg_temp.y('06'));
  assert (select status from duels where id = pg_temp.y('90')) = 'scheduled', 'com as 4 aceitas o duelo agenda';
end $$;
select pg_temp.expect_error(pg_temp.yinv_sql('B', 2, '02', '07', null), 'DUEL_NOT_JOINABLE');
update duels set status = 'cancelled' where id = pg_temp.y('90');
select pg_temp.expect_error(pg_temp.yinv_sql('A', 2, '01', '07', null), 'DUEL_NOT_JOINABLE');
select pg_temp.expect_error(format('select * from duel_invite_seat(%L, %L, %L, null, now())',
  gen_random_uuid(), pg_temp.y('01'), pg_temp.y('02')), 'DUEL_SEAT_NOT_FOUND');

-- ===========================================================================================
-- o aceite da B1 de uma dupla dá ao capitão adversário 72 h para chamar o parceiro: o duelo não
-- expira pelo cron entre o aceite da B1 e o convite da B2 (20261215120700_duelos_extend_on_b1_accept.sql)
-- ===========================================================================================
-- o teste reaplica 20261215120200 mais acima (idempotência), o que devolve o corpo antigo de
-- duel_refresh_status: reaplica a 120700 aqui, que também prova que ela roda duas vezes
\ir ../../supabase/migrations/20261215120700_duelos_extend_on_b1_accept.sql
-- 91 (aceite por link), 92 (aceite de convite por busca), 93 (A2 aceita com a B1 ainda aberta):
-- todos com o prazo do duelo já vencido; só a vaga a aceitar tem convite vivo
do $$
declare d text;
begin
  foreach d in array array['91', '92', '93'] loop
    insert into duels (id, sport, format, created_by, expires_at)
      values (pg_temp.y(d), 'padel', 'doubles', pg_temp.y('01'), now() - interval '18 hours');
    insert into duel_seats (duel_id, side, seat, role, profile_id, status)
    select pg_temp.y(d), x.side, x.seat, x.role,
           case when x.side = 'A' and x.seat = 1 then pg_temp.y('01') end,
           case when x.side = 'A' and x.seat = 1 then 'accepted' else 'open' end
      from (values ('A', 1, 'captain'), ('A', 2, 'partner'), ('B', 1, 'captain'), ('B', 2, 'partner')) x(side, seat, role);
  end loop;
  update duel_seats set invite_token = 'tok-y91-b1', expires_at = now() + interval '1 hour'
   where duel_id = pg_temp.y('91') and side = 'B' and seat = 1;
  update duel_seats set profile_id = pg_temp.y('03'), status = 'invited', expires_at = now() + interval '1 hour'
   where duel_id = pg_temp.y('92') and side = 'B' and seat = 1;
  update duel_seats set invite_token = 'tok-y93-a2', expires_at = now() + interval '1 hour'
   where duel_id = pg_temp.y('93') and side = 'A' and seat = 2;
end $$;
do $$ begin
  perform * from duel_claim_seat('tok-y91-b1', pg_temp.y('02'));
  perform * from duel_respond_seat(
    (select id from duel_seats where duel_id = pg_temp.y('92') and side = 'B' and seat = 1), pg_temp.y('03'), true);
  perform * from duel_claim_seat('tok-y93-a2', pg_temp.y('04'));
end $$;
do $$ begin
  assert (select expires_at >= now() + interval '71 hours' from duels where id = pg_temp.y('91')),
    'aceite da B1 por link não estendeu o prazo do duelo';
  assert (select expires_at >= now() + interval '71 hours' from duels where id = pg_temp.y('92')),
    'aceite da B1 por busca não estendeu o prazo do duelo';
  assert (select expires_at < now() from duels where id = pg_temp.y('93')),
    'aceite da A2 com a B1 aberta não deveria estender o prazo';
end $$;
-- o cron do dia seguinte (12 h depois): 91 e 92 seguem esperando o parceiro; 93 expira
do $$ begin
  perform * from duel_expire_stale_seats(now() + interval '12 hours', 200);
  assert (select status from duels where id = pg_temp.y('91')) = 'pending_seats', 'o cron matou o duelo 91';
  assert (select status from duels where id = pg_temp.y('92')) = 'pending_seats', 'o cron matou o duelo 92';
  assert (select status from duels where id = pg_temp.y('93')) = 'expired', 'o duelo 93 deveria expirar';
end $$;
-- a B2 convidada depois do aceite da B1 agenda o duelo normalmente
do $$ begin
  perform * from duel_invite_seat((select id from duel_seats where duel_id = pg_temp.y('91') and side = 'B' and seat = 2),
                                  pg_temp.y('02'), null, 'tok-y91-b2', now());
  perform * from duel_invite_seat((select id from duel_seats where duel_id = pg_temp.y('91') and side = 'A' and seat = 2),
                                  pg_temp.y('01'), null, 'tok-y91-a2', now());
  perform * from duel_claim_seat('tok-y91-b2', pg_temp.y('05'));
  perform * from duel_claim_seat('tok-y91-a2', pg_temp.y('06'));
  assert (select status from duels where id = pg_temp.y('91')) = 'scheduled', 'o 91 deveria agendar';
end $$;
