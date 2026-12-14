-- supabase/migrations/20261210120200_rental_pricing.sql
-- Fase 2A (aluguel de quadra), parte do preço: configuração de aluguel por espaço,
-- tabela de preços por faixa e cupons.
--
-- Configuração POR ESPAÇO são colunas de `spaces` (liga, durações, passo, quando pagar);
-- o que é da academia inteira (% de aluno, horizonte) fica em system_settings.
--
-- Leitura: só o admin da academia (RLS). A página pública de reserva lê preço por service
-- role, no servidor: cupom nunca é legível por quem reserva, senão a lista de códigos vazaria.
-- Escrita: nenhuma policy. Faixas gravam por replace_space_prices; cupom, pela service role.
-- Idempotente.

alter table spaces
  add column if not exists rental_enabled boolean not null default false,
  add column if not exists rental_durations int[] not null default '{60,90,120}',
  add column if not exists rental_step_minutes int not null default 30,
  add column if not exists rental_payment_timing text not null default 'on_booking';

-- CHECK não aceita subconsulta, então a regra "todos múltiplos de 30, de 30 a 480" mora numa
-- função imutável.
create or replace function rental_durations_valid(d int[])
returns boolean
language sql immutable
as $$
  select coalesce(cardinality(d), 0) >= 1
    and not exists (select 1 from unnest(d) x where x is null or x < 30 or x > 480 or x % 30 <> 0)
$$;

alter table spaces drop constraint if exists spaces_rental_durations_check;
alter table spaces add constraint spaces_rental_durations_check
  check (rental_durations_valid(rental_durations));

alter table spaces drop constraint if exists spaces_rental_step_minutes_check;
alter table spaces add constraint spaces_rental_step_minutes_check
  check (rental_step_minutes in (30, 60));

alter table spaces drop constraint if exists spaces_rental_payment_timing_check;
alter table spaces add constraint spaces_rental_payment_timing_check
  check (rental_payment_timing in ('on_booking', 'on_site'));

-- Faixas de preço. O fim do dia é gravado como '24:00' (o `time` do Postgres aceita
-- 24:00:00), o mesmo que parsePeriod da fase 1 devolve para ocupação que termina à meia-noite.
create table if not exists space_prices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  space_id uuid not null references spaces(id) on delete cascade,
  day_of_week int not null check (day_of_week between 0 and 6),
  start_time time not null,
  end_time time not null,
  price_per_hour_cents int not null check (price_per_hour_cents > 0),
  check (end_time > start_time)
);

create index if not exists space_prices_space_day_idx
  on space_prices (space_id, day_of_week, start_time);

create table if not exists rental_coupons (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  code text not null,
  kind text not null check (kind in ('percent', 'fixed')),
  value int not null check (value > 0),
  check (kind <> 'percent' or value <= 100),
  valid_from date,
  valid_until date,
  max_uses int check (max_uses is null or max_uses > 0),
  uses int not null default 0 check (uses >= 0),
  is_active boolean not null default true,
  created_at timestamptz default now(),
  unique (organization_id, code)
);

alter table space_prices enable row level security;
alter table rental_coupons enable row level security;

drop policy if exists "space_prices_admin_select" on space_prices;
create policy "space_prices_admin_select" on space_prices for select
  using (organization_id in (select auth_admin_org_ids()));

drop policy if exists "rental_coupons_admin_select" on rental_coupons;
create policy "rental_coupons_admin_select" on rental_coupons for select
  using (organization_id in (select auth_admin_org_ids()));

-- Troca TODAS as faixas de um espaço de uma vez, na mesma transação: apagar e inserir por
-- fora deixaria o espaço sem preço (e sem reserva) no meio, ou com metade das faixas se um
-- insert falhasse. p_rows: [{day_of_week, start_time, end_time, price_per_hour_cents}].
create or replace function replace_space_prices(p_org uuid, p_space uuid, p_rows jsonb)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not exists (select 1 from spaces where id = p_space and organization_id = p_org) then
    raise exception 'SPACE_NOT_FOUND';
  end if;

  -- serializa duas trocas do mesmo espaço
  perform pg_advisory_xact_lock(hashtextextended(p_space::text, 1));

  delete from space_prices where space_id = p_space;

  insert into space_prices (organization_id, space_id, day_of_week, start_time, end_time, price_per_hour_cents)
  select p_org, p_space, r.day_of_week, r.start_time, r.end_time, r.price_per_hour_cents
  from jsonb_to_recordset(coalesce(p_rows, '[]'::jsonb))
    as r(day_of_week int, start_time time, end_time time, price_per_hour_cents int);

  if exists (
    select 1 from space_prices a
    join space_prices b
      on a.space_id = b.space_id and a.day_of_week = b.day_of_week and a.id < b.id
    where a.space_id = p_space
      and a.start_time < b.end_time and b.start_time < a.end_time
  ) then
    raise exception 'PRICE_OVERLAP';
  end if;
end;
$$;

revoke execute on function replace_space_prices(uuid, uuid, jsonb) from public, anon, authenticated;
