-- supabase/migrations/20261215120350_duelos_seat_indexes.sql
-- Duelos: índices das leituras que crescem com o uso (Task 9 e o cron de manutenção).
-- Idempotente (`if not exists`): rodar de novo não muda nada.
--
-- - `duel_seats (invited_by, invited_at)`: o limite de 20 convites por dia conta as vagas que a
--   pessoa convidou desde a meia-noite de hoje em BRT (`features/duelos/duelActions.ts`). Parcial:
--   a vaga do criador e a vaga ainda não convidada têm `invited_by` nulo e nunca entram na conta.
-- - `duel_seats (expires_at)` só das vagas que vencem (`open`/`invited`): o cron marca as vencidas
--   e avisa 24h antes, e as aceitas/recusadas/expiradas (a maior parte da tabela) ficam de fora.
-- - `duel_results (status, confirm_by)`: o cron expira o placar pendente que passou do prazo.
-- - `duels (created_by, status)`: o limite de 5 duelos pendentes por criador.

create index if not exists duel_seats_invited_by_at_idx
  on duel_seats (invited_by, invited_at) where invited_by is not null;

create index if not exists duel_seats_expiring_idx
  on duel_seats (expires_at) where status in ('open', 'invited');

create index if not exists duel_results_status_confirm_by_idx
  on duel_results (status, confirm_by);

create index if not exists duels_created_by_status_idx
  on duels (created_by, status);
