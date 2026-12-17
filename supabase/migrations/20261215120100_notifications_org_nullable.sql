-- supabase/migrations/20261215120100_notifications_org_nullable.sql
-- Duelos: quem joga sem arena não tem `organization_id` (o app dele é só o dos Duelos), e o
-- aviso "você foi desafiado" tem de chegar mesmo assim. `notifications.organization_id` nasceu
-- NOT NULL na fundação multi-tenant (20260616000400); sem este afrouxamento o insert da
-- notificação falharia justamente para a pessoa sem arena.
--
-- Só afrouxa. A leitura segue por `user_id = auth.uid()` (policy `notif_select_own`), que não
-- olha a organização, e a policy de insert do admin continua exigindo a organização dele.
-- O código que grava aviso de arena segue passando a organização; só o aviso de Duelo a omite.
--
-- Guardado por `to_regclass` porque o stub dos testes de SQL (tests/sql/stub_schema.sql) não tem
-- a tabela. `drop not null` repetido é inofensivo (idempotente).
do $$
begin
  if to_regclass('public.notifications') is not null then
    alter table public.notifications alter column organization_id drop not null;
  end if;
end $$;
