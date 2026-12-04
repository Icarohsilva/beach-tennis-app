-- supabase/migrations/20261202120000_class_teacher_payout.sql
-- Repasse de professor por turma: valor fixo por aula dada, independente de
-- como os alunos pagaram (assinatura, crédito, avulsa — misturar isso por
-- sessão seria complexo e cheio de caso de borda). Todas as colunas são
-- opcionais: turma sem professor atribuído simplesmente não entra em nenhum
-- cálculo de repasse.
alter table public.classes
  add column if not exists teacher_id uuid references public.profiles(id) on delete set null,
  add column if not exists teacher_class_value_cents integer,
  add column if not exists teacher_split_percent numeric(5,2);

alter table public.classes
  add constraint classes_teacher_split_percent_check
  check (teacher_split_percent is null or (teacher_split_percent >= 0 and teacher_split_percent <= 100));

alter table public.classes
  add constraint classes_teacher_class_value_cents_check
  check (teacher_class_value_cents is null or teacher_class_value_cents >= 0);

comment on column public.classes.teacher_id is
  'Professor responsavel pela turma, para repasse. profiles.id de um staff (memberships.role = admin, nao-owner) da mesma organizacao.';
comment on column public.classes.teacher_class_value_cents is
  'Valor fixo da aula para calculo de repasse, independente de como os alunos pagaram. Null = repasse nao configurado.';
comment on column public.classes.teacher_split_percent is
  'Percentual (0-100) que fica com o professor. Null = repasse nao configurado para esta turma.';
