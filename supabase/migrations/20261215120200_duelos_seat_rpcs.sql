-- supabase/migrations/20261215120200_duelos_seat_rpcs.sql
-- Duelos: posse da vaga, atômica no banco. `duel_claim_seat` (quem abre o link e aceita),
-- `duel_respond_seat` (quem foi convidado por busca aceita ou recusa) e a interna
-- `duel_refresh_status` (todas as vagas aceitas -> duelo agendado). Spec §7 "Convite por link".
--
-- Chamadas só por service role, no servidor: `security definer`, `search_path` fixo e EXECUTE
-- revogado de public/anon/authenticated (mesmo molde de `liga_award_points`). O servidor passa o
-- `p_profile` da sessão que ele mesmo autenticou. Corpo em plpgsql (ligação tardia: compila no
-- stub dos testes de SQL, que não tem as tabelas dos Duelos).
--
-- COMO A POSSE É ATÔMICA (duas pessoas no mesmo link, exatamente uma fica com a vaga):
--   1. as RPCs travam a LINHA DO DUELO (`for update`) antes de qualquer decisão. Todas as
--      escritas de vaga deste módulo passam por ela, então são serializadas por duelo. Isso
--      resolve duas coisas: a perdedora espera a vencedora commitar e então enxerga a vaga já
--      ocupada (TAKEN), e as DUAS ÚLTIMAS vagas de uma dupla aceitas ao mesmo tempo enxergam
--      uma à outra, de modo que o duelo agenda (sem o lock, cada sessão contaria a vaga da outra
--      como ainda não aceita e o duelo ficaria em `pending_seats` com as quatro aceitas). Quem
--      escrever em `duel_seats` por outro caminho (cancelar, reabrir vaga) deve travar o duelo
--      na mesma ordem: duelo primeiro, vagas depois.
--   2. a posse em si continua sendo UM `update ... where profile_id is null and status in
--      ('open','invited') and expires_at > now() returning`: mesmo que o lock do duelo seja
--      esquecido por um escritor futuro, o `update` sozinho nunca entrega a mesma vaga a duas
--      pessoas.
--
-- `profile_id` NULO QUER DIZER DUAS COISAS: vaga aberta e jogador removido (`on delete set null`
-- da migração dos Duelos, com `status` seguindo `accepted`). Por isso o filtro da posse exige
-- `status in ('open','invited')` além de `profile_id is null`: a vaga aceita de quem apagou a
-- conta nunca volta a ser reclamável. E `duel_refresh_status` só conta como aceita a vaga
-- aceita COM jogador.
--
-- O TOKEN MORRE NO ACEITE, mas não vira nulo: vira `'used:' || token`. Nulo apagaria a única
-- pista de que aquele link existiu, e quem chegasse depois (ou perdesse a corrida) levaria
-- "link inexistente" em vez de "vaga já ocupada". Com a marca, o token original deixa de casar
-- com qualquer vaga reclamável (e se um escritor futuro reabrir a vaga, ela não herda um link
-- vivo: tem de ganhar token novo), enquanto o claim ainda reconhece a vaga para responder TAKEN.
-- O token segue único e não nulo, só não é mais o token que circula.
--
-- Exceções (a MENSAGEM é o código, é o que o app lê):
--   claim:   DUEL_SEAT_NOT_FOUND, DUEL_SELF_CHALLENGE, DUEL_ALREADY_IN, DUEL_NOT_JOINABLE,
--            DUEL_PROFILE_REQUIRED, DUEL_SEAT_TAKEN, DUEL_SEAT_EXPIRED
--   respond: DUEL_SEAT_NOT_FOUND (não existe, não é desta pessoa ou não há convite pendente:
--            já respondido, por exemplo), DUEL_NOT_JOINABLE, DUEL_SEAT_EXPIRED,
--            DUEL_PROFILE_REQUIRED (aceitar exige estar nos Duelos; recusar não),
--            DUEL_ANSWER_REQUIRED (`p_accept` nulo: nunca vira recusa em silêncio)
-- Vaga SEM `expires_at` não vale (falha fechada): quem cria a vaga convidável grava o prazo.
-- Recusar deixa a vaga `declined` com o `profile_id` de quem recusou (registro, e quem recusou
-- não toma outra vaga do mesmo duelo); reabri-la com token novo é do cancelar/reenviar.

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
  -- trava o duelo: duas vagas aceitas ao mesmo tempo se enxergam (ver o cabeçalho)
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
  return false;
end;
$$;

revoke all on function public.duel_refresh_status(uuid) from public, anon, authenticated;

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
  select d.status into v_dstatus from duels d where d.id = v_duel for update;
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
