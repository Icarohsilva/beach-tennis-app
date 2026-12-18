-- student_assessments e tournaments.level_lock (20261218120000).
set timezone = 'UTC';

insert into organizations (id) values ('00000000-0000-0000-0000-0000000000b1'), ('00000000-0000-0000-0000-0000000000b2');
insert into profiles (id) values
  ('00000000-0000-0000-0000-0000000000c1'), -- aluno
  ('00000000-0000-0000-0000-0000000000c2'), -- admin da b1
  ('00000000-0000-0000-0000-0000000000c3'); -- outro aluno
insert into memberships (user_id, organization_id, role) values
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000b1', 'admin');

-- torneio criado ANTES nasce sem trava; valor fora da lista é recusado
do $$
declare t uuid;
begin
  insert into tournaments (organization_id, date) values ('00000000-0000-0000-0000-0000000000b1', '2026-12-20') returning id into t;
  assert (select level_lock from tournaments where id = t) = 'none';
  update tournaments set level_lock = 'exact' where id = t;
  begin
    update tournaments set level_lock = 'qualquer' where id = t;
    raise exception 'devia recusar';
  exception when check_violation then null; end;
end $$;

insert into student_assessments (organization_id, student_id, evaluator_id, sport, scores, level_set) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000c2', 'beach_tennis', '{"saque":4}', 'C'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000c2', 'beach_tennis', '{"saque":2}', null);

-- scores tem de ser objeto; comentário tem teto
do $$ begin
  begin
    insert into student_assessments (organization_id, student_id, sport, scores) values
      ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c1', 'beach_tennis', '[1,2]');
    raise exception 'devia recusar array';
  exception when check_violation then null; end;
  begin
    insert into student_assessments (organization_id, student_id, sport, scores, notes) values
      ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c1', 'beach_tennis', '{"saque":3}', repeat('x', 501));
    raise exception 'devia recusar comentário longo';
  exception when check_violation then null; end;
end $$;

-- RLS como `authenticated`: o aluno lê só a dele, o admin lê as da academia, ninguém escreve
create role app_user nologin;
grant usage on schema public, auth to app_user;
grant select, insert, update, delete on student_assessments to app_user;
grant select on memberships to app_user;
grant execute on function auth_admin_org_ids() to app_user;

set role app_user;
set test.uid = '00000000-0000-0000-0000-0000000000c1';
do $$ begin
  assert (select count(*) from student_assessments) = 1, 'aluno vê só a própria';
  begin
    insert into student_assessments (organization_id, student_id, sport, scores) values
      ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c1', 'beach_tennis', '{"saque":5}');
    raise exception 'aluno não pode escrever';
  exception when insufficient_privilege then null; end;
end $$;

set test.uid = '00000000-0000-0000-0000-0000000000c2';
do $$ begin
  assert (select count(*) from student_assessments) = 2, 'admin vê as da academia';
end $$;

set test.uid = '00000000-0000-0000-0000-0000000000c3';
do $$ begin
  assert (select count(*) from student_assessments) = 1, 'outro aluno vê só a dele';
end $$;
reset role;
