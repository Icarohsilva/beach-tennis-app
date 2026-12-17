-- supabase/migrations/20261215120800_platform_delete_org_keep_duelists.sql
-- Exclusão de academia pelo painel da plataforma preserva quem joga Duelos.
-- Redefine `platform_delete_organization` (corpo de 20261207130000, que nenhuma migração posterior
-- tinha mudado) acrescentando UMA condição na seleção de quem é apagado: quem tem linha em
-- `duel_profiles` não é condenado, mesmo sem vínculo em outra academia. É o mesmo raciocínio da
-- preservação multi-academia: os Duelos são da plataforma, não da academia excluída. A mesma
-- condição está no passo 3b/5.1 de scripts/excluir-academias.sql. Grants, search_path e
-- security definer ficam exatamente como estavam.
create or replace function platform_delete_organization(target_org_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  org_name text;
  suspeita text;
  deleted_profiles int := 0;
  storage_paths text[];
begin
  select name into org_name from organizations where id = target_org_id;
  if org_name is null then
    raise exception 'Academia não encontrada.';
  end if;

  -- Trava de sinal de vida — mesma do script manual. Sem opção de forçar:
  -- quem precisar forçar continua tendo o script SQL como via de escape.
  select format('pagamentos=%s, presencas=%s, plano=%s', pag.n, pres.n, coalesce(ps.status, '—'))
    into suspeita
  from organizations o
  cross join lateral (select count(*) n from payments   p where p.organization_id = o.id) pag
  cross join lateral (select count(*) n from attendance a where a.organization_id = o.id) pres
  left join platform_subscriptions ps on ps.organization_id = o.id
  where o.id = target_org_id
    and (pag.n > 0 or pres.n > 0 or ps.status = 'active');

  if suspeita is not null then
    raise exception 'Academia com sinal de vida (%) — não pode ser excluída pelo painel.', suspeita;
  end if;

  -- Usuários que só existem nesta academia (preserva quem tem vínculo em outra).
  create temporary table _condenados (id uuid primary key) on commit drop;
  insert into _condenados (id)
  select p.id
  from profiles p
  where p.is_platform_admin is not true
    and exists (select 1 from memberships m where m.user_id = p.id and m.organization_id = target_org_id)
    and not exists (select 1 from memberships m2 where m2.user_id = p.id and m2.organization_id <> target_org_id)
    -- Quem entrou nos Duelos fica: os Duelos não são de academia, e apagar o perfil levaria
    -- junto o ranking (duel_standings/duel_points em cascade) e a vaga nos duelos dos outros.
    and not exists (select 1 from duel_profiles dp where dp.profile_id = p.id);

  -- Caminhos de storage que ficarão órfãos — nem o arquivo nem a linha de
  -- metadado são apagados por SQL (ver nota mais abaixo); só devolvidos aqui
  -- para limpeza manual pela Storage API/painel.
  select array_agg(o.bucket_id || '/' || o.name) into storage_paths
  from storage.objects o
  where o.bucket_id in ('org-logos', 'tournament-photos', 'tournament-images')
    and o.name like target_org_id::text || '%';

  -- Solta as FKs que bloqueariam o delete (NO ACTION/RESTRICT), percorrendo
  -- pg_constraint em vez de listar tabela na mão — tolerante a drift de schema.
  for r in
    select con.conrelid::regclass::text as tabela,
           att.attname                  as coluna,
           att.attnotnull               as nao_aceita_null
    from pg_constraint con
    join pg_attribute att on att.attrelid = con.conrelid and att.attnum = con.conkey[1]
    where con.contype = 'f'
      and con.confrelid = 'public.organizations'::regclass
      and con.confdeltype in ('a', 'r')
  loop
    if r.nao_aceita_null then
      execute format('delete from %s where %I = $1', r.tabela, r.coluna) using target_org_id;
    else
      execute format('update %s set %I = null where %I = $1', r.tabela, r.coluna, r.coluna) using target_org_id;
    end if;
  end loop;

  delete from organizations where id = target_org_id;

  delete from auth.users where id in (select id from _condenados);
  delete from profiles where id in (select id from _condenados);
  get diagnostics deleted_profiles = row_count;

  -- NÃO apaga storage.objects por SQL: o Supabase bloqueia delete direto
  -- nessa tabela ("Direct deletion from storage tables is not allowed. Use
  -- the Storage API instead.") mesmo dentro de função security definer — só
  -- a Storage API apaga metadado + arquivo juntos. storage_paths acima já
  -- devolve os caminhos para quem for limpar manualmente pelo painel.

  return jsonb_build_object(
    'organization_name', org_name,
    'deleted_profiles', deleted_profiles,
    'orphaned_storage_paths', coalesce(storage_paths, array[]::text[])
  );
end;
$$;

revoke all on function platform_delete_organization(uuid) from public, anon, authenticated;
