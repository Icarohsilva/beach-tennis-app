-- Só o que `platform_delete_organization` lê e o stub não tem. As tabelas entram aqui (e não no
-- stub) porque a função só é testada nesta base.
alter table organizations add column name text;
alter table profiles add column is_platform_admin boolean;
alter table storage.objects add column name text;
create table auth.users (id uuid primary key);
-- O stub traz versões reduzidas destas tabelas (aluguel); aqui valem as do teste.
drop table if exists payments, platform_subscriptions cascade;
create table payments (organization_id uuid);
create table attendance (organization_id uuid);
create table platform_subscriptions (organization_id uuid, status text);
