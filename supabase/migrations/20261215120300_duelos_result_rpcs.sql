-- supabase/migrations/20261215120300_duelos_result_rpcs.sql
-- Duelos: placar e pontos. `duel_submit_result` (um jogador lança), `duel_confirm_result` (um
-- jogador do OUTRO lado confirma e, se o duelo vale, paga os pontos) e `duel_contest_result`
-- (o outro lado contesta: anula, sem pontos). Spec §6-7 "Placar", "Pontos", "Temporada".
--
-- Mesmo molde das RPCs de vaga (20261215120200): `security definer`, `search_path` fixo, EXECUTE
-- revogado de public/anon/authenticated (só o servidor, com service role, chama, passando o
-- `p_by` da sessão que ele autenticou), corpo em plpgsql (ligação tardia: compila em toda base de
-- teste, inclusive as de `spaces` e `mirror`).
--
-- ORDEM DE TRAVA (a mesma das vagas): a LINHA DO DUELO primeiro (`for update`), depois o
-- resultado, as vagas, o extrato e o cache. É o lock do duelo que torna a confirmação idempotente
-- sob corrida: a segunda chamada (duplo clique, retry, os dois jogadores do lado B ao mesmo tempo)
-- espera a primeira commitar e então lê o resultado já `confirmed` e devolve ZERO linhas. O
-- `unique (duel_id, profile_id)` do extrato + `on conflict do nothing`, e o cache atualizado só a
-- partir das linhas que o extrato de fato inseriu, são a segunda barreira: mesmo um escritor futuro
-- que esqueça o lock não paga duas vezes.
--
-- Na confirmação valendo, depois do duelo, cada JOGADOR é travado por advisory lock
-- (`hashtextextended('duel_player:<id>')`, em ordem de id, então sem deadlock entre confirmações):
-- duas confirmações de duelos diferentes com a mesma pessoa se serializam, e a segunda enxerga a
-- primeira ao contar o teto por par e ao ler as médias do bônus. Sem isso, dois duelos do mesmo par
-- confirmados juntos poderiam ambos contar 2 no mês e pagar o 4º.
--
-- O LADO DE QUEM LANÇOU fica gravado (`duel_results.submitted_side`, coluna nova desta migração).
-- `submitted_by` vira nulo quando a pessoa apaga a conta (`on delete set null`) e a vaga dela
-- também perde o `profile_id`: sem a coluna não haveria como saber de que lado veio o placar e,
-- portanto, quem pode confirmar. Regra (`duel_assert_opponent`): o lado de quem lançou é
-- `submitted_side`; se for nulo (linha gravada fora desta RPC), é o lado da vaga aceita de
-- `submitted_by`; se nem isso der (sem lado e sem autor), NINGUÉM confirma nem contesta
-- (DUEL_SAME_SIDE: não dá para provar que quem chama é do outro lado), e o placar vence no prazo
-- sem pontuar. Falha fechada: pagar ponto com a confirmação do próprio lado é o pior erro aqui.
--
-- PONTOS (por jogador P com vaga aceita e `profile_id` não nulo; jogador removido não pontua e
-- não ganha linha no cache, mas o duelo é confirmado pelo outro lado normalmente):
--   base  = 12 se o lado de P venceu, senão 3;
--   bonus = 4 só se o lado de P venceu e a média de `duel_standings.points` do lado adversário é
--           MAIOR que a do lado de P (temporada × esporte × formato; jogador sem linha conta 0;
--           jogador removido fica fora da média, pois não se sabe quanto ele tinha);
--   capped = existe adversário O (lado oposto, com perfil) com >= 3 duelos `finished`, `ranked` e
--           confirmados contra P no mês de `p_now` em BRT (por `duel_results.resolved_at`), fora
--           o atual, com P e O em lados opostos (o esporte não filtra: o teto é do par);
--   capped => points = 0 (o `check` do extrato exige). O cache conta a vitória/derrota mesmo assim.
-- TODOS os valores saem das médias de ANTES deste duelo (calculados num único SELECT e só depois
-- gravados): se fossem gravados jogador a jogador, o bônus do segundo dependeria do primeiro.
--
-- TEMPORADA: o trimestre civil do dia de `p_now` em BRT, criado sob demanda com `on conflict
-- (starts_on) do nothing` (o `unique` segura duas confirmações abrindo a mesma temporada).
-- 23:30 BRT de 31/03 (02:30 UTC de 01/04) é do 1º trimestre.
--
-- AMISTOSO (`ranked = false`): confirma e finaliza o duelo, sem extrato nem cache (zero linhas).
--
-- Exceções (a MENSAGEM é o código, é o que o app lê):
--   submit:  DUEL_NOT_SCHEDULED (não existe ou não está agendado: inclui o segundo lançamento),
--            DUEL_NOT_A_PLAYER, DUEL_SCORE_INVALID (nulo ou negativo), DUEL_SCORE_TIE
--   confirm: DUEL_NOT_AWAITING (sem placar pendente: não existe, contestado, expirado, duelo fora
--            de `awaiting_confirmation`), DUEL_NOT_A_PLAYER (quem chama não tem vaga aceita no
--            duelo), DUEL_SAME_SIDE, DUEL_RESULT_EXPIRED (`confirm_by <= p_now`; o status não
--            muda, quem expira é o cron). Já `confirmed`: devolve zero linhas e não muda nada,
--            para qualquer chamador (é o retry; o servidor só chama com jogador do duelo).
--   contest: as mesmas, contra `now()`. Já `contested`: não faz nada (duplo clique).

alter table duel_results
  add column if not exists submitted_side text check (submitted_side in ('A', 'B'));

-- Quem chama é jogador do lado OPOSTO ao de quem lançou? Interna: supõe o duelo e o resultado já
-- travados por quem chama.
create or replace function public.duel_assert_opponent(p_duel uuid, p_by uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_by_side text;
  v_sub_side text;
  v_sub_by uuid;
begin
  select s.side into v_by_side
    from duel_seats s
   where s.duel_id = p_duel and s.profile_id = p_by and s.status = 'accepted';
  if not found then
    raise exception 'DUEL_NOT_A_PLAYER';
  end if;

  select r.submitted_side, r.submitted_by into v_sub_side, v_sub_by
    from duel_results r where r.duel_id = p_duel;
  if v_sub_side is null and v_sub_by is not null then
    select s.side into v_sub_side
      from duel_seats s
     where s.duel_id = p_duel and s.profile_id = v_sub_by and s.status = 'accepted';
  end if;
  -- lado desconhecido: falha fechada (ver o cabeçalho)
  if v_sub_side is null or v_sub_side = v_by_side then
    raise exception 'DUEL_SAME_SIDE';
  end if;
end;
$$;

revoke all on function public.duel_assert_opponent(uuid, uuid) from public, anon, authenticated;

create or replace function public.duel_submit_result(p_duel uuid, p_by uuid, p_score_a int, p_score_b int)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dstatus text;
  v_side text;
begin
  select d.status into v_dstatus from duels d where d.id = p_duel for update;
  if not found or v_dstatus <> 'scheduled' then
    raise exception 'DUEL_NOT_SCHEDULED';
  end if;

  select s.side into v_side
    from duel_seats s
   where s.duel_id = p_duel and s.profile_id = p_by and s.status = 'accepted';
  if not found then
    raise exception 'DUEL_NOT_A_PLAYER';
  end if;

  if p_score_a is null or p_score_b is null or p_score_a < 0 or p_score_b < 0 then
    raise exception 'DUEL_SCORE_INVALID';
  end if;
  if p_score_a = p_score_b then
    raise exception 'DUEL_SCORE_TIE';
  end if;

  begin
    insert into duel_results (duel_id, submitted_by, submitted_side, score_a, score_b, status, confirm_by)
      values (p_duel, p_by, v_side, p_score_a, p_score_b, 'pending', now() + interval '72 hours');
  exception when unique_violation then
    -- já há placar para este duelo (agendado com resultado: dado fora do fluxo)
    raise exception 'DUEL_NOT_SCHEDULED';
  end;

  update duels set status = 'awaiting_confirmation' where id = p_duel;
end;
$$;

revoke all on function public.duel_submit_result(uuid, uuid, int, int) from public, anon, authenticated;

create or replace function public.duel_confirm_result(p_duel uuid, p_by uuid, p_now timestamptz default now())
returns table(profile_id uuid, points int, capped boolean)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_dstatus text;
  v_sport text;
  v_format text;
  v_ranked boolean;
  v_rstatus text;
  v_confirm_by timestamptz;
  v_win text;
  v_day date;
  v_qstart date;
  v_season uuid;
  v_mstart timestamp;
  v_mlo timestamptz;
  v_mhi timestamptz;
  v_player uuid;
  v_pids uuid[];
  v_won boolean[];
  v_pts int[];
  v_cap boolean[];
begin
  -- 1. o duelo primeiro (ver o cabeçalho), depois o resultado
  select d.status, d.sport, d.format, d.ranked into v_dstatus, v_sport, v_format, v_ranked
    from duels d where d.id = p_duel for update;
  if not found then
    raise exception 'DUEL_NOT_AWAITING';
  end if;
  select r.status, r.confirm_by, case when r.score_a > r.score_b then 'A' else 'B' end
    into v_rstatus, v_confirm_by, v_win
    from duel_results r where r.duel_id = p_duel for update;
  if not found then
    raise exception 'DUEL_NOT_AWAITING';
  end if;

  -- 2. idempotência: já confirmado, zero linhas e nada muda
  if v_rstatus = 'confirmed' then
    return;
  end if;
  if v_rstatus <> 'pending' or v_dstatus <> 'awaiting_confirmation' then
    raise exception 'DUEL_NOT_AWAITING';
  end if;

  -- 3. quem confirma é do outro lado, e dentro do prazo
  perform duel_assert_opponent(p_duel, p_by);
  if v_confirm_by <= p_now then
    raise exception 'DUEL_RESULT_EXPIRED';
  end if;

  update duel_results r
     set status = 'confirmed', confirmed_by = p_by, resolved_at = p_now
   where r.duel_id = p_duel and r.status = 'pending';
  if not found then
    return; -- outra sessão confirmou no meio (só sem o lock do duelo): nada a pagar aqui
  end if;
  update duels set status = 'finished' where id = p_duel;

  if not v_ranked then
    return;
  end if;

  -- 4. cada jogador travado, em ordem de id (ver o cabeçalho)
  for v_player in
    select distinct s.profile_id from duel_seats s
     where s.duel_id = p_duel and s.status = 'accepted' and s.profile_id is not null
     order by 1
  loop
    perform pg_advisory_xact_lock(hashtextextended('duel_player:' || v_player::text, 0));
  end loop;

  -- 5. temporada do dia em BRT
  v_day := (p_now at time zone 'America/Sao_Paulo')::date;
  v_qstart := date_trunc('quarter', v_day::timestamp)::date;
  insert into duel_seasons (starts_on, ends_on)
    values (v_qstart, (v_qstart + interval '3 months')::date - 1)
  on conflict (starts_on) do nothing;
  select s.id into v_season from duel_seasons s where s.starts_on = v_qstart;

  -- mês de p_now em BRT, como intervalo de instantes
  v_mstart := date_trunc('month', p_now at time zone 'America/Sao_Paulo');
  v_mlo := v_mstart at time zone 'America/Sao_Paulo';
  v_mhi := (v_mstart + interval '1 month') at time zone 'America/Sao_Paulo';

  -- 6. calcula TODOS a partir do cache de antes deste duelo, num único SELECT
  with pl as (
    select s.profile_id as pid, s.side, s.side = v_win as won, coalesce(ds.points, 0) as cur
      from duel_seats s
      left join duel_standings ds
        on ds.season_id = v_season and ds.profile_id = s.profile_id
       and ds.sport = v_sport and ds.format = v_format
     where s.duel_id = p_duel and s.status = 'accepted' and s.profile_id is not null
  ),
  av as (
    select x.side, avg(x.cur) as a from pl x group by x.side
  ),
  calc as (
    select pl.pid, pl.won,
           (case when pl.won then 12 else 3 end)
           + (case when pl.won
                    and coalesce((select av.a from av where av.side <> pl.side), 0)
                      > coalesce((select av.a from av where av.side = pl.side), 0)
                   then 4 else 0 end) as pts,
           exists (
             select 1 from pl o
              where o.side <> pl.side
                and (select count(*)
                       from duels d2
                       join duel_results r2 on r2.duel_id = d2.id
                       join duel_seats sp on sp.duel_id = d2.id and sp.profile_id = pl.pid and sp.status = 'accepted'
                       join duel_seats so on so.duel_id = d2.id and so.profile_id = o.pid and so.status = 'accepted'
                      where d2.id <> p_duel
                        and d2.status = 'finished' and d2.ranked
                        and r2.status = 'confirmed'
                        and r2.resolved_at >= v_mlo and r2.resolved_at < v_mhi
                        and sp.side <> so.side) >= 3
           ) as cap
      from pl
  )
  select array_agg(c.pid order by c.pid), array_agg(c.won order by c.pid),
         array_agg(c.pts order by c.pid), array_agg(c.cap order by c.pid)
    into v_pids, v_won, v_pts, v_cap
    from calc c;

  if v_pids is null then
    return; -- todos os jogadores removidos: nada a pagar
  end if;

  -- 7. grava: extrato (idempotente pelo unique) e, só do que o extrato inseriu, o cache
  return query
  with ins as (
    insert into duel_points as dp (season_id, profile_id, sport, format, duel_id, points, reason, capped)
    select v_season, c.pid, v_sport, v_format, p_duel,
           case when c.cap then 0 else c.pts end,
           case when c.won then 'win' else 'loss' end,
           c.cap
      from unnest(v_pids, v_won, v_pts, v_cap) as c(pid, won, pts, cap)
    on conflict on constraint duel_points_duel_id_profile_id_key do nothing
    returning dp.profile_id, dp.points, dp.capped, dp.reason
  ),
  up as (
    insert into duel_standings as ds (season_id, profile_id, sport, format, points, wins, losses)
    select v_season, i.profile_id, v_sport, v_format, i.points,
           case when i.reason = 'win' then 1 else 0 end,
           case when i.reason = 'loss' then 1 else 0 end
      from ins i
    on conflict on constraint duel_standings_pkey do update
      set points = ds.points + excluded.points,
          wins = ds.wins + excluded.wins,
          losses = ds.losses + excluded.losses
    returning 1
  )
  select i.profile_id, i.points, i.capped from ins i;
end;
$$;

revoke all on function public.duel_confirm_result(uuid, uuid, timestamptz) from public, anon, authenticated;

create or replace function public.duel_contest_result(p_duel uuid, p_by uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dstatus text;
  v_rstatus text;
  v_confirm_by timestamptz;
begin
  select d.status into v_dstatus from duels d where d.id = p_duel for update;
  if not found then
    raise exception 'DUEL_NOT_AWAITING';
  end if;
  select r.status, r.confirm_by into v_rstatus, v_confirm_by
    from duel_results r where r.duel_id = p_duel for update;
  if not found then
    raise exception 'DUEL_NOT_AWAITING';
  end if;
  if v_rstatus = 'contested' then
    return; -- duplo clique
  end if;
  if v_rstatus <> 'pending' or v_dstatus <> 'awaiting_confirmation' then
    raise exception 'DUEL_NOT_AWAITING';
  end if;

  perform duel_assert_opponent(p_duel, p_by);
  if v_confirm_by <= now() then
    raise exception 'DUEL_RESULT_EXPIRED';
  end if;

  update duel_results r set status = 'contested', resolved_at = now() where r.duel_id = p_duel;
  update duels set status = 'contested' where id = p_duel;
end;
$$;

revoke all on function public.duel_contest_result(uuid, uuid) from public, anon, authenticated;
