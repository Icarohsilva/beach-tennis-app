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
-- Como no Supabase: policy com `(select auth.uid())` roda como o papel do cliente.
grant usage on schema auth to anon, authenticated;

create table storage.buckets (
  id text primary key, name text, public boolean,
  file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (bucket_id text);
alter table storage.objects enable row level security;

-- Já existe em produção (memberships.level, tournaments.level).
create type student_level as enum ('A', 'B', 'C', 'D', 'iniciante');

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

-- Carteira (20260910120000_wallets.sql), reduzida: mesma assinatura e mesma idempotência por
-- origem; saldo negativo levanta INSUFFICIENT_BALANCE como a real.
create table wallets (
  organization_id uuid not null, student_id uuid not null,
  balance_cents int not null default 0,
  primary key (organization_id, student_id)
);
create table wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null, student_id uuid not null,
  amount_cents int not null, reason text not null,
  source_table text, source_id uuid, created_by uuid
);
create unique index wallet_transactions_source_key
  on wallet_transactions (organization_id, student_id, reason, source_table, source_id)
  where source_id is not null;
create function wallet_apply(
  p_org uuid, p_student uuid, p_amount_cents int, p_reason text,
  p_source_table text default null, p_source_id uuid default null, p_created_by uuid default null
) returns int language plpgsql security definer set search_path = public as $$
declare v_balance int; v_inserted int;
begin
  insert into wallets (organization_id, student_id) values (p_org, p_student)
    on conflict do nothing;
  select balance_cents into v_balance from wallets
    where organization_id = p_org and student_id = p_student for update;
  if p_amount_cents < 0 and v_balance + p_amount_cents < 0 then
    raise exception 'INSUFFICIENT_BALANCE';
  end if;
  insert into wallet_transactions (organization_id, student_id, amount_cents, reason, source_table, source_id, created_by)
    values (p_org, p_student, p_amount_cents, p_reason, p_source_table, p_source_id, p_created_by)
    on conflict do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then return v_balance; end if;
  update wallets set balance_cents = balance_cents + p_amount_cents
    where organization_id = p_org and student_id = p_student
    returning balance_cents into v_balance;
  return v_balance;
end $$;

-- Pagamentos (001_initial_schema + migrações do day use), reduzidos ao que o aluguel toca.
-- Os valores do enum de tipo são só os que os testes usam; `court_rental` entra pela
-- migração 20261210120100, num arquivo próprio (valor novo de enum não pode ser usado na
-- transação que o criou).
create type payment_status as enum ('pending', 'paid', 'failed', 'refunded');
create type payment_transaction_type as enum ('per_class', 'day_use', 'tournament_entry');
create table dayuse_bookings (id uuid primary key default gen_random_uuid());
create table payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid, student_id uuid not null,
  amount numeric, status payment_status default 'pending',
  type payment_transaction_type, gateway text, gateway_payment_id text,
  paid_at timestamptz,
  dayuse_booking_id uuid references dayuse_bookings(id)
);
-- Estorno do day use (20260910130000_dayuse_refunds.sql), com as colunas que importam.
create table dayuse_refunds (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  booking_id uuid not null unique references dayuse_bookings(id) on delete cascade,
  student_id uuid not null references profiles(id) on delete cascade,
  amount_cents int not null check (amount_cents > 0),
  cause text not null check (cause in ('arena_cancelou', 'aluno_cancelou')),
  status text not null default 'pendente'
);
