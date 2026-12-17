-- supabase/migrations/20261215120700_duelos_extend_on_b1_accept.sql
-- Duelos: duas correções nas RPCs de vaga, por `create or replace` (as migrações anteriores já foram
-- publicadas). Os corpos são os de 20261215120200 (`duel_refresh_status`) e 20261215120600
-- (`duel_invite_seat`) copiados; só muda o que está marcado com (120700). Mesmo molde: `security
-- definer`, `search_path` fixo, EXECUTE revogado de public/anon/authenticated.
--
-- 1. O ACEITE DA B1 DÁ PRAZO AO CAPITÃO ADVERSÁRIO. `duels.expires_at` é fixado na criação (+72h) e
--    a manutenção (20261215120500) expira o duelo em `pending_seats` sem vaga viva e com esse prazo
--    vencido. Numa dupla/mista a B2 nasce aberta e SEM prazo (só abre com a B1 aceita), então não
--    conta como viva até o capitão convidá-la: a B1 que aceitava perto do fim (ou depois) do prazo
--    do duelo via o cron diário matar o duelo antes de chamar o parceiro. Agora, enquanto o duelo
--    de 4 vagas espera jogadores com a B1 aceita e a B2 ainda não aceita, `duel_refresh_status`
--    (chamada por `duel_claim_seat` e `duel_respond_seat` depois de todo aceite, com o duelo já
--    travado) faz `expires_at = greatest(expires_at, now() + 72h)`. Centralizado aqui para não
--    reescrever o claim e o respond. Um aceite posterior (A2, por exemplo) pode estender de novo:
--    no máximo quatro aceites por duelo, então o prazo não cresce sem fim.
--
-- 2. `duel_invite_seat` confere `found` depois de reler a vaga e depois do `update`: a vaga apagada
--    no meio (o duelo apagado em cascata, por exemplo) vira DUEL_SEAT_NOT_FOUND em vez de passar
--    com variáveis nulas.

create or replace function public.duel_refresh_status(p_duel uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_format text;
  v_expected int;
  v_total int;
  v_ready int;
begin
  -- trava o duelo: duas vagas aceitas ao mesmo tempo se enxergam (ver o cabeçalho de 120200)
  select d.status, d.format into v_status, v_format
    from duels d where d.id = p_duel for update;
  if not found then
    return false;
  end if;
  if v_status = 'scheduled' then
    return true;
  end if;
  if v_status <> 'pending_seats' then
    return false;
  end if;

  v_expected := case v_format when 'singles' then 2 else 4 end;
  select count(*), count(*) filter (where s.status = 'accepted' and s.profile_id is not null)
    into v_total, v_ready
    from duel_seats s where s.duel_id = p_duel;

  -- tem de haver as vagas do formato, todas aceitas e todas com jogador
  if v_total = v_expected and v_ready = v_expected then
    update duels set status = 'scheduled' where id = p_duel and status = 'pending_seats';
    return true;
  end if;

  -- (120700) dupla/mista com a B1 aceita e a B2 por preencher: o capitão adversário ganha 72h para
  -- chamar o parceiro, senão o cron expira o duelo antes (a B2 sem convite não é vaga viva)
  if v_expected = 4
     and exists (select 1 from duel_seats s
                  where s.duel_id = p_duel and s.side = 'B' and s.seat = 1
                    and s.status = 'accepted' and s.profile_id is not null)
     and not exists (select 1 from duel_seats s
                      where s.duel_id = p_duel and s.side = 'B' and s.seat = 2
                        and s.status = 'accepted' and s.profile_id is not null) then
    update duels d
       set expires_at = greatest(coalesce(d.expires_at, '-infinity'::timestamptz), now() + interval '72 hours')
     where d.id = p_duel;
  end if;
  return false;
end;
$$;

revoke all on function public.duel_refresh_status(uuid) from public, anon, authenticated;

create or replace function public.duel_invite_seat(
  p_seat uuid,
  p_actor uuid,
  p_profile uuid,
  p_token text,
  p_now timestamptz default now()
)
returns table(duel_id uuid, reopened boolean)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_now timestamptz := coalesce(p_now, now());
  v_duel uuid;
  v_dstatus text;
  v_creator uuid;
  v_side text;
  v_seatno int;
  v_sstatus text;
  v_sprofile uuid;
  v_sexpires timestamptz;
  v_b1status text;
  v_b1profile uuid;
  v_reopen boolean;
begin
  if p_actor is null or (p_profile is null) = (p_token is null) or p_token = '' then
    raise exception 'DUEL_INVITE_INVALID' using errcode = '22023';
  end if;

  -- 1. de que duelo é a vaga (sem lock: só descobre o que travar)
  select s.duel_id into v_duel from duel_seats s where s.id = p_seat;
  if not found then
    raise exception 'DUEL_SEAT_NOT_FOUND';
  end if;

  -- 2. duelo primeiro, vagas depois; a vaga é relida com o lock na mão
  select d.status, d.created_by into v_dstatus, v_creator from duels d where d.id = v_duel for update;
  if not found then
    raise exception 'DUEL_SEAT_NOT_FOUND';
  end if;
  if v_dstatus <> 'pending_seats' then
    raise exception 'DUEL_NOT_JOINABLE';
  end if;
  select s.side, s.seat, s.status, s.profile_id, s.expires_at
    into v_side, v_seatno, v_sstatus, v_sprofile, v_sexpires
    from duel_seats s where s.id = p_seat;
  if not found then -- (120700)
    raise exception 'DUEL_SEAT_NOT_FOUND';
  end if;

  -- 3. quem convida esta vaga
  if v_side = 'A' and v_seatno = 1 then
    raise exception 'DUEL_SEAT_TAKEN';
  elsif v_side = 'B' and v_seatno = 2 then
    select s.status, s.profile_id into v_b1status, v_b1profile
      from duel_seats s where s.duel_id = v_duel and s.side = 'B' and s.seat = 1;
    if v_b1status is distinct from 'accepted' or v_b1profile is null then
      raise exception 'DUEL_PARTNER_SEAT_CLOSED';
    end if;
    if v_b1profile <> p_actor then
      raise exception 'DUEL_NOT_INVITER';
    end if;
  elsif v_creator is null or v_creator <> p_actor then
    raise exception 'DUEL_NOT_INVITER';
  end if;

  -- 4. o estado da vaga
  if v_sstatus = 'accepted'
     or (v_sstatus = 'invited' and v_sprofile is not null and v_sexpires is not null and v_sexpires > v_now) then
    raise exception 'DUEL_SEAT_TAKEN';
  end if;
  v_reopen := v_sstatus in ('declined', 'expired') or v_sprofile is not null;

  -- 5. o alvo da busca
  if p_profile is not null then
    if p_profile = p_actor then
      raise exception 'DUEL_SELF_CHALLENGE';
    end if;
    if exists (select 1 from duel_seats s
                where s.duel_id = v_duel and s.id <> p_seat and s.profile_id = p_profile) then
      raise exception 'DUEL_ALREADY_IN';
    end if;
  end if;

  -- 6. grava (token repetido: unique_violation, o app sorteia outro)
  update duel_seats s
     set status = case when p_profile is null then 'open' else 'invited' end,
         profile_id = p_profile,
         invite_token = case
                          when p_token is not null then p_token
                          when v_reopen then null
                          else s.invite_token
                        end,
         invited_by = p_actor,
         invited_at = v_now,
         expires_at = v_now + interval '72 hours',
         reminded_at = null
   where s.id = p_seat;
  if not found then -- (120700)
    raise exception 'DUEL_SEAT_NOT_FOUND';
  end if;

  return query select v_duel, v_reopen;
end;
$$;

revoke all on function public.duel_invite_seat(uuid, uuid, uuid, text, timestamptz) from public, anon, authenticated;
