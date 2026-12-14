-- supabase/migrations/20261210120300_rentals.sql
-- Fase 2A do aluguel de quadras: a RESERVA (aluguel avulso de um horário de espaço).
--
-- Primeira metade (Task 3): `rentals`, a ocupação do aluguel na agenda única, a reserva
-- atômica (`book_rental_atomic`) e a expiração do hold (`expire_rental_holds`). A segunda
-- metade (Task 4) acrescenta abaixo `payments.rental_id`, o checkout e a generalização do
-- estorno, e recria `expire_rental_holds` com o bloco de `payments` (por isso ela é
-- `create or replace` com a mesma assinatura).
--
-- Por que o aluguel NÃO usa `put_occupancy`:
--   `put_occupancy` transforma conflito em `forced` — certo para a escrita legada (aula,
--   day use), que nunca pode falhar. Para o aluguel é o contrário: vender um horário que já
--   tem dono é o defeito que este recurso existe para impedir. Então a ocupação do aluguel
--   é inserida pelo trigger de `rentals` direto em `space_occupancies`, SEMPRE não forçada,
--   e a `exclusion_violation` sobe (a reserva traduz para SLOT_TAKEN).
--
-- Por que a checagem explícita de sobreposição, se já existe a EXCLUDE:
--   `space_occupancies_no_overlap` é `WHERE NOT forced` — ela não enxerga linha forçada.
--   Uma aula encaixada à força pelo dono no horário 18-19 não barraria um aluguel 18-19
--   pela constraint. Por isso `book_rental_atomic` toma o MESMO advisory lock por espaço
--   de `put_occupancy` (`pg_advisory_xact_lock(hashtextextended(space_id::text, 0))`) e
--   confere a sobreposição contra TODAS as ocupações do espaço, forçadas ou não.
--
-- Hold (reserva aguardando pagamento):
--   o aluguel `holding` ocupa o espaço com `space_occupancies.expires_at = hold_until`.
--   Vencido o prazo, a ocupação deixa de valer: toda leitura filtra
--   `expires_at is null or expires_at > now()`. A LIMPEZA acontece em dois lugares — na
--   própria reserva seguinte naquele espaço (dentro do lock, antes da checagem) e numa
--   passada do cron diário (`expire_rental_holds()` sem escopo). Vencer devolve o uso do
--   cupom e o saldo da carteira; o horário volta a ficar livre.
--
-- Horário de referência: America/Sao_Paulo (`occupancy_period`, da fase 1).

-- ---------------------------------------------------------------------------
-- 1. Prazo da ocupação. Nulo = não expira (aula, day use, torneio, aluguel confirmado).
-- ---------------------------------------------------------------------------
alter table space_occupancies add column if not exists expires_at timestamptz;

-- ---------------------------------------------------------------------------
-- 2. rentals
--
-- `booker_id` é a ÚNICA FK para `profiles`: uma segunda (paid_by, cancelled_by,
-- created_by) deixaria ambíguo o embed `profiles(...)` das telas e o PostgREST recusaria a
-- consulta inteira — o mesmo motivo de `dayuse_bookings.partner_checkin_by`.
-- Aluguel de balcão pode não ter conta (`booker_id` nulo): o nome e o WhatsApp do cliente
-- ficam em `customer_name`/`customer_phone`.
-- ---------------------------------------------------------------------------
create table if not exists rentals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  space_id uuid not null references spaces(id),
  date date not null,
  start_time time not null,
  end_time time not null,
  status text not null check (status in ('holding', 'confirmed', 'cancelled', 'expired')),
  origin text not null check (origin in ('online', 'counter')),
  booker_id uuid references profiles(id) on delete set null,
  customer_name text not null,
  customer_phone text,
  base_cents int not null check (base_cents >= 0),
  discount_cents int not null default 0,
  discount_source text check (discount_source in ('student', 'coupon', 'admin')),
  discount_reason text,
  coupon_id uuid references rental_coupons(id) on delete set null,
  total_cents int not null,
  wallet_cents int not null default 0,
  payment_method text not null
    check (payment_method in ('free', 'wallet', 'mercadopago', 'pix_manual', 'on_site')),
  payment_status text not null check (payment_status in ('pending', 'paid', 'not_required')),
  paid_at timestamptz,
  paid_method text check (paid_method in ('dinheiro', 'pix', 'maquininha', 'online', 'carteira')),
  paid_by uuid,
  hold_until timestamptz,
  receipt_url text,
  receipt_uploaded_at timestamptz,
  refund_pix_key text,
  refund_pix_owner text,
  cancelled_at timestamptz,
  cancelled_by uuid,
  cancel_cause text check (cancel_cause in ('arena_cancelou', 'aluno_cancelou')),
  cancel_reason text,
  created_by uuid,
  created_at timestamptz not null default now(),
  -- '24:00' é válido em `time` e é maior que qualquer outro horário: aluguel até a
  -- meia-noite passa, e `occupancy_period` o leva até 00:00 do dia seguinte.
  check (end_time > start_time),
  check (discount_cents between 0 and base_cents),
  check (total_cents = base_cents - discount_cents),
  check (wallet_cents between 0 and total_cents)
);

create index if not exists rentals_org_date_idx on rentals (organization_id, date);
create index if not exists rentals_booker_date_idx on rentals (booker_id, date desc);
-- A varredura de holds só olha os que ainda seguram horário.
create index if not exists rentals_holding_until_idx on rentals (hold_until) where status = 'holding';

-- RLS: quem reservou lê a própria reserva; admin lê as da academia. NENHUMA policy de
-- escrita: a reserva passa pelo RPC e o resto por server action com service role (que
-- confere o DONO — professor também é admin e não mexe em aluguel).
alter table rentals enable row level security;

drop policy if exists "rentals_select" on rentals;
create policy "rentals_select" on rentals for select
  using (
    booker_id = (select auth.uid())
    or organization_id in (select auth_admin_org_ids())
  );

-- ---------------------------------------------------------------------------
-- 3. Ocupação do aluguel, por trigger.
--
-- Ativo (`holding`/`confirmed`) ocupa; `cancelled`/`expired` libera. Status ou prazo
-- mudando reescreve `expires_at` (confirmar tira o prazo). O lugar e o horário são
-- IMUTÁVEIS no 2A: mover é cancelar e criar, como no day use — mover por update levaria
-- a ocupação para um horário sem passar pela checagem de sobreposição com as forçadas.
--
-- O insert NÃO captura `exclusion_violation`: aluguel sobreposto tem de falhar.
-- O advisory lock é reentrante na mesma transação: vindo do RPC (que já o tem) não custa
-- nada, e um insert direto em `rentals` também fica serializado com as outras escritas.
-- ---------------------------------------------------------------------------
create or replace function rentals_sync_occupancy()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_expires timestamptz;
begin
  if tg_op = 'UPDATE' and (
       new.space_id is distinct from old.space_id
    or new.date is distinct from old.date
    or new.start_time is distinct from old.start_time
    or new.end_time is distinct from old.end_time
  ) then
    raise exception 'RENTAL_SLOT_IMMUTABLE';
  end if;

  if new.status in ('cancelled', 'expired') then
    delete from space_occupancies where source_type = 'rental' and source_id = new.id;
    return null;
  end if;

  v_expires := case when new.status = 'holding' then new.hold_until end;

  if tg_op = 'UPDATE'
     and new.status is not distinct from old.status
     and new.hold_until is not distinct from old.hold_until then
    return null; -- nada que a agenda veja mudou
  end if;

  perform pg_advisory_xact_lock(hashtextextended(new.space_id::text, 0));
  insert into space_occupancies (organization_id, space_id, period, source_type, source_id, expires_at)
  values (new.organization_id, new.space_id,
          occupancy_period(new.date, new.start_time, new.end_time),
          'rental', new.id, v_expires)
  on conflict (source_type, source_id, space_id)
    do update set expires_at = excluded.expires_at;
  return null;
end $$;

revoke all on function rentals_sync_occupancy() from public, anon, authenticated;

drop trigger if exists rentals_sync_occupancy on rentals;
create trigger rentals_sync_occupancy
  after insert or update on rentals
  for each row execute function rentals_sync_occupancy();

-- ---------------------------------------------------------------------------
-- 4. expire_rental_holds: derruba os holds vencidos no escopo e devolve o que eles
--    seguravam (uso do cupom, saldo da carteira). Devolve quantos expirou.
--
-- Escopo: `p_space` (a reserva, dentro do lock daquele espaço), `p_org` (uma academia)
-- ou nenhum (cron, base inteira).
--
-- Concorrência:
--   * Por espaço, expira só com o advisory lock do espaço na mão. Com `p_space` o lock é
--     tomado de novo (reentrante: quem chama de dentro da reserva já o tem). Sem
--     `p_space`, usa `pg_try_advisory_xact_lock` e PULA o espaço ocupado: uma reserva em
--     andamento ali já vai expirar o que precisa, e esperar por ela enquanto esta
--     transação segura cupons e carteiras de outros espaços poderia fechar um ciclo de
--     espera (deadlock) com essa mesma reserva.
--   * `for update skip locked` na linha do aluguel: a que outra transação está mexendo
--     (pagamento chegando, cancelamento) fica para a próxima passada.
--   * Cupons em ordem de id e carteiras em ordem de aluno, depois de todos os aluguéis:
--     ordem estável reduz a chance de duas varreduras se travarem uma à outra.
-- A Task 4 recria esta função acrescentando os `payments` pendentes do aluguel → `failed`.
-- ---------------------------------------------------------------------------
create or replace function expire_rental_holds(p_org uuid default null, p_space uuid default null)
returns int
language plpgsql security definer
set search_path = public
as $$
declare
  v_spaces uuid[];
  v_space uuid;
  v_ids uuid[] := '{}';
  v_batch uuid[];
  r record;
begin
  if p_space is not null then
    perform pg_advisory_xact_lock(hashtextextended(p_space::text, 0));
    v_spaces := array[p_space];
  else
    select coalesce(array_agg(distinct space_id order by space_id), '{}') into v_spaces
    from rentals
    where status = 'holding' and hold_until is not null and hold_until <= now()
      and (p_org is null or organization_id = p_org);
  end if;

  foreach v_space in array v_spaces loop
    if p_space is null and not pg_try_advisory_xact_lock(hashtextextended(v_space::text, 0)) then
      continue;
    end if;

    with alvo as (
      select id from rentals
      where space_id = v_space
        and status = 'holding' and hold_until is not null and hold_until <= now()
        and (p_org is null or organization_id = p_org)
      for update skip locked
    ), vencidos as (
      update rentals rt set status = 'expired'
      from alvo where rt.id = alvo.id
      returning rt.id
    )
    select coalesce(array_agg(id), '{}') into v_batch from vencidos;
    v_ids := v_ids || v_batch;
  end loop;

  if cardinality(v_ids) = 0 then
    return 0;
  end if;

  -- Uso do cupom volta: a reserva caiu sem ter sido paga.
  for r in
    select coupon_id, count(*)::int as n from rentals
    where id = any (v_ids) and coupon_id is not null
    group by coupon_id order by coupon_id
  loop
    update rental_coupons set uses = greatest(uses - r.n, 0) where id = r.coupon_id;
  end loop;

  -- Saldo da carteira volta. Origem com sufixo `:reversal`: o débito foi lançado com
  -- 'rentals', e a mesma origem cairia no `on conflict do nothing` de `wallet_apply`.
  -- Idempotente pelo mesmo índice: expirar de novo não devolve duas vezes.
  for r in
    select id, organization_id, booker_id, wallet_cents from rentals
    where id = any (v_ids) and wallet_cents > 0 and booker_id is not null
    order by booker_id, id
  loop
    perform wallet_apply(r.organization_id, r.booker_id, r.wallet_cents,
                         'rental_booking', 'rentals:reversal', r.id, null);
  end loop;

  return cardinality(v_ids);
end $$;

revoke all on function expire_rental_holds(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. book_rental_atomic: a reserva inteira numa transação.
--
-- Ordem (cada passo depende do anterior):
--   espaço da academia e ativo → lock do espaço → derruba holds vencidos DAQUELE espaço
--   (dentro do lock, senão um hold vencido e ainda não varrido seguraria o horário) →
--   período válido → nenhuma ocupação viva no período, forçada ou não → consome o cupom
--   (update condicional: o último uso disputado por dois só passa para um) → grava o
--   aluguel (o trigger grava a ocupação; `exclusion_violation` vira SLOT_TAKEN) → debita a
--   carteira (`INSUFFICIENT_BALANCE` de `wallet_apply` desfaz tudo, cupom incluso).
--
-- Erros (o app traduz): SPACE_NOT_RENTABLE, INVALID_STATUS, INVALID_HOLD, INVALID_PAYMENT,
-- INVALID_WALLET, INVALID_PERIOD, SLOT_TAKEN, COUPON_EXHAUSTED, INSUFFICIENT_BALANCE.
--
-- Preço, desconto e cupom chegam CALCULADOS (lib/aluguel/pricing.ts, no servidor): o RPC
-- garante a atomicidade (horário, uso do cupom, saldo), não refaz a conta. As checks da
-- tabela seguram a coerência (total = base − desconto, carteira ≤ total).
-- ---------------------------------------------------------------------------
create or replace function book_rental_atomic(
  p_org uuid,
  p_space uuid,
  p_date date,
  p_start time,
  p_end time,
  p_origin text,
  p_status text,
  p_booker uuid,
  p_customer_name text,
  p_customer_phone text,
  p_base_cents int,
  p_discount_cents int,
  p_discount_source text,
  p_discount_reason text,
  p_coupon uuid,
  p_wallet_cents int,
  p_payment_method text,
  p_payment_status text,
  p_paid_method text,
  p_hold_until timestamptz,
  p_created_by uuid
) returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  v_period tstzrange;
  v_id uuid;
  v_paid boolean := p_payment_status = 'paid';
begin
  if not exists (
    select 1 from spaces where id = p_space and organization_id = p_org and is_active
  ) then
    raise exception 'SPACE_NOT_RENTABLE';
  end if;

  if p_status is null or p_status not in ('holding', 'confirmed') then
    raise exception 'INVALID_STATUS';
  end if;
  if p_status = 'holding' and p_hold_until is null then
    raise exception 'INVALID_HOLD';
  end if;
  if p_paid_method is not null and not v_paid then
    raise exception 'INVALID_PAYMENT';
  end if;
  if coalesce(p_wallet_cents, 0) > 0 and p_booker is null then
    raise exception 'INVALID_WALLET';
  end if;

  -- O mesmo lock de `put_occupancy` (fase 1): serializa toda escrita neste espaço.
  perform pg_advisory_xact_lock(hashtextextended(p_space::text, 0));
  perform expire_rental_holds(p_space := p_space);

  v_period := occupancy_period(p_date, p_start, p_end);
  if v_period is null then
    raise exception 'INVALID_PERIOD';
  end if;

  -- Forçadas incluídas: a EXCLUDE (`where not forced`) não as enxerga.
  if exists (
    select 1 from space_occupancies
    where space_id = p_space and period && v_period
      and (expires_at is null or expires_at > now())
  ) then
    raise exception 'SLOT_TAKEN';
  end if;

  if p_coupon is not null then
    update rental_coupons set uses = uses + 1
    where id = p_coupon and organization_id = p_org and is_active
      and (max_uses is null or uses < max_uses);
    if not found then
      raise exception 'COUPON_EXHAUSTED';
    end if;
  end if;

  begin
    insert into rentals (
      organization_id, space_id, date, start_time, end_time, status, origin,
      booker_id, customer_name, customer_phone,
      base_cents, discount_cents, discount_source, discount_reason, coupon_id,
      total_cents, wallet_cents, payment_method, payment_status,
      paid_at, paid_method, paid_by, hold_until, created_by
    ) values (
      p_org, p_space, p_date, p_start, p_end, p_status, p_origin,
      p_booker, p_customer_name, p_customer_phone,
      p_base_cents, coalesce(p_discount_cents, 0), p_discount_source, p_discount_reason, p_coupon,
      p_base_cents - coalesce(p_discount_cents, 0), coalesce(p_wallet_cents, 0),
      p_payment_method, p_payment_status,
      case when v_paid then now() end, p_paid_method, case when v_paid then p_created_by end,
      case when p_status = 'holding' then p_hold_until end, p_created_by
    )
    returning id into v_id;
  exception when exclusion_violation then
    -- Uma ocupação viva que a checagem acima não viu (hold vencido preso por outra
    -- transação, por exemplo). O cupom consumido é desfeito junto, pelo raise.
    raise exception 'SLOT_TAKEN';
  end;

  if coalesce(p_wallet_cents, 0) > 0 then
    perform wallet_apply(p_org, p_booker, -p_wallet_cents, 'rental_booking', 'rentals', v_id, p_created_by);
  end if;

  return v_id;
end $$;

revoke all on function book_rental_atomic(
  uuid, uuid, date, time, time, text, text, uuid, text, text, int, int, text, text, uuid, int,
  text, text, text, timestamptz, uuid
) from public, anon, authenticated;
