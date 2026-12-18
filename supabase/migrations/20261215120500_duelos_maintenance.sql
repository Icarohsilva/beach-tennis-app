-- supabase/migrations/20261215120500_duelos_maintenance.sql
-- Duelos: a manutenção diária (cron `duelos-manutencao`, spec §7 "Temporada"). Quatro funções,
-- chamadas só pelo cron com service role, cada uma idempotente: a segunda chamada não acha nada,
-- não muda nada e devolve zero linhas. O cron avisa as pessoas DEPOIS do commit, só pelas linhas
-- que a função acabou de mudar; por isso rodar de novo nunca repete aviso.
--
--   duel_expire_stale_seats(p_now, p_limit)   vaga open/invited vencida -> expired; duelo em
--                                             `pending_seats` sem vaga viva e com o prazo do
--                                             duelo vencido -> expired (avisa o criador)
--   duel_expire_stale_results(p_now, p_limit) placar `pending` vencido -> expired, duelo -> expired,
--                                             sem ponto (nada em duel_points/duel_standings)
--   duel_mark_expiring(p_now, p_limit)        o que vence nas próximas 24h, marcado UMA vez
--                                             (`reminded_at`): placar pendente e convite por busca
--   duel_close_seasons(p_today)               temporada `active` com `ends_on < p_today` -> closed;
--                                             cria a do trimestre de `p_today` se faltar
--
-- Mesmo molde das outras RPCs dos Duelos: `security definer`, `search_path` fixo, EXECUTE revogado
-- de public/anon/authenticated, plpgsql. Todas recebem `p_now`/`p_today` para o teste controlar o
-- relógio (o cron passa o seu).
--
-- POR QUE NO BANCO, E NÃO UPDATE PELO POSTGREST: o cron muda estados que as pessoas mudam ao mesmo
-- tempo (confirmar o placar 1 s antes de ele vencer, aceitar a vaga enquanto ela expira). O
-- PostgREST não trava linha; aqui cada duelo é travado (`for update`) ANTES das vagas e do
-- resultado, a mesma ordem das RPCs de vaga e de placar, e a condição é lida de novo depois do
-- lock. Quem chegou antes vence: se a confirmação commitou, o placar já não está `pending` e o
-- cron passa reto; se o cron commitou, a confirmação lê `expired` e recebe DUEL_NOT_AWAITING.
-- Sem `skip locked`: pular o duelo travado é correto só até a próxima passada, mas a passada é
-- diária. Em vez disso o trabalho vai em lotes (`p_limit` duelos por chamada, em ordem de id, a
-- mesma ordem de `duel_block_player`), e o cron chama de novo até a função devolver zero linhas
-- ou o orçamento de tempo acabar.
--
-- RÉGUA DO VENCIMENTO: `<= p_now` venceu, igual a `duel_claim_seat` (`expires_at > now()` ainda
-- vale) e a `duel_confirm_result` (`confirm_by <= p_now` é DUEL_RESULT_EXPIRED).
--
-- DUELO EM `pending_seats` só expira quando as DUAS coisas valem: nenhuma vaga viva (open/invited
-- com prazo no futuro) e o prazo do próprio duelo (`duels.expires_at`, criação + 72h; nulo conta
-- como vencido, falha fechada como `seatState`) já passou. Só a primeira expiraria o duelo recém-
-- criado (as vagas nascem abertas SEM prazo, até ganharem link ou convite) e o que teve a vaga
-- recusada há pouco (o criador pode reabri-la). Só a segunda mataria o duelo cujo convite foi
-- reenviado depois da criação e ainda vale. Ao expirar o duelo, as vagas open/invited que restarem
-- (as sem prazo) também viram `expired`.
--
-- `scheduled` não expira por aqui (spec §6: agendado só vai a placar lançado ou cancelado) e
-- `awaiting_confirmation` nunca é CANCELADO: só expira pelo placar.

alter table duel_results add column if not exists reminded_at timestamptz;
alter table duel_seats add column if not exists reminded_at timestamptz;

-- O cron procura o que venceu: sem estes índices, cada passada varreria as tabelas inteiras.
create index if not exists duel_seats_live_expiry_idx
  on duel_seats (expires_at) where status in ('open', 'invited');
create index if not exists duel_results_pending_confirm_idx
  on duel_results (confirm_by) where status = 'pending';
create index if not exists duels_pending_seats_idx
  on duels (id) where status = 'pending_seats';

create or replace function public.duel_expire_stale_seats(p_now timestamptz, p_limit int default 200)
returns table(duel_id uuid, created_by uuid, seats_expired int, duel_expired boolean)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_id uuid;
  v_creator uuid;
  v_status text;
  v_dexpires timestamptz;
  v_seats int;
  v_more int;
  v_dead boolean;
begin
  for v_id in
    select d.id from duels d
     where d.status = 'pending_seats'
       and (
         exists (select 1 from duel_seats s
                  where s.duel_id = d.id and s.status in ('open', 'invited') and s.expires_at <= p_now)
         or (coalesce(d.expires_at, '-infinity'::timestamptz) <= p_now
             and not exists (select 1 from duel_seats s
                              where s.duel_id = d.id and s.status in ('open', 'invited')
                                and s.expires_at > p_now))
       )
     order by d.id
     limit greatest(coalesce(p_limit, 200), 1)
  loop
    -- o duelo primeiro; depois do lock, tudo é lido de novo
    select d.status, d.created_by, d.expires_at into v_status, v_creator, v_dexpires
      from duels d where d.id = v_id for update;
    if not found or v_status <> 'pending_seats' then
      continue;
    end if;

    update duel_seats s set status = 'expired'
     where s.duel_id = v_id and s.status in ('open', 'invited') and s.expires_at <= p_now;
    get diagnostics v_seats = row_count;

    v_dead := coalesce(v_dexpires, '-infinity'::timestamptz) <= p_now
      and not exists (select 1 from duel_seats s
                       where s.duel_id = v_id and s.status in ('open', 'invited') and s.expires_at > p_now);
    if v_dead then
      -- as vagas que sobraram sem prazo (nunca convidadas) acompanham o duelo
      update duel_seats s set status = 'expired'
       where s.duel_id = v_id and s.status in ('open', 'invited');
      get diagnostics v_more = row_count;
      v_seats := v_seats + v_more;
      update duels set status = 'expired' where id = v_id and status = 'pending_seats';
    end if;

    if v_seats > 0 or v_dead then
      return query select v_id, v_creator, v_seats, v_dead;
    end if;
  end loop;
end;
$$;

revoke all on function public.duel_expire_stale_seats(timestamptz, int) from public, anon, authenticated;

create or replace function public.duel_expire_stale_results(p_now timestamptz, p_limit int default 200)
returns table(duel_id uuid, player_ids uuid[])
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_id uuid;
  v_dstatus text;
  v_rstatus text;
  v_confirm_by timestamptz;
begin
  for v_id in
    select r.duel_id from duel_results r
      join duels d on d.id = r.duel_id
     where r.status = 'pending' and r.confirm_by <= p_now and d.status = 'awaiting_confirmation'
     order by r.duel_id
     limit greatest(coalesce(p_limit, 200), 1)
  loop
    -- duelo, depois resultado (a ordem de `duel_confirm_result`), e a condição relida
    select d.status into v_dstatus from duels d where d.id = v_id for update;
    if not found or v_dstatus <> 'awaiting_confirmation' then
      continue;
    end if;
    select r.status, r.confirm_by into v_rstatus, v_confirm_by
      from duel_results r where r.duel_id = v_id for update;
    if not found or v_rstatus <> 'pending' or v_confirm_by > p_now then
      continue;
    end if;

    update duel_results r set status = 'expired', resolved_at = p_now
     where r.duel_id = v_id and r.status = 'pending';
    update duels set status = 'expired' where id = v_id and status = 'awaiting_confirmation';

    return query
      select v_id, coalesce(array_agg(distinct s.profile_id), '{}'::uuid[])
        from duel_seats s
       where s.duel_id = v_id and s.status = 'accepted' and s.profile_id is not null;
  end loop;
end;
$$;

revoke all on function public.duel_expire_stale_results(timestamptz, int) from public, anon, authenticated;

-- Aviso de 24h. Não muda estado de ninguém (só a marca `reminded_at`), então não trava o duelo:
-- o `update` guardado relê a linha depois do lock dela (`status`, `reminded_at is null`), e um
-- placar confirmado ou uma vaga aceita no meio do caminho não são marcados. Uma linha por item:
-- `kind` = 'result' (avisa quem precisa responder, o lado OPOSTO ao de quem lançou; lado
-- desconhecido avisa todos menos quem lançou) ou 'seat' (avisa o convidado por busca; o link sem
-- dono não tem a quem avisar).
create or replace function public.duel_mark_expiring(p_now timestamptz, p_limit int default 200)
returns table(kind text, item_id uuid, duel_id uuid, recipients uuid[])
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_lim int := greatest(coalesce(p_limit, 200), 1);
  v_hi timestamptz := p_now + interval '24 hours';
begin
  return query
  with marked as (
    update duel_results r set reminded_at = p_now
     where r.id in (
       select r2.id from duel_results r2
        where r2.status = 'pending' and r2.reminded_at is null
          and r2.confirm_by > p_now and r2.confirm_by <= v_hi
        order by r2.id
        limit v_lim)
       and r.status = 'pending' and r.reminded_at is null
       and r.confirm_by > p_now and r.confirm_by <= v_hi
    returning r.id, r.duel_id, r.submitted_by, r.submitted_side
  )
  select 'result'::text, m.id, m.duel_id,
         coalesce(array_agg(distinct s.profile_id) filter (where s.profile_id is not null), '{}'::uuid[])
    from marked m
    left join duel_seats s
      on s.duel_id = m.duel_id and s.status = 'accepted' and s.profile_id is not null
     and s.profile_id is distinct from m.submitted_by
     and (m.submitted_side is null or s.side <> m.submitted_side)
   group by m.id, m.duel_id;

  return query
  with marked as (
    update duel_seats s set reminded_at = p_now
     where s.id in (
       select s2.id from duel_seats s2
         join duels d on d.id = s2.duel_id and d.status = 'pending_seats'
        where s2.status = 'invited' and s2.profile_id is not null and s2.reminded_at is null
          and s2.expires_at > p_now and s2.expires_at <= v_hi
        order by s2.id
        limit v_lim)
       and s.status = 'invited' and s.profile_id is not null and s.reminded_at is null
       and s.expires_at > p_now and s.expires_at <= v_hi
    returning s.id, s.duel_id, s.profile_id
  )
  select 'seat'::text, m.id, m.duel_id, array[m.profile_id] from marked m;
end;
$$;

revoke all on function public.duel_mark_expiring(timestamptz, int) from public, anon, authenticated;

-- Fecha o que terminou e garante a temporada do trimestre de `p_today` (a mesma conta e o mesmo
-- `on conflict` de `duel_confirm_result`, que continua criando sob demanda: aqui é só para a
-- temporada nova existir desde o primeiro dia, mesmo sem confirmação). Fechar não apaga nada: o
-- histórico é lido de `duel_standings`.
create or replace function public.duel_close_seasons(p_today date)
returns table(season_id uuid, starts_on date, ends_on date)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_qstart date := date_trunc('quarter', p_today::timestamp)::date;
begin
  if p_today is null then
    raise exception 'DUEL_TODAY_REQUIRED' using errcode = '22023';
  end if;

  insert into duel_seasons (starts_on, ends_on)
    values (v_qstart, (v_qstart + interval '3 months')::date - 1)
  on conflict (starts_on) do nothing;

  return query
    update duel_seasons ds set status = 'closed'
     where ds.status = 'active' and ds.ends_on < p_today
    returning ds.id, ds.starts_on, ds.ends_on;
end;
$$;

revoke all on function public.duel_close_seasons(date) from public, anon, authenticated;
