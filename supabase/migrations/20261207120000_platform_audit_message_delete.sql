-- supabase/migrations/20261207120000_platform_audit_message_delete.sql
-- Acrescenta duas ações novas à auditoria de plataforma:
--   'message_org' — contato (WhatsApp) registrado pelo painel com uma academia.
--   'delete_org'  — exclusão completa de uma academia pelo painel.
-- Ver features/super-admin/actions.ts.
alter table platform_admin_audit_log
  drop constraint platform_admin_audit_log_action_check;

alter table platform_admin_audit_log
  add constraint platform_admin_audit_log_action_check
  check (action in (
    'suspend_org',
    'reactivate_org',
    'extend_trial',
    'grant_comp',
    'revoke_comp',
    'message_org',
    'delete_org'
  ));
