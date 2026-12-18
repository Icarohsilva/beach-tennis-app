-- supabase/migrations/20261215120400_duelos_blocked_check.sql
-- Duelos: bloqueio (spec §7 "Bloquear e denunciar"). Três peças:
--
--   1. `duel_claim_seat` e `duel_respond_seat` passam a recusar com `DUEL_BLOCKED` quem tem
--      bloqueio, em QUALQUER sentido, com o criador do duelo ou com quem já tem vaga ACEITA nele.
--      Os corpos são os de 20261215120200 copiados sem outra mudança; a checagem roda DENTRO do
--      lock da linha do duelo (depois do ALREADY_IN, no claim; só no aceite, no respond: recusar
--      continua livre). O app traduz o código para um texto que não diz quem bloqueou quem.
--
--   2. `duel_block_player(p_by, p_target)`: grava o bloqueio e cancela, na MESMA transação, os
--      duelos abertos em que os dois participam. O app não segura trava de linha pelo PostgREST,
--      por isso isto é RPC. Devolve cada duelo cancelado com quem avisar (todos os participantes
--      menos quem bloqueou; o aviso é genérico, "duelo cancelado", e não diz o motivo).
--
--   3. A auditoria da plataforma aceita a ação `remove_from_duelos` (moderação do super-admin,
--      features/duelos/safetyActions.ts). Guardado por `to_regclass`: o stub dos testes de SQL não
--      tem a tabela.
--
-- COMO O BLOQUEIO NÃO PERDE UM ACEITE CONCORRENTE: `duel_block_player` trava (`for update`, em
-- ordem de id) TODO duelo aberto em que um dos dois já aparece (criador ou qualquer vaga), e SÓ
-- DEPOIS, num comando novo (snapshot novo em read committed), escolhe os que têm os dois. Um aceite
-- que estava com o duelo travado termina antes e passa a ser visto: o duelo é cancelado. Um aceite
-- que chega depois espera o bloqueio commitar e então vê a linha de `duel_blocks`: DUEL_BLOCKED.
-- Resíduo conhecido: se NENHUM dos dois estava no duelo quando o bloqueio começou (os dois
-- aceitando vagas do duelo de um terceiro dentro dos poucos milissegundos da transação do
-- bloqueio), nada há para travar e os dois podem entrar. Fechar isso exigiria uma trava por pessoa
-- no claim ANTES do lock do duelo, o que muda a ordem de travas daquela função.
--
-- `awaiting_confirmation` NÃO é cancelado (a máquina de estados não deixa, lib/duelos/rules.ts):
-- o placar lançado segue para confirmar, contestar ou expirar, como em `leaveDuelos`. As vagas
-- ficam como estão: o duelo cancelado é o registro (mesmo efeito de `cancelDuel`).
--
-- Exceções novas (a MENSAGEM é o código): DUEL_BLOCKED (claim/respond), DUEL_SELF_BLOCK e
-- DUEL_PLAYER_NOT_FOUND (block).

create or replace function public.duel_claim_seat(p_token text, p_profile uuid)
returns table(duel_id uuid, seat_id uuid, scheduled boolean)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_used text := 'used:' || coalesce(p_token, '');
  v_duel uuid;
  v_seat uuid;
  v_dstatus text;
  v_creator uuid;
  v_claimed uuid;
  v_sstatus text;
  v_sprofile uuid;
  v_sexpires timestamptz;
  v_scheduled boolean;
begin
  if p_token is null or p_token = '' then
    raise exception 'DUEL_SEAT_NOT_FOUND';
  end if;

  -- 1. de quem é o token? (sem lock: só descobre o duelo, que é o que se trava). Também casa a
  --    marca de token usado, para o aceite repetido receber TAKEN e não "não encontrado".
  select s.id, s.duel_id into v_seat, v_duel
    from duel_seats s where s.invite_token in (p_token, v_used);
  if not found then
    raise exception 'DUEL_SEAT_NOT_FOUND';
  end if;

  -- 2. trava o duelo e só depois decide: a partir daqui o que as outras sessões do mesmo duelo
  --    já commitaram é visível, e as que chegarem esperam esta terminar
  select d.status, d.created_by into v_dstatus, v_creator
    from duels d where d.id = v_duel for update;
  if not found then
    raise exception 'DUEL_SEAT_NOT_FOUND';
  end if;

  -- 3. o que não depende de a vaga estar livre. A ordem importa para quem lê a mensagem: o
  --    criador antes de tudo (ele já tem a vaga A1, ALREADY_IN o confundiria); quem já está no
  --    duelo (aceita, convidada ou recusada) é levado para o duelo; duelo morto vem antes de
  --    pedir a quem não tem perfil que entre nos Duelos por nada.
  if p_profile is not null and p_profile = v_creator then
    raise exception 'DUEL_SELF_CHALLENGE';
  end if;
  if exists (select 1 from duel_seats s where s.duel_id = v_duel and s.profile_id = p_profile) then
    raise exception 'DUEL_ALREADY_IN';
  end if;
  -- bloqueio em qualquer sentido com o criador ou com quem já aceitou (20261215120400)
  if exists (
    select 1
      from duel_blocks b
      join (select v_creator as pid
            union
            select s.profile_id from duel_seats s
             where s.duel_id = v_duel and s.status = 'accepted' and s.profile_id is not null) p
        on (b.blocker_id = p_profile and b.blocked_id = p.pid)
        or (b.blocked_id = p_profile and b.blocker_id = p.pid)
  ) then
    raise exception 'DUEL_BLOCKED';
  end if;
  if v_dstatus in ('cancelled', 'expired') then
    raise exception 'DUEL_NOT_JOINABLE';
  end if;
  if not exists (select 1 from duel_profiles dp where dp.profile_id = p_profile and dp.left_at is null) then
    raise exception 'DUEL_PROFILE_REQUIRED';
  end if;

  -- 4. a posse: um único update. Só entra em duelo que ainda espera vaga (um duelo agendado ou
  --    adiante não tem vaga livre; se algum dia tiver, por defeito de dados, não a entrega).
  if v_dstatus = 'pending_seats' then
    begin
      update duel_seats s
         set profile_id = p_profile,
             status = 'accepted',
             invite_token = v_used
       where s.invite_token = p_token
         and s.profile_id is null
         and s.status in ('open', 'invited')
         and s.expires_at > now()
      returning s.id into v_claimed;
    exception when unique_violation then
      -- a mesma pessoa tomando duas vagas do duelo por um caminho que não travou o duelo
      raise exception 'DUEL_ALREADY_IN';
    end;
  end if;

  if v_claimed is null then
    -- 5. zero linhas: por quê? (segunda consulta, sobre o estado de hoje da vaga)
    select s.status, s.profile_id, s.expires_at into v_sstatus, v_sprofile, v_sexpires
      from duel_seats s where s.id = v_seat;
    if not found then
      raise exception 'DUEL_SEAT_NOT_FOUND';
    end if;
    if v_sprofile is not null or v_sstatus in ('accepted', 'declined') then
      raise exception 'DUEL_SEAT_TAKEN';
    end if;
    if v_sstatus = 'expired' or v_sexpires is null or v_sexpires <= now() then
      raise exception 'DUEL_SEAT_EXPIRED';
    end if;
    if v_dstatus <> 'pending_seats' then
      raise exception 'DUEL_NOT_JOINABLE';
    end if;
    -- livre e dentro do prazo, mas o token não casou mais: foi trocado no meio da chamada
    raise exception 'DUEL_SEAT_NOT_FOUND';
  end if;

  v_scheduled := duel_refresh_status(v_duel);
  return query select v_duel, v_claimed, v_scheduled;
end;
$$;

revoke all on function public.duel_claim_seat(text, uuid) from public, anon, authenticated;

create or replace function public.duel_respond_seat(p_seat uuid, p_profile uuid, p_accept boolean)
returns table(duel_id uuid, scheduled boolean)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_duel uuid;
  v_dstatus text;
  v_creator uuid;
  v_sstatus text;
  v_sexpires timestamptz;
  v_done uuid;
  v_scheduled boolean := false;
begin
  if p_accept is null then
    raise exception 'DUEL_ANSWER_REQUIRED' using errcode = '22023';
  end if;

  -- só a vaga DESTA pessoa responde: outra pessoa e vaga inexistente são o mesmo erro
  select s.duel_id into v_duel
    from duel_seats s where s.id = p_seat and s.profile_id = p_profile;
  if not found then
    raise exception 'DUEL_SEAT_NOT_FOUND';
  end if;

  -- duelo primeiro, vaga depois (mesma ordem do claim); lê a vaga de novo já com o lock
  select d.status, d.created_by into v_dstatus, v_creator from duels d where d.id = v_duel for update;
  if not found then
    raise exception 'DUEL_SEAT_NOT_FOUND';
  end if;
  select s.status, s.expires_at into v_sstatus, v_sexpires
    from duel_seats s where s.id = p_seat and s.profile_id = p_profile;
  if not found then
    raise exception 'DUEL_SEAT_NOT_FOUND';
  end if;

  if v_dstatus in ('cancelled', 'expired') then
    raise exception 'DUEL_NOT_JOINABLE';
  end if;
  if v_sstatus = 'expired' or (v_sstatus = 'invited' and (v_sexpires is null or v_sexpires <= now())) then
    raise exception 'DUEL_SEAT_EXPIRED';
  end if;
  if v_sstatus <> 'invited' then
    raise exception 'DUEL_SEAT_NOT_FOUND'; -- sem convite pendente (já aceito ou recusado)
  end if;
  if v_dstatus <> 'pending_seats' then
    raise exception 'DUEL_NOT_JOINABLE';
  end if;

  if p_accept then
    if not exists (select 1 from duel_profiles dp where dp.profile_id = p_profile and dp.left_at is null) then
      raise exception 'DUEL_PROFILE_REQUIRED';
    end if;
    -- bloqueio em qualquer sentido com o criador ou com quem já aceitou (20261215120400).
    -- Só no aceite: recusar continua livre.
    if exists (
      select 1
        from duel_blocks b
        join (select v_creator as pid
              union
              select s.profile_id from duel_seats s
               where s.duel_id = v_duel and s.status = 'accepted' and s.profile_id is not null) p
          on (b.blocker_id = p_profile and b.blocked_id = p.pid)
          or (b.blocked_id = p_profile and b.blocker_id = p.pid)
    ) then
      raise exception 'DUEL_BLOCKED';
    end if;
    -- aceita e mata o link da vaga, se ela tinha um (ver o cabeçalho)
    update duel_seats s
       set status = 'accepted',
           invite_token = case when s.invite_token is null then null else 'used:' || s.invite_token end
     where s.id = p_seat and s.profile_id = p_profile and s.status = 'invited'
    returning s.id into v_done;
  else
    update duel_seats s
       set status = 'declined'
     where s.id = p_seat and s.profile_id = p_profile and s.status = 'invited'
    returning s.id into v_done;
  end if;

  if v_done is null then
    raise exception 'DUEL_SEAT_NOT_FOUND';
  end if;
  if p_accept then
    v_scheduled := duel_refresh_status(v_duel);
  end if;
  return query select v_duel, v_scheduled;
end;
$$;

revoke all on function public.duel_respond_seat(uuid, uuid, boolean) from public, anon, authenticated;

-- Participar de um duelo, para o bloqueio: ser o criador, ter vaga aceita ou ter convite pendente
-- ainda no prazo (mesma régua de `leaveDuelos`). Vaga recusada ou vencida não conta.
create or replace function public.duel_block_player(p_by uuid, p_target uuid)
returns table(cancelled_duel uuid, notify_ids uuid[])
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_by is null or p_target is null then
    raise exception 'DUEL_PLAYER_NOT_FOUND';
  end if;
  if p_by = p_target then
    raise exception 'DUEL_SELF_BLOCK';
  end if;
  if not exists (select 1 from profiles where id = p_target) then
    raise exception 'DUEL_PLAYER_NOT_FOUND';
  end if;

  -- 1. o bloqueio (repetir não duplica nem falha)
  insert into duel_blocks (blocker_id, blocked_id) values (p_by, p_target)
    on conflict do nothing;

  -- 2. trava, em ordem de id, todo duelo ABERTO em que um dos dois aparece (criador ou qualquer
  --    vaga). Mais largo que o necessário de propósito: quem está aceitando uma vaga agora ainda
  --    não aparece, mas o outro sim (ver o cabeçalho).
  perform 1
     from duels d
    where d.status in ('pending_seats', 'scheduled', 'awaiting_confirmation')
      and (d.created_by in (p_by, p_target)
           or exists (select 1 from duel_seats s
                       where s.duel_id = d.id and s.profile_id in (p_by, p_target)))
    order by d.id
      for update;

  -- 3. comando novo, snapshot novo: com as travas na mão, cancela os que têm OS DOIS. Só
  --    `pending_seats`/`scheduled`: placar lançado segue o próprio caminho.
  return query
  with part as (
    select d.id as did, d.created_by as pid from duels d
     where d.status in ('pending_seats', 'scheduled')
       and d.created_by in (p_by, p_target)
    union
    select s.duel_id, s.profile_id from duel_seats s
      join duels d on d.id = s.duel_id and d.status in ('pending_seats', 'scheduled')
     where s.profile_id in (p_by, p_target)
       and (s.status = 'accepted' or (s.status = 'invited' and s.expires_at > now()))
  ),
  both_in as (
    select did from part where pid = p_by
    intersect
    select did from part where pid = p_target
  ),
  cancelled as (
    update duels d set status = 'cancelled'
     where d.id in (select did from both_in)
       and d.status in ('pending_seats', 'scheduled')
    returning d.id, d.created_by
  )
  -- quem avisar: o criador e quem tinha vaga (aceita ou convite no prazo), menos quem bloqueou
  select c.id,
         coalesce((select array_agg(distinct x.pid)
                     from (select c.created_by as pid
                           union
                           select s.profile_id from duel_seats s
                            where s.duel_id = c.id
                              and (s.status = 'accepted' or (s.status = 'invited' and s.expires_at > now()))) x
                    where x.pid is not null and x.pid <> p_by), array[]::uuid[])
    from cancelled c
   order by c.id;
end;
$$;

revoke all on function public.duel_block_player(uuid, uuid) from public, anon, authenticated;

-- Auditoria da plataforma: a moderação dos Duelos grava `remove_from_duelos` (sem academia:
-- `organization_id` nulo). Mesma lista de 20261207120000 mais a ação nova.
do $$
begin
  if to_regclass('public.platform_admin_audit_log') is not null then
    alter table platform_admin_audit_log
      drop constraint if exists platform_admin_audit_log_action_check;
    alter table platform_admin_audit_log
      add constraint platform_admin_audit_log_action_check
      check (action in (
        'suspend_org',
        'reactivate_org',
        'extend_trial',
        'grant_comp',
        'revoke_comp',
        'message_org',
        'delete_org',
        'grant_courts_addon',
        'revoke_courts_addon',
        'remove_from_duelos'
      ));
  end if;
end $$;
