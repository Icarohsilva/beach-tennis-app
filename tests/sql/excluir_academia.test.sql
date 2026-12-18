set timezone = 'UTC';
\o /dev/null
-- Exclusão de academia pelo painel da plataforma: quem só existia nesta academia é apagado, MENOS
-- quem entrou nos Duelos. Os Duelos não são de academia: apagar o perfil levaria junto o ranking
-- (duel_standings em cascade) e tiraria a pessoa dos duelos dos outros.
create function pg_temp.u(h text) returns uuid language sql immutable as
  $$ select ('00000000-0000-0000-0000-0000000000' || h)::uuid $$;

-- academia a apagar (a1) e uma que fica (a2)
insert into organizations (id, name) values (pg_temp.u('a1'), 'Teste'), (pg_temp.u('a2'), 'Real');
-- p1: só na a1 → apagado. p2: só na a1, mas joga Duelos → fica. p3: na a1 e na a2 → fica.
insert into profiles (id) values (pg_temp.u('01')), (pg_temp.u('02')), (pg_temp.u('03'));
insert into auth.users (id) values (pg_temp.u('01')), (pg_temp.u('02')), (pg_temp.u('03'));
insert into memberships (user_id, organization_id, role) values
  (pg_temp.u('01'), pg_temp.u('a1'), 'student'),
  (pg_temp.u('02'), pg_temp.u('a1'), 'student'),
  (pg_temp.u('03'), pg_temp.u('a1'), 'student'),
  (pg_temp.u('03'), pg_temp.u('a2'), 'student');
insert into duel_profiles (profile_id, birth_date, terms_version)
  values (pg_temp.u('02'), '1990-01-01', 'v1');

do $$
declare res jsonb;
begin
  res := platform_delete_organization(pg_temp.u('a1'));
  assert (res ->> 'deleted_profiles')::int = 1, 'esperava 1 perfil apagado, veio ' || res::text;
  assert not exists (select 1 from organizations where id = pg_temp.u('a1')), 'academia não saiu';
  assert not exists (select 1 from profiles where id = pg_temp.u('01')), 'p1 deveria ter saído';
  assert exists (select 1 from profiles where id = pg_temp.u('02')), 'jogador dos Duelos foi apagado';
  assert exists (select 1 from auth.users where id = pg_temp.u('02')), 'login do jogador dos Duelos foi apagado';
  assert exists (select 1 from duel_profiles where profile_id = pg_temp.u('02')), 'duel_profiles sumiu';
  assert exists (select 1 from profiles where id = pg_temp.u('03')), 'multi-academia foi apagado';
end $$;

-- continua fechada para o app: só a service role chama
do $$
begin
  assert not has_function_privilege('authenticated', 'platform_delete_organization(uuid)', 'execute'),
    'authenticated não pode executar';
  assert not has_function_privilege('anon', 'platform_delete_organization(uuid)', 'execute'),
    'anon não pode executar';
  assert (select prosecdef from pg_proc where proname = 'platform_delete_organization'),
    'tem de ser security definer';
end $$;
