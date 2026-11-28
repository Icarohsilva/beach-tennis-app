-- Feriados da academia.
--
-- Os feriados NACIONAIS não moram aqui: são calculados no código
-- (lib/aulas/holidays.ts), que já sabe a Sexta-feira Santa de qualquer ano. Esta
-- tabela é o que a academia marca por conta própria: o feriado da cidade, o
-- Carnaval e o Corpus Christi (que são ponto facultativo), o recesso de fim de ano.
--
-- Nos dois casos a geração da grade pula o dia, e a agenda mostra o feriado. O
-- admin ainda pode gerar aula naquele dia à mão, ou criar day use e torneio.
create table if not exists public.org_holidays (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  date date not null,
  name text not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (organization_id, date)
);

alter table public.org_holidays enable row level security;

-- Leitura e escrita pelo app passam pela service role. A policy cobre o admin
-- lendo pelo cliente dele, no padrão InitPlan (ver 20260809000000).
drop policy if exists "org_holidays_admin" on public.org_holidays;
create policy "org_holidays_admin" on public.org_holidays
  for all
  using (organization_id in (select auth_admin_org_ids()))
  with check (organization_id in (select auth_admin_org_ids()));

comment on table public.org_holidays is
  'Feriados marcados pela academia. Os nacionais são calculados em lib/aulas/holidays.ts.';
