set timezone = 'UTC';

-- período: 20:00 BRT de 2026-12-10 = 23:00Z, intervalo meio-aberto
do $$ begin
  assert occupancy_period('2026-12-10','20:00','21:00') = tstzrange('2026-12-10 23:00+00','2026-12-11 00:00+00','[)');
  assert occupancy_period('2026-12-10','21:00','21:00') is null;
  assert occupancy_period('2026-12-10','23:00','01:00') is null;
  assert occupancy_period('2026-12-10', null, '21:00') is null;
end $$;

-- backfill + semente 1 e 2
do $$
declare
  a1 uuid := '00000000-0000-0000-0000-0000000000a1';
  a2 uuid := '00000000-0000-0000-0000-0000000000a2';
  a3 uuid := '00000000-0000-0000-0000-0000000000a3';
begin
  assert (select count(*) from spaces where organization_id = a1) = 2;
  assert (select name from spaces where organization_id = a1 and number = 1) = 'Espaço 1';
  assert (select name from spaces where organization_id = a1 and number = 2) = 'Espaço 2';
  assert (select sort_order from spaces where organization_id = a1 and number = 2) = 2;
  -- academia sem quadra em uso ganha 1 e 2 (os formulários antigos sempre ofereciam as duas)
  assert (select array_agg(number order by number) from spaces where organization_id = a2) = '{1,2}';
  assert (select name from spaces where organization_id = a2 and number = 2) = 'Espaço 2';
  assert (select bool_and(kind = 'court' and is_active) from spaces where organization_id = a2);
  -- quem usa outra quadra fica com ela E com a semente
  assert (select array_agg(number order by number) from spaces where organization_id = a3) = '{1,2,5}';
end $$;

-- o btree_gist vai para `extensions`, e a EXCLUDE e o índice GiST acham o opclass de uuid lá
do $$ begin
  assert (select n.nspname from pg_extension e join pg_namespace n on n.oid = e.extnamespace
          where e.extname = 'btree_gist') = 'extensions';
  assert exists (select 1 from pg_indexes where indexname = 'space_occupancies_org_period_gist_idx'
                 and indexdef like '%USING gist (organization_id, period)%');
  assert exists (select 1 from pg_constraint where conname = 'space_occupancies_no_overlap');
end $$;

-- a semente não mexe no que já existe com o número: o espaço 2 de a1 renomeado, desativado e
-- virado "outro" continua assim depois de a migração inteira rodar de novo (idempotente)
update spaces set name = 'Quadra Central', kind = 'other', is_active = false, sort_order = 9
  where organization_id = '00000000-0000-0000-0000-0000000000a1' and number = 2;
\ir ../../supabase/migrations/20261208120000_spaces.sql
do $$
declare
  a1 uuid := '00000000-0000-0000-0000-0000000000a1';
begin
  assert (select count(*) from spaces where organization_id = a1) = 2;
  assert (select (name, kind, is_active, sort_order) from spaces where organization_id = a1 and number = 2)
         = ('Quadra Central'::text, 'other'::text, false, 9);
  assert (select count(*) from spaces where organization_id = '00000000-0000-0000-0000-0000000000a2') = 2;
  assert (select count(*) from spaces where organization_id = '00000000-0000-0000-0000-0000000000a3') = 3;
end $$;

-- academia criada DEPOIS da migração também nasce com os espaços 1 e 2 (a semente acima só
-- alcança quem já existia; sem isto a arena nova veria só a quadra 1 depois da primeira grade)
insert into organizations (id) values ('00000000-0000-0000-0000-0000000000a9');
do $$
declare a9 uuid := '00000000-0000-0000-0000-0000000000a9';
begin
  assert (select array_agg(number order by number) from spaces where organization_id = a9) = '{1,2}',
    'academia nova deveria nascer com os espaços 1 e 2';
  assert (select name from spaces where organization_id = a9 and number = 1) = 'Espaço 1';
  assert (select name from spaces where organization_id = a9 and number = 2) = 'Espaço 2';
  assert (select bool_and(kind = 'court' and is_active) from spaces where organization_id = a9);
  assert (select sort_order from spaces where organization_id = a9 and number = 2) = 2;
end $$;
-- apagar a academia leva os espaços junto (rollback do cadastro e exclusão pela plataforma)
delete from organizations where id = '00000000-0000-0000-0000-0000000000a9';
do $$ begin
  assert not exists (select 1 from spaces where organization_id = '00000000-0000-0000-0000-0000000000a9');
end $$;

-- RLS: o admin lê os espaços da academia, mas não escreve pelo PostgREST (professor também é
-- admin; espaço se cadastra só pela action do dono, com service role)
set test.uid = '00000000-0000-0000-0000-0000000000f1';
set role authenticated;
do $$
declare n int;
begin
  assert (select count(*) from spaces) = 2, 'admin deveria ler só os 2 espaços de a1';
  begin
    insert into spaces (organization_id, number, name)
      values ('00000000-0000-0000-0000-0000000000a1', 7, 'Invasor');
    assert false, 'authenticated inseriu em spaces';
  exception when insufficient_privilege then null; end;
  update spaces set name = 'Mexido' where organization_id = '00000000-0000-0000-0000-0000000000a1';
  get diagnostics n = row_count;
  assert n = 0, 'authenticated alterou spaces';
  delete from spaces where organization_id = '00000000-0000-0000-0000-0000000000a1';
  get diagnostics n = row_count;
  assert n = 0, 'authenticated apagou spaces';
  begin
    insert into space_occupancies (organization_id, space_id, period, source_type, source_id)
      select organization_id, id, occupancy_period('2026-12-10', '08:00', '09:00'), 'block', gen_random_uuid()
      from spaces limit 1;
    assert false, 'authenticated inseriu em space_occupancies';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set test.uid = '';

do $$
declare
  org uuid := gen_random_uuid();
  v1 uuid; v2 uuid;
  b3 uuid := gen_random_uuid();
  b4 uuid := gen_random_uuid();
  b5 uuid;
begin
  insert into organizations (id) values (org);

  -- space_id_for_court cria "Espaço 3" uma vez só
  v1 := space_id_for_court(org, 3); v2 := space_id_for_court(org, 3);
  assert v1 = v2;
  assert (select name from spaces where id = v1) = 'Espaço 3';
  assert (select count(*) from spaces where organization_id = org and number = 3) = 1;
  -- a academia nova já nasceu com 1 e 2 (trigger), mais o 3 criado aqui
  assert (select count(*) from spaces where organization_id = org) = 3;

  -- encostar não é sobrepor ('[)')
  perform put_occupancy(org, v1, occupancy_period('2026-12-10','18:00','19:00'), 'block', gen_random_uuid());
  perform put_occupancy(org, v1, occupancy_period('2026-12-10','19:00','20:00'), 'block', gen_random_uuid());
  assert (select count(*) from space_occupancies where space_id = v1 and forced) = 0;

  -- sobrepor vira forced/conflict, sem erro
  perform put_occupancy(org, v1, occupancy_period('2026-12-10','18:30','19:30'), 'block', b3);
  assert (select forced_reason from space_occupancies where source_id = b3) = 'conflict';
  assert (select forced from space_occupancies where source_id = b3);

  -- forçado pela dona
  perform put_occupancy(org, v1, occupancy_period('2026-12-10','18:30','19:30'), 'block', b4, true);
  assert (select forced_reason from space_occupancies where source_id = b4) = 'admin';

  -- reescrever a mesma fonte atualiza o período, sem duplicar
  perform put_occupancy(org, v1, occupancy_period('2026-12-10','21:00','22:00'), 'block', b4, true);
  assert (select count(*) from space_occupancies where source_id = b4) = 1;
  assert (select period from space_occupancies where source_id = b4) = occupancy_period('2026-12-10','21:00','22:00');

  -- período nulo não faz nada
  perform put_occupancy(org, v1, null, 'block', gen_random_uuid());
  assert (select count(*) from space_occupancies where space_id = v1) = 4;

  -- espaço nulo / quadra inválida: nada acontece, nada falha
  assert space_id_for_court(org, null) is null;
  assert space_id_for_court(org, 0) is null;
  assert space_id_for_court(org, -1) is null;
  assert (select count(*) from spaces where organization_id = org) = 3;
  perform put_occupancy(org, null, occupancy_period('2026-12-10','10:00','11:00'), 'block', gen_random_uuid());
  assert (select count(*) from space_occupancies where space_id = v1) = 4;

  -- org vem do espaço, não do parâmetro
  b5 := gen_random_uuid();
  perform put_occupancy(gen_random_uuid(), v1, occupancy_period('2026-12-10','10:00','11:00'), 'block', b5);
  assert (select organization_id from space_occupancies where source_id = b5) = org;

  -- UPDATE: linha livre movida para sobreposição vira forced/conflict
  perform put_occupancy(org, v1, occupancy_period('2026-12-10','10:00','11:00'), 'block', b5);
  assert not (select forced from space_occupancies where source_id = b5);
  perform put_occupancy(org, v1, occupancy_period('2026-12-10','18:10','18:20'), 'block', b5);
  assert (select forced_reason from space_occupancies where source_id = b5) = 'conflict';
  assert (select count(*) from space_occupancies where source_id = b5) = 1;
  -- e de volta para um horário livre: deixa de ser forçada
  perform put_occupancy(org, v1, occupancy_period('2026-12-10','12:00','13:00'), 'block', b5);
  assert not (select forced from space_occupancies where source_id = b5);
  assert (select forced_reason from space_occupancies where source_id = b5) is null;

  -- forced sem motivo é recusado
  begin
    insert into space_occupancies(organization_id, space_id, period, source_type, source_id, forced)
    values (org, v1, occupancy_period('2026-12-10','14:00','15:00'), 'block', gen_random_uuid(), true);
    assert false, 'deveria violar check';
  exception when check_violation then null; end;

  -- as funções não são chamáveis por authenticated nem anon
  set role authenticated;
  begin
    perform space_id_for_court(org, 9);
    reset role; assert false, 'authenticated chamou space_id_for_court';
  exception when insufficient_privilege then reset role; end;
  set role authenticated;
  begin
    perform put_occupancy(org, v1, occupancy_period('2026-12-10','16:00','17:00'), 'block', gen_random_uuid());
    reset role; assert false, 'authenticated chamou put_occupancy';
  exception when insufficient_privilege then reset role; end;
  set role anon;
  begin
    perform space_id_for_court(org, 9);
    reset role; assert false, 'anon chamou space_id_for_court';
  exception when insufficient_privilege then reset role; end;

  -- inserção direta não forçada e sobreposta é recusada pela constraint (o que a fase 2 usa)
  begin
    insert into space_occupancies(organization_id, space_id, period, source_type, source_id)
    values (org, v1, occupancy_period('2026-12-10','18:15','18:45'), 'rental', gen_random_uuid());
    assert false, 'deveria violar';
  exception when exclusion_violation then null; end;
end $$;
