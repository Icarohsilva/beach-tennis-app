-- supabase/migrations/20261208120000_spaces.sql
-- Fase 1 do aluguel de quadras: o ESPAÇO vira entidade e a agenda passa a ser única.
--
-- Até aqui "quadra" era um inteiro solto (`classes.court`, `class_sessions.court`,
-- `dayuse_slots.court`...). Esse número continua sendo a CHAVE: o código legado segue
-- gravando número, e `space_id_for_court` traduz para o espaço (criando "Espaço N" se a
-- academia ainda não cadastrou). Trocar a chave quebraria toda escrita existente.
--
-- `space_occupancies` é o livro-razão de quem ocupa o quê e quando, por período
-- (`tstzrange` meio-aberto: 19:00-20:00 e 20:00-21:00 não colidem). A trava de
-- sobreposição é uma EXCLUDE constraint, mas só para linhas NÃO forçadas: o que a
-- academia decide por cima (admin) ou o que já existia em conflito (legado) entra como
-- `forced`, fora da trava. Nada é cancelado sozinho — conflito vira marca, nunca erro.
-- Por isso `put_occupancy` captura `exclusion_violation` e regrava como forçado:
-- a escrita legada (aula, day use) NUNCA pode falhar por causa deste recurso.
--
-- ATENÇÃO (concorrência): a EXCLUDE `where (not forced)` NÃO impede que uma linha não
-- forçada se sobreponha a uma FORÇADA — a forçada está fora do índice, então a
-- constraint nem a enxerga. Por isso `put_occupancy` serializa por espaço com
-- `pg_advisory_xact_lock` antes de escrever. Qualquer escritor não forçado futuro
-- (ex.: aluguel, fase 2) tem de tomar o MESMO lock por espaço
-- (`pg_advisory_xact_lock(hashtextextended(<space_id>::text, 0))`) e conferir a
-- sobreposição também contra as linhas forçadas; só a constraint não basta.
--
-- Horário de referência: America/Sao_Paulo.

-- btree_gist (igualdade de uuid dentro de índice GiST) mora no schema `extensions`, como
-- toda extensão no Supabase: em `public` ela aparece no linter e expõe as funções dela pela
-- API. A EXCLUDE e o índice abaixo acham o opclass de uuid mesmo fora do search_path, porque
-- o opclass PADRÃO de um tipo é procurado no catálogo inteiro, não por nome. Se a extensão já
-- existir em outro schema, o `if not exists` não a move.
create extension if not exists btree_gist with schema extensions;

create table if not exists spaces (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  number int not null check (number > 0),
  kind text not null default 'court' check (kind in ('court', 'other')),
  name text not null,
  sports text[] not null default '{}',
  covered boolean not null default false,
  lighting boolean not null default false,
  capacity_people int check (capacity_people is null or capacity_people > 0),
  opening_hours jsonb not null default '{}',
  photo_url text,
  photo_360_url text,
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (organization_id, number)
);

create index if not exists spaces_org_sort_idx on spaces (organization_id, sort_order);

create table if not exists space_occupancies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  space_id uuid not null references spaces(id) on delete cascade,
  period tstzrange not null,
  source_type text not null
    check (source_type in ('class_session', 'dayuse_slot', 'tournament', 'rental', 'event', 'block')),
  source_id uuid not null,
  forced boolean not null default false,
  forced_reason text check (forced_reason in ('admin', 'conflict')),
  created_at timestamptz default now(),
  unique (source_type, source_id, space_id)
);

-- forçada sem motivo (ou motivo sem forçada) é dado quebrado: o admin não saberia por quê.
alter table space_occupancies drop constraint if exists space_occupancies_forced_reason_chk;
alter table space_occupancies
  add constraint space_occupancies_forced_reason_chk
  check (forced = (forced_reason is not null));

-- Toda leitura por academia pergunta "o que se sobrepõe a esta janela?" (`period && ...`: a
-- agenda do dia, os conflitos de 90 dias, as forçadas à frente). Um btree em `lower(period)`
-- não atende `&&`, e nenhuma consulta ordena ou filtra por `lower(period)`; o GiST
-- (academia, período) atende as duas condições juntas.
create index if not exists space_occupancies_org_period_gist_idx
  on space_occupancies using gist (organization_id, period);

-- Sem `add constraint if not exists` no Postgres: derruba e recria para ser idempotente.
alter table space_occupancies drop constraint if exists space_occupancies_no_overlap;
alter table space_occupancies
  add constraint space_occupancies_no_overlap
  exclude using gist (space_id with =, period with &&) where (not forced);

-- RLS: leitura do espaço para qualquer membro (o aluno precisa ver onde joga);
-- ocupação só para admin. NENHUMA policy de escrita, nas duas tabelas: o app grava
-- `spaces` só por server action com service role (que checa o DONO — professor também é
-- admin e não cadastra espaço), e `space_occupancies` só pelas funções security definer
-- abaixo. Uma policy de escrita para admin deixaria o professor editar espaço direto pelo
-- PostgREST, por cima da trava de dono.
alter table spaces enable row level security;
alter table space_occupancies enable row level security;

drop policy if exists "spaces_select_org" on spaces;
create policy "spaces_select_org" on spaces for select
  using (organization_id in (select auth_org_ids()));

-- Hoje redundante com a de cima (todo admin é membro); fica para o admin continuar lendo
-- tudo se a leitura do membro for estreitada (ex.: esconder espaço inativo do aluno).
drop policy if exists "spaces_admin_all" on spaces;
drop policy if exists "spaces_admin_select" on spaces;
create policy "spaces_admin_select" on spaces for select
  using (organization_id in (select auth_admin_org_ids()));

drop policy if exists "space_occupancies_admin_select" on space_occupancies;
create policy "space_occupancies_admin_select" on space_occupancies for select
  using (organization_id in (select auth_admin_org_ids()));

-- Data + hora local -> intervalo meio-aberto em UTC. Nulo quando falta dado ou a
-- janela é vazia/invertida (aula que cruza a meia-noite não é suportada: não ocupa).
create or replace function occupancy_period(p_date date, p_start time, p_end time)
returns tstzrange
language sql immutable
as $$
  select case
    when p_date is null or p_start is null or p_end is null or p_end <= p_start then null
    else tstzrange(
      (p_date + p_start) at time zone 'America/Sao_Paulo',
      (p_date + p_end) at time zone 'America/Sao_Paulo',
      '[)')
  end
$$;

-- Número da quadra -> espaço, criando "Espaço N" se não existir. `on conflict do nothing`
-- + reselect porque duas escritas simultâneas podem tentar criar o mesmo número.
create or replace function space_id_for_court(p_org uuid, p_court int)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  -- escrita legada nunca falha: quadra sem número válido simplesmente não tem espaço.
  if p_court is null or p_court <= 0 then return null; end if;

  select id into v_id from spaces where organization_id = p_org and number = p_court;
  if v_id is not null then return v_id; end if;

  insert into spaces (organization_id, number, name, sort_order)
  values (p_org, p_court, 'Espaço ' || p_court, p_court)
  on conflict (organization_id, number) do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id from spaces where organization_id = p_org and number = p_court;
  end if;
  return v_id;
end $$;

-- Grava a ocupação de uma fonte; o upsert atualiza o período só DENTRO do mesmo espaço
-- (trocar de espaço insere outra linha). Nunca levanta erro de sobreposição.
-- A academia vem do espaço, não do parâmetro: um p_org errado não grava ocupação em
-- outra academia (a assinatura fica por compatibilidade).
create or replace function put_occupancy(
  p_org uuid, p_space uuid, p_period tstzrange,
  p_type text, p_source uuid, p_forced boolean default false
)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_org uuid;
begin
  if p_period is null or p_space is null then return; end if;

  select organization_id into v_org from spaces where id = p_space;
  if v_org is null then return; end if;

  perform pg_advisory_xact_lock(hashtextextended(p_space::text, 0));

  if p_forced then
    insert into space_occupancies (organization_id, space_id, period, source_type, source_id, forced, forced_reason)
    values (v_org, p_space, p_period, p_type, p_source, true, 'admin')
    on conflict (source_type, source_id, space_id)
      do update set period = excluded.period, forced = true, forced_reason = 'admin';
    return;
  end if;

  begin
    insert into space_occupancies (organization_id, space_id, period, source_type, source_id)
    values (v_org, p_space, p_period, p_type, p_source)
    on conflict (source_type, source_id, space_id)
      do update set period = excluded.period, forced = false, forced_reason = null;
  exception when exclusion_violation then
    insert into space_occupancies (organization_id, space_id, period, source_type, source_id, forced, forced_reason)
    values (v_org, p_space, p_period, p_type, p_source, true, 'conflict')
    on conflict (source_type, source_id, space_id)
      do update set period = excluded.period, forced = true, forced_reason = 'conflict';
  end;
end $$;

-- Só as funções security definer escrevem; ninguém chama direto do navegador.
-- O Supabase concede EXECUTE direto a anon/authenticated em função nova de `public`,
-- então revogar só de `public` não remove nada.
revoke all on function space_id_for_court(uuid, int) from public, anon, authenticated;
revoke all on function put_occupancy(uuid, uuid, tstzrange, text, uuid, boolean) from public, anon, authenticated;

-- Backfill: um espaço por número de quadra já em uso na academia.
insert into spaces (organization_id, number, name, sort_order)
select organization_id, court, 'Espaço ' || court, court
from (
  select organization_id, court from classes
  union select organization_id, court from class_sessions
  union select organization_id, court from dayuse_slots
  union select organization_id, court from dayuse_recurrences
) used
where organization_id is not null and court is not null and court > 0
on conflict (organization_id, number) do nothing;

-- Toda academia ganha os espaços 1 e 2, mesmo sem uso. Os formulários antigos sempre
-- ofereciam as quadras 1 e 2, e o seletor novo só lista espaço cadastrado: sem isto a arena
-- que só usava a quadra 1 perderia a quadra 2 dos formulários no dia da migração. `do nothing`
-- deixa intacto o que já existe com esses números (backfill acima ou cadastro da academia),
-- nome inclusive, e torna a semente idempotente.
insert into spaces (organization_id, number, name, sort_order)
select o.id, n.number, 'Espaço ' || n.number, n.number
from organizations o
cross join (values (1), (2)) as n(number)
on conflict (organization_id, number) do nothing;

-- A semente acima só alcança quem já existe. Academia criada depois nasce com os mesmos 1 e 2
-- por trigger, e não pela action de cadastro, para valer em todo caminho que cria academia.
-- `security definer` porque o cadastro pode vir de sessão comum e `spaces` não aceita escrita
-- de authenticated.
create or replace function seed_default_spaces()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  insert into spaces (organization_id, number, name, sort_order)
  select new.id, n.number, 'Espaço ' || n.number, n.number
  from (values (1), (2)) as n(number)
  on conflict (organization_id, number) do nothing;
  return new;
end;
$$;

revoke all on function seed_default_spaces() from public, anon, authenticated;

drop trigger if exists organizations_seed_default_spaces on organizations;
create trigger organizations_seed_default_spaces
  after insert on organizations
  for each row execute function seed_default_spaces();

-- Fotos dos espaços: bucket público (o preview/vitrine é buscado sem autenticação),
-- mesmo molde de `dayuse-images`.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('space-images', 'space-images', true, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "space-images upload" on storage.objects;
create policy "space-images upload"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'space-images'
    and (select auth.uid()) in (select user_id from memberships where role = 'admin')
  );

drop policy if exists "space-images public read" on storage.objects;
create policy "space-images public read"
  on storage.objects for select
  using (bucket_id = 'space-images');
