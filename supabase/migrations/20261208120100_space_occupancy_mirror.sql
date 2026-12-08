-- supabase/migrations/20261208120100_space_occupancy_mirror.sql
-- Fase 1 do aluguel de quadras: aula, day use e torneio passam a aparecer em
-- `space_occupancies`, a agenda única. Os módulos antigos NÃO mudam: continuam gravando
-- o número da quadra nas tabelas de sempre, e os gatilhos abaixo espelham cada escrita.
--
-- POR QUE A ESCRITA LEGADA NUNCA FALHA. Estes gatilhos rodam em toda escrita de
-- `class_sessions` (a geração da grade faz upsert em lote), `classes`, `dayuse_slots` e
-- `tournaments`. Um erro aqui derrubaria a geração da grade, a remarcação de aula e a
-- criação de day use em produção — por causa de um recurso novo. Então:
--   - sobreposição nunca é erro: `put_occupancy` grava como `forced/conflict`;
--   - dado legado sem como ocupar (quadra nula ou <= 0, academia nula, sessão sem turma,
--     horário vazio ou virando a meia-noite) simplesmente não ocupa; nada levanta exceção.
-- A guarda da academia nula é daqui e não de `space_id_for_court`: com academia nula o
-- INSERT em `spaces` violaria o NOT NULL.
--
-- POR QUE O TORNEIO SÓ OCUPA QUANDO DECLARADO. Até aqui torneio tinha só `date` (e um
-- `start_time` de anúncio, sem fim). Inventar quadras e horário — "todas, o dia inteiro" —
-- bloquearia a arena inteira em todo dia de torneio já cadastrado, inclusive os que usam
-- uma quadra só de manhã. Sem `court_numbers` ou sem os dois horários, o torneio continua
-- sem bloquear nada até o admin declarar.
--
-- POR QUE `classes` ESPELHA SÓ O FUTURO. A sessão herda quadra e horário da turma (o
-- override da sessão vale se preenchido). Mudar a turma muda as datas que ainda vão
-- acontecer; a sessão passada já aconteceu onde aconteceu, e reescrevê-la apagaria o
-- histórico da agenda. Também é custo: espelhar a história inteira da turma a cada edição
-- cresceria sem limite. "Hoje" é a data de America/Sao_Paulo, não `current_date` do
-- servidor (UTC): às 22h de Brasília o UTC já virou o dia e a aula de hoje ficaria de fora.
--
-- O QUE A DONA CONFIRMOU FICA CONFIRMADO. A ocupação com `forced_reason = 'admin'` é lida
-- ANTES de regravar e volta forçada no MESMO espaço (a remarcação não "desforça" o encaixe
-- confirmado). Num espaço novo o encaixe nunca foi confirmado, então passa pela regra
-- normal. `conflict` não é preservado: é reavaliado a cada espelhamento, e o conflito cuja
-- outra parte sumiu se desfaz na próxima regravação daquela origem (nada é recalculado em
-- cascata — excluir uma origem não reavalia as vizinhas).
--
-- Concorrência: espelhar origens diferentes ao mesmo tempo é seguro (`put_occupancy`
-- serializa por espaço). Editar a turma e uma sessão dela no mesmo instante pode deixar a
-- sessão ocupando os dois espaços até a próxima regravação dela; travar as sessões a cada
-- edição de turma abriria espaço para deadlock na geração da grade, e o custo do raro
-- resto é uma ocupação a mais visível na agenda, não uma escrita que falha.

-- 1. Torneio declara quadras e horário. `start_time` já existe (anúncio, desde
--    20260826000500); o `if not exists` convive com ele.
alter table tournaments
  add column if not exists court_numbers int[] not null default '{}',
  add column if not exists start_time time,
  add column if not exists end_time time;

alter table tournaments drop constraint if exists tournaments_start_before_end_chk;
alter table tournaments
  add constraint tournaments_start_before_end_chk
  check (start_time is null or end_time is null or start_time < end_time);

comment on column tournaments.court_numbers is
  'Quadras que o torneio ocupa (número, como classes.court). Vazio = não ocupa nada na agenda.';
comment on column tournaments.end_time is
  'Fim do torneio no dia. Com start_time e court_numbers, ocupa as quadras na agenda.';

-- 2. Núcleo comum: deixa as ocupações de UMA origem iguais a (quadras, período).
--    Grava primeiro e apaga o resto depois, em vez de apagar e regravar: a linha que fica
--    no mesmo espaço é atualizada no lugar (mesmo id), e a origem nunca passa por um
--    instante sem ocupação.
create or replace function sync_source_occupancies(
  p_type text, p_source uuid, p_org uuid, p_courts int[], p_period tstzrange
)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_admin uuid[];
  v_keep uuid[] := '{}';
  v_court int;
  v_space uuid;
begin
  -- Lido antes de regravar: `put_occupancy` não forçado sobrescreveria o motivo.
  select coalesce(array_agg(space_id), '{}') into v_admin
  from space_occupancies
  where source_type = p_type and source_id = p_source and forced_reason = 'admin';

  -- Sem academia ou sem período válido não há o que ocupar — e nenhum espaço é criado.
  if p_org is not null and p_period is not null then
    foreach v_court in array coalesce(p_courts, '{}') loop
      v_space := space_id_for_court(p_org, v_court);
      if v_space is not null and not (v_space = any (v_keep)) then
        perform put_occupancy(p_org, v_space, p_period, p_type, p_source, v_space = any (v_admin));
        v_keep := v_keep || v_space;
      end if;
    end loop;
  end if;

  delete from space_occupancies
  where source_type = p_type and source_id = p_source and not (space_id = any (v_keep));
end $$;

-- 3. Uma função por origem. Sem linha (excluída, cancelada, inativa, sem turma) as
--    variáveis ficam nulas e a sincronização só apaga.

-- Aula: quadra e horário da sessão quando preenchidos, senão os da turma
-- (lib/aulas/sessionOverride.ts faz a mesma resolução nas telas).
create or replace function mirror_class_session(p_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_org uuid;
  v_court int;
  v_period tstzrange;
begin
  select coalesce(s.organization_id, c.organization_id),
         coalesce(s.court, c.court),
         occupancy_period(s.session_date,
                          coalesce(s.start_time, c.start_time),
                          coalesce(s.end_time, c.end_time))
    into v_org, v_court, v_period
  from class_sessions s
  join classes c on c.id = s.class_id
  where s.id = p_id
    and s.status::text is distinct from 'cancelled'
    and c.is_active;

  perform sync_source_occupancies('class_session', p_id, v_org, array[v_court], v_period);
end $$;

create or replace function mirror_dayuse_slot(p_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_org uuid;
  v_court int;
  v_period tstzrange;
begin
  select organization_id, court, occupancy_period(date, start_time, end_time)
    into v_org, v_court, v_period
  from dayuse_slots
  where id = p_id and is_active;

  perform sync_source_occupancies('dayuse_slot', p_id, v_org, array[v_court], v_period);
end $$;

-- Torneio: uma ocupação por quadra declarada, no dia, de start_time a end_time.
create or replace function mirror_tournament(p_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_org uuid;
  v_courts int[];
  v_period tstzrange;
begin
  select organization_id, court_numbers, occupancy_period(date, start_time, end_time)
    into v_org, v_courts, v_period
  from tournaments
  where id = p_id;

  perform sync_source_occupancies('tournament', p_id, v_org, v_courts, v_period);
end $$;

-- 4. Gatilhos. UPDATE só espelha se mudou algo que a ocupação lê: o cron
--    `complete-past-sessions` passa sessões de 'scheduled' a 'completed' em lote todo dia,
--    e as telas salvam a linha inteira mesmo sem mudança — nenhum dos dois mexe na agenda.
--    Security definer porque o app escreve como `authenticated`, que não executa as
--    funções de espelhamento.
create or replace function class_sessions_occupancy_trg()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    perform mirror_class_session(new.id);
  elsif tg_op = 'DELETE' then
    perform mirror_class_session(old.id);
  elsif (old.id, old.class_id, old.organization_id, old.session_date, old.court,
         old.start_time, old.end_time, old.status::text = 'cancelled')
        is distinct from
        (new.id, new.class_id, new.organization_id, new.session_date, new.court,
         new.start_time, new.end_time, new.status::text = 'cancelled') then
    perform mirror_class_session(new.id);
    if new.id <> old.id then perform mirror_class_session(old.id); end if;
  end if;
  return null;
end $$;

create or replace function classes_occupancy_trg()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_session uuid;
begin
  for v_session in
    select id from class_sessions
    where class_id = new.id
      and session_date >= (now() at time zone 'America/Sao_Paulo')::date
    order by session_date, id
  loop
    perform mirror_class_session(v_session);
  end loop;
  return null;
end $$;

create or replace function dayuse_slots_occupancy_trg()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    perform mirror_dayuse_slot(new.id);
  elsif tg_op = 'DELETE' then
    perform mirror_dayuse_slot(old.id);
  elsif (old.id, old.organization_id, old.court, old.date, old.start_time, old.end_time, old.is_active)
        is distinct from
        (new.id, new.organization_id, new.court, new.date, new.start_time, new.end_time, new.is_active) then
    perform mirror_dayuse_slot(new.id);
    if new.id <> old.id then perform mirror_dayuse_slot(old.id); end if;
  end if;
  return null;
end $$;

create or replace function tournaments_occupancy_trg()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    perform mirror_tournament(new.id);
  elsif tg_op = 'DELETE' then
    perform mirror_tournament(old.id);
  elsif (old.id, old.organization_id, old.date, old.court_numbers, old.start_time, old.end_time)
        is distinct from
        (new.id, new.organization_id, new.date, new.court_numbers, new.start_time, new.end_time) then
    perform mirror_tournament(new.id);
    if new.id <> old.id then perform mirror_tournament(old.id); end if;
  end if;
  return null;
end $$;

drop trigger if exists class_sessions_occupancy on class_sessions;
create trigger class_sessions_occupancy
  after insert or update or delete on class_sessions
  for each row execute function class_sessions_occupancy_trg();

drop trigger if exists classes_occupancy on classes;
create trigger classes_occupancy
  after update of court, start_time, end_time, is_active on classes
  for each row
  when (old.court is distinct from new.court
        or old.start_time is distinct from new.start_time
        or old.end_time is distinct from new.end_time
        or old.is_active is distinct from new.is_active)
  execute function classes_occupancy_trg();

drop trigger if exists dayuse_slots_occupancy on dayuse_slots;
create trigger dayuse_slots_occupancy
  after insert or update or delete on dayuse_slots
  for each row execute function dayuse_slots_occupancy_trg();

drop trigger if exists tournaments_occupancy on tournaments;
create trigger tournaments_occupancy
  after insert or update or delete on tournaments
  for each row execute function tournaments_occupancy_trg();

-- 5. Ninguém chama direto do navegador (mesmo motivo de 20261208120000: o Supabase dá
--    EXECUTE a anon/authenticated em função nova de `public`). Os gatilhos continuam
--    funcionando para o app: função de gatilho não tem EXECUTE checado ao disparar, e
--    as de cima rodam como dona.
revoke all on function sync_source_occupancies(text, uuid, uuid, int[], tstzrange) from public, anon, authenticated;
revoke all on function mirror_class_session(uuid) from public, anon, authenticated;
revoke all on function mirror_dayuse_slot(uuid) from public, anon, authenticated;
revoke all on function mirror_tournament(uuid) from public, anon, authenticated;
revoke all on function class_sessions_occupancy_trg() from public, anon, authenticated;
revoke all on function classes_occupancy_trg() from public, anon, authenticated;
revoke all on function dayuse_slots_occupancy_trg() from public, anon, authenticated;
revoke all on function tournaments_occupancy_trg() from public, anon, authenticated;

-- 6. Backfill de 30 dias atrás em diante: só o futuro colide com encaixe novo, o passado
--    recente dá contexto à agenda, e o histórico antigo só alongaria a migração.
--    Idempotente: rodar de novo deixa cada origem igual. Ordem fixa (aulas, day use,
--    torneios; por data) para o resultado não depender da ordem física: numa sobreposição
--    que já existia, a primeira a ser gravada fica livre e a outra vira `conflict`.
do $$
declare
  v_from date := (now() at time zone 'America/Sao_Paulo')::date - 30;
  v_id uuid;
begin
  for v_id in
    select id from class_sessions where session_date >= v_from order by session_date, id
  loop
    perform mirror_class_session(v_id);
  end loop;

  for v_id in
    select id from dayuse_slots where date >= v_from order by date, start_time, id
  loop
    perform mirror_dayuse_slot(v_id);
  end loop;

  for v_id in
    select id from tournaments where date >= v_from order by date, id
  loop
    perform mirror_tournament(v_id);
  end loop;
end $$;
