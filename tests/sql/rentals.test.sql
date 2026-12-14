-- Fase 2A: adicional de quadras (Task 1). Tarefas seguintes acrescentam blocos abaixo.
insert into organizations(id) values ('a0000000-0000-0000-0000-0000000000a1');
insert into platform_subscriptions(organization_id, status) values ('a0000000-0000-0000-0000-0000000000a1', 'active');
do $$ begin
  assert (select courts_addon_status from platform_subscriptions) = 'none';
  insert into platform_admin_audit_log(action) values ('grant_courts_addon'), ('revoke_courts_addon'), ('delete_org');
  begin
    update platform_subscriptions set courts_addon_status = 'gratis';
    assert false, 'status inválido deveria ser recusado';
  exception when check_violation then null; end;
end $$;

-- Task 2: preço por faixa, configuração de aluguel por espaço e cupom
insert into organizations(id) values ('a0000000-0000-0000-0000-0000000000a2');
do $$
declare
  org uuid := 'a0000000-0000-0000-0000-0000000000a1';
  outra_org uuid := 'a0000000-0000-0000-0000-0000000000a2';
  s1 uuid;
begin
  select id into s1 from spaces where organization_id = org and number = 1;
  -- espaço da fase 1 nasce sem aluguel, com as durações padrão
  assert (select rental_enabled from spaces where id = s1) = false;
  assert (select rental_durations from spaces where id = s1) = '{60,90,120}';
  assert (select rental_step_minutes from spaces where id = s1) = 30;
  assert (select rental_payment_timing from spaces where id = s1) = 'on_booking';
  begin update spaces set rental_durations = '{45}' where id = s1; assert false;
  exception when check_violation then null; end;
  begin update spaces set rental_durations = '{}' where id = s1; assert false;
  exception when check_violation then null; end;
  begin update spaces set rental_step_minutes = 45 where id = s1; assert false;
  exception when check_violation then null; end;

  -- troca atômica: sobreposição recusa e mantém as faixas antigas
  perform replace_space_prices(org, s1, '[{"day_of_week":1,"start_time":"18:00","end_time":"22:00","price_per_hour_cents":12000}]');
  begin
    perform replace_space_prices(org, s1, '[{"day_of_week":1,"start_time":"18:00","end_time":"20:00","price_per_hour_cents":1},{"day_of_week":1,"start_time":"19:00","end_time":"21:00","price_per_hour_cents":1}]');
    assert false;
  exception when raise_exception then assert sqlerrm like '%PRICE_OVERLAP%'; end;
  assert (select count(*) from space_prices where space_id = s1) = 1;
  -- faixa colada e fim do dia 24:00
  perform replace_space_prices(org, s1, '[{"day_of_week":1,"start_time":"18:00","end_time":"20:00","price_per_hour_cents":1},{"day_of_week":1,"start_time":"20:00","end_time":"24:00","price_per_hour_cents":2}]');
  assert (select count(*) from space_prices where space_id = s1) = 2;
  assert (select max(end_time) from space_prices where space_id = s1) = '24:00'::time;
  -- espaço de outra academia é recusado
  begin perform replace_space_prices(outra_org, s1, '[]'); assert false;
  exception when raise_exception then null; end;
  -- lista vazia limpa as faixas
  perform replace_space_prices(org, s1, '[]');
  assert (select count(*) from space_prices where space_id = s1) = 0;
  -- preço zero e fim antes do início são recusados pelo check
  begin insert into space_prices(organization_id, space_id, day_of_week, start_time, end_time, price_per_hour_cents) values (org, s1, 1, '10:00', '09:00', 100); assert false;
  exception when check_violation then null; end;
  begin insert into space_prices(organization_id, space_id, day_of_week, start_time, end_time, price_per_hour_cents) values (org, s1, 1, '10:00', '11:00', 0); assert false;
  exception when check_violation then null; end;

  -- cupom: código único por academia
  insert into rental_coupons(organization_id, code, kind, value) values (org, 'VERAO10', 'percent', 10);
  begin insert into rental_coupons(organization_id, code, kind, value) values (org, 'VERAO10', 'fixed', 500); assert false;
  exception when unique_violation then null; end;
  insert into rental_coupons(organization_id, code, kind, value) values (outra_org, 'VERAO10', 'fixed', 500);
  begin insert into rental_coupons(organization_id, code, kind, value) values (org, 'GRANDE', 'percent', 101); assert false;
  exception when check_violation then null; end;
  assert (select uses from rental_coupons where organization_id = org and code = 'VERAO10') = 0;
  assert (select is_active from rental_coupons where organization_id = org and code = 'VERAO10');

  -- RLS ligada, sem policy de escrita
  assert (select relrowsecurity from pg_class where relname = 'space_prices');
  assert (select relrowsecurity from pg_class where relname = 'rental_coupons');
  assert (select count(*) from pg_policies where tablename in ('space_prices','rental_coupons') and cmd <> 'SELECT') = 0;
  assert (select count(*) from pg_policies where tablename in ('space_prices','rental_coupons') and cmd = 'SELECT') = 2;
  -- replace_space_prices não é executável por authenticated/anon
  assert not has_function_privilege('authenticated', 'replace_space_prices(uuid,uuid,jsonb)', 'execute') or not exists (select 1 from pg_roles where rolname='authenticated');
end $$;
