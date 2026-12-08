set timezone = 'UTC';

-- período: 20:00 BRT de 2026-12-10 = 23:00Z, intervalo meio-aberto
do $$ begin
  assert occupancy_period('2026-12-10','20:00','21:00') = tstzrange('2026-12-10 23:00+00','2026-12-11 00:00+00','[)');
  assert occupancy_period('2026-12-10','21:00','21:00') is null;
  assert occupancy_period('2026-12-10','23:00','01:00') is null;
  assert occupancy_period('2026-12-10', null, '21:00') is null;
end $$;

-- backfill
do $$ begin
  assert (select count(*) from spaces where organization_id = '00000000-0000-0000-0000-0000000000a1') = 2;
  assert (select name from spaces where organization_id = '00000000-0000-0000-0000-0000000000a1' and number = 1) = 'Espaço 1';
  assert (select name from spaces where organization_id = '00000000-0000-0000-0000-0000000000a1' and number = 2) = 'Espaço 2';
  assert (select sort_order from spaces where organization_id = '00000000-0000-0000-0000-0000000000a1' and number = 2) = 2;
  assert (select count(*) from spaces where organization_id = '00000000-0000-0000-0000-0000000000a2') = 0;
end $$;

do $$
declare
  org uuid := gen_random_uuid();
  v1 uuid; v2 uuid;
  b3 uuid := gen_random_uuid();
  b4 uuid := gen_random_uuid();
begin
  insert into organizations (id) values (org);

  -- space_id_for_court cria "Espaço 3" uma vez só
  v1 := space_id_for_court(org, 3); v2 := space_id_for_court(org, 3);
  assert v1 = v2;
  assert (select name from spaces where id = v1) = 'Espaço 3';
  assert (select count(*) from spaces where organization_id = org) = 1;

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

  -- inserção direta não forçada e sobreposta é recusada pela constraint (o que a fase 2 usa)
  begin
    insert into space_occupancies(organization_id, space_id, period, source_type, source_id)
    values (org, v1, occupancy_period('2026-12-10','18:15','18:45'), 'rental', gen_random_uuid());
    assert false, 'deveria violar';
  exception when exclusion_violation then null; end;
end $$;
