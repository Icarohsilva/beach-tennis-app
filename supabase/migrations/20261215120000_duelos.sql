-- supabase/migrations/20261215120000_duelos.sql
-- Duelos: desafio entre jogadores (simples, dupla, mista), placar confirmado pelo adversário e
-- ranking por pontos com temporada trimestral. Spec: docs/superpowers/specs/2026-12-15-duelos-design.md.
--
-- GLOBAL, SEM `organization_id`. Quem não tem arena também joga, e o ranking atravessa arenas.
-- A única chave externa é `profiles(id)` (as RPCs das próximas migrações trazem o resto).
--
-- RLS LIGADA E NENHUMA POLICY, em todas as tabelas. A leitura de outras pessoas (busca,
-- ranking, convite) é por service role no servidor, e a escrita de `duel_points`/`duel_standings`
-- é só pelas RPCs `security definer` (próximas migrações). Policy aqui seria uma segunda porta
-- para dado que a busca nunca pode expor (telefone, e-mail, `birth_date`). Não há `revoke` das
-- tabelas: como no resto do app, quem barra é a RLS sem policy (o teste prova que nada passa).
--
-- EXTRATO -> CACHE, como a Liga: `duel_points` é a verdade (único por `(duel_id, profile_id)`,
-- o que torna a concessão idempotente) e `duel_standings` é o cache de posição. Por isso o duelo
-- com ponto lançado NÃO se apaga (`duel_points.duel_id` sem cascade): apagá-lo levaria o extrato
-- e deixaria o cache dizendo o que o extrato não diz. A linha `capped` (teto por par) existe e
-- vale 0 ponto; o `check` impede capped com ponto.
--
-- APAGAR UMA CONTA leva só o que é dela: perfil de duelo, extrato, cache, bloqueios e denúncias
-- (cascade). O duelo e o que o adversário ganhou ficam: `created_by`, `invited_by`,
-- `submitted_by` e `confirmed_by` viram nulos, e a vaga mantém `status = 'accepted'` com
-- `profile_id` nulo, que a tela mostra como "Jogador removido". Cascade em `duels.created_by`
-- apagaria o duelo e, junto, o resultado e as vagas dos outros.
--
-- STATUS E ENUMERAÇÕES FECHADAS têm `check` (estados do duelo, da vaga, do resultado, da
-- temporada e da denúncia; lado, vaga, papel, motivo do ponto, formato e modo de contagem).
-- O ESPORTE não: a lista (`lib/arenas/sports.ts`, `DUEL_SPORTS`) cresce por decisão de produto e
-- é validada no app e nas RPCs; um `check` aqui obrigaria migração a cada esporte novo.
--
-- Horário de referência: America/Sao_Paulo (a temporada é a do dia da CONFIRMAÇÃO em BRT, por
-- isso `duels` não tem `season_id`).

-- Temporada global: trimestre civil, criada sob demanda e fechada por cron. O `unique` em
-- `starts_on` é o que segura a corrida de duas confirmações abrindo a mesma temporada.
create table if not exists duel_seasons (
  id uuid primary key default gen_random_uuid(),
  starts_on date not null unique,
  ends_on date not null,
  status text not null default 'active' check (status in ('active', 'closed')),
  check (ends_on > starts_on)
);

-- Quem entrou nos Duelos. Só linha com `left_at is null` é achável. `birth_date` é obrigatória
-- no aceite e NUNCA sai da busca nem do ranking.
create table if not exists duel_profiles (
  profile_id uuid primary key references profiles(id) on delete cascade,
  sports text[] not null default '{}',
  birth_date date not null,
  consented_at timestamptz not null default now(),
  terms_version text not null,
  left_at timestamptz
);

create table if not exists duels (
  id uuid primary key default gen_random_uuid(),
  sport text not null,
  format text not null check (format in ('singles', 'doubles', 'mixed')),
  ranked boolean not null default true,
  -- mesmos modos de `tournaments.scoring_mode`; o alvo é games por set, total de games ou
  -- pontos do super tie-break, conforme o modo
  scoring_mode text not null default 'set' check (scoring_mode in ('set', 'fixed_games', 'tiebreak')),
  scoring_target int not null default 6 check (scoring_target > 0),
  when_where text,
  created_by uuid references profiles(id) on delete set null,
  status text not null default 'pending_seats'
    check (status in ('pending_seats', 'scheduled', 'awaiting_confirmation', 'finished',
                      'contested', 'expired', 'cancelled')),
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

-- As vagas: simples tem 2 (A1 e B1), dupla e mista têm 4. A vaga do criador nasce aceita e sem
-- token; as outras nascem abertas com `invite_token` (32 bytes em hex, gerado no servidor).
create table if not exists duel_seats (
  id uuid primary key default gen_random_uuid(),
  duel_id uuid not null references duels(id) on delete cascade,
  side text not null check (side in ('A', 'B')),
  seat int not null check (seat in (1, 2)),
  role text not null check (role in ('captain', 'partner')),
  profile_id uuid references profiles(id) on delete set null,
  invite_token text unique,
  status text not null default 'open'
    check (status in ('open', 'invited', 'accepted', 'declined', 'expired')),
  invited_by uuid references profiles(id) on delete set null,
  invited_at timestamptz,
  expires_at timestamptz,
  unique (duel_id, side, seat)
);

-- Ninguém ocupa duas vagas do mesmo duelo. Parcial porque vaga aberta tem `profile_id` nulo e
-- várias convivem no mesmo duelo.
create unique index if not exists duel_seats_duel_profile_uniq
  on duel_seats (duel_id, profile_id) where profile_id is not null;
-- "Meus duelos" e "precisa de você" partem da pessoa, não do duelo.
create index if not exists duel_seats_profile_idx
  on duel_seats (profile_id) where profile_id is not null;

-- Um placar por duelo. Placar empatado não existe (a RPC recusa e o `check` garante).
create table if not exists duel_results (
  id uuid primary key default gen_random_uuid(),
  duel_id uuid not null unique references duels(id) on delete cascade,
  submitted_by uuid references profiles(id) on delete set null,
  score_a int not null,
  score_b int not null,
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'contested', 'expired')),
  confirm_by timestamptz not null,
  confirmed_by uuid references profiles(id) on delete set null,
  resolved_at timestamptz,
  check (score_a >= 0 and score_b >= 0 and score_a <> score_b)
);

-- O extrato (a verdade). Sem cascade em `duel_id`: ver o cabeçalho.
create table if not exists duel_points (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references duel_seasons(id),
  profile_id uuid not null references profiles(id) on delete cascade,
  sport text not null,
  format text not null,
  duel_id uuid not null references duels(id),
  points int not null check (points >= 0),
  reason text not null check (reason in ('win', 'loss')),
  capped boolean not null default false,
  created_at timestamptz not null default now(),
  unique (duel_id, profile_id),
  check (not capped or points = 0)
);

-- O cache de posição. O fechamento da temporada não apaga linha: o histórico é lido daqui.
create table if not exists duel_standings (
  season_id uuid not null references duel_seasons(id),
  profile_id uuid not null references profiles(id) on delete cascade,
  sport text not null,
  format text not null,
  points int not null default 0,
  wins int not null default 0,
  losses int not null default 0,
  primary key (season_id, profile_id, sport, format)
);

create index if not exists duel_standings_ranking_idx
  on duel_standings (season_id, sport, format, points desc);

create table if not exists duel_blocks (
  blocker_id uuid not null references profiles(id) on delete cascade,
  blocked_id uuid not null references profiles(id) on delete cascade,
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

-- A busca exclui bloqueados nos DOIS sentidos; a chave cobre "quem eu bloqueei" e este índice
-- cobre "quem me bloqueou".
create index if not exists duel_blocks_blocked_idx on duel_blocks (blocked_id);

-- Denúncia: fila própria (`feedback` só aceita bug|elogio|ideia e a pessoa sem arena não tem
-- academia ativa). `duel_id` é opcional: dá para denunciar só a pessoa.
create table if not exists duel_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references profiles(id) on delete cascade,
  reported_id uuid not null references profiles(id) on delete cascade,
  duel_id uuid references duels(id) on delete set null,
  reason text not null check (char_length(reason) between 1 and 500),
  status text not null default 'novo' check (status in ('novo', 'lido', 'resolvido')),
  created_at timestamptz not null default now()
);

alter table duel_seasons enable row level security;
alter table duel_profiles enable row level security;
alter table duels enable row level security;
alter table duel_seats enable row level security;
alter table duel_results enable row level security;
alter table duel_points enable row level security;
alter table duel_standings enable row level security;
alter table duel_blocks enable row level security;
alter table duel_reports enable row level security;
