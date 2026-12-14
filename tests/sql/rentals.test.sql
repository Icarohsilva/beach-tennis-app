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
