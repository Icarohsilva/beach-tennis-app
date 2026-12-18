-- Fase D do pacote Letz (spec 2026-12-18-nivelamento): avaliação técnica do aluno e trava de
-- categoria opcional por torneio.
--
-- Aditiva e idempotente: nada que já existe muda de comportamento. `level_lock` nasce 'none'
-- em toda linha, então nenhum torneio passa a barrar inscrição sem o admin ligar.

-- 1. Trava de categoria ---------------------------------------------------------------------
-- 'none' | 'exact' | 'at_or_below' | 'at_or_above' (lib/niveis/levelLock.ts). Texto com CHECK, e não
-- enum: valor novo vira uma linha de CHECK, e não um ALTER TYPE que não roda em transação.
alter table tournaments
  add column if not exists level_lock text not null default 'none';

alter table tournaments drop constraint if exists tournaments_level_lock_check;
alter table tournaments
  add constraint tournaments_level_lock_check
  check (level_lock in ('none', 'exact', 'at_or_below', 'at_or_above'));

-- 2. Avaliação técnica ----------------------------------------------------------------------
-- Uma linha por avaliação, nunca sobrescrita: o histórico é o que mostra evolução.
create table if not exists student_assessments (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  student_id      uuid not null references profiles(id) on delete cascade,
  -- Sair da academia (ou apagar a conta do professor) não apaga a avaliação do aluno.
  evaluator_id    uuid references profiles(id) on delete set null,
  sport           text not null,
  assessed_on     date not null default current_date,
  -- { "saque": 4, "forehand": 3 }: nota inteira de 1 a 5 por habilidade (lib/niveis/skills.ts).
  scores          jsonb not null default '{}'::jsonb,
  notes           text,
  -- Nível definido NESTA avaliação (nulo = só nota, o nível da membership não mudou).
  level_set       student_level,
  created_at      timestamptz not null default now(),
  constraint student_assessments_scores_object check (jsonb_typeof(scores) = 'object'),
  constraint student_assessments_notes_len check (notes is null or char_length(notes) <= 500)
);

-- "última avaliação do aluno naquela modalidade" é a leitura da tela do aluno.
create index if not exists student_assessments_student_idx
  on student_assessments (organization_id, student_id, sport, assessed_on desc, created_at desc);

-- RLS: leitura do próprio aluno e dos admins da academia. NENHUMA policy de escrita: o app grava
-- só por server action com service role (que checa o admin). Uma policy de escrita deixaria o
-- aluno, ou um professor, mexer na avaliação direto pelo PostgREST. As policies usam o InitPlan
-- `(select ...)`, não a forma por linha (ver 20260809000000_escala_rls_e_indices.sql).
alter table student_assessments enable row level security;

drop policy if exists "student_assessments_select_own" on student_assessments;
create policy "student_assessments_select_own" on student_assessments for select
  using (student_id = (select auth.uid()));

drop policy if exists "student_assessments_select_admin" on student_assessments;
create policy "student_assessments_select_admin" on student_assessments for select
  using (organization_id in (select auth_admin_org_ids()));
