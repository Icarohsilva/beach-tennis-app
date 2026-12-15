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
