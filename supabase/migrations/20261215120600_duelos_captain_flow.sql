-- supabase/migrations/20261215120600_duelos_captain_flow.sql
-- Duelos: convidar para uma vaga (busca ou link) com o duelo TRAVADO, e o fluxo do capitão de dupla
-- e mista (spec §7 "Dupla e mista"). Até aqui o app gravava o convite por um `update` guardado pelo
-- estado da vaga, pelo PostgREST, sem travar o duelo; a dupla trouxe regras que dependem de OUTRA
-- vaga (B2 só abre com B1 aceita) e reabertura de vaga vencida, e o cabeçalho de
-- 20261215120200_duelos_seat_rpcs.sql pede que todo escritor de vaga trave o duelo primeiro.
--
--   duel_invite_seat(p_seat, p_actor, p_profile, p_token, p_now)
--     Convida para a vaga: por BUSCA (`p_profile`, a vaga fica `invited` com dono) ou por LINK
--     (`p_token`, a vaga fica `open` sem dono, com o token novo). Exatamente um dos dois.
--
-- QUEM CONVIDA CADA VAGA (espelho puro em lib/duelos/mixed.ts, `seatInviter`/`canOpenPartnerSeat`):
--   A1  é do criador, nasce aceita: nunca se convida (DUEL_SEAT_TAKEN).
--   A2  o criador (o próprio parceiro).          B1  o criador (o capitão adversário).
--   B2  o capitão adversário, e só depois de a B1 estar ACEITA: antes disso DUEL_PARTNER_SEAT_CLOSED
--       (vale até para o criador); com B1 aceita, quem não é o dono da B1 leva DUEL_NOT_INVITER.
--
-- ESTADO DA VAGA (com o duelo travado, relido depois do lock):
--   aceita, ou convidada por busca ainda no prazo ............ DUEL_SEAT_TAKEN
--   aberta sem dono (com ou sem link, no prazo ou não) ......... convite novo / link trocado
--   recusada, `expired`, ou convidada por busca já vencida ..... REABRE (`reopened = true`): sai o
--     dono antigo e o link antigo (nunca revive com outro dono); entra o convite novo.
-- Todo convite grava `invited_by = p_actor`, `invited_at = p_now`, prazo de 72h a partir de `p_now`
-- e zera `reminded_at` (o lembrete de 24h do cron vale para ESTE convite). A busca numa vaga aberta
-- mantém o link que ela tinha: com dono, quem abri-lo recebe "vaga ocupada" (o claim exige
-- `profile_id is null`).
--
-- O que fica no app (features/duelos/duelActions.ts), conferido ANTES desta chamada: o perfil de
-- duelo ativo de quem convida e do alvo, bloqueios, dependentes, o GÊNERO da mista (o stub dos
-- testes de SQL não tem `profiles.gender`, e o gênero não é decisão de corrida: as vagas que
-- restringem o gênero de outra já estão aceitas quando ela abre) e o limite diário de convites.
--
-- TRAVAS: duelo primeiro (`for update`), vagas depois — a mesma ordem de duel_claim_seat,
-- duel_respond_seat, duel_block_player e da manutenção. Mesmo molde das outras RPCs: `security
-- definer`, `search_path` fixo, EXECUTE revogado de public/anon/authenticated, plpgsql.
--
-- Exceções (a MENSAGEM é o código, traduzida em lib/duelos/errors.ts): DUEL_INVITE_INVALID,
-- DUEL_SEAT_NOT_FOUND, DUEL_NOT_JOINABLE, DUEL_SEAT_TAKEN, DUEL_NOT_INVITER, DUEL_PARTNER_SEAT_CLOSED,
-- DUEL_SELF_CHALLENGE, DUEL_ALREADY_IN. Token repetido sobe como unique_violation (23505): o app
-- sorteia outro e tenta de novo.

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

  return query select v_duel, v_reopen;
end;
$$;

revoke all on function public.duel_invite_seat(uuid, uuid, uuid, text, timestamptz) from public, anon, authenticated;
