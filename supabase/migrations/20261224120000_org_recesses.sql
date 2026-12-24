-- Recesso da arena: um período em que a academia fecha (férias coletivas).
--
-- O recesso é um REGISTRO (esta tabela: nome e período, para listar, editar e
-- desfazer) que se desdobra em UM FERIADO POR DIA em org_holidays, com recess_id
-- apontando para ele. É de propósito: tudo que já respeita feriado passa a respeitar o
-- recesso sem ninguém precisar saber que ele existe — a geração da grade não cria nem
-- reabre aula no período, a agenda do aluno marca os dias, o calendário do painel os
-- tira da conta de "a gerar" e a disponibilidade de quadra para aluguel não reserva
-- horário de turma que não vai acontecer.
--
-- As aulas JÁ geradas dentro do período são canceladas pela action (devolvem crédito,
-- isentam a cota e avisam o aluno uma vez só). Desfazer o recesso apaga os dias dele e
-- NÃO regenera aula: o admin decide o que gerar de volta.
create table if not exists public.org_recesses (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  start_date date not null,
  end_date date not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint org_recesses_range check (end_date >= start_date),
  -- Teto de 120 dias: um recesso é um desdobramento em linhas de feriado, e um erro
  -- de digitação (ano 2062) não pode gerar milhares delas nem cancelar anos de aula.
  constraint org_recesses_max_days check (end_date - start_date <= 119)
);

create index if not exists org_recesses_org_range_idx
  on public.org_recesses (organization_id, start_date, end_date);

alter table public.org_recesses enable row level security;

-- Escrita e leitura pelo app passam pela service role. A policy cobre o admin lendo
-- pelo cliente dele, no padrão InitPlan (ver 20260809000000).
drop policy if exists "org_recesses_admin" on public.org_recesses;
create policy "org_recesses_admin" on public.org_recesses
  for all
  using (organization_id in (select auth_admin_org_ids()))
  with check (organization_id in (select auth_admin_org_ids()));

-- Os dias do recesso. `on delete cascade`: apagar o recesso leva os dias dele e só eles,
-- então um feriado que a academia já tinha marcado dentro do período (sem recess_id)
-- continua de pé.
alter table public.org_holidays
  add column if not exists recess_id uuid references public.org_recesses(id) on delete cascade;

create index if not exists org_holidays_recess_idx
  on public.org_holidays (recess_id) where recess_id is not null;

comment on table public.org_recesses is
  'Recesso/férias coletivas da arena. Cada dia vira uma linha de org_holidays com recess_id.';
