-- Stub mínimo do schema do Supabase: só o que as migrações novas e os testes tocam.
-- Colunas acompanham as tabelas reais; ao usar uma coluna nova num teste, acrescente aqui.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon;
  end if;
end $$;

-- Como no Supabase: função nova em public nasce executável por anon/authenticated.
-- Sem isto, um `revoke ... from public` incompleto passaria despercebido.
alter default privileges in schema public grant execute on functions to anon, authenticated;
-- Também como no Supabase: tabela nova em public nasce com todos os privilégios para
-- anon/authenticated, e quem barra a escrita é a RLS. Sem isto, um teste de "authenticated não
-- escreve" passaria pela falta de GRANT, sem medir a policy.
alter default privileges in schema public grant all on tables to anon, authenticated;

create schema if not exists auth;
create schema if not exists storage;
-- O Supabase instala extensões no schema `extensions` (btree_gist vai para lá).
create schema if not exists extensions;

create or replace function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('test.uid', true), '')::uuid $$;

create table storage.buckets (
  id text primary key, name text, public boolean,
  file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (bucket_id text);
alter table storage.objects enable row level security;

create table organizations (id uuid primary key default gen_random_uuid());
create table profiles (id uuid primary key default gen_random_uuid());
create table memberships (
  user_id uuid, organization_id uuid references organizations(id), role text
);
create table classes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references organizations(id),
  day_of_week int, start_time time, end_time time, court int,
  is_active boolean default true
);
-- `status` é enum em produção (001_initial_schema): comparar com texto tem de funcionar
-- contra o enum, não só contra `text`.
create type session_status as enum ('scheduled', 'completed', 'cancelled');
create table class_sessions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references organizations(id),
  class_id uuid references classes(id),
  session_date date, status session_status not null default 'scheduled',
  start_time time, end_time time, court int,
  unique (class_id, session_date)
);
create table dayuse_slots (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references organizations(id),
  court int, date date, start_time time, end_time time,
  is_active boolean default true
);
create table dayuse_recurrences (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references organizations(id),
  court int
);
-- `start_time` já existe em produção (20260826000500_tournament_content): a migração de
-- espelhamento tem de conviver com ela (`add column if not exists`).
create table tournaments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references organizations(id),
  date date, start_time time
);

create function auth_admin_org_ids() returns setof uuid language sql stable security definer as
  $$ select organization_id from memberships where user_id = auth.uid() and role = 'admin' $$;
create function auth_org_ids() returns setof uuid language sql stable security definer as
  $$ select organization_id from memberships where user_id = auth.uid() $$;

create table platform_subscriptions (organization_id uuid primary key, status text);
create table platform_admin_audit_log (
  id uuid default gen_random_uuid(), action text,
  constraint platform_admin_audit_log_action_check check (action in ('suspend_org'))
);
