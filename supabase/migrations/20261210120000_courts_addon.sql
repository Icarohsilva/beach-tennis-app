-- supabase/migrations/20261210120000_courts_addon.sql
-- Adicional de quadras (aluguel), liberado por academia no painel da plataforma.
--
-- Até a fase 7 o interruptor é a CORTESIA ('comped'), ligada pelo admin da plataforma.
-- A fase 7 troca o interruptor por cobrança e MANTÉM esta coluna: o estado continua
-- sendo lido por hasCourtsAddon(). 'none' significa "nunca teve" (a fase 7 oferece o
-- teste grátis a quem está nele); revogar grava 'cancelled', nunca volta a 'none'.
--
-- Também acrescenta as duas ações novas da trilha de auditoria da plataforma. A lista
-- repete as 7 de 20261207120000_platform_audit_message_delete.sql: recriar a constraint
-- com menos valores recusaria linhas que já existem.
alter table platform_subscriptions
  add column if not exists courts_addon_status text not null default 'none',
  add column if not exists courts_addon_trial_ends_at timestamptz;

alter table platform_subscriptions
  drop constraint if exists platform_subscriptions_courts_addon_status_check;
alter table platform_subscriptions
  add constraint platform_subscriptions_courts_addon_status_check
  check (courts_addon_status in ('none', 'comped', 'trial', 'active', 'cancelled'));

alter table platform_admin_audit_log
  drop constraint if exists platform_admin_audit_log_action_check;
alter table platform_admin_audit_log
  add constraint platform_admin_audit_log_action_check
  check (action in (
    'suspend_org',
    'reactivate_org',
    'extend_trial',
    'grant_comp',
    'revoke_comp',
    'message_org',
    'delete_org',
    'grant_courts_addon',
    'revoke_courts_addon'
  ));
