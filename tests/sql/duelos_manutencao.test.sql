-- Manutenção diária dos Duelos (supabase/migrations/20261215120500_duelos_maintenance.sql):
-- vaga e duelo vencidos, placar vencido sem ponto, aviso de 24h uma vez só, fechamento de
-- temporada, idempotência de cada função e a corrida confirmar x expirar.
set timezone = 'UTC';
\o /dev/null

create function pg_temp.u(h text) returns uuid language sql immutable as
  $$ select ('00000000-0000-0000-0000-0000000000' || h)::uuid $$;
-- o "agora" do teste
create function pg_temp.t(off interval default '0') returns timestamptz language sql immutable as
  $$ select '2027-03-10 12:00+00'::timestamptz + off $$;

-- ---------- vagas e duelos esperando jogadores ----------
-- a1: duelo e link vencidos -> vaga e duelo expiram (avisa d1)
-- a2: duelo vencido, mas o convite foi reenviado e vale até T+30h -> intocado
-- a3: recém-criado, vaga aberta sem prazo -> intocado
-- a4: duelo vencido e vaga recusada (nenhuma viva) -> duelo expira, nenhuma vaga muda
-- a5: vaga recusada, mas o duelo ainda vale -> intocado (o criador pode reabrir)
-- a6: agendado com prazo velho -> intocado (agendado não expira por aqui)
-- a7: dupla: A2 vencida expira; B1 convidada vale até T+5h -> duelo vivo, B2 sem prazo fica
insert into duels (id, sport, format, created_by, status, expires_at) values
  (pg_temp.u('a1'), 'padel', 'singles', pg_temp.u('d1'), 'pending_seats', pg_temp.t('-1 hour')),
  (pg_temp.u('a2'), 'padel', 'singles', pg_temp.u('d1'), 'pending_seats', pg_temp.t('-10 hours')),
  (pg_temp.u('a3'), 'padel', 'singles', pg_temp.u('d1'), 'pending_seats', pg_temp.t('60 hours')),
  (pg_temp.u('a4'), 'padel', 'singles', pg_temp.u('d1'), 'pending_seats', pg_temp.t('-1 hour')),
  (pg_temp.u('a5'), 'padel', 'singles', pg_temp.u('d1'), 'pending_seats', pg_temp.t('10 hours')),
  (pg_temp.u('a6'), 'padel', 'singles', pg_temp.u('d1'), 'scheduled',     pg_temp.t('-100 hours')),
  (pg_temp.u('a7'), 'padel', 'doubles', pg_temp.u('d1'), 'pending_seats', pg_temp.t('-50 hours'));

insert into duel_seats (duel_id, side, seat, role, profile_id, invite_token, status, expires_at) values
  (pg_temp.u('a1'), 'A', 1, 'captain', pg_temp.u('d1'), null, 'accepted', null),
  (pg_temp.u('a1'), 'B', 1, 'captain', null, 'tok-a1', 'open', pg_temp.t('-1 hour')),
  (pg_temp.u('a2'), 'A', 1, 'captain', pg_temp.u('d1'), null, 'accepted', null),
  (pg_temp.u('a2'), 'B', 1, 'captain', pg_temp.u('d2'), null, 'invited', pg_temp.t('30 hours')),
  (pg_temp.u('a3'), 'A', 1, 'captain', pg_temp.u('d1'), null, 'accepted', null),
  (pg_temp.u('a3'), 'B', 1, 'captain', null, null, 'open', null),
  (pg_temp.u('a4'), 'A', 1, 'captain', pg_temp.u('d1'), null, 'accepted', null),
  (pg_temp.u('a4'), 'B', 1, 'captain', pg_temp.u('d2'), null, 'declined', pg_temp.t('20 hours')),
  (pg_temp.u('a5'), 'A', 1, 'captain', pg_temp.u('d1'), null, 'accepted', null),
  (pg_temp.u('a5'), 'B', 1, 'captain', pg_temp.u('d2'), null, 'declined', pg_temp.t('20 hours')),
  (pg_temp.u('a6'), 'A', 1, 'captain', pg_temp.u('d1'), null, 'accepted', null),
  (pg_temp.u('a6'), 'B', 1, 'captain', pg_temp.u('d2'), null, 'accepted', null),
  (pg_temp.u('a7'), 'A', 1, 'captain', pg_temp.u('d1'), null, 'accepted', null),
  (pg_temp.u('a7'), 'A', 2, 'partner', null, 'tok-a7', 'open', pg_temp.t('-1 hour')),
  (pg_temp.u('a7'), 'B', 1, 'captain', pg_temp.u('d3'), null, 'invited', pg_temp.t('5 hours')),
  (pg_temp.u('a7'), 'B', 2, 'partner', null, null, 'open', null);

-- ---------- placares ----------
-- b1: vencido há 1 min -> expira, sem ponto
-- b2: vence em 48h -> intocado, sem aviso
-- b3: vence em 5h (d1 lançou pelo lado A) -> aviso para d2, uma vez (b5 também é avisado)
-- b4: vence em 1h, mas d2 confirma antes -> o cron nunca o expira
-- b5: a corrida confirmar x expirar
insert into duels (id, sport, format, ranked, created_by, status) values
  (pg_temp.u('b1'), 'padel', 'singles', true, pg_temp.u('d1'), 'awaiting_confirmation'),
  (pg_temp.u('b2'), 'padel', 'singles', true, pg_temp.u('d1'), 'awaiting_confirmation'),
  (pg_temp.u('b3'), 'padel', 'singles', true, pg_temp.u('d1'), 'awaiting_confirmation'),
  (pg_temp.u('b4'), 'padel', 'singles', true, pg_temp.u('d1'), 'awaiting_confirmation'),
  (pg_temp.u('b5'), 'padel', 'singles', true, pg_temp.u('d1'), 'awaiting_confirmation');
insert into duel_seats (duel_id, side, seat, role, profile_id, status)
  select d.id, v.side, 1, 'captain', v.pid, 'accepted'
    from duels d
    cross join (values ('A', pg_temp.u('d1')), ('B', pg_temp.u('d2'))) v(side, pid)
   where d.id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'), pg_temp.u('b4'), pg_temp.u('b5'));
insert into duel_results (duel_id, submitted_by, submitted_side, score_a, score_b, confirm_by) values
  (pg_temp.u('b1'), pg_temp.u('d1'), 'A', 6, 3, pg_temp.t('-1 minute')),
  (pg_temp.u('b2'), pg_temp.u('d1'), 'A', 6, 3, pg_temp.t('48 hours')),
  (pg_temp.u('b3'), pg_temp.u('d1'), 'A', 6, 3, pg_temp.t('5 hours')),
  (pg_temp.u('b4'), pg_temp.u('d1'), 'A', 6, 3, pg_temp.t('1 hour')),
  (pg_temp.u('b5'), pg_temp.u('d1'), 'A', 6, 3, pg_temp.t('3 hours'));

-- a temporada que terminou em 31/12 (ainda aberta: o cron não passou)
insert into duel_seasons (id, starts_on, ends_on) values (pg_temp.u('c1'), '2026-10-01', '2026-12-31');

-- as funções da manutenção são só do servidor
do $$
declare f text;
begin
  foreach f in array array['duel_expire_stale_seats(timestamptz,integer)',
                           'duel_expire_stale_results(timestamptz,integer)',
                           'duel_mark_expiring(timestamptz,integer)',
                           'duel_close_seasons(date)'] loop
    assert not has_function_privilege('anon', f, 'execute'), 'anon executa ' || f;
    assert not has_function_privilege('authenticated', f, 'execute'), 'authenticated executa ' || f;
    assert (select prosecdef from pg_proc where oid = f::regprocedure), f || ' não é security definer';
  end loop;
end $$;

-- ---------- 1. vagas: em lotes, depois nada ----------
create temp table seats_run as select * from duel_expire_stale_seats(pg_temp.t(), 1);
insert into seats_run select * from duel_expire_stale_seats(pg_temp.t(), 10);
do $$
begin
  assert (select count(*) from seats_run) = 3,
    'três duelos mexidos: ' || (select string_agg(duel_id::text, ',') from seats_run);
  assert (select count(*) from seats_run where duel_id = pg_temp.u('a1') and duel_expired
          and seats_expired = 1 and created_by = pg_temp.u('d1')) = 1, 'a1: vaga e duelo expiram';
  assert (select count(*) from seats_run where duel_id = pg_temp.u('a4') and duel_expired
          and seats_expired = 0) = 1, 'a4: duelo sem vaga viva expira';
  assert (select count(*) from seats_run where duel_id = pg_temp.u('a7') and not duel_expired
          and seats_expired = 1) = 1, 'a7: só a vaga vencida';

  assert (select status from duels where id = pg_temp.u('a1')) = 'expired';
  assert (select status from duels where id = pg_temp.u('a4')) = 'expired';
  assert (select status from duel_seats where duel_id = pg_temp.u('a4') and side = 'B') = 'declined',
    'a4: a recusa fica registrada';
  assert (select status from duels where id = pg_temp.u('a2')) = 'pending_seats', 'a2 vivo';
  assert (select status from duel_seats where duel_id = pg_temp.u('a2') and side = 'B') = 'invited';
  assert (select status from duels where id = pg_temp.u('a3')) = 'pending_seats', 'a3 vivo';
  assert (select status from duel_seats where duel_id = pg_temp.u('a3') and side = 'B') = 'open';
  assert (select status from duels where id = pg_temp.u('a5')) = 'pending_seats', 'a5 vivo';
  assert (select status from duels where id = pg_temp.u('a6')) = 'scheduled', 'a6 intocado';
  assert (select status from duels where id = pg_temp.u('a7')) = 'pending_seats', 'a7 vivo';
  assert (select status from duel_seats where duel_id = pg_temp.u('a7') and side = 'A' and seat = 2) = 'expired';
  assert (select status from duel_seats where duel_id = pg_temp.u('a7') and side = 'B' and seat = 1) = 'invited';
  assert (select status from duel_seats where duel_id = pg_temp.u('a7') and side = 'B' and seat = 2) = 'open';

  assert (select count(*) from duel_expire_stale_seats(pg_temp.t(), 10)) = 0, 'segunda passada não acha nada';
end $$;

-- o duelo expirado leva junto a vaga aberta que nunca ganhou prazo
insert into duels (id, sport, format, created_by, status, expires_at)
  values (pg_temp.u('a8'), 'padel', 'singles', pg_temp.u('d1'), 'pending_seats', pg_temp.t('-1 hour'));
insert into duel_seats (duel_id, side, seat, role, profile_id, status) values
  (pg_temp.u('a8'), 'A', 1, 'captain', pg_temp.u('d1'), 'accepted'),
  (pg_temp.u('a8'), 'B', 1, 'captain', null, 'open');
do $$
declare r record;
begin
  select * into r from duel_expire_stale_seats(pg_temp.t(), 10);
  assert r.duel_id = pg_temp.u('a8') and r.duel_expired and r.seats_expired = 1, 'a8: duelo e vaga sem prazo';
  assert (select status from duel_seats where duel_id = pg_temp.u('a8') and side = 'B') = 'expired';
  assert (select status from duel_seats where duel_id = pg_temp.u('a8') and side = 'A') = 'accepted';
end $$;

-- ---------- 2. confirmação ANTES do prazo: o cron não toca mais ----------
do $$ begin
  assert (select count(*) from duel_confirm_result(pg_temp.u('b4'), pg_temp.u('d2'), pg_temp.t())) = 2,
    'b4 confirmado e pago';
end $$;

-- ---------- 3. aviso de 24h: uma vez ----------
create temp table remind_run as select * from duel_mark_expiring(pg_temp.t(), 10);
do $$
begin
  -- b3 e b5 (vencem em 5h e 3h) e o convite de a7; b2 (48h) e b4 (confirmado) ficam de fora
  assert (select count(*) from remind_run) = 3,
    'três avisos: ' || (select string_agg(kind || ':' || duel_id::text, ',') from remind_run);
  assert (select recipients from remind_run where kind = 'result' and duel_id = pg_temp.u('b3')) = array[pg_temp.u('d2')],
    'placar: avisa só quem responde';
  assert (select count(*) from remind_run where kind = 'result' and duel_id = pg_temp.u('b5')) = 1;
  assert (select recipients from remind_run where kind = 'seat') = array[pg_temp.u('d3')], 'vaga: o convidado';
  assert (select duel_id from remind_run where kind = 'seat') = pg_temp.u('a7');
  assert (select reminded_at from duel_results where duel_id = pg_temp.u('b3')) = pg_temp.t();
  assert (select count(*) from duel_mark_expiring(pg_temp.t(), 10)) = 0, 'não repete';
  assert (select count(*) from duel_mark_expiring(pg_temp.t('2 hours'), 10)) = 0, 'nem horas depois';
end $$;

-- ---------- 4. placar vencido: expira sem ponto ----------
do $$
declare r record;
begin
  select * into r from duel_expire_stale_results(pg_temp.t(), 10);
  assert r.duel_id = pg_temp.u('b1'), 'só b1 venceu';
  assert r.player_ids @> array[pg_temp.u('d1'), pg_temp.u('d2')] and cardinality(r.player_ids) = 2,
    'avisa os dois jogadores';
  assert (select count(*) from duel_expire_stale_results(pg_temp.t(), 10)) = 0, 'segunda passada vazia';
  assert (select status from duel_results where duel_id = pg_temp.u('b1')) = 'expired';
  assert (select resolved_at from duel_results where duel_id = pg_temp.u('b1')) = pg_temp.t();
  assert (select status from duels where id = pg_temp.u('b1')) = 'expired';
  assert (select count(*) from duel_points where duel_id = pg_temp.u('b1')) = 0, 'expirado não pontua';
  assert (select status from duels where id = pg_temp.u('b2')) = 'awaiting_confirmation';
  assert (select status from duels where id = pg_temp.u('b3')) = 'awaiting_confirmation';

  -- duas horas depois b4 já teria vencido, mas foi confirmado antes: fica como está
  assert (select count(*) from duel_expire_stale_results(pg_temp.t('2 hours'), 10)) = 0, 'b4 não expira';
  assert (select status from duel_results where duel_id = pg_temp.u('b4')) = 'confirmed';
  assert (select status from duels where id = pg_temp.u('b4')) = 'finished';
  assert (select count(*) from duel_points where duel_id = pg_temp.u('b4')) = 2, 'o ponto de b4 fica';
  -- e o duelo expirado não aceita confirmação depois
  begin
    perform duel_confirm_result(pg_temp.u('b1'), pg_temp.u('d2'), pg_temp.t('-1 hour'));
    assert false, 'confirmar duelo expirado deveria falhar';
  exception when raise_exception then
    assert sqlerrm = 'DUEL_NOT_AWAITING', sqlerrm;
  end;
end $$;

-- ---------- 5. temporadas ----------
do $$
declare r record;
begin
  -- 10/03/2027: fecha a de out–dez; a de jan–mar (aberta pela confirmação de b4) segue
  select * into r from duel_close_seasons('2027-03-10');
  assert r.season_id = pg_temp.u('c1') and r.ends_on = '2026-12-31', 'fecha a de 2026';
  assert (select count(*) from duel_seasons where status = 'active') = 1;
  assert (select count(*) from duel_close_seasons('2027-03-10')) = 0, 'segunda vez: nada';
  assert (select count(*) from duel_close_seasons('2027-03-31')) = 0, 'último dia ainda vale';

  -- 01/04/2027: fecha a de jan–mar e a de abr–jun passa a existir
  select * into r from duel_close_seasons('2027-04-01');
  assert r.starts_on = '2027-01-01' and r.ends_on = '2027-03-31', 'fecha o 1º trimestre';
  assert (select status from duel_seasons where starts_on = '2027-04-01') = 'active', 'cria a nova';
  assert (select ends_on from duel_seasons where starts_on = '2027-04-01') = '2027-06-30';
  assert (select count(*) from duel_close_seasons('2027-04-01')) = 0, 'idempotente';
  assert (select count(*) from duel_seasons) = 3;
  -- fechar não apaga o histórico
  assert (select count(*) from duel_standings) = 2;
end $$;

-- ---------- 5b. o lembrete é por CONVITE: convidar, lembrar, recusar, convidar outro ----------
-- O app reabre a vaga recusada na MESMA linha (`inviteSeatBySearch`/`createSeatLink`) e zera
-- `reminded_at` junto com o prazo novo; o novo convidado tem de ganhar o seu aviso de 24h. Tudo
-- 100 dias à frente, onde nada das seções anteriores está na janela.
insert into duels (id, sport, format, created_by, status, expires_at)
  values (pg_temp.u('a9'), 'padel', 'singles', pg_temp.u('d1'), 'pending_seats', pg_temp.t('100 days 60 hours'));
insert into duel_seats (id, duel_id, side, seat, role, profile_id, status, invited_by, invited_at, expires_at) values
  (pg_temp.u('e1'), pg_temp.u('a9'), 'A', 1, 'captain', pg_temp.u('d1'), 'accepted', null, null, null),
  (pg_temp.u('e2'), pg_temp.u('a9'), 'B', 1, 'captain', pg_temp.u('d2'), 'invited', pg_temp.u('d1'),
   pg_temp.t('100 days'), pg_temp.t('100 days 5 hours'));
do $$
declare r record;
begin
  select * into r from duel_mark_expiring(pg_temp.t('100 days'), 10);
  assert r.kind = 'seat' and r.item_id = pg_temp.u('e2') and r.recipients = array[pg_temp.u('d2')],
    'primeiro convidado lembrado';
  assert (select count(*) from duel_mark_expiring(pg_temp.t('100 days'), 10)) = 0;

  -- d2 recusa pela RPC de sempre
  perform duel_respond_seat(pg_temp.u('e2'), pg_temp.u('d2'), false);
  assert (select status from duel_seats where id = pg_temp.u('e2')) = 'declined';

  -- o criador convida d3 na mesma vaga, como o app grava (`guardSeat` + reminded_at nulo)
  update duel_seats
     set profile_id = pg_temp.u('d3'), status = 'invited', invited_by = pg_temp.u('d1'),
         invited_at = pg_temp.t('100 days 1 hour'), expires_at = pg_temp.t('100 days 20 hours'),
         reminded_at = null
   where id = pg_temp.u('e2') and status = 'declined' and profile_id = pg_temp.u('d2');
  assert found, 'reconvite gravado';

  select * into r from duel_mark_expiring(pg_temp.t('100 days 1 hour'), 10);
  assert r.kind = 'seat' and r.item_id = pg_temp.u('e2') and r.recipients = array[pg_temp.u('d3')],
    'o novo convidado também é lembrado';
  assert (select count(*) from duel_mark_expiring(pg_temp.t('100 days 1 hour'), 10)) = 0, 'uma vez só';
  assert (select count(*) from duel_mark_expiring(pg_temp.t('100 days 2 hours'), 10)) = 0, 'nem depois';
end $$;

-- ---------- 6. corrida: confirmar 1 s antes do prazo x o cron 1 s depois ----------
-- Dois `psql` em paralelo, largada conjunta, quem ganha segura a transação 0,3 s. O fim tem de ser
-- UM dos dois mundos inteiro: confirmado e pago, ou expirado e sem ponto. Nunca os dois.
\o
create table race_ready (run text not null, profile_id uuid not null);
create table race_log (run text not null, op text not null, outcome text not null);
create function race_wait_ready(p_run text, p_n int) returns void language plpgsql as $$
declare t0 timestamptz := clock_timestamp();
begin
  while (select count(*) from race_ready where run = p_run) < p_n loop
    if clock_timestamp() - t0 > interval '20 seconds' then
      raise exception 'a outra sessão da corrida % não chegou', p_run;
    end if;
    perform pg_sleep(0.01);
  end loop;
end $$;
create function race_maint(p_run text, p_op text, p_duel uuid, p_who uuid, p_at timestamptz)
returns void language plpgsql as $$
declare n int;
begin
  begin
    if p_op = 'confirm' then
      select count(*) into n from duel_confirm_result(p_duel, p_who, p_at);
    else
      select count(*) into n from duel_expire_stale_results(p_at, 10);
    end if;
    perform pg_sleep(0.3);
    insert into race_log values (p_run, p_op, 'rows:' || n);
  exception when others then
    insert into race_log values (p_run, p_op, sqlerrm);
  end;
end $$;
\o /dev/null
\! "$PSQL" -X -q -o /dev/null -v ON_ERROR_STOP=1 -v run=confirmar-expirar -v op=confirm -v duel=00000000-0000-0000-0000-0000000000b5 -v who=00000000-0000-0000-0000-0000000000d2 -v at='2027-03-10 14:59:59+00' -f "$SQL_DIR/duelos.race-maint.sql" & "$PSQL" -X -q -o /dev/null -v ON_ERROR_STOP=1 -v run=confirmar-expirar -v op=expire -v duel=00000000-0000-0000-0000-0000000000b5 -v who=00000000-0000-0000-0000-0000000000d4 -v at='2027-03-10 15:00:01+00' -f "$SQL_DIR/duelos.race-maint.sql" & wait
do $$
declare
  v_r text := (select status from duel_results where duel_id = pg_temp.u('b5'));
  v_d text := (select status from duels where id = pg_temp.u('b5'));
  v_p int := (select count(*) from duel_points where duel_id = pg_temp.u('b5'));
  v_log text := (select string_agg(op || '=' || outcome, ',' order by op) from race_log);
begin
  assert (select count(*) from race_log where run = 'confirmar-expirar') = 2, 'as duas terminaram: ' || coalesce(v_log, '-');
  if v_r = 'confirmed' then
    assert v_d = 'finished' and v_p = 2, 'confirmado pela metade: ' || v_d || '/' || v_p;
    assert v_log = 'confirm=rows:2,expire=rows:0', 'confirm venceu: ' || v_log;
  else
    assert v_r = 'expired' and v_d = 'expired' and v_p = 0, 'expirado pela metade: ' || v_r || '/' || v_d || '/' || v_p;
    assert v_log = 'confirm=DUEL_NOT_AWAITING,expire=rows:1', 'expire venceu: ' || v_log;
  end if;
end $$;
