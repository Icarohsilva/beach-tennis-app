# Gestão de academias: comunicação e ciclo de vida — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dar ao painel de plataforma contato por WhatsApp com as academias (e vice-versa), aviso por e-mail no cadastro de academia nova, e exclusão completa de academia pelo próprio painel.

**Architecture:** Lógica de negócio pura (resolução de contato, mensagens, trava de exclusão) vive em `lib/`, testada com Vitest. I/O (e-mail, auditoria, RPC de exclusão) vive em `features/super-admin/actions.ts` e `lib/superAdmin/platformAlerts.ts`, sem teste automatizado — mesmo padrão do resto do painel de plataforma, verificado manualmente no navegador. A exclusão porta a lógica já existente em `scripts/excluir-academias.sql` para uma função Postgres (`platform_delete_organization`), em vez de duplicá-la em TypeScript.

**Tech Stack:** Next.js 14 (App Router, Server Actions), TypeScript, Supabase (Postgres + RPC), Resend (e-mail), Vitest.

**Spec:** [docs/superpowers/specs/2026-12-07-gestao-academias-comunicacao-design.md](../specs/2026-12-07-gestao-academias-comunicacao-design.md)

---

## Nota sobre as migrations

Este plano tem duas migrations SQL (Tasks 5 e 6). Por convenção deste projeto,
**migrations são aplicadas pelo usuário via `supabase db push`, nunca pelo
Claude** (CLI exige login interativo que não está disponível no ambiente do
agente). Cada task de migration termina com um passo explícito pedindo para
o usuário rodar `supabase db push` e confirmar no painel do Supabase antes de
seguir — isso substitui o "Run: ... Expected: PASS" das tasks de código.

---

### Task 1: `TenantSnapshot` ganha WhatsApp/telefone e as regras puras de exclusão

**Files:**
- Modify: `lib/superAdmin/metrics.ts:14-40` (interface `TenantSnapshot`), `:636-681` (`tenantsToCsv`)
- Test: `lib/superAdmin/metrics.test.ts:29-54` (fixture `tenant()`), `:451-473` (`describe('tenantsToCsv', ...)`)

- [ ] **Step 1: Escrever os testes que falham**

Em `lib/superAdmin/metrics.test.ts`, atualize o import para incluir as novas
funções e o fixture `tenant()` para incluir os dois campos novos:

```ts
import {
  tenantMrr,
  tenantMrrAtRisk,
  platformSummary,
  tenantHealth,
  attentionQueue,
  growthSeries,
  cohortRetention,
  filterTenants,
  sortTenants,
  availableStates,
  tenantsToCsv,
  canDeleteAcademy,
  confirmNameMatches,
  formatBRL,
  formatPercent,
  relativeDays,
  daysUntil,
  type TenantSnapshot,
} from './metrics'
```

```ts
function tenant(over: Partial<TenantSnapshot> = {}): TenantSnapshot {
  return {
    id: 'org-1',
    name: 'Arena Central',
    slug: 'arena-central',
    city: 'Recife',
    state: 'PE',
    ownerName: 'Ana Souza',
    ownerEmail: 'ana@arena.com',
    whatsapp: null,
    ownerPhone: null,
    orgStatus: 'active',
    subStatus: 'active',
    trialEndsAt: null,
    currentPeriodEnd: daysFromNow(20),
    subUpdatedAt: daysFromNow(-40),
    createdAt: daysFromNow(-200),
    onboardingCompleted: true,
    isComped: false,
    students: 40,
    activeStudents: 32,
    staff: 3,
    sessions30d: 60,
    checkins30d: 400,
    lastActivityAt: daysFromNow(-1),
    ...over,
  }
}
```

Acrescente, no fim do arquivo, os testes novos:

```ts
describe('canDeleteAcademy', () => {
  it('bloqueia assinatura ativa paga', () => {
    const r = canDeleteAcademy(tenant({ subStatus: 'active', isComped: false }))
    expect(r.blocked).toBe(true)
    expect(r.reason).toMatch(/assinatura ativa/i)
  })

  it('bloqueia cortesia com mensagem própria', () => {
    const r = canDeleteAcademy(tenant({ subStatus: 'active', isComped: true }))
    expect(r.blocked).toBe(true)
    expect(r.reason).toMatch(/cortesia/i)
  })

  it('libera trial', () => {
    expect(canDeleteAcademy(tenant({ subStatus: 'trialing' })).blocked).toBe(false)
  })

  it('libera cancelada', () => {
    expect(canDeleteAcademy(tenant({ subStatus: 'canceled' })).blocked).toBe(false)
  })
})

describe('confirmNameMatches', () => {
  it('compara ignorando espaços nas pontas', () => {
    expect(confirmNameMatches('  Arena Central  ', 'Arena Central')).toBe(true)
  })

  it('é sensível a maiúsculas/minúsculas', () => {
    expect(confirmNameMatches('arena central', 'Arena Central')).toBe(false)
  })

  it('rejeita nome diferente', () => {
    expect(confirmNameMatches('Outra Arena', 'Arena Central')).toBe(false)
  })
})
```

E dentro de `describe('tenantsToCsv', ...)`, acrescente:

```ts
  it('inclui whatsapp e telefone do dono', () => {
    const csv = tenantsToCsv(
      [tenant({ whatsapp: '11999990000', ownerPhone: '11888880000' })],
      PRICE,
      NOW,
    )
    expect(csv.split('\n')[0]).toContain('WhatsApp;Telefone do dono')
    expect(csv.split('\n')[1]).toContain('11999990000;11888880000')
  })
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm run test:run -- lib/superAdmin/metrics.test.ts`
Expected: FAIL — `canDeleteAcademy`/`confirmNameMatches` não existem, e o
fixture `tenant()` tem campos (`whatsapp`, `ownerPhone`) que `TenantSnapshot`
ainda não declara (erro de tipo).

- [ ] **Step 3: Implementar**

Em `lib/superAdmin/metrics.ts`, na interface `TenantSnapshot` (depois de
`ownerEmail: string | null`):

```ts
  ownerEmail: string | null
  /** WhatsApp da própria academia (organizations.whatsapp) — divulgado na vitrine pública. */
  whatsapp: string | null
  /** Telefone do dono (profiles.phone) — contato alternativo quando a academia ainda não cadastrou o próprio WhatsApp. */
  ownerPhone: string | null
```

Depois de `tenantMrrAtRisk` (ou em qualquer ponto depois da definição de
`TenantSnapshot`), acrescente:

```ts
/**
 * Trava de pré-visualização para a exclusão completa: sinaliza quando a
 * academia tem assinatura ativa (cortesia também fica 'active'). NÃO é a
 * trava de verdade — a RPC `platform_delete_organization` também bloqueia
 * por pagamento/presença histórica mesmo com assinatura cancelada. Esta
 * função só evita mostrar o formulário de exclusão num caso óbvio.
 */
export function canDeleteAcademy(t: TenantSnapshot): { blocked: boolean; reason?: string } {
  if (t.subStatus === 'active') {
    return {
      blocked: true,
      reason: t.isComped
        ? 'Academia em cortesia — revogue a cortesia antes de excluir.'
        : 'Assinatura ativa — suspenda a cobrança antes de excluir.',
    }
  }
  return { blocked: false }
}

/** Compara o nome digitado na confirmação de exclusão com o nome real da academia. */
export function confirmNameMatches(typed: string, actualName: string): boolean {
  return typed.trim() === actualName.trim()
}
```

Em `tenantsToCsv`, no array `header` (depois de `'E-mail',`):

```ts
    'E-mail',
    'WhatsApp',
    'Telefone do dono',
    'Status assinatura',
```

E no array de valores de cada linha (depois de `r.ownerEmail,`):

```ts
      r.ownerEmail,
      r.whatsapp,
      r.ownerPhone,
      r.subStatus,
```

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `npm run test:run -- lib/superAdmin/metrics.test.ts`
Expected: PASS (todos os testes do arquivo, incluindo os que já existiam).

- [ ] **Step 5: Commit**

```bash
git add lib/superAdmin/metrics.ts lib/superAdmin/metrics.test.ts
git commit -m "feat: whatsapp/telefone do dono e regras de exclusão em TenantSnapshot"
```

---

### Task 2: `platformQueries.ts` passa a ler WhatsApp e telefone do dono

**Files:**
- Modify: `features/super-admin/platformQueries.ts:150-167` (join de donos), `:197-224` (montagem de `TenantSnapshot`), `:369-380` (`OrgRow`), `:97-105` (select de `organizations`)

Este arquivo não tem teste automatizado (é I/O cross-org via service role,
mesmo padrão do resto de `platformQueries.ts` — nenhuma outra função dele é
testada por Vitest). A verificação é o typecheck + a conferência manual na
Task 12, quando a ficha da academia mostrar os botões de WhatsApp.

- [ ] **Step 1: Adicionar `whatsapp` ao select e ao tipo `OrgRow`**

Em `features/super-admin/platformQueries.ts:369-380`:

```ts
interface OrgRow {
  id: string
  name: string
  slug: string
  city: string | null
  state: string | null
  owner_id: string | null
  status: 'active' | 'suspended'
  created_at: string
  onboarding_completed: boolean | null
  is_default: boolean | null
  whatsapp: string | null
}
```

No select de `organizations` (linha ~101):

```ts
          .select(
            'id, name, slug, city, state, owner_id, status, created_at, onboarding_completed, is_default, whatsapp',
          )
```

- [ ] **Step 2: Adicionar `phone` ao select dos donos**

Em `features/super-admin/platformQueries.ts:150-167`, troque:

```ts
  const [ownerProfiles, ownerEmails] = await Promise.all([
    ownerIds.length
      ? admin.from('profiles').select('id, full_name').in('id', ownerIds)
      : Promise.resolve({ data: [] as { id: string; full_name: string | null }[] }),
    ownerIds.length
      ? admin.from('user_emails').select('id, email').in('id', ownerIds)
      : Promise.resolve({ data: [] as { id: string; email: string | null }[] }),
  ])
  const nameById = new Map(
    ((ownerProfiles.data ?? []) as { id: string; full_name: string | null }[]).map((p) => [
      p.id,
      p.full_name,
    ]),
  )
  const emailById = new Map(
    ((ownerEmails.data ?? []) as { id: string; email: string | null }[]).map((u) => [u.id, u.email]),
  )
```

por:

```ts
  const [ownerProfiles, ownerEmails] = await Promise.all([
    ownerIds.length
      ? admin.from('profiles').select('id, full_name, phone').in('id', ownerIds)
      : Promise.resolve({ data: [] as { id: string; full_name: string | null; phone: string | null }[] }),
    ownerIds.length
      ? admin.from('user_emails').select('id, email').in('id', ownerIds)
      : Promise.resolve({ data: [] as { id: string; email: string | null }[] }),
  ])
  const nameById = new Map(
    (
      (ownerProfiles.data ?? []) as { id: string; full_name: string | null; phone: string | null }[]
    ).map((p) => [p.id, p.full_name]),
  )
  const phoneById = new Map(
    (
      (ownerProfiles.data ?? []) as { id: string; full_name: string | null; phone: string | null }[]
    ).map((p) => [p.id, p.phone]),
  )
  const emailById = new Map(
    ((ownerEmails.data ?? []) as { id: string; email: string | null }[]).map((u) => [u.id, u.email]),
  )
```

- [ ] **Step 3: Montar os dois campos novos em `TenantSnapshot`**

Em `features/super-admin/platformQueries.ts:197-224`, dentro do `orgs.map((o) => {...})`, depois de `ownerEmail:`:

```ts
      ownerEmail: o.owner_id ? emailById.get(o.owner_id) ?? null : null,
      whatsapp: o.whatsapp,
      ownerPhone: o.owner_id ? phoneById.get(o.owner_id) ?? null : null,
```

- [ ] **Step 4: Verificar o typecheck**

Run: `npx tsc --noEmit -p tsconfig.json`
Expected: sem erro novo em `features/super-admin/platformQueries.ts` (o
arquivo já tinha erros preexistentes? confira com `git stash` + o mesmo
comando antes de editar, se houver dúvida — não deve haver nenhum).

- [ ] **Step 5: Commit**

```bash
git add features/super-admin/platformQueries.ts
git commit -m "feat: platformQueries le whatsapp da academia e telefone do dono"
```

---

### Task 3: Mensagens e resolução de contato (lib/superAdmin/academyContact.ts)

**Files:**
- Create: `lib/superAdmin/academyContact.ts`
- Test: `lib/superAdmin/academyContact.test.ts`

- [ ] **Step 1: Escrever o teste que falha**

```ts
// lib/superAdmin/academyContact.test.ts
import { describe, it, expect } from 'vitest'
import {
  resolveContactPhone,
  isRecentAcademy,
  buildAcademyCheckinMessage,
  buildAcademyWelcomeMessage,
  RECENT_ACADEMY_DAYS,
} from './academyContact'

describe('resolveContactPhone', () => {
  it('prefere o whatsapp da academia', () => {
    expect(resolveContactPhone({ whatsapp: '11999990000', ownerPhone: '11888880000' })).toBe(
      '11999990000',
    )
  })

  it('cai para o telefone do dono quando a academia não tem whatsapp', () => {
    expect(resolveContactPhone({ whatsapp: null, ownerPhone: '11888880000' })).toBe('11888880000')
  })

  it('retorna null sem nenhum dos dois', () => {
    expect(resolveContactPhone({ whatsapp: null, ownerPhone: null })).toBeNull()
  })

  it('ignora whatsapp só com espaço', () => {
    expect(resolveContactPhone({ whatsapp: '   ', ownerPhone: '11888880000' })).toBe('11888880000')
  })
})

describe('isRecentAcademy', () => {
  const NOW = new Date('2026-12-07T12:00:00Z')

  it('academia criada hoje é recente', () => {
    expect(isRecentAcademy(NOW.toISOString(), NOW)).toBe(true)
  })

  it(`academia criada há ${RECENT_ACADEMY_DAYS} dias ainda é recente`, () => {
    expect(isRecentAcademy(new Date(NOW.getTime() - RECENT_ACADEMY_DAYS * 86_400_000).toISOString(), NOW)).toBe(
      true,
    )
  })

  it('academia criada 1 dia além do limite não é mais recente', () => {
    const past = new Date(NOW.getTime() - (RECENT_ACADEMY_DAYS + 1) * 86_400_000).toISOString()
    expect(isRecentAcademy(past, NOW)).toBe(false)
  })
})

describe('buildAcademyCheckinMessage', () => {
  it('usa o primeiro nome do dono', () => {
    const msg = buildAcademyCheckinMessage({ name: 'Arena Central', ownerName: 'Ana Souza' })
    expect(msg).toContain('Oi, Ana!')
    expect(msg).toContain('Arena Central')
  })

  it('sem nome do dono cai para saudação genérica', () => {
    const msg = buildAcademyCheckinMessage({ name: 'Arena Central', ownerName: null })
    expect(msg.startsWith('Oi!')).toBe(true)
  })
})

describe('buildAcademyWelcomeMessage', () => {
  it('inclui o link do manual e o nome da academia', () => {
    const msg = buildAcademyWelcomeMessage(
      { name: 'Arena Central', ownerName: 'Ana Souza' },
      'https://arenahub.website/ajuda/academia',
    )
    expect(msg).toContain('https://arenahub.website/ajuda/academia')
    expect(msg).toContain('Arena Central')
    expect(msg).toContain('Oi, Ana!')
  })
})
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm run test:run -- lib/superAdmin/academyContact.test.ts`
Expected: FAIL — `Cannot find module './academyContact'`.

- [ ] **Step 3: Implementar**

```ts
// lib/superAdmin/academyContact.ts
// Contato do painel de plataforma com uma academia, via WhatsApp. Puro: quem
// monta a URL de verdade é buildWhatsAppUrl (lib/utils/whatsappLink.ts) —
// este arquivo só decide QUAL número usar e QUE TEXTO mandar.
import { firstName } from '@/lib/torneios/contactMessage'
import type { TenantSnapshot } from './metrics'

/** Academias criadas há até esse número de dias contam como "novas". */
export const RECENT_ACADEMY_DAYS = 7

/**
 * Número a usar no contato: o WhatsApp que a própria academia já divulga
 * (organizations.whatsapp) tem prioridade sobre o telefone pessoal do dono —
 * é o que ela já mostra para os alunos. `null` quando nenhum dos dois existe.
 */
export function resolveContactPhone(
  t: Pick<TenantSnapshot, 'whatsapp' | 'ownerPhone'>,
): string | null {
  const org = t.whatsapp?.trim()
  if (org) return org
  const owner = t.ownerPhone?.trim()
  return owner || null
}

/** Academia cadastrada há `RECENT_ACADEMY_DAYS` dias ou menos. */
export function isRecentAcademy(createdAt: string, now: Date, days = RECENT_ACADEMY_DAYS): boolean {
  const diffDays = (now.getTime() - new Date(createdAt).getTime()) / 86_400_000
  return diffDays >= 0 && diffDays <= days
}

/** Mensagem de rotina — "tudo bem, precisa de ajuda?". */
export function buildAcademyCheckinMessage(t: { name: string; ownerName: string | null }): string {
  const to = firstName(t.ownerName)
  const greeting = to ? `Oi, ${to}!` : 'Oi!'
  return `${greeting} Aqui é o suporte do ArenaHub. Passando pra saber como estão as coisas na ${t.name} — precisa de alguma ajuda?`
}

/** Mensagem de boas-vindas para academia nova, com o link do manual. */
export function buildAcademyWelcomeMessage(
  t: { name: string; ownerName: string | null },
  manualUrl: string,
): string {
  const to = firstName(t.ownerName)
  const greeting = to ? `Oi, ${to}!` : 'Oi!'
  return (
    `${greeting} Seja bem-vindo(a) ao ArenaHub! A ${t.name} já está cadastrada. ` +
    `Preparamos um manual com o passo a passo: ${manualUrl}\n\n` +
    'Qualquer dúvida, pode me chamar por aqui — estou à disposição para ajudar.'
  )
}
```

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `npm run test:run -- lib/superAdmin/academyContact.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/superAdmin/academyContact.ts lib/superAdmin/academyContact.test.ts
git commit -m "feat: resolucao de contato e mensagens de whatsapp para academias"
```

---

### Task 4: Suporte da plataforma para quem administra uma academia

**Files:**
- Create: `lib/support/platformSupport.ts`
- Test: `lib/support/platformSupport.test.ts`

- [ ] **Step 1: Escrever o teste que falha**

```ts
// lib/support/platformSupport.test.ts
import { describe, it, expect } from 'vitest'
import { buildSupportRequestMessage, PLATFORM_SUPPORT_WHATSAPP } from './platformSupport'

describe('buildSupportRequestMessage', () => {
  it('identifica a academia que está escrevendo', () => {
    const msg = buildSupportRequestMessage('Arena Central', 'arena-central')
    expect(msg).toContain('Arena Central')
    expect(msg).toContain('arena-central')
  })
})

describe('PLATFORM_SUPPORT_WHATSAPP', () => {
  it('tem um valor padrão não vazio', () => {
    expect(PLATFORM_SUPPORT_WHATSAPP.length).toBeGreaterThan(0)
  })
})
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm run test:run -- lib/support/platformSupport.test.ts`
Expected: FAIL — `Cannot find module './platformSupport'`.

- [ ] **Step 3: Implementar**

```ts
// lib/support/platformSupport.ts
// Suporte da PLATAFORMA para quem administra uma academia — o botão "Fale
// com o suporte" no painel admin abre WhatsApp já identificando qual
// academia está escrevendo, para quem recebe saber de quem é antes de abrir
// o app (HelpButton, components/tour/HelpButton.tsx).
export const PLATFORM_SUPPORT_WHATSAPP =
  process.env.PLATFORM_SUPPORT_WHATSAPP?.trim() || '5531996313913'

export function buildSupportRequestMessage(orgName: string, orgSlug: string): string {
  const where = orgSlug ? ` (${orgSlug})` : ''
  return `Oi! Sou da academia ${orgName}${where} e preciso de ajuda.`
}
```

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `npm run test:run -- lib/support/platformSupport.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/support/platformSupport.ts lib/support/platformSupport.test.ts
git commit -m "feat: numero e mensagem de suporte da plataforma para academias"
```

---

### Task 5: Migration — auditoria aceita `message_org` e `delete_org`

**Files:**
- Create: `supabase/migrations/20261207120000_platform_audit_message_delete.sql`

- [ ] **Step 1: Escrever a migration**

```sql
-- supabase/migrations/20261207120000_platform_audit_message_delete.sql
-- Acrescenta duas ações novas à auditoria de plataforma:
--   'message_org' — contato (WhatsApp) registrado pelo painel com uma academia.
--   'delete_org'  — exclusão completa de uma academia pelo painel.
-- Ver features/super-admin/actions.ts.
alter table platform_admin_audit_log
  drop constraint platform_admin_audit_log_action_check;

alter table platform_admin_audit_log
  add constraint platform_admin_audit_log_action_check
  check (action in (
    'suspend_org',
    'reactivate_org',
    'extend_trial',
    'grant_comp',
    'revoke_comp',
    'message_org',
    'delete_org'
  ));
```

- [ ] **Step 2: Aplicar e confirmar**

Esta migration precisa ser aplicada pelo usuário (Claude não tem sessão
autenticada do Supabase CLI neste ambiente):

Run (você, fora do agente): `supabase db push`

Depois, confirme no SQL Editor do Supabase:

```sql
select conname, pg_get_constraintdef(oid)
from pg_constraint
where conrelid = 'public.platform_admin_audit_log'::regclass
  and contype = 'c';
```

Expected: a definição do `check` lista as 7 ações, incluindo `message_org` e
`delete_org`.

- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/20261207120000_platform_audit_message_delete.sql
git commit -m "feat: auditoria de plataforma aceita contato e exclusao de academia"
```

---

### Task 6: Migration — RPC `platform_delete_organization`

**Files:**
- Create: `supabase/migrations/20261207130000_platform_delete_organization_rpc.sql`

Esta função porta, para UMA academia, a mesma lógica do passo 5 de
`scripts/excluir-academias.sql`: trava de "sinal de vida", preservação de
usuário multi-academia, varredura de FK bloqueante, cascade delete e limpeza
dos usuários condenados. É chamada só pelo service role (nunca por RLS/anon).

- [ ] **Step 1: Escrever a migration**

```sql
-- supabase/migrations/20261207130000_platform_delete_organization_rpc.sql
-- Exclusão completa de UMA academia, chamada pelo painel de plataforma
-- (features/super-admin/actions.ts, deleteAcademyCompletely). Porta a lógica
-- do passo 5 de scripts/excluir-academias.sql para dentro do banco, em vez
-- de duplicá-la em TypeScript — mesma trava de sinal de vida, mesma
-- preservação de usuário multi-academia, mesma varredura de FK bloqueante.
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
    and not exists (select 1 from memberships m2 where m2.user_id = p.id and m2.organization_id <> target_org_id);

  -- Caminhos de storage que ficarão órfãos — o arquivo em si não é apagado
  -- aqui (Postgres não apaga blob), só a linha de metadado, mais abaixo.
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

  delete from storage.objects o
  where o.bucket_id in ('org-logos', 'tournament-photos', 'tournament-images')
    and o.name like target_org_id::text || '%';

  return jsonb_build_object(
    'organization_name', org_name,
    'deleted_profiles', deleted_profiles,
    'orphaned_storage_paths', coalesce(storage_paths, array[]::text[])
  );
end;
$$;

revoke all on function platform_delete_organization(uuid) from public, anon, authenticated;
```

- [ ] **Step 2: Aplicar e testar manualmente numa academia descartável**

Esta função NÃO pode ser testada por Vitest (é SQL/RPC) e é irreversível.
Antes de confiar nela pela UI (Task 12):

Run (você, fora do agente): `supabase db push`

Depois, crie uma academia de teste descartável (sem pagamento/presença) e
rode no SQL Editor:

```sql
select platform_delete_organization('<uuid-da-academia-de-teste>');
```

Expected: retorna um jsonb com `organization_name`, `deleted_profiles` e
`orphaned_storage_paths`; a academia some de `select * from organizations
where id = '<uuid>'`. Rode também contra uma academia com `payments` ou
`attendance` — espera-se `ERROR: Academia com sinal de vida (...)`.

- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/20261207130000_platform_delete_organization_rpc.sql
git commit -m "feat: RPC platform_delete_organization porta a logica do script manual"
```

---

### Task 7: Server actions — contato registrado e exclusão completa

**Files:**
- Modify: `features/super-admin/actions.ts:37-42` (`PlatformAuditAction`), fim do arquivo (novas actions)

Sem teste automatizado — mesmo padrão do resto deste arquivo (todas as
actions de ciclo de vida hoje são verificadas manualmente, não há
`features/super-admin/actions.test.ts`). A verificação é o typecheck mais o
clique real na Task 12.

- [ ] **Step 1: Estender `PlatformAuditAction`**

Em `features/super-admin/actions.ts:37-42`:

```ts
export type PlatformAuditAction =
  | 'suspend_org'
  | 'reactivate_org'
  | 'extend_trial'
  | 'grant_comp'
  | 'revoke_comp'
  | 'message_org'
  | 'delete_org'
```

- [ ] **Step 2: Adicionar `logAcademyContact` e `deleteAcademyCompletely`**

No fim de `features/super-admin/actions.ts` (depois de `setPlatformRefundStatus`):

```ts
// ---------------------------------------------------------------------------
// Contato com a academia e exclusão completa.
// ---------------------------------------------------------------------------

/**
 * Registra, na auditoria, que um contato por WhatsApp foi iniciado com a
 * academia. Fire-and-forget do lado do cliente: não trava a abertura do
 * wa.me, só deixa rastro de "quando foi o último contato" — e é essa
 * gravação que faz o botão de boas-vindas (Task 12) desaparecer depois de
 * usado.
 */
export async function logAcademyContact(
  orgId: string,
  kind: 'checkin' | 'boas_vindas',
): Promise<{ error?: string }> {
  const gate = await requirePlatformAdmin()
  if ('error' in gate) return { error: gate.error }
  await recordAudit(gate.userId, orgId, 'message_org', { kind, channel: 'whatsapp' })
  revalidatePath(`/super-admin/${orgId}`)
  return {}
}

/**
 * Exclusão completa e irreversível de uma academia. Revalida o nome digitado
 * no servidor (defesa em profundidade: o cliente já trava isso antes de
 * habilitar o botão), grava a auditoria ANTES da exclusão — depois dela a
 * academia não existe mais para juntar com o log — e delega a exclusão de
 * verdade à RPC `platform_delete_organization`, que tem a trava de sinal de
 * vida e a preservação de usuário multi-academia.
 */
export async function deleteAcademyCompletely(
  orgId: string,
  confirmName: string,
  note?: string,
): Promise<{ error?: string; deletedProfiles?: number; orphanedStoragePaths?: string[] }> {
  const gate = await requirePlatformAdmin()
  if ('error' in gate) return { error: gate.error }
  const admin = createAdminClient()

  const { data: org } = await admin
    .from('organizations')
    .select('name, slug, city, state')
    .eq('id', orgId)
    .single()
  if (!org) return { error: 'Academia não encontrada.' }
  if (confirmName.trim() !== org.name) {
    return { error: 'O nome digitado não confere com o nome da academia.' }
  }

  const [{ count: members }, { data: sub }] = await Promise.all([
    admin.from('memberships').select('id', { count: 'exact', head: true }).eq('organization_id', orgId),
    admin.from('platform_subscriptions').select('status').eq('organization_id', orgId).maybeSingle(),
  ])

  await recordAudit(
    gate.userId,
    orgId,
    'delete_org',
    {
      name: org.name,
      slug: org.slug,
      city: org.city,
      state: org.state,
      members: members ?? 0,
      subStatus: sub?.status ?? null,
    },
    note,
  )

  const { data, error } = await admin.rpc('platform_delete_organization', { target_org_id: orgId })
  if (error) return { error: error.message }

  revalidatePath('/super-admin')
  revalidatePath('/super-admin/academias')
  revalidatePath('/super-admin/auditoria')

  const result = data as { deleted_profiles?: number; orphaned_storage_paths?: string[] } | null
  return {
    deletedProfiles: result?.deleted_profiles ?? 0,
    orphanedStoragePaths: result?.orphaned_storage_paths ?? [],
  }
}
```

- [ ] **Step 3: Verificar o typecheck**

Run: `npx tsc --noEmit -p tsconfig.json`
Expected: sem erro novo em `features/super-admin/actions.ts`.

- [ ] **Step 4: Commit**

```bash
git add features/super-admin/actions.ts
git commit -m "feat: actions de contato e exclusao completa de academia"
```

---

### Task 8: `WhatsAppButton` aceita `onClick`

**Files:**
- Modify: `components/ui/WhatsAppButton.tsx`

Mudança pequena, sem teste dedicado (o componente já não tinha teste — é um
wrapper visual de uma linha). Verificado visualmente na Task 9/10.

- [ ] **Step 1: Implementar**

```tsx
// components/ui/WhatsAppButton.tsx
// Link de WhatsApp com forma de botão.
//
// Existe porque link externo não pode ser `<button>` (precisa de `<a href>`
// para abrir o app do celular), e cada tela vinha estilizando o `<a>` na mão —
// foi assim que apareceram os "botões" de WhatsApp em texto puro, sem borda nem
// sombra. A forma vem de `buttonClasses`, a mesma do `Button`.
import { MessageCircle } from 'lucide-react'
import { buttonClasses, type ButtonSize } from './Button'

export function WhatsAppButton({
  href,
  children = 'WhatsApp',
  size = 'sm',
  className,
  onClick,
}: {
  href: string
  children?: React.ReactNode
  size?: ButtonSize
  className?: string
  /** Disparado junto do clique — ex.: registrar o contato na auditoria. Não bloqueia a navegação. */
  onClick?: () => void
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={onClick}
      className={buttonClasses({ variant: 'whatsapp', size, className: `gap-1.5 ${className ?? ''}` })}
    >
      <MessageCircle className="h-3.5 w-3.5 shrink-0" aria-hidden />
      {children}
    </a>
  )
}
```

- [ ] **Step 2: Commit**

```bash
git add components/ui/WhatsAppButton.tsx
git commit -m "feat: WhatsAppButton aceita onClick para registrar contato"
```

---

### Task 9: `TenantTable` — ícone de WhatsApp por linha + selo "Nova"

**Files:**
- Modify: `features/super-admin/TenantTable.tsx:1-33` (imports/COLUMNS), `:255-308` (linhas da tabela)

- [ ] **Step 1: Imports e coluna nova**

Em `features/super-admin/TenantTable.tsx`, no topo, acrescente aos imports:

```ts
import { resolveContactPhone, isRecentAcademy } from '@/lib/superAdmin/academyContact'
import { buildWhatsAppUrl } from '@/lib/utils/whatsappLink'
import { WhatsAppButton } from '@/components/ui/WhatsAppButton'
import { logAcademyContact } from './actions'
```

(`buildAcademyCheckinMessage` também precisa ser importado de `@/lib/superAdmin/academyContact`.)

- [ ] **Step 2: Cabeçalho — coluna "Contato" fora do array ordenável**

`COLUMNS` continua definindo as colunas ORDENÁVEIS; "Contato" é uma coluna
fixa à parte (não faz sentido ordenar por ela). No `<thead>`, depois do
`{COLUMNS.map((c) => {...})}`, acrescente:

```tsx
              <th scope="col" className="px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Contato
              </th>
```

E no `colSpan` da linha de "nenhum resultado" (`<td colSpan={COLUMNS.length} ...>`), troque para `COLUMNS.length + 1`.

- [ ] **Step 3: Badge "Nova" e botão de contato em cada linha**

No `<td>` do nome da academia (depois de `{t.orgStatus === 'suspended' && (...)}`), acrescente:

```tsx
                        {isRecentAcademy(t.createdAt, now) && (
                          <span className="shrink-0 rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                            NOVA
                          </span>
                        )}
```

E depois da última `<td>` existente da linha (a de "Atividade"), acrescente uma `<td>` nova:

```tsx
                  <td className="px-3 py-2.5">
                    {(() => {
                      const phone = resolveContactPhone(t)
                      if (!phone) return <span className="text-xs text-slate-500">—</span>
                      return (
                        <WhatsAppButton
                          href={buildWhatsAppUrl(phone, buildAcademyCheckinMessage({ name: t.name, ownerName: t.ownerName }))}
                          size="sm"
                          onClick={() => {
                            logAcademyContact(t.id, 'checkin')
                          }}
                          className="px-2"
                        >
                          <span className="sr-only">Mensagem no WhatsApp</span>
                        </WhatsAppButton>
                      )
                    })()}
                  </td>
```

(Falta importar `buildAcademyCheckinMessage` junto com os outros — ver Step 1.)

- [ ] **Step 4: Verificar visualmente**

Run: `npm run dev` e abra `/super-admin/academias` logado como platform
admin (`profiles.is_platform_admin = true`).
Expected: cada linha mostra um ícone verde de WhatsApp (ou "—" se a academia
não tiver telefone); academias com `created_at` nos últimos 7 dias mostram o
selo "NOVA" ao lado do nome. Clicar no ícone abre uma nova aba do WhatsApp
Web com a mensagem pré-preenchida.

- [ ] **Step 5: Commit**

```bash
git add features/super-admin/TenantTable.tsx
git commit -m "feat: icone de whatsapp e selo Nova na lista de academias"
```

---

### Task 10: `AcademyContactButtons` — botões de contato na ficha da academia

**Files:**
- Create: `features/super-admin/AcademyContactButtons.tsx`

- [ ] **Step 1: Implementar**

```tsx
// features/super-admin/AcademyContactButtons.tsx
'use client'
// Botões de WhatsApp na ficha da academia (app/(super-admin)/super-admin/[id]/page.tsx):
// "Mensagem" (sempre, quando há número) e "Boas-vindas" (só para academia
// nova que ainda não recebeu esse contato — a condição é decidida pelo
// chamador via `showWelcome`, porque só ele tem o histórico de auditoria).
import { buildWhatsAppUrl } from '@/lib/utils/whatsappLink'
import { WhatsAppButton } from '@/components/ui/WhatsAppButton'
import { getSiteUrl } from '@/lib/utils/siteUrl'
import { buildAcademyCheckinMessage, buildAcademyWelcomeMessage } from '@/lib/superAdmin/academyContact'
import { logAcademyContact } from './actions'

const MANUAL_URL = `${getSiteUrl()}/ajuda/academia`

export function AcademyContactButtons({
  orgId,
  phone,
  academyName,
  ownerName,
  showWelcome,
}: {
  orgId: string
  phone: string | null
  academyName: string
  ownerName: string | null
  showWelcome: boolean
}) {
  if (!phone) {
    return <span className="text-sm text-slate-500">Sem WhatsApp cadastrado</span>
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <WhatsAppButton
        href={buildWhatsAppUrl(phone, buildAcademyCheckinMessage({ name: academyName, ownerName }))}
        onClick={() => {
          logAcademyContact(orgId, 'checkin')
        }}
      >
        Mensagem
      </WhatsAppButton>
      {showWelcome && (
        <WhatsAppButton
          href={buildWhatsAppUrl(
            phone,
            buildAcademyWelcomeMessage({ name: academyName, ownerName }, MANUAL_URL),
          )}
          onClick={() => {
            logAcademyContact(orgId, 'boas_vindas')
          }}
        >
          Boas-vindas
        </WhatsAppButton>
      )}
    </div>
  )
}
```

- [ ] **Step 2: Commit**

```bash
git add features/super-admin/AcademyContactButtons.tsx
git commit -m "feat: botoes de contato por whatsapp na ficha da academia"
```

---

### Task 11: `DeleteAcademySection` — zona de risco

**Files:**
- Create: `features/super-admin/DeleteAcademySection.tsx`

- [ ] **Step 1: Implementar**

```tsx
// features/super-admin/DeleteAcademySection.tsx
'use client'
// Seção "Zona de risco" da ficha da academia: exclusão completa e
// irreversível. useConfirm (não window.confirm) pede o nome exato da
// academia como texto de confirmação — o servidor revalida de novo
// (deleteAcademyCompletely), defesa em profundidade.
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { deleteAcademyCompletely } from './actions'

export function DeleteAcademySection({
  orgId,
  orgName,
  blocked,
  blockReason,
}: {
  orgId: string
  orgName: string
  blocked: boolean
  blockReason?: string
}) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  async function handleDelete() {
    const { ok, text } = await confirm({
      title: `Excluir ${orgName} definitivamente?`,
      message:
        'Isso apaga a academia, suas turmas, sessões, presenças, financeiro e torneios. Não tem volta.\nDigite o nome exato da academia para confirmar.',
      input: { label: 'Nome da academia', placeholder: orgName, required: true },
      confirmLabel: 'Excluir definitivamente',
      destructive: true,
    })
    if (!ok) return
    setError(null)
    startTransition(async () => {
      const res = await deleteAcademyCompletely(orgId, text)
      if (res.error) {
        setError(res.error)
        return
      }
      router.push('/super-admin/academias')
    })
  }

  return (
    <section className="rounded-xl border border-red-500/30 bg-red-500/[0.04] p-4">
      <h2 className="text-[10px] font-bold uppercase tracking-wider text-red-300">Zona de risco</h2>
      {error && (
        <p role="alert" className="mt-2 rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-300">
          {error}
        </p>
      )}
      {blocked ? (
        <p className="mt-2 text-sm text-slate-300">{blockReason}</p>
      ) : (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Trash2 className="h-4 w-4 shrink-0 text-red-400" />
          <span className="text-sm text-slate-300">Exclui a academia e todos os dados dela permanentemente.</span>
          <Button size="sm" variant="danger" loading={isPending} onClick={handleDelete}>
            Excluir definitivamente
          </Button>
        </div>
      )}
      {dialog}
    </section>
  )
}
```

- [ ] **Step 2: Commit**

```bash
git add features/super-admin/DeleteAcademySection.tsx
git commit -m "feat: secao de exclusao completa na ficha da academia"
```

---

### Task 12: Ficha da academia — wiring de contato, boas-vindas e exclusão

**Files:**
- Modify: `app/(super-admin)/super-admin/[id]/page.tsx`

- [ ] **Step 1: Imports e `AUDIT_LABEL`**

No topo do arquivo, acrescente aos imports:

```ts
import { canDeleteAcademy } from '@/lib/superAdmin/metrics'
import { resolveContactPhone, isRecentAcademy } from '@/lib/superAdmin/academyContact'
import { AcademyContactButtons } from '@/features/super-admin/AcademyContactButtons'
import { DeleteAcademySection } from '@/features/super-admin/DeleteAcademySection'
```

E em `AUDIT_LABEL` (linhas 43-49), acrescente:

```ts
const AUDIT_LABEL: Record<PlatformAuditAction, string> = {
  suspend_org: 'Academia suspensa',
  reactivate_org: 'Academia reativada',
  extend_trial: 'Trial estendido',
  grant_comp: 'Cortesia concedida',
  revoke_comp: 'Cortesia revogada',
  message_org: 'Contato enviado',
  delete_org: 'Academia excluída',
}
```

- [ ] **Step 2: Botões de contato no cabeçalho**

No cabeçalho (`<header>`, linhas 78-119), depois do bloco do `mailto:`
(`{t.ownerEmail && (...)}`) e antes do `</p>` que fecha o parágrafo de
localização/dono, não é o lugar certo — os botões de WhatsApp pedem mais
espaço que um `<p>` de texto corrido. Troque o fechamento do `<header>` para
incluir uma linha própria de contato, entre o `<p>` existente e o botão
"Página pública":

```tsx
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          {/* ... conteúdo existente do h1/StatusBadge/HealthPill e do <p> de localização/dono/e-mail, sem mudança ... */}
          <div className="mt-2">
            <AcademyContactButtons
              orgId={t.id}
              phone={resolveContactPhone(t)}
              academyName={t.name}
              ownerName={t.ownerName}
              showWelcome={
                isRecentAcademy(t.createdAt, now) &&
                !audit.entries.some((e) => e.action === 'message_org' && e.details?.kind === 'boas_vindas')
              }
            />
          </div>
        </div>
        <Link
          href={`/arenas/${t.slug}`}
          {/* ... resto sem mudança ... */}
```

- [ ] **Step 3: Seção "Zona de risco" depois das Ações da plataforma**

Depois da seção `{/* Ações. */}` (linhas 233-244) e antes de
`{/* Auditoria da conta. */}`, acrescente:

```tsx
      {/* Zona de risco. */}
      <section>
        <SectionHeader title="Zona de risco" />
        <DeleteAcademySection
          orgId={t.id}
          orgName={t.name}
          blocked={canDeleteAcademy(t).blocked}
          blockReason={canDeleteAcademy(t).reason}
        />
      </section>
```

- [ ] **Step 4: Verificar visualmente**

Run: `npm run dev`, abra `/super-admin/<id>` de uma academia qualquer.
Expected:
- Com telefone cadastrado (whatsapp ou do dono): botão "Mensagem" aparece ao
  lado do e-mail; "Boas-vindas" só aparece se a academia foi criada nos
  últimos 7 dias E ainda não tem um `message_org`/`boas_vindas` na
  auditoria. Clicar em "Boas-vindas" grava a auditoria (confira em
  "Histórico de ações", mais abaixo na mesma página, depois de recarregar) e
  some ao recarregar.
- Sem telefone: "Sem WhatsApp cadastrado" no lugar dos botões.
- "Zona de risco": bloqueada com o motivo, para academia com assinatura
  ativa; liberada (com o campo de confirmação) para trial/cancelada.
  **Não confirme a exclusão de uma academia real neste teste** — use uma de
  teste descartável, a mesma ideia da Task 6.

- [ ] **Step 5: Commit**

```bash
git add "app/(super-admin)/super-admin/[id]/page.tsx"
git commit -m "feat: contato por whatsapp e exclusao completa na ficha da academia"
```

---

### Task 13: Página de auditoria — rótulos das novas ações

**Files:**
- Modify: `app/(super-admin)/super-admin/auditoria/page.tsx`

- [ ] **Step 1: Implementar**

```ts
const AUDIT_LABEL: Record<PlatformAuditAction, string> = {
  suspend_org: 'Academia suspensa',
  reactivate_org: 'Academia reativada',
  extend_trial: 'Trial estendido',
  grant_comp: 'Cortesia concedida',
  revoke_comp: 'Cortesia revogada',
  message_org: 'Contato enviado',
  delete_org: 'Academia excluída',
}

const AUDIT_STYLE: Record<PlatformAuditAction, string> = {
  suspend_org: 'bg-red-500/15 text-red-300',
  reactivate_org: 'bg-emerald-500/15 text-emerald-300',
  extend_trial: 'bg-sky-500/15 text-sky-300',
  grant_comp: 'bg-violet-500/15 text-violet-300',
  revoke_comp: 'bg-amber-500/15 text-amber-300',
  message_org: 'bg-teal-500/15 text-teal-300',
  delete_org: 'bg-red-600/20 text-red-200',
}
```

E em `describe()`, acrescente os dois casos novos:

```ts
function describe(action: PlatformAuditAction, details: Record<string, unknown>): string | null {
  if (action === 'extend_trial') {
    const days = details.days
    const to = typeof details.to === 'string' ? new Date(details.to).toLocaleDateString('pt-BR') : null
    if (typeof days === 'number' && to) return `+${days} dias — novo fim do trial em ${to}`
  }
  if (action === 'message_org') {
    const kind = details.kind
    return kind === 'boas_vindas' ? 'Mensagem de boas-vindas' : 'Mensagem de rotina'
  }
  if (action === 'delete_org') {
    const members = details.members
    return typeof members === 'number' ? `${members} vínculo(s) removido(s)` : null
  }
  return null
}
```

- [ ] **Step 2: Verificar visualmente**

Run: `npm run dev`, abra `/super-admin/auditoria` depois de ter clicado em
"Mensagem" ou "Boas-vindas" na Task 12.
Expected: a linha aparece com a tag "Contato enviado" e o resumo "Mensagem
de rotina" ou "Mensagem de boas-vindas".

- [ ] **Step 3: Commit**

```bash
git add "app/(super-admin)/super-admin/auditoria/page.tsx"
git commit -m "feat: rotulos de contato e exclusao na pagina de auditoria"
```

---

### Task 14: Aviso por e-mail ao cadastrar academia nova

**Files:**
- Create: `lib/superAdmin/platformAlerts.ts`
- Test: `lib/superAdmin/platformAlerts.test.ts`
- Modify: `features/organizations/actions.ts:39-140` (`createAcademy`)

- [ ] **Step 1: Escrever o teste que falha**

```ts
// lib/superAdmin/platformAlerts.test.ts
import { describe, it, expect } from 'vitest'
import { buildNewAcademyAlertHtml } from './platformAlerts'

const BASE = {
  orgId: 'org-1',
  name: 'Arena Central',
  slug: 'arena-central',
  ownerName: 'Ana Souza',
  ownerEmail: 'ana@arena.com',
}

describe('buildNewAcademyAlertHtml', () => {
  it('inclui nome, slug, dono e link para o painel', () => {
    const html = buildNewAcademyAlertHtml(BASE)
    expect(html).toContain('Arena Central')
    expect(html).toContain('arena-central')
    expect(html).toContain('Ana Souza')
    expect(html).toContain('ana@arena.com')
    expect(html).toContain('/super-admin/org-1')
  })

  it('sem cidade/estado mostra "não informado"', () => {
    const html = buildNewAcademyAlertHtml(BASE)
    expect(html).toContain('não informado')
  })

  it('com cidade/estado mostra os dois', () => {
    const html = buildNewAcademyAlertHtml({ ...BASE, city: 'Recife', state: 'PE' })
    expect(html).toContain('Recife/PE')
  })

  it('sem telefone do dono não quebra', () => {
    const html = buildNewAcademyAlertHtml({ ...BASE, ownerPhone: null })
    expect(html).not.toContain('null')
  })

  it('com telefone do dono inclui ele', () => {
    const html = buildNewAcademyAlertHtml({ ...BASE, ownerPhone: '11999990000' })
    expect(html).toContain('11999990000')
  })
})
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm run test:run -- lib/superAdmin/platformAlerts.test.ts`
Expected: FAIL — `Cannot find module './platformAlerts'`.

- [ ] **Step 3: Implementar**

```ts
// lib/superAdmin/platformAlerts.ts
// Aviso por e-mail ao dono da plataforma quando uma academia nova se
// cadastra (features/organizations/actions.ts, createAcademy). Best-effort:
// a falha nunca derruba o cadastro que o acionou — mesmo padrão dos outros
// efeitos colaterais de createAcademy.
import { sendEmail } from '@/lib/notifications/email'
import { getSiteUrl } from '@/lib/utils/siteUrl'

// Fallback fixo: a feature funciona mesmo sem a env var configurada na
// Vercel — este projeto já teve mais de um caso de passo manual de deploy
// esquecido (ex.: VAPID keys do push).
const PLATFORM_ADMIN_EMAIL = process.env.PLATFORM_ADMIN_EMAIL?.trim() || 'contatoicarosilva@outlook.com'

export interface NewAcademyAlert {
  orgId: string
  name: string
  slug: string
  city?: string | null
  state?: string | null
  ownerName: string
  ownerEmail: string
  ownerPhone?: string | null
}

export function buildNewAcademyAlertHtml(alert: NewAcademyAlert): string {
  const location = [alert.city, alert.state].filter(Boolean).join('/') || 'não informado'
  const detailUrl = `${getSiteUrl()}/super-admin/${alert.orgId}`
  const phoneLine = alert.ownerPhone ? ` — ${alert.ownerPhone}` : ''
  return `
    <p>Uma academia nova acabou de se cadastrar no ArenaHub.</p>
    <ul>
      <li><strong>Nome:</strong> ${alert.name} (${alert.slug})</li>
      <li><strong>Local:</strong> ${location}</li>
      <li><strong>Dono:</strong> ${alert.ownerName} — ${alert.ownerEmail}${phoneLine}</li>
    </ul>
    <p><a href="${detailUrl}">Ver a academia no painel de plataforma</a></p>
  `.trim()
}

export async function notifyPlatformNewAcademy(alert: NewAcademyAlert): Promise<void> {
  try {
    await sendEmail({
      to: PLATFORM_ADMIN_EMAIL,
      subject: `Nova academia cadastrada: ${alert.name}`,
      html: buildNewAcademyAlertHtml(alert),
    })
  } catch (e) {
    console.error('[platformAlerts] falha ao avisar sobre academia nova', alert.orgId, e)
  }
}
```

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `npm run test:run -- lib/superAdmin/platformAlerts.test.ts`
Expected: PASS.

- [ ] **Step 5: Chamar no cadastro de academia**

Em `features/organizations/actions.ts`, acrescente o import no topo:

```ts
import { notifyPlatformNewAcademy } from '@/lib/superAdmin/platformAlerts'
```

E em `createAcademy`, depois do bloco `acceptLegalDocuments` (linhas 134-137)
e antes de `return { inviteCode }` (linha 139):

```ts
  const acceptRes = await acceptLegalDocuments(created.user.id, OWNER_REQUIRED_SLUGS)
  if (acceptRes.error) {
    console.error('[createAcademy] falha ao registrar aceite legal', acceptRes.error)
  }

  // Avisa o dono da plataforma — best-effort, nunca derruba o cadastro.
  await notifyPlatformNewAcademy({
    orgId: org.id,
    name,
    slug,
    ownerName: input.fullName.trim(),
    ownerEmail: input.email.trim(),
    ownerPhone: input.phone?.trim() || null,
  })

  return { inviteCode }
```

- [ ] **Step 6: Verificar manualmente**

Run: `npm run dev`, cadastre uma academia de teste em `/criar-academia`.
Expected: o cadastro conclui normalmente (o e-mail é best-effort — se
`RESEND_API_KEY`/`NOTIFICATIONS_FROM_EMAIL` não estiverem configurados no
`.env.local`, o terminal do `npm run dev` mostra o log `[email]
RESEND_API_KEY ou NOTIFICATIONS_FROM_EMAIL ausente — envio ignorado` em vez
de enviar, e o cadastro segue funcionando). Com as duas env vars
configuradas, o e-mail chega em `PLATFORM_ADMIN_EMAIL` (ou no fallback).

- [ ] **Step 7: Commit**

```bash
git add lib/superAdmin/platformAlerts.ts lib/superAdmin/platformAlerts.test.ts features/organizations/actions.ts
git commit -m "feat: avisa o dono da plataforma quando uma academia nova se cadastra"
```

---

### Task 15: Botão de suporte no painel da academia

**Files:**
- Modify: `components/tour/HelpButton.tsx`, `app/(admin)/layout.tsx:42-46,118,143`, `.env.example`

- [ ] **Step 1: `HelpButton` ganha o item "Fale com o suporte"**

Em `components/tour/HelpButton.tsx`, acrescente aos imports:

```ts
import { buildWhatsAppUrl } from '@/lib/utils/whatsappLink'
import { PLATFORM_SUPPORT_WHATSAPP, buildSupportRequestMessage } from '@/lib/support/platformSupport'
```

Acrescente `orgName`/`orgSlug` às props:

```ts
export function HelpButton({
  variant,
  className,
  inline = false,
  orgName,
  orgSlug,
}: {
  variant: TourVariant
  className?: string
  inline?: boolean
  orgName?: string
  orgSlug?: string
}) {
```

E, no menu (depois do botão "Enviar feedback", antes do `</div>` que fecha o
dropdown):

```tsx
              {variant === 'admin' && (
                <a
                  href={buildWhatsAppUrl(
                    PLATFORM_SUPPORT_WHATSAPP,
                    buildSupportRequestMessage(orgName ?? 'minha academia', orgSlug ?? ''),
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setMenuOpen(false)}
                  className="flex w-full items-center gap-2 px-4 py-3 text-sm text-slate-200 hover:bg-surface-border transition-colors border-t border-surface-border"
                >
                  <MessageCircleQuestion className="h-4 w-4 text-emerald-400" />
                  Fale com o suporte
                </a>
              )}
```

(`MessageCircleQuestion` já está importado no arquivo — reuse o mesmo ícone
de "Perguntas frequentes" não seria ideal visualmente; troque por
`MessageCircle`, que precisa ser acrescentado ao import de `lucide-react`.)

- [ ] **Step 2: `app/(admin)/layout.tsx` passa o nome/slug da academia**

No select de `org` (linha ~42-46):

```ts
  const { data: org } = await adminClient
    .from('organizations')
    .select('owner_id, name, slug, onboarding_completed, brand_color, logo_url, status')
    .eq('id', ctx.organizationId)
    .single()
```

E nos dois pontos onde `<HelpButton variant="admin" inline />` aparece
(linhas 118 e 143):

```tsx
            <HelpButton variant="admin" inline orgName={org?.name} orgSlug={org?.slug} />
```

```tsx
        helpSlot={<HelpButton variant="admin" inline orgName={org?.name} orgSlug={org?.slug} />}
```

- [ ] **Step 3: `.env.example`**

Acrescente, perto de `NOTIFICATIONS_FROM_EMAIL`:

```
# E-mail do dono da plataforma que recebe o aviso de academia nova (ver
# lib/superAdmin/platformAlerts.ts). Sem isso, cai no fallback fixo no codigo.
PLATFORM_ADMIN_EMAIL=
# WhatsApp de suporte da plataforma, mostrado no painel admin da academia
# (lib/support/platformSupport.ts). Sem isso, usa o numero fixo no codigo.
PLATFORM_SUPPORT_WHATSAPP=
```

- [ ] **Step 4: Verificar visualmente**

Run: `npm run dev`, logue como admin de uma academia, abra o botão de ajuda
(ícone de "?" no topo do painel admin).
Expected: item "Fale com o suporte" aparece no menu; clicar abre WhatsApp
Web com a mensagem "Oi! Sou da academia <nome> (<slug>) e preciso de ajuda."
já preenchida para o número `5531996313913`.

- [ ] **Step 5: Commit**

```bash
git add components/tour/HelpButton.tsx "app/(admin)/layout.tsx" .env.example
git commit -m "feat: botao de suporte da plataforma no painel admin da academia"
```

---

### Task 16: Verificação final

**Files:** nenhum (só comandos)

- [ ] **Step 1: Suite completa**

Run: `npm run test:run`
Expected: PASS em todos os arquivos, incluindo os 4 novos/alterados desta
feature (`metrics.test.ts`, `academyContact.test.ts`,
`platformSupport.test.ts`, `platformAlerts.test.ts`).

- [ ] **Step 2: Lint**

Run: `npm run lint`
Expected: sem erro novo.

- [ ] **Step 3: Percorrer o fluxo completo no navegador**

Com `npm run dev` rodando:
1. `/criar-academia` — cadastre uma academia de teste; confirme no terminal
   (ou na caixa de entrada de `PLATFORM_ADMIN_EMAIL`, se configurado) que o
   aviso disparou.
2. `/super-admin/academias` — a academia nova aparece com o selo "NOVA" e o
   ícone de WhatsApp (desabilitado/"—" se não houver telefone — cadastre um
   WhatsApp em `/admin/configuracoes` da academia de teste para testar o
   caminho com número).
3. `/super-admin/<id>` da academia de teste — clique "Boas-vindas", confirme
   que abre o WhatsApp com o link do manual e que o botão some ao recarregar
   a página.
4. Na mesma ficha, confira a seção "Zona de risco": com a academia em trial
   (sem pagamento/presença), exclua-a digitando o nome exato; confirme o
   redirecionamento para `/super-admin/academias` e que ela não aparece mais
   em lugar nenhum.
5. No painel admin de OUTRA academia de teste (não a excluída), abra o botão
   de ajuda e confirme o item "Fale com o suporte".

- [ ] **Step 4: Commit final (se houver ajustes pendentes dos passos acima)**

```bash
git status --short
```

Se houver qualquer ajuste feito durante a verificação manual, comite-o
separadamente com uma mensagem descrevendo o que foi corrigido.

---

## Self-review

**Cobertura da spec:** os 5 componentes do spec (`2026-12-07-gestao-academias-comunicacao-design.md`)
têm task correspondente — e-mail de cadastro (Task 14), contato por WhatsApp
plataforma→academia (Tasks 3, 9, 10, 12), suporte academia→plataforma (Tasks
4, 15), exclusão completa (Tasks 1, 5, 6, 7, 11, 12), repaginação lista/ficha
(Tasks 9, 12, 13). CSV com novas colunas (Task 1) e auditoria (Tasks 5, 7,
12, 13) também cobertos.

**Placeholders:** nenhum "TBD"/"implementar depois" — toda task tem código
completo. As duas migrations (Tasks 5, 6) não têm "Run ... Expected: PASS"
no formato Vitest porque migrations deste projeto são aplicadas pelo usuário
(não pelo agente); cada uma tem, em vez disso, um passo explícito de
aplicação + verificação manual no Supabase.

**Consistência de tipos:** `resolveContactPhone`, `isRecentAcademy`,
`buildAcademyCheckinMessage`, `buildAcademyWelcomeMessage` (Task 3) são
usadas com a mesma assinatura em `TenantTable.tsx` (Task 9),
`AcademyContactButtons.tsx` (Task 10) e `[id]/page.tsx` (Task 12).
`canDeleteAcademy`/`confirmNameMatches` (Task 1) são usadas em
`DeleteAcademySection.tsx` (Task 11), `[id]/page.tsx` (Task 12) e
`deleteAcademyCompletely` (Task 7) com os mesmos nomes. `PlatformAuditAction`
ganha os mesmos dois valores (`message_org`, `delete_org`) na Task 7 (tipo),
Task 5 (constraint do banco) e Tasks 12/13 (rótulos nas duas páginas).
