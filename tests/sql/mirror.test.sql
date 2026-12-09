-- Espelhamento de aula, day use e torneio em space_occupancies.
-- Datas relativas a hoje: o gatilho de `classes` só espelha de novo o futuro, e um teste
-- com data fixa apodreceria quando ela virasse passado.

-- backfill (dados do seed, gravados antes da migração)
do $$
declare
  org uuid := '00000000-0000-0000-0000-0000000000b1';
begin
  -- sessão de 10 dias atrás ocupa; a de 40 dias atrás está fora da janela; cancelada não ocupa
  assert (select count(*) from space_occupancies where source_id = 'aaaaaaaa-0000-0000-0000-000000000011') = 1;
  assert not (select forced from space_occupancies where source_id = 'aaaaaaaa-0000-0000-0000-000000000011');
  assert not exists (select 1 from space_occupancies where source_id = 'aaaaaaaa-0000-0000-0000-000000000012');
  assert not exists (select 1 from space_occupancies where source_id = 'aaaaaaaa-0000-0000-0000-000000000013');
  -- o day use sobreposto que já existia vira conflito marcado, sem derrubar a migração
  assert (select forced_reason from space_occupancies where source_id = 'aaaaaaaa-0000-0000-0000-000000000021') = 'conflict';
  -- day use inativo não ocupa
  assert not exists (select 1 from space_occupancies where source_id = 'aaaaaaaa-0000-0000-0000-000000000022');
  -- torneio antigo, sem quadras declaradas, não ocupa
  assert not exists (select 1 from space_occupancies where source_id = 'aaaaaaaa-0000-0000-0000-000000000031');
  assert (select count(*) from space_occupancies where organization_id = org) = 2;
end $$;

-- o app escreve como `authenticated`: o gatilho tem de funcionar para ele
grant select, insert, update, delete on classes, class_sessions, dayuse_slots, tournaments to authenticated;

do $$
declare
  org uuid := gen_random_uuid();
  c1 uuid := gen_random_uuid();
  s1 uuid := gen_random_uuid();
  s2 uuid := gen_random_uuid();
  s3 uuid := gen_random_uuid();
  sp uuid := gen_random_uuid();
  sx uuid := gen_random_uuid();
  du uuid := gen_random_uuid();
  d_bad uuid := gen_random_uuid();
  t1 uuid := gen_random_uuid();
  c0 uuid := gen_random_uuid();
  cn uuid := gen_random_uuid();
  d date := current_date + 2;
  n_spaces int;
begin
  insert into organizations (id) values (org);

  -- aula herda a turma: quadra 1, 18:00-19:00
  insert into classes (id, organization_id, court, start_time, end_time) values (c1, org, 1, '18:00', '19:00');
  insert into class_sessions (id, organization_id, class_id, session_date) values (s1, org, c1, d);
  assert (select count(*) from space_occupancies where source_id = s1) = 1;
  assert (select period from space_occupancies where source_id = s1) = occupancy_period(d, '18:00', '19:00');
  assert (select o.source_type from space_occupancies o where o.source_id = s1) = 'class_session';
  assert (select s.number from space_occupancies o join spaces s on s.id = o.space_id where o.source_id = s1) = 1;

  -- override de quadra para um número sem espaço cria "Espaço 3" e MOVE a ocupação
  update class_sessions set court = 3 where id = s1;
  assert (select count(*) from space_occupancies where source_id = s1) = 1;
  assert (select s.number from space_occupancies o join spaces s on s.id = o.space_id where o.source_id = s1) = 3;
  assert (select name from spaces where organization_id = org and number = 3) = 'Espaço 3';

  -- cancelar libera; reabrir ocupa de novo
  update class_sessions set status = 'cancelled' where id = s1;
  assert not exists (select 1 from space_occupancies where source_id = s1);
  update class_sessions set status = 'scheduled' where id = s1;
  assert exists (select 1 from space_occupancies where source_id = s1);

  -- 'completed' continua ocupando e não reescreve nada: o cron fecha sessões em lote todo
  -- dia, e a ocupação não muda. (Período adulterado à mão prova que não houve regravação.)
  update space_occupancies set period = occupancy_period(d, '05:00', '06:00') where source_id = s1;
  update class_sessions set status = 'completed' where id = s1;
  assert (select period from space_occupancies where source_id = s1) = occupancy_period(d, '05:00', '06:00');
  perform mirror_class_session(s1);
  assert (select period from space_occupancies where source_id = s1) = occupancy_period(d, '18:00', '19:00');
  update class_sessions set status = 'scheduled' where id = s1;

  -- mudar horário da TURMA espelha de novo a sessão futura que herda; a passada fica
  insert into class_sessions (id, organization_id, class_id, session_date) values (sp, org, c1, current_date - 2);
  assert (select period from space_occupancies where source_id = sp) = occupancy_period(current_date - 2, '18:00', '19:00');
  update classes set start_time = '19:00', end_time = '20:00' where id = c1;
  assert (select period from space_occupancies where source_id = s1) = occupancy_period(d, '19:00', '20:00');
  assert (select period from space_occupancies where source_id = sp) = occupancy_period(current_date - 2, '18:00', '19:00');

  -- salvar a turma sem mudar nada não regrava as sessões
  update space_occupancies set period = occupancy_period(d, '05:00', '06:00') where source_id = s1;
  update classes set court = court, start_time = start_time, end_time = end_time, is_active = is_active where id = c1;
  assert (select period from space_occupancies where source_id = s1) = occupancy_period(d, '05:00', '06:00');
  perform mirror_class_session(s1);

  -- lote com conflito (o upsert da geração da grade): day use na quadra 1 das 19:30-20:30,
  -- depois 3 sessões num INSERT só — uma livre, uma sobreposta e uma que já existe
  insert into dayuse_slots (id, organization_id, court, date, start_time, end_time)
    values (du, org, 1, d + 1, '19:30', '20:30');
  assert (select forced from space_occupancies where source_id = du) = false;
  insert into class_sessions (id, organization_id, class_id, session_date)
    values (s2, org, c1, d + 2), (s3, org, c1, d + 1), (sx, org, c1, d)
    on conflict (class_id, session_date) do nothing;
  assert (select count(*) from class_sessions where id in (s2, s3)) = 2;
  assert not exists (select 1 from space_occupancies where source_id = sx);
  assert (select forced from space_occupancies where source_id = s2) = false;
  assert (select forced_reason from space_occupancies where source_id = s3) = 'conflict';
  assert (select forced from space_occupancies where source_id = s3);
  -- o day use, que chegou primeiro, segue livre
  assert (select forced from space_occupancies where source_id = du) = false;

  -- 'admin' sobrevive à remarcação dentro do mesmo espaço
  update space_occupancies set forced = true, forced_reason = 'admin' where source_id = s2;
  update class_sessions set start_time = '07:00', end_time = '08:00' where id = s2;
  assert (select forced_reason from space_occupancies where source_id = s2) = 'admin';
  assert (select period from space_occupancies where source_id = s2) = occupancy_period(d + 2, '07:00', '08:00');
  -- ... mas não se transfere para outro espaço: lá o encaixe nunca foi confirmado
  update class_sessions set court = 2 where id = s2;
  assert (select count(*) from space_occupancies where source_id = s2) = 1;
  assert (select s.number from space_occupancies o join spaces s on s.id = o.space_id where o.source_id = s2) = 2;
  assert (select forced from space_occupancies where source_id = s2) = false;

  -- excluir a origem apaga; o conflito que ela causava só se desfaz quando a outra origem
  -- é espelhada de novo (nada é recalculado em cascata)
  delete from dayuse_slots where id = du;
  assert not exists (select 1 from space_occupancies where source_id = du);
  assert (select forced_reason from space_occupancies where source_id = s3) = 'conflict';
  perform mirror_class_session(s3);
  assert (select forced from space_occupancies where source_id = s3) = false;
  assert (select forced_reason from space_occupancies where source_id = s3) is null;

  -- horário inválido (virando a meia-noite) não ocupa e não falha (o stub não tem a CHECK)
  select count(*) into n_spaces from spaces where organization_id = org;
  insert into dayuse_slots (id, organization_id, court, date, start_time, end_time)
    values (d_bad, org, 7, d, '23:00', '01:00');
  assert not exists (select 1 from space_occupancies where source_id = d_bad);
  -- e nem cria espaço para ele
  assert (select count(*) from spaces where organization_id = org) = n_spaces;
  -- day use inativado libera
  update dayuse_slots set start_time = '09:00', end_time = '10:00' where id = d_bad;
  assert exists (select 1 from space_occupancies where source_id = d_bad);
  update dayuse_slots set is_active = false where id = d_bad;
  assert not exists (select 1 from space_occupancies where source_id = d_bad);

  -- torneio: sem quadras ou sem horário, não ocupa
  insert into tournaments (id, organization_id, date) values (t1, org, d);
  assert not exists (select 1 from space_occupancies where source_id = t1);
  update tournaments set court_numbers = '{1,2}' where id = t1;
  assert not exists (select 1 from space_occupancies where source_id = t1);
  -- quadras {1,2} 08:00-18:00 ocupa as duas
  update tournaments set start_time = '08:00', end_time = '18:00' where id = t1;
  assert (select count(*) from space_occupancies where source_id = t1) = 2;
  assert (select count(*) from space_occupancies where source_id = t1 and source_type = 'tournament'
          and period = occupancy_period(d, '08:00', '18:00')) = 2;
  -- número repetido ou inválido não duplica nem falha
  update tournaments set court_numbers = '{2,2,0}' where id = t1;
  assert (select count(*) from space_occupancies where source_id = t1) = 1;
  assert (select s.number from space_occupancies o join spaces s on s.id = o.space_id where o.source_id = t1) = 2;
  -- só um dos horários: não ocupa
  update tournaments set end_time = null where id = t1;
  assert not exists (select 1 from space_occupancies where source_id = t1);
  -- início depois do fim é recusado pela CHECK
  begin
    update tournaments set start_time = '18:00', end_time = '08:00' where id = t1;
    assert false, 'deveria violar a check de horário do torneio';
  exception when check_violation then null; end;
  update tournaments set court_numbers = '{1,2}', start_time = '08:00', end_time = '18:00' where id = t1;
  assert (select count(*) from space_occupancies where source_id = t1) = 2;
  -- esvaziar quadras libera
  update tournaments set court_numbers = '{}' where id = t1;
  assert not exists (select 1 from space_occupancies where source_id = t1);
  update tournaments set court_numbers = '{1}' where id = t1;
  delete from tournaments where id = t1;
  assert not exists (select 1 from space_occupancies where source_id = t1);

  -- turma inativada libera as sessões FUTURAS; a passada é histórico e fica
  update classes set is_active = false where id = c1;
  assert not exists (select 1 from space_occupancies where source_id in (s1, s2, s3));
  assert exists (select 1 from space_occupancies where source_id = sp);
  update classes set is_active = true where id = c1;
  assert (select count(*) from space_occupancies where source_id in (s1, s2, s3)) = 3;

  -- excluir a sessão apaga
  delete from class_sessions where id = s1;
  assert not exists (select 1 from space_occupancies where source_id = s1);

  -- dado legado nunca derruba a escrita: quadra 0, sessão sem turma, academia nula
  select count(*) into n_spaces from spaces;
  insert into classes (id, organization_id, court, start_time, end_time) values (c0, org, 0, '10:00', '11:00');
  insert into class_sessions (organization_id, class_id, session_date) values (org, c0, d);
  insert into class_sessions (organization_id, class_id, session_date) values (org, null, d);
  insert into classes (id, organization_id, court, start_time, end_time) values (cn, null, 5, '10:00', '11:00');
  insert into class_sessions (organization_id, class_id, session_date) values (null, cn, d);
  insert into dayuse_slots (organization_id, court, date, start_time, end_time) values (org, null, d, '10:00', '11:00');
  insert into dayuse_slots (organization_id, court, date, start_time, end_time) values (null, 5, d, '10:00', '11:00');
  insert into tournaments (organization_id, date, court_numbers, start_time, end_time)
    values (null, d, '{5}', '10:00', '11:00');
  update classes set start_time = '12:00', end_time = '13:00' where id in (c0, cn);
  assert (select count(*) from spaces) = n_spaces;
  assert not exists (
    select 1 from space_occupancies o
    where o.source_id in (select id from class_sessions where class_id in (c0, cn) or class_id is null)
  );

  -- o app (authenticated) escreve e o gatilho espelha, mesmo sem poder chamar as funções
  set role authenticated;
  update class_sessions set court = 4 where id = s3;
  reset role;
  assert (select s.number from space_occupancies o join spaces s on s.id = o.space_id where o.source_id = s3) = 4;

  -- ... mas ninguém chama as funções de espelhamento direto do navegador
  set role authenticated;
  begin
    perform mirror_class_session(s3);
    reset role; assert false, 'authenticated chamou mirror_class_session';
  exception when insufficient_privilege then reset role; end;
  set role authenticated;
  begin
    perform mirror_dayuse_slot(d_bad);
    reset role; assert false, 'authenticated chamou mirror_dayuse_slot';
  exception when insufficient_privilege then reset role; end;
  set role anon;
  begin
    perform mirror_tournament(t1);
    reset role; assert false, 'anon chamou mirror_tournament';
  exception when insufficient_privilege then reset role; end;
end $$;

-- Quadras fora de ordem espelham igual, e são percorridas em ordem crescente: `put_occupancy`
-- toma um lock por espaço, e duas origens com os mesmos espaços em ordens opostas se
-- travariam. A ordem em que os espaços NOVOS são criados é a ordem da iteração (e dos locks).
create temp table space_creation_order (seq serial, number int);
create function log_space_creation() returns trigger language plpgsql as $$
begin
  insert into space_creation_order (number) values (new.number);
  return null;
end $$;
create trigger log_space_creation after insert on spaces
  for each row execute function log_space_creation();

do $$
declare
  org uuid := gen_random_uuid();
  t uuid := gen_random_uuid();
  ids uuid[];
begin
  insert into organizations (id) values (org);
  insert into tournaments (id, organization_id, date, court_numbers, start_time, end_time)
    values (t, org, current_date + 3, '{3,1,2,3}', '08:00', '12:00');
  assert (select array_agg(number order by seq) from space_creation_order) = '{1,2,3}',
    'os espaços deveriam ser percorridos em ordem crescente';
  assert (select array_agg(s.number order by s.number)
          from space_occupancies o join spaces s on s.id = o.space_id where o.source_id = t) = '{1,2,3}';
  -- o mesmo conjunto em outra ordem não mexe em nada: as linhas ficam no lugar
  select array_agg(id order by id) into ids from space_occupancies where source_id = t;
  update tournaments set court_numbers = '{2,3,1}' where id = t;
  assert (select array_agg(id order by id) from space_occupancies where source_id = t) = ids;
end $$;

drop trigger log_space_creation on spaces;
drop function log_space_creation();

-- o backfill (arquivo próprio) é idempotente: rodado de novo sobre o próprio resultado, não
-- muda nada. (Uma passada depois de mudar a turma reescreve as sessões dos últimos 30 dias
-- pelo horário novo — é o que o backfill faz de propósito; por isso a prova roda duas vezes.)
\ir ../../supabase/migrations/20261208120200_space_occupancy_backfill.sql
create temp table occ_before as
  select id, space_id, period, forced, forced_reason from space_occupancies;
\ir ../../supabase/migrations/20261208120200_space_occupancy_backfill.sql
do $$ begin
  assert (select count(*) from space_occupancies) = (select count(*) from occ_before);
  assert not exists (
    select id, space_id, period, forced, forced_reason from space_occupancies
    except select * from occ_before
  ), 'o backfill de novo mudou ocupações';
end $$;
