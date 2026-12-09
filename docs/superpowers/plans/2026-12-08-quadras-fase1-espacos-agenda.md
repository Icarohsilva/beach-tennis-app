# Quadras — Fase 1: Espaços e Agenda Única — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transformar "quadra" de número solto em cadastro de espaço e criar uma agenda única por espaço, com trava de sobreposição no banco, para aulas, day use e torneios.

**Architecture:** Duas tabelas novas: `spaces` e `space_occupancies`. A segunda é alimentada por triggers a partir de `class_sessions`/`classes`, `dayuse_slots` e `tournaments`, e tem uma *exclusion constraint* (`btree_gist`) que recusa sobreposição. Os módulos antigos continuam guardando o **número** da quadra (`court int`), e o número passa a ser a chave estável de `spaces` (`unique (organization_id, number)`). Assim, nenhuma das dezenas de leituras de `court` precisa mudar. Escrita legada que colidiria nunca falha: o trigger grava a ocupação como `forced` com motivo `conflict`, e ela aparece para a dona resolver. Quem fica de fato barrado pela constraint é a escrita nova não forçada (o aluguel da fase 2).

**Tech Stack:** Next.js 14 App Router · TypeScript · Supabase/Postgres 16 (`btree_gist`, `tstzrange`) · Tailwind · Vitest · harness SQL local com o Postgres 16 do container

**Spec:** `docs/superpowers/specs/2026-12-08-quadras-aluguel-design.md` (seção 6, Fase 1)

**Decisões deste plano em relação ao rascunho do spec** (o spec deixa nomes e modelo final ao builder, §8 e §9):
- O spec rascunhava `space_id` nas tabelas antigas. Este plano usa `spaces.number` como chave e não adiciona coluna nas tabelas antigas: zero leitura legada muda e a migração não reescreve dados.
- O **editor do mapa** (posição/rotação) e a **maquete 3D** ficam na fase 2, junto da vitrine que os usa. A planta de cima da fase 1 é a de cartões aprovada no protótipo (opção B), ordenada por `sort_order`.
- Mover **day use** na agenda continua proibido (`updateDayUseSlot` recusa de propósito: "cancele e crie"). Na agenda, só a **aula** é arrastável; day use e torneio abrem a própria tela ao toque.

## Global Constraints

- Horário de referência: `America/Sao_Paulo`. Data + hora local viram `tstzrange` com `at time zone 'America/Sao_Paulo'`, `'[)'`.
- RLS só com `(select auth.uid())` e `organization_id in (select auth_admin_org_ids())` / `auth_org_ids()`; nunca `auth.uid()` cru.
- Identidade pelos helpers memoizados (`getStaffContext`, `getActiveOrgId`, `requireOwner`); nunca `supabase.auth.getUser()` em página.
- Lista que cresce com a academia passa por `fetchAllPages`; `.in()` com muitos ids usa `chunk(ids, IN_CHUNK_SIZE)`.
- Toda pasta nova com `page.tsx` nasce com `loading.tsx` (`PageLoading variant="panel"`).
- Piso 320px; grids responsivos declaram `grid-cols-1`; `min-w-0` em item flex com `truncate`.
- Confirmação por `useConfirm`, nunca `window.confirm`; botões sempre `<Button>`.
- Rótulo padrão de espaço criado automaticamente: `Espaço N` (o mesmo texto que as telas mostram hoje).
- Nada é cancelado sozinho: sobreposição pré-existente ou criada por escrita legada vira `forced` + `forced_reason = 'conflict'`, nunca erro e nunca cancelamento.
- Só dono/co-dono (`isOwner`) cadastra espaço, arrasta na agenda e confirma encaixe com conflito; professor vê a agenda.
- Cada migração é idempotente (`if not exists`, `drop ... if exists`), como as demais do repo.

## Review Focus

1. **Lote da geração da grade batendo em conflito**: o upsert de `class_sessions` com várias linhas, uma delas sobreposta a outra ocupação, tem de gravar todas, e a sobreposta como `forced/conflict` (teste SQL na Task 2).
2. **Banco em UTC**: 20:00 de uma data em BRT vira `23:00Z` qualquer que seja o `timezone` da sessão do Postgres (teste SQL na Task 1).
3. **Sessão remarcada para um número de quadra sem espaço**: a quadra 3 é criada como "Espaço 3" na hora, sem erro (teste SQL na Task 2).
4. **Horário inválido ou virando a meia-noite** (`end_time <= start_time`): nenhuma ocupação é gravada e a escrita de origem não falha (teste SQL na Task 1, `occupancy_period` nulo, e na Task 2).
5. **Inativar espaço com uso futuro**: é recusado, com a contagem (teste puro na Task 3, `canDeactivateSpace`).

---

## File Structure

| Arquivo | Responsabilidade |
|---|---|
| `supabase/migrations/20261208120000_spaces.sql` | `btree_gist`, `spaces`, `space_occupancies` + constraint, funções base, backfill de espaços, bucket `space-images` |
| `supabase/migrations/20261208120100_space_occupancy_mirror.sql` | colunas de quadra/horário em `tournaments`, funções `mirror_*`, triggers, backfill de ocupações |
| `tests/sql/run.sh`, `tests/sql/stub_schema.sql`, `tests/sql/*.test.sql` | harness: cluster Postgres temporário, schema mínimo, asserções |
| `types/index.ts` | `Space`, `SpaceKind`, `OpeningHours`, `SpaceOccupancy`, campos novos de `Tournament` |
| `lib/espacos/openingHours.ts` (+test) | validar/normalizar horário de funcionamento, faixa do dia |
| `lib/espacos/intervals.ts` (+test) | sobreposição, projeção de moldes semanais, `canDeactivateSpace` |
| `lib/espacos/spaceLabel.ts` (+test) | nome do espaço pelo número, com fallback |
| `lib/espacos/agendaLayout.ts` (+test) | faixas lado a lado na sobreposição, status num horário, faixa de horas da grade |
| `features/espacos/queries.ts` | `listSpaces`, `getSpaceNames` |
| `features/espacos/actions.ts` | `createSpace`, `updateSpace`, `setSpaceActive`, `reorderSpaces` |
| `features/espacos/conflictQueries.ts` | `findTemplateConflicts`, `findDateConflicts` |
| `features/espacos/agendaQuery.ts` | `getAgendaDay` |
| `features/espacos/agendaActions.ts` | `moveSessionOnAgenda` |
| `features/espacos/SpaceForm.tsx`, `SpaceSelect.tsx`, `AgendaGrid.tsx`, `LivePlan.tsx`, `ConflictList.tsx` | UI |
| `app/(admin)/admin/agenda/{page,loading}.tsx`, `app/(admin)/admin/agenda/espacos/{page,loading}.tsx` | rotas |
| formulários e telas existentes listados na Task 5 | trocar "Espaço 1/2" fixo e rótulos |

---

### Task 1: Harness SQL + tabelas `spaces` e `space_occupancies`

**Files:**
- Create: `tests/sql/run.sh`, `tests/sql/stub_schema.sql`, `tests/sql/spaces.test.sql`
- Create: `supabase/migrations/20261208120000_spaces.sql`
- Modify: `package.json` (script `"test:sql": "bash tests/sql/run.sh"`)

**Interfaces:**
- Produces (SQL):
  - `spaces(id uuid pk, organization_id uuid not null → organizations on delete cascade, number int not null check (number > 0), kind text not null default 'court' check (kind in ('court','other')), name text not null, sports text[] not null default '{}', covered boolean not null default false, lighting boolean not null default false, capacity_people int check (capacity_people is null or capacity_people > 0), opening_hours jsonb not null default '{}', photo_url text, photo_360_url text, sort_order int not null default 0, is_active boolean not null default true, created_at timestamptz not null default now(), unique (organization_id, number))`
  - `space_occupancies(id uuid pk, organization_id uuid not null, space_id uuid not null → spaces on delete cascade, period tstzrange not null, source_type text not null check (source_type in ('class_session','dayuse_slot','tournament','rental','event','block')), source_id uuid not null, forced boolean not null default false, forced_reason text check (forced_reason in ('admin','conflict')), created_at timestamptz default now(), unique (source_type, source_id, space_id))`
  - constraint `space_occupancies_no_overlap EXCLUDE USING gist (space_id WITH =, period WITH &&) WHERE (NOT forced)`
  - `occupancy_period(p_date date, p_start time, p_end time) returns tstzrange` (immutable; `null` quando algum é nulo ou `p_end <= p_start`)
  - `space_id_for_court(p_org uuid, p_court int) returns uuid` (security definer; cria `'Espaço ' || p_court` se não existir; `on conflict do nothing` + reselect para corrida)
  - `put_occupancy(p_org uuid, p_space uuid, p_period tstzrange, p_type text, p_source uuid, p_forced boolean default false) returns void` (security definer; `p_period` nulo → não faz nada; `p_forced` → grava `forced=true, forced_reason='admin'`; senão tenta não forçado e, em `exclusion_violation`, grava `forced=true, forced_reason='conflict'`; `on conflict (source_type, source_id, space_id) do update` do período)
  - índices: `space_occupancies (organization_id, lower(period))`, `spaces (organization_id, sort_order)`
  - RLS: `spaces` select para `organization_id in (select auth_org_ids())`, all para admin; `space_occupancies` select para admin (escrita só pelas funções security definer)
  - backfill: um espaço `court` por número distinto em uso em `classes.court`, `class_sessions.court`, `dayuse_slots.court`, `dayuse_recurrences.court` por academia, `sort_order = number`
  - bucket `space-images` público, 8 MB, jpeg/png/webp, upload só para admin (cópia da policy de `dayuse-images`, ver `20260910170000_dayuse_cover_image.sql`)

- [ ] **Step 1: Escrever o harness**

`tests/sql/run.sh`: cria um diretório temporário, `initdb` (com `runuser -u postgres --` quando rodando como root; `PG_BIN` padrão `/usr/lib/postgresql/16/bin`), sobe em porta 54329 com socket no diretório temporário, roda com `psql -v ON_ERROR_STOP=1`: `stub_schema.sql` → todas as migrações `supabase/migrations/202612081*.sql` em ordem → cada `tests/sql/*.test.sql` numa base recriada. Para e apaga o cluster no `trap EXIT`. Sai com código ≠ 0 se algum arquivo falhar e imprime o nome do arquivo.

`stub_schema.sql`: schemas `auth` e `storage` com `auth.uid()` (retorna `current_setting('test.uid', true)::uuid`), `storage.buckets(id,name,public,file_size_limit,allowed_mime_types)`, `storage.objects(bucket_id text)` com RLS habilitado, role `authenticated`; tabelas mínimas com as colunas que as migrações e os testes usam: `organizations(id)`, `profiles(id)`, `memberships(user_id, organization_id, role)`, `classes(id, organization_id, day_of_week, start_time, end_time, court int, is_active)`, `class_sessions(id, organization_id, class_id, session_date, status, start_time, end_time, court)` com `unique(class_id, session_date)`, `dayuse_slots(id, organization_id, court, date, start_time, end_time, is_active)`, `dayuse_recurrences(id, organization_id, court)`, `tournaments(id, organization_id, date)`; funções `auth_admin_org_ids()` e `auth_org_ids()` retornando `setof uuid` a partir de `memberships`.

- [ ] **Step 2: Escrever o teste que falha** — `tests/sql/spaces.test.sql`, em blocos `do $$ ... assert ...; end $$;`:

```sql
set timezone = 'UTC';
-- período: 20:00 BRT de 2026-12-10 = 23:00Z, intervalo meio-aberto
assert occupancy_period('2026-12-10','20:00','21:00') = tstzrange('2026-12-10 23:00+00','2026-12-11 00:00+00','[)');
assert occupancy_period('2026-12-10','21:00','21:00') is null;
assert occupancy_period('2026-12-10','23:00','01:00') is null;
assert occupancy_period('2026-12-10', null, '21:00') is null;
-- space_id_for_court cria "Espaço 3" uma vez só
v1 := space_id_for_court(org, 3); v2 := space_id_for_court(org, 3);
assert v1 = v2;
assert (select name from spaces where id = v1) = 'Espaço 3';
-- encostar não é sobrepor ('[)')
perform put_occupancy(org, v1, occupancy_period('2026-12-10','18:00','19:00'), 'block', gen_random_uuid());
perform put_occupancy(org, v1, occupancy_period('2026-12-10','19:00','20:00'), 'block', gen_random_uuid());
assert (select count(*) from space_occupancies where forced) = 0;
-- sobrepor vira forced/conflict, sem erro
perform put_occupancy(org, v1, occupancy_period('2026-12-10','18:30','19:30'), 'block', b3);
assert (select forced_reason from space_occupancies where source_id = b3) = 'conflict';
-- forçado pela dona
perform put_occupancy(org, v1, occupancy_period('2026-12-10','18:30','19:30'), 'block', b4, true);
assert (select forced_reason from space_occupancies where source_id = b4) = 'admin';
-- inserção direta não forçada e sobreposta é recusada pela constraint (o que a fase 2 usa)
begin insert into space_occupancies(organization_id, space_id, period, source_type, source_id)
  values (org, v1, occupancy_period('2026-12-10','18:15','18:45'), 'rental', gen_random_uuid());
  assert false, 'deveria violar';
exception when exclusion_violation then null; end;
-- backfill: org com classes.court 1 e dayuse_slots.court 2 ganha "Espaço 1" e "Espaço 2"
```

(o teste insere os dados de backfill **antes** de aplicar a migração; o `run.sh` aceita um `tests/sql/<nome>.seed.sql` opcional rodado entre o stub e as migrações).

- [ ] **Step 3: Rodar e ver falhar**

Run: `npm run test:sql`
Expected: FAIL em `spaces.test.sql` com `function occupancy_period(...) does not exist`

- [ ] **Step 4: Escrever `20261208120000_spaces.sql`** com o que está em Interfaces, com cabeçalho explicando o porquê (número como chave, `forced` fora da trava, escrita legada nunca falha). `occupancy_period` monta `tstzrange((p_date + p_start) at time zone 'America/Sao_Paulo', (p_date + p_end) at time zone 'America/Sao_Paulo', '[)')`.

- [ ] **Step 5: Rodar e ver passar**

Run: `npm run test:sql`
Expected: `spaces.test.sql ... ok`, exit 0

- [ ] **Step 6: Commit**

```bash
git add tests/sql supabase/migrations/20261208120000_spaces.sql package.json
git commit -m "feat(espacos): tabelas de espaço e ocupação com trava de sobreposição"
```

---

### Task 2: Espelhamento de aulas, day use e torneios

**Files:**
- Create: `supabase/migrations/20261208120100_space_occupancy_mirror.sql`
- Create: `tests/sql/mirror.test.sql`
- Modify: `tests/sql/stub_schema.sql` (só se faltar coluna usada pelos triggers)

**Interfaces:**
- Consumes: `occupancy_period`, `space_id_for_court`, `put_occupancy` (Task 1)
- Produces (SQL):
  - `tournaments.court_numbers int[] not null default '{}'`, `tournaments.start_time time`, `tournaments.end_time time`, check `start_time is null or end_time is null or start_time < end_time`
  - `mirror_class_session(p_id uuid)`, `mirror_dayuse_slot(p_id uuid)`, `mirror_tournament(p_id uuid)`: cada uma apaga as ocupações da origem e regrava pelas regras abaixo (security definer)
  - triggers: `class_sessions_occupancy` (after insert/update/delete, for each row), `classes_occupancy` (after update of court, start_time, end_time, is_active: espelha de novo as sessões da turma com `session_date >= current_date`), `dayuse_slots_occupancy`, `tournaments_occupancy`
  - backfill das três origens a partir de `current_date - 30`

Regras do espelhamento:
- **Aula:** quadra = `coalesce(session.court, class.court)`; horário = `coalesce(session.start_time, class.start_time)` / idem fim; ocupa só se `session.status <> 'cancelled'` e `class.is_active`. Na exclusão, apaga.
- **Day use:** ocupa se `is_active`.
- **Torneio:** uma ocupação por número em `court_numbers`, no `date` entre `start_time` e `end_time`; sem quadras ou sem horário, não ocupa (torneio antigo continua sem bloquear nada até o admin declarar).
- O `forced_reason = 'admin'` de uma ocupação já existente é **preservado** ao regravar (a remarcação não "desforça" o que a dona confirmou). Ao espelhar de novo, cada linha fica com o `forced` que tinha antes, quando havia; senão passa por `put_occupancy` normal.

- [ ] **Step 1: Escrever o teste que falha** — `tests/sql/mirror.test.sql`:

```sql
-- aula herda a turma: classes(court 1, 18:00-19:00), sessão em 2026-12-10
assert (select count(*) from space_occupancies where source_id = s1) = 1;
assert (select period from space_occupancies where source_id = s1) = occupancy_period('2026-12-10','18:00','19:00');
-- override de quadra para um número sem espaço cria "Espaço 3" e move a ocupação
update class_sessions set court = 3 where id = s1;
assert (select s.number from space_occupancies o join spaces s on s.id = o.space_id where o.source_id = s1) = 3;
-- cancelar libera; reabrir ocupa de novo
update class_sessions set status = 'cancelled' where id = s1;
assert not exists (select 1 from space_occupancies where source_id = s1);
update class_sessions set status = 'scheduled' where id = s1;
assert exists (select 1 from space_occupancies where source_id = s1);
-- mudar horário da TURMA espelha de novo a sessão futura que herda
update classes set start_time = '19:00', end_time = '20:00' where id = c1;
assert (select period from space_occupancies where source_id = s1) = occupancy_period('2026-12-10','19:00','20:00');
-- lote com conflito: day use na quadra 1 das 19:30-20:30, depois upsert de 2 sessões, uma sobreposta
insert into class_sessions (...) values (s2 sem conflito), (s3 sobreposta) on conflict (class_id, session_date) do nothing;
assert (select count(*) from class_sessions where id in (s2, s3)) = 2;
assert (select forced_reason from space_occupancies where source_id = s3) = 'conflict';
-- 'admin' sobrevive à remarcação
update space_occupancies set forced = true, forced_reason = 'admin' where source_id = s2;
update class_sessions set start_time = '07:00', end_time = '08:00' where id = s2;
assert (select forced_reason from space_occupancies where source_id = s2) = 'admin';
-- horário inválido não ocupa e não falha
insert into dayuse_slots (..., start_time '23:00', end_time '01:00' ...) ;  -- stub sem a CHECK
assert not exists (select 1 from space_occupancies where source_id = d_bad);
-- torneio: quadras {1,2} 08:00-18:00 ocupa 2; esvaziar quadras libera
update tournaments set court_numbers = '{1,2}', start_time = '08:00', end_time = '18:00' where id = t1;
assert (select count(*) from space_occupancies where source_id = t1) = 2;
update tournaments set court_numbers = '{}' where id = t1;
assert not exists (select 1 from space_occupancies where source_id = t1);
-- excluir a origem apaga
delete from dayuse_slots where id = d1;
assert not exists (select 1 from space_occupancies where source_id = d1);
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm run test:sql`
Expected: FAIL em `mirror.test.sql` (nenhuma ocupação para `s1`)

- [ ] **Step 3: Escrever `20261208120100_space_occupancy_mirror.sql`** pelas regras acima. Cabeçalho: por que a escrita legada nunca falha, por que o torneio só ocupa quando declarado e por que `classes` espelha só o futuro.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm run test:sql`
Expected: os dois arquivos `ok`, exit 0

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261208120100_space_occupancy_mirror.sql tests/sql
git commit -m "feat(espacos): ocupação espelhada de aulas, day use e torneios"
```

---

### Task 3: Tipos e regras puras

**Files:**
- Modify: `types/index.ts`
- Create: `lib/espacos/openingHours.ts`, `lib/espacos/openingHours.test.ts`
- Create: `lib/espacos/intervals.ts`, `lib/espacos/intervals.test.ts`
- Create: `lib/espacos/spaceLabel.ts`, `lib/espacos/spaceLabel.test.ts`

**Interfaces:**
- Produces (TS):
  - `type SpaceKind = 'court' | 'other'`
  - `type OpeningHours = Partial<Record<'0'|'1'|'2'|'3'|'4'|'5'|'6', [string, string] | null>>` (chave = `day_of_week` 0=domingo; ausente ou `null` = fechado)
  - `interface Space { id; organization_id; number: number; kind: SpaceKind; name: string; sports: string[]; covered: boolean; lighting: boolean; capacity_people: number | null; opening_hours: OpeningHours; photo_url: string | null; photo_360_url: string | null; sort_order: number; is_active: boolean; created_at: string }`
  - `type OccupancySource = 'class_session' | 'dayuse_slot' | 'tournament' | 'rental' | 'event' | 'block'`
  - `Tournament` ganha `court_numbers: number[]; start_time: string | null; end_time: string | null`
  - `normalizeOpeningHours(input: unknown): { ok: true; value: OpeningHours } | { ok: false; error: string }` — aceita `HH:MM`, exige abertura < fechamento
  - `dayHours(hours: OpeningHours, dayOfWeek: number): [string, string] | null`
  - `gridRange(spaces: Pick<Space,'opening_hours'>[], dayOfWeek: number, fallback?: [string,string]): [string, string]` — menor abertura e maior fechamento do dia; padrão `['06:00','23:00']`
  - `interface WallInterval { spaceNumber: number; date: string; start: string; end: string; source: OccupancySource; sourceId: string; label: string }`
  - `overlaps(a: WallInterval, b: WallInterval): boolean` — mesma quadra, mesma data, `a.start < b.end && b.start < a.end`
  - `interface WeeklyTemplate { spaceNumber: number; dayOfWeek: number; start: string; end: string; source: OccupancySource; sourceId: string; label: string }`
  - `projectTemplates(templates: WeeklyTemplate[], from: string, to: string, holidays: HolidayMap): WallInterval[]` — uma ocorrência por data do intervalo fechado cujo `getDay` bate, pulando feriado
  - `findConflicts(candidate: WallInterval[], existing: WallInterval[], excludeSourceId?: string): Array<{ candidate: WallInterval; existing: WallInterval }>`
  - `canDeactivateSpace(futureOccupancies: number): { ok: true } | { ok: false; error: string }` — texto: `Este espaço tem ${n} uso(s) marcado(s) daqui para frente. Mude-os de espaço antes de desativar.`
  - `spaceLabel(names: Map<number, string>, court: number | null | undefined): string` — nome cadastrado; sem cadastro, `Espaço ${court}`; nulo, `''`

- [ ] **Step 1: Escrever os testes que falham** (os três arquivos). Asserções principais:

```ts
expect(normalizeOpeningHours({ '1': ['06:00', '22:00'], '0': null })).toEqual({ ok: true, value: { '1': ['06:00', '22:00'], '0': null } })
expect(normalizeOpeningHours({ '1': ['22:00', '06:00'] }).ok).toBe(false)
expect(normalizeOpeningHours({ '7': ['06:00', '22:00'] }).ok).toBe(false)
expect(gridRange([{ opening_hours: { '2': ['07:00', '21:00'] } }, { opening_hours: { '2': ['06:30', '23:00'] } }], 2)).toEqual(['06:30', '23:00'])
expect(gridRange([{ opening_hours: {} }], 2)).toEqual(['06:00', '23:00'])
// '[)': encostar não conflita
expect(overlaps(iv('18:00', '19:00'), iv('19:00', '20:00'))).toBe(false)
expect(overlaps(iv('18:00', '19:00'), iv('18:30', '19:30'))).toBe(true)
expect(overlaps(iv('18:00', '19:00', 1), iv('18:00', '19:00', 2))).toBe(false)
// projeção: terças de dez/2026, 25/12 é sexta, então nenhum feriado cai; com feriado da academia em 15/12, pula
const tue = { spaceNumber: 1, dayOfWeek: 2, start: '20:00', end: '21:00', source: 'class_session', sourceId: 'c1', label: 'Turma' }
expect(projectTemplates([tue], '2026-12-01', '2026-12-31', {}).map((i) => i.date)).toEqual(['2026-12-01', '2026-12-08', '2026-12-15', '2026-12-22', '2026-12-29'])
expect(projectTemplates([tue], '2026-12-01', '2026-12-31', holidaysBetween('2026-12-01', '2026-12-31', [{ date: '2026-12-15', name: 'Aniversário da cidade' }])).map((i) => i.date)).not.toContain('2026-12-15')
expect(findConflicts([a], [a])).toHaveLength(1)
expect(findConflicts([a], [a], a.sourceId)).toHaveLength(0)
expect(canDeactivateSpace(0)).toEqual({ ok: true })
expect(canDeactivateSpace(3)).toEqual({ ok: false, error: 'Este espaço tem 3 uso(s) marcado(s) daqui para frente. Mude-os de espaço antes de desativar.' })
expect(spaceLabel(new Map([[1, 'Quadra Central']]), 1)).toBe('Quadra Central')
expect(spaceLabel(new Map(), 2)).toBe('Espaço 2')
expect(spaceLabel(new Map(), null)).toBe('')
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm run test:run -- lib/espacos`
Expected: FAIL, módulos não encontrados

- [ ] **Step 3: Implementar os três módulos e os tipos.** Datas em string `YYYY-MM-DD` e dia da semana calculado em UTC ao meio-dia (`new Date(date + 'T12:00:00Z').getUTCDay()`), para não depender do fuso da máquina.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm run test:run -- lib/espacos`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add types/index.ts lib/espacos
git commit -m "feat(espacos): tipos e regras puras de horário, sobreposição e rótulo"
```

---

### Task 4: Cadastro de espaços (consultas, ações e tela)

**Files:**
- Create: `features/espacos/queries.ts`, `features/espacos/actions.ts`, `features/espacos/SpaceForm.tsx`
- Create: `app/(admin)/admin/agenda/espacos/page.tsx`, `app/(admin)/admin/agenda/espacos/loading.tsx`

**Interfaces:**
- Consumes: `Space`, `normalizeOpeningHours`, `canDeactivateSpace` (Task 3)
- Produces:
  - `listSpaces(client: AdminClient, orgId: string, opts?: { includeInactive?: boolean }): Promise<Space[]>` — ordem `sort_order, number`
  - `getSpaceNames(client: AdminClient, orgId: string): Promise<Map<number, string>>` — inclui os inativos (rótulo de histórico)
  - `interface SpaceInput { kind: SpaceKind; name: string; sports: string[]; covered: boolean; lighting: boolean; capacity_people: number | null; opening_hours: unknown; photo_url: string | null; photo_360_url: string | null }`
  - `createSpace(input: SpaceInput): Promise<{ error?: string; id?: string }>` — `number = max(number) + 1` da academia; `sort_order = number`
  - `updateSpace(id: string, input: SpaceInput): Promise<{ error?: string }>`
  - `setSpaceActive(id: string, active: boolean): Promise<{ error?: string }>` — ao desativar, conta `space_occupancies` do espaço com `upper(period) > now()` (`{ count: 'exact', head: true }`) e passa por `canDeactivateSpace`
  - `reorderSpaces(ids: string[]): Promise<{ error?: string }>`
  - As quatro actions exigem `getStaffContext()` com `isOwner`, senão `{ error: 'Só o dono da arena cadastra espaços.' }`. Validação: nome 1–40 caracteres; `sports` por `normalizeSportsForOrg`; `capacity_people` só para `other`; `sports`/`covered`/`lighting` gravados vazios/false para `other`.

- [ ] **Step 1: Escrever a tela.**
  - `page.tsx`: `requirePlatformAccess()` + `requireOwner()`, `listSpaces(..., { includeInactive: true })`. Um card por espaço (nome, tipo, modalidades, coberta, iluminação, horário resumido, foto) com "Editar", "Desativar/Reativar" (`useConfirm`) e setas de ordem; botão "Novo espaço".
  - `SpaceForm.tsx` (client): tipo (Quadra/Outro espaço) e, conforme o tipo, os campos. Horário de funcionamento em sete linhas Dom..Sáb (aberto? abre, fecha), com "copiar para todos os dias". Foto e foto 360 sobem pelo bucket `space-images` com `compressImage` (no padrão de `DayUsePagesPanel.tsx:253`); a 360 com largura máxima de 4096 px, e um aviso de que precisa ser panorâmica 2:1.
  - `loading.tsx`: `PageLoading variant="panel"`.
- [ ] **Step 2: Verificar**

Run: `npm run lint && npx tsc --noEmit && npm run test:run`
Expected: sem erros

- [ ] **Step 3: Verificar no navegador** (dev server com `.env.local`, ou só a renderização sem Supabase se não houver credencial; registrar qual): criar quadra coberta com beach tennis e vôlei, criar churrasqueira para 40 pessoas, reordenar, tentar desativar com uso futuro e ver a mensagem.

- [ ] **Step 4: Commit**

```bash
git add features/espacos app/\(admin\)/admin/agenda/espacos
git commit -m "feat(espacos): cadastro de espaços com horário de funcionamento e fotos"
```

---

### Task 5: Seletor de espaço nos formulários e nomes nas telas

**Files:**
- Create: `features/espacos/SpaceSelect.tsx`
- Modify (seletor): `features/aulas/ClassForm.tsx:101`, `features/aulas/EditClassForm.tsx:113`, `features/dayuse/CreateDayUseForm.tsx:84`, `features/dayuse/DayUseRecurrencePanel.tsx:223`, `features/aulas/SessionOverrideForm.tsx:191`
- Modify (rótulo): `app/(dashboard)/torneios/page.tsx:168`, `app/(admin)/admin/grade/dayuse/[id]/page.tsx:86`, `app/(admin)/admin/grade/[sessionId]/page.tsx:326`, `app/(public)/dayuse/[slug]/page.tsx:174`, `app/(public)/d/[id]/page.tsx:180`, `features/dayuse/DayUseRecurrencePanel.tsx:169`, `features/dayuse/cancelSlot.ts:110,121`, `features/dayuse/DayUseBadges.tsx:30`, `features/painel/adminMonthQuery.ts:163`, `features/painel/dayUseTodayQuery.ts:37`, `features/home/DayUseModal.tsx:238`, `features/home/arenaMonthQuery.ts:117`, `features/aulas/calendarFeedQuery.ts:146`
- Modify: os pais server desses formulários, para passar `spaces` (a página de grade, nova turma, editar turma, day use e a página da sessão)

**Interfaces:**
- Consumes: `listSpaces`, `getSpaceNames` (Task 4), `spaceLabel` (Task 3)
- Produces: `<SpaceSelect name="court" spaces={Space[]} defaultValue?: number | null allowInherit?: { label: string } />`. Lista só os ativos e `kind === 'court'`, com `value = number`. Com `allowInherit`, a primeira opção tem valor `''` (usado pelo override da sessão: "da turma (Quadra Central)"). Se o `defaultValue` for de um espaço inativo, inclui ele marcado "(inativo)" para não trocar a quadra em silêncio ao salvar.

As actions continuam recebendo `court: number`; nada muda no servidor. Componente que hoje recebe só `slot.court` passa a receber o rótulo pronto, calculado no server pai com `getSpaceNames` + `spaceLabel`. Onde o texto dizia "Quadra N" ou "Espaço N", passa a sair o nome cadastrado.

- [ ] **Step 1: Implementar o `SpaceSelect` e trocar os cinco formulários.** A academia sem nenhum espaço cadastrado não existe depois da migração, porque o backfill e `space_id_for_court` garantem o "Espaço 1". Mesmo assim, lista vazia mostra a opção "Espaço 1" para nunca travar o formulário.
- [ ] **Step 2: Trocar os rótulos** nos arquivos listados.
- [ ] **Step 3: Verificar**

Run: `npm run lint && npx tsc --noEmit && npm run test:run && grep -rnE ">(Espaço|Quadra) [0-9]<|Espaço \\{|Quadra \\{|Espaço \\$\\{|Quadra \\$\\{" app features components lib --include=*.tsx --include=*.ts | grep -v dev/responsivo`
Expected: sem erros, e o grep sem resultados

- [ ] **Step 4: Commit**

```bash
git commit -am "feat(espacos): seletor de espaço nos formulários e nome do espaço nas telas"
```

---

### Task 6: Conflito ao criar ou editar turma e day use

**Files:**
- Create: `features/espacos/conflictQueries.ts`
- Modify: `features/aulas/class-form-actions.ts` (`createClass`, `updateClass`), `features/dayuse/actions.ts` (`createDayUseSlot`), `features/dayuse/recurrenceActions.ts` (`createDayUseRecurrence`)
- Modify: `features/aulas/ClassForm.tsx`, `features/aulas/EditClassForm.tsx`, `features/dayuse/CreateDayUseForm.tsx`, `features/dayuse/DayUseRecurrencePanel.tsx`

**Interfaces:**
- Consumes: `WeeklyTemplate`, `WallInterval`, `projectTemplates`, `findConflicts` (Task 3); `getHolidayMap` (`features/aulas/holidayQueries.ts`)
- Produces:
  - `interface ConflictSummary { date: string; start: string; end: string; spaceLabel: string; label: string }`
  - `CONFLICT_HORIZON_DAYS = 90`
  - `findTemplateConflicts(client: AdminClient, orgId: string, t: WeeklyTemplate): Promise<ConflictSummary[]>` — candidato projetado de hoje a +90 dias, contra: os outros moldes ativos (turmas `classes` e `dayuse_recurrences`, excluindo `t.sourceId`) projetados, e as `space_occupancies` futuras da mesma quadra. Ocupação que é instância do próprio molde (sessões da turma `t.sourceId`, slots com `recurrence_id = t.sourceId`) é ignorada. Ordenado por data, no máximo 20.
  - `findDateConflicts(client: AdminClient, orgId: string, iv: WallInterval): Promise<ConflictSummary[]>` — uma data: ocupações + moldes projetados naquele dia, ignorando a própria origem (`source_id = iv.sourceId`) e o molde dela (a turma da sessão)
  - As quatro actions ganham o parâmetro final opcional `opts?: { allowConflicts?: boolean }` e o retorno `conflicts?: ConflictSummary[]`. Com conflito e sem `allowConflicts`, **não gravam** e devolvem `{ conflicts }`. Com `allowConflicts`, gravam normalmente; a ocupação sobreposta vira `forced/conflict` pelo trigger. `allowConflicts` só é aceito de `isOwner`; para o professor, o conflito é erro: `Esse horário já está ocupado. Peça ao dono da arena para confirmar o encaixe.`
  - `updateClass` só checa quando quadra, dia ou horário mudaram.

- [ ] **Step 1: Implementar `conflictQueries.ts`** (leituras com `fetchAllPages`).
- [ ] **Step 2: Integrar nas quatro actions e nos formulários.** Com `conflicts`, abrir `useConfirm` com título `Esse horário já está ocupado` e a lista (até 5 linhas: `Ter 15/12 · 20:00–21:00 · Quadra Central · Turma Intermediário`, mais `e mais N`), confirmar `Salvar mesmo assim`, `destructive: true`; ao confirmar, chamar a action de novo com `{ allowConflicts: true }`.
- [ ] **Step 3: Verificar**

Run: `npm run lint && npx tsc --noEmit && npm run test:run`
Expected: sem erros

- [ ] **Step 4: Commit**

```bash
git commit -am "feat(espacos): avisa conflito de horário ao criar turma e day use"
```

---

### Task 7: Quadras e horário do torneio

**Files:**
- Modify: `features/torneios/configActions.ts` (nova `updateTournamentCourts`)
- Create: `app/(admin)/admin/torneios/[id]/editar/TournamentCourtsCard.tsx`
- Modify: `app/(admin)/admin/torneios/[id]/editar/page.tsx`

**Interfaces:**
- Consumes: `findDateConflicts` (Task 6), `listSpaces` (Task 4), `gridRange`/`dayHours` (Task 3)
- Produces: `updateTournamentCourts(tournamentId: string, input: { courtNumbers: number[]; startTime: string | null; endTime: string | null }, opts?: { allowConflicts?: boolean }): Promise<{ error?: string; conflicts?: ConflictSummary[] }>`. Validação: quadras vazias exigem horários nulos; com quadras, os dois horários e `start < end`. Conflito como na Task 6, checando cada quadra.

- [ ] **Step 1: Implementar a action e o card.** O card mostra caixas de seleção das quadras ativas (`kind = 'court'`) e o horário, já preenchido com a faixa de funcionamento daquele dia (`dayHours` da primeira quadra marcada). O texto explica que, sem quadras marcadas, o torneio não bloqueia a agenda.
- [ ] **Step 2: Verificar**

Run: `npm run lint && npx tsc --noEmit && npm run test:run`
Expected: sem erros

- [ ] **Step 3: Commit**

```bash
git commit -am "feat(espacos): torneio declara quadras e horário e passa a ocupar a agenda"
```

---

### Task 8: Leitura e layout da agenda

**Files:**
- Create: `lib/espacos/agendaLayout.ts`, `lib/espacos/agendaLayout.test.ts`
- Create: `features/espacos/agendaQuery.ts`

**Interfaces:**
- Consumes: `Space`, `OccupancySource`, `gridRange` (Task 3), `listSpaces` (Task 4)
- Produces:
  - `type BlockKind = 'aula' | 'dayuse' | 'torneio'` (`'aluguel' | 'pelada' | 'festa'` entram na fase 2+)
  - `interface AgendaBlock { id: string; spaceNumber: number; start: string; end: string; kind: BlockKind; source: OccupancySource; sourceId: string; title: string; detail: string; href: string; forced: boolean; forcedReason: 'admin' | 'conflict' | null; draggable: boolean }`
  - `layoutLanes(blocks: AgendaBlock[]): Array<AgendaBlock & { lane: number; lanes: number }>` — por espaço, blocos que se sobrepõem ganham faixas lado a lado (`lane` 0-based, `lanes` = largura do grupo); sem sobreposição, `lanes = 1`
  - `statusAt(blocks: AgendaBlock[], spaceNumber: number, time: string): AgendaBlock | null` — o bloco que cobre `time` (início incluso, fim excluso); com dois, o não forçado
  - `nextBusy(blocks: AgendaBlock[], spaceNumber: number, time: string): string | null`
  - `getAgendaDay(client: AdminClient, orgId: string, date: string): Promise<{ spaces: Space[]; blocks: AgendaBlock[]; range: [string, string]; conflictsAhead: number }>`. Lê as ocupações cuja `lower(period)` cai na data em BRT, juntando os dados da origem: a aula traz nome da turma, professor e `confirmados/lotação` (pelo `resolveSession`); o day use, `vagas ocupadas/capacidade` (contando `hold_until > now()` como os outros leitores); o torneio, o nome. `href` aponta para `/admin/grade/[sessionId]`, `/admin/grade/dayuse/[id]` ou `/admin/torneios/[id]`. `draggable` só para aula. `conflictsAhead` é a contagem de ocupações `forced` futuras que se sobrepõem a outra. As horas são convertidas de `tstzrange` para `HH:MM` em BRT.

- [ ] **Step 1: Escrever o teste que falha** — `agendaLayout.test.ts`:

```ts
const a = blk('a', 1, '18:00', '19:00'), b = blk('b', 1, '18:30', '19:30', { forced: true }), c = blk('c', 1, '20:00', '21:00')
expect(layoutLanes([a, b, c]).map((x) => [x.id, x.lane, x.lanes])).toEqual([['a', 0, 2], ['b', 1, 2], ['c', 0, 1]])
expect(layoutLanes([blk('x', 1, '18:00', '19:00'), blk('y', 2, '18:00', '19:00')]).every((x) => x.lanes === 1)).toBe(true)
expect(statusAt([a, b], 1, '18:45')?.id).toBe('a')
expect(statusAt([a], 1, '19:00')).toBeNull()
expect(nextBusy([a, c], 1, '19:10')).toBe('20:00')
expect(nextBusy([a], 1, '19:10')).toBeNull()
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm run test:run -- lib/espacos/agendaLayout`
Expected: FAIL, módulo não encontrado

- [ ] **Step 3: Implementar `agendaLayout.ts` e `agendaQuery.ts`**
- [ ] **Step 4: Rodar e ver passar**

Run: `npm run test:run -- lib/espacos && npx tsc --noEmit`
Expected: PASS, sem erros de tipo

- [ ] **Step 5: Commit**

```bash
git add lib/espacos/agendaLayout* features/espacos/agendaQuery.ts
git commit -m "feat(espacos): leitura e layout da agenda do dia"
```

---

### Task 9: Mover aula pela agenda

**Files:**
- Create: `features/espacos/agendaActions.ts`

**Interfaces:**
- Consumes: `findDateConflicts` (Task 6), `updateSessionOverride` (`features/aulas/adminActions.ts:1312`), `expectedStudentIds` (`features/aulas/sessionUtils.ts:92`), `notifyUsers` (`lib/notifications/dispatch.ts:58`), `spaceLabel`/`getSpaceNames`
- Produces: `moveSessionOnAgenda(sessionId: string, to: { spaceNumber: number; start: string; end: string }, opts?: { allowConflicts?: boolean }): Promise<{ error?: string; conflicts?: ConflictSummary[]; affected?: number; warning?: string }>`
  - Só `isOwner`; senão `{ error: 'Só o dono da arena muda a agenda.' }`. Sessão `cancelled` ou `completed`: `{ error: 'Esta aula não pode mais ser movida.' }`.
  - Conflito → mesmo contrato da Task 6 (ignorando a própria sessão).
  - Grava pelo `updateSessionOverride`, mantendo o `max_students` atual da sessão. Quando a quadra ou o horário novos coincidem com os da turma, o override vai nulo, para a sessão voltar a herdar.
  - Avisa `expectedStudentIds` por `inapp` + `push`, tipo `session_moved`, título `Aula remarcada` e corpo `${turma} de ${dd/MM} agora é ${start}–${end} na ${spaceLabel}.`. Se a data já passou, não avisa ninguém. Devolve `affected` = número de avisados.

- [ ] **Step 1: Escrever o teste que falha** — `features/espacos/agendaActions.test.ts`, com o padrão de stub de `features/aulas/adminActions.test.ts` (mock de `@/lib/supabase/server`, `next/cache`, `@/features/aulas/adminActions`, `@/lib/notifications/dispatch`):

```ts
it('recusa quem não é dono', async () => { /* getStaffContext → isOwner false */ expect((await moveSessionOnAgenda('s1', to)).error).toBe('Só o dono da arena muda a agenda.') })
it('devolve conflitos sem gravar', async () => { /* findDateConflicts → [c] */ const r = await moveSessionOnAgenda('s1', to); expect(r.conflicts).toHaveLength(1); expect(updateSessionOverride).not.toHaveBeenCalled() })
it('volta a herdar quando o destino é o horário da turma', async () => { await moveSessionOnAgenda('s1', { spaceNumber: 1, start: '18:00', end: '19:00' }); expect(updateSessionOverride).toHaveBeenCalledWith('s1', { start_time: null, end_time: null, court: null, max_students: null }) })
it('avisa os esperados e devolve a contagem', async () => { /* expectedStudentIds → ['u1','u2'] */ expect((await moveSessionOnAgenda('s1', to, { allowConflicts: true })).affected).toBe(2) })
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm run test:run -- features/espacos/agendaActions`
Expected: FAIL, módulo não encontrado

- [ ] **Step 3: Implementar `agendaActions.ts`** (`'use server'`; nenhum helper interno exportado, porque tudo que um arquivo `'use server'` exporta vira endpoint público)
- [ ] **Step 4: Rodar e ver passar**

Run: `npm run test:run -- features/espacos`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add features/espacos/agendaActions*
git commit -m "feat(espacos): mover aula pela agenda com aviso aos alunos"
```

---

### Task 10: Tela da agenda (grade arrastável e planta ao vivo)

**Files:**
- Create: `app/(admin)/admin/agenda/page.tsx`, `app/(admin)/admin/agenda/loading.tsx`
- Create: `features/espacos/AgendaGrid.tsx`, `features/espacos/LivePlan.tsx`, `features/espacos/ConflictList.tsx`
- Modify: `app/(admin)/layout.tsx:85` (item `{ href: '/admin/agenda', label: 'Agenda de quadras', area: 'aulas' }`, logo depois de "Grade de Aulas")

**Interfaces:**
- Consumes: `getAgendaDay`, `layoutLanes`, `statusAt`, `nextBusy` (Task 8); `moveSessionOnAgenda` (Task 9)

Comportamento (a direção visual é a do protótipo `.superpowers/brainstorm/quadras/mapa-reserva-agenda.html`, seções 1B e 3, nas cores do design system):
- **Página:** `?data=YYYY-MM-DD` (padrão: hoje em BRT), navegação dia anterior/hoje/próximo. Link "Espaços" para `/admin/agenda/espacos`, só para o dono. Faixa de aviso com `conflictsAhead > 0`: "N horários com encaixe em conflito daqui para frente", que abre a `ConflictList`.
- **`LivePlan`:** cartões por espaço na ordem de `sort_order` (`grid grid-cols-1 xs:grid-cols-2 lg:grid-cols-3`), cada um com a cor do status, o título e o "até HH:MM" ou "livre até HH:MM". Uma barra de horário vai de `range[0]` a `range[1]` em passos de 30 min. No dia de hoje, começa na hora atual e se atualiza a cada minuto até a pessoa mexer na barra.
- **`AgendaGrid`:** uma coluna por espaço (`min-w-[130px]`), uma linha a cada 30 min dentro de `range`, e contêiner com `overflow-x-auto` para a página não estourar a 320px. Os blocos são posicionados com `layoutLanes`. As cores são uma por `kind` (aula, day use, torneio), e o bloco `forced` ganha contorno vermelho e o selo "encaixe".
- **Toque** num bloco abre o `href`.
- **Arrastar** só no bloco `draggable` e só para o dono. Pointer events, com encaixe a cada 30 min e na coluna, e a duração é mantida. Ao soltar, chama `moveSessionOnAgenda`. Com `conflicts`, abre o mesmo `useConfirm` da Task 6 e, se confirmado, chama de novo com `allowConflicts`. No sucesso, mostra um aviso "Aula movida · N alunos avisados" e faz `router.refresh()`. No erro, devolve o bloco ao lugar e mostra a mensagem.
- **Professor:** a mesma tela, sem arrastar e sem link de espaços.

- [ ] **Step 1: Implementar a página, os três componentes e o item do menu.**
- [ ] **Step 2: Verificar**

Run: `npm run lint && npx tsc --noEmit && npm run test:run && npm run build`
Expected: sem erros

- [ ] **Step 3: Verificar no navegador** com o skill `run` e o Playwright: em 375px e 320px a página não rola na horizontal (só a grade rola dentro do contêiner); arrastar uma aula para outra quadra mostra o aviso; arrastar sobre outra ocupação abre o pedido de confirmação. Sem `.env.local`, registrar que a verificação foi só da renderização e pedir ao usuário o teste no deploy de prévia.

- [ ] **Step 4: Commit**

```bash
git add app/\(admin\)/admin/agenda features/espacos app/\(admin\)/layout.tsx
git commit -m "feat(espacos): agenda de quadras com planta ao vivo e arrastar"
```

---

### Task 11: Documentação e verificação final

**Files:**
- Modify: `CLAUDE.md` (nova seção "Espaços e agenda única": número como chave, ocupação espelhada por trigger, `forced`/`conflict`, nada cancela sozinho, torneio só ocupa quando declarado, `npm run test:sql` na lista de comandos)
- Modify: `docs/superpowers/specs/2026-12-08-quadras-aluguel-design.md` (§6 Fase 1: registrar as três decisões deste plano, que são número como chave, editor do mapa e 3D na fase 2, e day use não arrastável)

- [ ] **Step 1: Escrever a documentação.**
- [ ] **Step 2: Rodar a validação completa**

Run: `npm run test:sql && npm run test:run && npm run lint && npx tsc --noEmit && npm run build && npm run test:responsive`
Expected: tudo verde

- [ ] **Step 3: Conferir o fluxo do `CLAUDE.md`** (`git fetch origin main && git log --oneline origin/main..HEAD`) antes do push e seguir a regra de branch mergeada.

- [ ] **Step 4: Commit e push**

```bash
git commit -am "docs(espacos): agenda única e espaços no CLAUDE.md"
git push -u origin ccr-82ca6dfa-fec04t
```

**Aplicar as migrações no Supabase é decisão do usuário** (`supabase db push`, ou pelo MCP, só com a aprovação explícita dele). Antes de aplicar, rodar no SQL Editor e mostrar ao usuário quantos espaços o backfill vai criar por academia e quantas sobreposições já existem hoje (`forced_reason = 'conflict'` depois do backfill).
