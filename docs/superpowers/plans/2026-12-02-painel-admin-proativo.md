# Painel do admin proativo — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/admin/dashboard` ganha um checklist de implantação (só enquanto a academia
está se configurando), uma fila unificada "Precisa de você", day use entrando na agenda
de hoje e um card de "horários vagos" com link pronto pra compartilhar.

**Architecture:** Lógica pura e testável em `lib/painel/` (o que fica pronto, o que entra
na fila, quantas vagas sobram) separada das consultas Supabase em `features/painel/`
(que só buscam contagens e montam o input da lógica pura) e dos componentes de UI. O
`DayTimeline` existente ganha um campo `kind`/`href` em vez de um componente novo —
turma e day use viram o mesmo tipo de item, só com rótulo e link diferentes.

**Tech Stack:** Next.js 14 Server Components, Supabase (`createAdminClient`), Vitest.

**Spec:** [docs/superpowers/specs/2026-12-02-painel-admin-proativo-design.md](../specs/2026-12-02-painel-admin-proativo-design.md)

**Decisões de implementação que refinam o spec** (achadas durante o planejamento, sem
mudar o comportamento combinado):
- `system_settings` é tabela chave/valor (`organization_id, key, value`), não colunas
  tipadas — não dá pra fazer `.select('day_use_sale_enabled')` direto. O card de
  "horários vagos" não precisa ler essa flag: se não há `dayuse_slots` ativos hoje, a
  consulta já devolve "sem vagas" sozinha, então o gate natural é "existe slot hoje?".
- A fila "Precisa de você" para o Wellhub usa uma consulta de CONTAGEM própria, não
  `getAppCheckinsForReview` (aquela função já busca e assina URL de comprovante de TODOS
  os check-ins dos últimos 30 dias — pesado demais só para contar).

---

### Task 1: Lógica pura do checklist de implantação

**Files:**
- Create: `lib/painel/setupChecklist.ts`
- Test: `lib/painel/setupChecklist.test.ts`

- [ ] **Step 1: Escrever o teste**

```ts
// lib/painel/setupChecklist.test.ts
import { describe, it, expect } from 'vitest'
import { buildSetupChecklist, isSetupComplete } from './setupChecklist'

describe('buildSetupChecklist', () => {
  const zeroCounts = { activeClasses: 0, sessionsGenerated: 0, activeStudents: 0, billingOptions: 0 }

  it('marca tudo como pendente quando as contagens são zero', () => {
    const items = buildSetupChecklist(zeroCounts)
    expect(items.every((i) => i.done === false)).toBe(true)
    expect(items).toHaveLength(5)
  })

  it('marca "criar turma" como feito quando há turma ativa', () => {
    const items = buildSetupChecklist({ ...zeroCounts, activeClasses: 1 })
    expect(items.find((i) => i.id === 'turma')?.done).toBe(true)
  })

  it('"convidar alunos" e "cadastrar alunos" dependem da mesma contagem de alunos', () => {
    const items = buildSetupChecklist({ ...zeroCounts, activeStudents: 3 })
    expect(items.find((i) => i.id === 'alunos')?.done).toBe(true)
    expect(items.find((i) => i.id === 'convite')?.done).toBe(true)
  })

  it('cada item tem um href pra onde resolver', () => {
    const items = buildSetupChecklist(zeroCounts)
    for (const item of items) expect(item.href.startsWith('/admin/')).toBe(true)
  })
})

describe('isSetupComplete', () => {
  it('é falso se algum item está pendente', () => {
    const items = buildSetupChecklist({ ...zeroCounts, activeClasses: 1 })
    expect(isSetupComplete(items)).toBe(false)
  })

  it('é verdadeiro quando todas as contagens batem', () => {
    const items = buildSetupChecklist({
      activeClasses: 1,
      sessionsGenerated: 1,
      activeStudents: 1,
      billingOptions: 1,
    })
    expect(isSetupComplete(items)).toBe(true)
  })
})
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm run test:run -- lib/painel/setupChecklist.test.ts`
Expected: FAIL — `Cannot find module './setupChecklist'`.

- [ ] **Step 3: Implementar**

```ts
// lib/painel/setupChecklist.ts
// O que falta pra uma academia nova terminar de se configurar. Puro: quem
// chama já trouxe as contagens prontas do banco.

export interface SetupChecklistCounts {
  activeClasses: number
  sessionsGenerated: number
  activeStudents: number
  billingOptions: number
}

export interface SetupChecklistItem {
  id: string
  label: string
  href: string
  done: boolean
}

export function buildSetupChecklist(counts: SetupChecklistCounts): SetupChecklistItem[] {
  return [
    {
      id: 'turma',
      label: 'Criar a primeira turma',
      href: '/admin/grade/nova-turma',
      done: counts.activeClasses > 0,
    },
    {
      id: 'grade',
      label: 'Gerar a grade da semana',
      href: '/admin/grade',
      done: counts.sessionsGenerated > 0,
    },
    {
      id: 'alunos',
      label: 'Cadastrar alunos',
      href: '/admin/alunos',
      done: counts.activeStudents > 0,
    },
    {
      id: 'planos',
      label: 'Definir valores de plano',
      href: '/admin/financeiro/planos',
      done: counts.billingOptions > 0,
    },
    {
      // Mesma condição de "alunos" de propósito: convidar só faz sentido
      // depois de ter alguém cadastrado pra convidar.
      id: 'convite',
      label: 'Convidar alunos pro app',
      href: '/admin/equipe',
      done: counts.activeStudents > 0,
    },
  ]
}

export function isSetupComplete(items: SetupChecklistItem[]): boolean {
  return items.every((item) => item.done)
}
```

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `npm run test:run -- lib/painel/setupChecklist.test.ts`
Expected: PASS — 6 testes.

- [ ] **Step 5: Commit**

```bash
git add lib/painel/setupChecklist.ts lib/painel/setupChecklist.test.ts
git commit -m "feat: logica pura do checklist de implantacao da arena"
```

---

### Task 2: Consulta e componente do checklist

**Files:**
- Create: `features/painel/setupChecklistQuery.ts`
- Create: `features/painel/SetupChecklist.tsx`

- [ ] **Step 1: Criar a consulta**

```ts
// features/painel/setupChecklistQuery.ts
import type { createAdminClient } from '@/lib/supabase/server'
import { buildSetupChecklist, isSetupComplete, type SetupChecklistItem } from '@/lib/painel/setupChecklist'

type AdminClient = ReturnType<typeof createAdminClient>

export interface SetupChecklistData {
  items: SetupChecklistItem[]
  complete: boolean
}

export async function getSetupChecklist(
  client: AdminClient,
  orgId: string,
): Promise<SetupChecklistData> {
  const [
    { count: activeClasses },
    { count: sessionsGenerated },
    { count: activeStudents },
    { count: billingOptions },
  ] = await Promise.all([
    client.from('classes').select('id', { count: 'exact', head: true })
      .eq('organization_id', orgId).eq('is_active', true),
    client.from('class_sessions').select('id', { count: 'exact', head: true })
      .eq('organization_id', orgId),
    client.from('memberships').select('id', { count: 'exact', head: true })
      .eq('organization_id', orgId).eq('role', 'student').is('archived_at', null),
    client.from('plan_billing_options').select('id', { count: 'exact', head: true })
      .eq('organization_id', orgId).eq('is_enabled', true),
  ])

  const items = buildSetupChecklist({
    activeClasses: activeClasses ?? 0,
    sessionsGenerated: sessionsGenerated ?? 0,
    activeStudents: activeStudents ?? 0,
    billingOptions: billingOptions ?? 0,
  })
  return { items, complete: isSetupComplete(items) }
}
```

- [ ] **Step 2: Criar o componente**

```tsx
// features/painel/SetupChecklist.tsx
import Link from 'next/link'
import { CheckCircle2, Circle } from 'lucide-react'
import type { SetupChecklistItem } from '@/lib/painel/setupChecklist'

export function SetupChecklist({ items }: { items: SetupChecklistItem[] }) {
  return (
    <div className="glass rounded-2xl border border-white/[0.07] p-4">
      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
        Implantação da arena
      </p>
      <ul className="mt-3 space-y-2">
        {items.map((item) => (
          <li key={item.id}>
            <Link
              href={item.href}
              className="flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2.5 transition-all hover:-translate-y-0.5 hover:border-brand-600/40"
            >
              {item.done ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <Circle className="h-4 w-4 shrink-0 text-slate-500" />
              )}
              <span
                className={
                  item.done
                    ? 'text-sm text-slate-500 line-through'
                    : 'text-sm font-semibold text-slate-200'
                }
              >
                {item.label}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
```

- [ ] **Step 3: Checar tipos**

Run: `npx tsc --noEmit`
Expected: sem erro novo nos dois arquivos.

- [ ] **Step 4: Commit**

```bash
git add features/painel/setupChecklistQuery.ts features/painel/SetupChecklist.tsx
git commit -m "feat: consulta e componente do checklist de implantacao"
```

---

### Task 3: Lógica pura da fila "Precisa de você"

**Files:**
- Create: `lib/painel/attentionQueue.ts`
- Test: `lib/painel/attentionQueue.test.ts`

- [ ] **Step 1: Escrever o teste**

```ts
// lib/painel/attentionQueue.test.ts
import { describe, it, expect } from 'vitest'
import { buildAttentionSignals, totalAttentionCount } from './attentionQueue'

describe('buildAttentionSignals', () => {
  const zero = { trialsPending: 0, dayUseReceiptsToReview: 0, wellhubChecksToReview: 0, dayUseUnpaid: 0 }

  it('não lista nenhum sinal quando tudo está em zero', () => {
    expect(buildAttentionSignals(zero)).toEqual([])
  })

  it('lista só os sinais com contagem maior que zero', () => {
    const signals = buildAttentionSignals({ ...zero, wellhubChecksToReview: 2 })
    expect(signals).toHaveLength(1)
    expect(signals[0].id).toBe('wellhub')
    expect(signals[0].count).toBe(2)
  })

  it('cada sinal tem um href pra onde resolver', () => {
    const signals = buildAttentionSignals({ ...zero, dayUseReceiptsToReview: 1, dayUseUnpaid: 1 })
    for (const signal of signals) expect(signal.href.startsWith('/admin/')).toBe(true)
  })
})

describe('totalAttentionCount', () => {
  it('soma os quatro sinais, incluindo experimentais', () => {
    expect(totalAttentionCount({
      trialsPending: 2,
      dayUseReceiptsToReview: 1,
      wellhubChecksToReview: 0,
      dayUseUnpaid: 3,
    })).toBe(6)
  })
})
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm run test:run -- lib/painel/attentionQueue.test.ts`
Expected: FAIL — `Cannot find module './attentionQueue'`.

- [ ] **Step 3: Implementar**

```ts
// lib/painel/attentionQueue.ts
// Sinais de pendência operacional que já existem espalhados em telas próprias
// (day use, Wellhub), resumidos numa fila só no dashboard. Puro: quem chama já
// trouxe as contagens prontas do banco.
//
// "Aulas experimentais pendentes" não vira um `AttentionSignal` aqui — ela já
// tem cards com Confirmar/Excluir no dashboard, e resumir isso numa linha de
// contagem perderia a ação direta. `trialsPending` entra só na soma do total.

export interface AttentionSignalCounts {
  trialsPending: number
  dayUseReceiptsToReview: number
  wellhubChecksToReview: number
  dayUseUnpaid: number
}

export interface AttentionSignal {
  id: string
  label: string
  count: number
  href: string
}

export function buildAttentionSignals(counts: AttentionSignalCounts): AttentionSignal[] {
  const all: AttentionSignal[] = [
    {
      id: 'dayuse-receipts',
      label: 'Comprovante de day use a conferir',
      count: counts.dayUseReceiptsToReview,
      href: '/admin/grade/dayuse',
    },
    {
      id: 'wellhub',
      label: 'Check-in Wellhub a conferir',
      count: counts.wellhubChecksToReview,
      href: '/admin/wellhub',
    },
    {
      id: 'dayuse-unpaid',
      label: 'Day use confirmado sem pagamento',
      count: counts.dayUseUnpaid,
      href: '/admin/grade/dayuse',
    },
  ]
  return all.filter((signal) => signal.count > 0)
}

export function totalAttentionCount(counts: AttentionSignalCounts): number {
  return (
    counts.trialsPending
    + counts.dayUseReceiptsToReview
    + counts.wellhubChecksToReview
    + counts.dayUseUnpaid
  )
}
```

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `npm run test:run -- lib/painel/attentionQueue.test.ts`
Expected: PASS — 4 testes.

- [ ] **Step 5: Commit**

```bash
git add lib/painel/attentionQueue.ts lib/painel/attentionQueue.test.ts
git commit -m "feat: logica pura da fila precisa de voce"
```

---

### Task 4: Consulta e componente da fila "Precisa de você"

**Files:**
- Create: `features/painel/attentionQueueQuery.ts`
- Create: `features/painel/AttentionQueue.tsx`

- [ ] **Step 1: Criar a consulta**

```ts
// features/painel/attentionQueueQuery.ts
import type { createAdminClient } from '@/lib/supabase/server'
import { buildAttentionSignals, totalAttentionCount, type AttentionSignal } from '@/lib/painel/attentionQueue'

type AdminClient = ReturnType<typeof createAdminClient>

export interface AttentionQueueData {
  signals: AttentionSignal[]
  total: number
}

/**
 * `input.trialsPending` vem de fora (o dashboard já busca `trial_bookings`
 * pendentes para os cards com Confirmar/Excluir) — não refaz a consulta aqui,
 * só soma no total.
 */
export async function getAttentionQueue(
  client: AdminClient,
  input: { orgId: string; trialsPending: number },
): Promise<AttentionQueueData> {
  const [
    { count: dayUseReceiptsToReview },
    { count: wellhubChecksToReview },
    { count: dayUseUnpaid },
  ] = await Promise.all([
    client.from('dayuse_bookings')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', input.orgId)
      .eq('status', 'pending_payment')
      .not('receipt_uploaded_at', 'is', null),
    client.from('checkins')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', input.orgId)
      .eq('validation', 'app')
      .eq('receipt_status', 'review'),
    client.from('payments')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', input.orgId)
      .eq('status', 'pending')
      .eq('gateway', 'on_site')
      .not('dayuse_booking_id', 'is', null),
  ])

  const counts = {
    trialsPending: input.trialsPending,
    dayUseReceiptsToReview: dayUseReceiptsToReview ?? 0,
    wellhubChecksToReview: wellhubChecksToReview ?? 0,
    dayUseUnpaid: dayUseUnpaid ?? 0,
  }
  return {
    signals: buildAttentionSignals(counts),
    total: totalAttentionCount(counts),
  }
}
```

- [ ] **Step 2: Criar o componente**

Renderiza só os sinais genéricos (os cards de experimental continuam como já estão
hoje no `page.tsx` — ver Task 8).

```tsx
// features/painel/AttentionQueue.tsx
import Link from 'next/link'
import { Receipt, ShieldAlert, CircleDollarSign } from 'lucide-react'
import type { AttentionSignal } from '@/lib/painel/attentionQueue'

const ICONS: Record<string, typeof Receipt> = {
  'dayuse-receipts': Receipt,
  wellhub: ShieldAlert,
  'dayuse-unpaid': CircleDollarSign,
}

export function AttentionQueue({ signals }: { signals: AttentionSignal[] }) {
  if (signals.length === 0) return null

  return (
    <div className="space-y-2">
      {signals.map((signal) => {
        const Icon = ICONS[signal.id] ?? Receipt
        return (
          <Link
            key={signal.id}
            href={signal.href}
            className="glass flex items-center justify-between gap-3 rounded-2xl border border-white/[0.07] p-3.5 transition-all hover:-translate-y-0.5 hover:border-brand-600/40"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-300">
                <Icon className="h-4 w-4" />
              </span>
              <span className="truncate text-sm font-medium text-white">{signal.label}</span>
            </div>
            <span className="shrink-0 rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-300">
              {signal.count}
            </span>
          </Link>
        )
      })}
    </div>
  )
}
```

- [ ] **Step 3: Checar tipos**

Run: `npx tsc --noEmit`
Expected: sem erro novo nos dois arquivos.

- [ ] **Step 4: Commit**

```bash
git add features/painel/attentionQueueQuery.ts features/painel/AttentionQueue.tsx
git commit -m "feat: consulta e componente da fila precisa de voce"
```

---

### Task 5: Lógica pura de vagas livres

**Files:**
- Create: `lib/painel/openSlots.ts`
- Test: `lib/painel/openSlots.test.ts`

- [ ] **Step 1: Escrever o teste**

```ts
// lib/painel/openSlots.test.ts
import { describe, it, expect } from 'vitest'
import { totalFreeSpots } from './openSlots'

describe('totalFreeSpots', () => {
  it('é zero sem nenhum slot', () => {
    expect(totalFreeSpots([])).toBe(0)
  })

  it('soma a capacidade livre de cada slot', () => {
    const slots = [
      { slotId: 'a', capacity: 8, occupied: 3 },
      { slotId: 'b', capacity: 4, occupied: 4 },
      { slotId: 'c', capacity: 6, occupied: 0 },
    ]
    expect(totalFreeSpots(slots)).toBe(5 + 0 + 6)
  })

  it('nunca soma negativo mesmo se ocupado passar da capacidade', () => {
    const slots = [{ slotId: 'a', capacity: 4, occupied: 6 }]
    expect(totalFreeSpots(slots)).toBe(0)
  })
})
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm run test:run -- lib/painel/openSlots.test.ts`
Expected: FAIL — `Cannot find module './openSlots'`.

- [ ] **Step 3: Implementar**

```ts
// lib/painel/openSlots.ts
// Quantas vagas de day use sobram hoje, pra oferecer "compartilhar o link".
// Puro: quem chama já trouxe capacidade e ocupação de cada slot.

export interface SlotOccupancy {
  slotId: string
  capacity: number
  occupied: number
}

export function totalFreeSpots(slots: SlotOccupancy[]): number {
  return slots.reduce((sum, slot) => sum + Math.max(0, slot.capacity - slot.occupied), 0)
}
```

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `npm run test:run -- lib/painel/openSlots.test.ts`
Expected: PASS — 3 testes.

- [ ] **Step 5: Commit**

```bash
git add lib/painel/openSlots.ts lib/painel/openSlots.test.ts
git commit -m "feat: logica pura de vagas livres de day use"
```

---

### Task 6: Consulta e card de "horários vagos hoje"

**Files:**
- Create: `features/painel/openSlotsQuery.ts`
- Create: `features/painel/OpenSlotsCard.tsx`

- [ ] **Step 1: Criar a consulta**

```ts
// features/painel/openSlotsQuery.ts
import type { createAdminClient } from '@/lib/supabase/server'
import { totalFreeSpots, type SlotOccupancy } from '@/lib/painel/openSlots'
import { buildWhatsAppShareUrl } from '@/lib/utils/whatsappLink'

type AdminClient = ReturnType<typeof createAdminClient>

export interface OpenSlotsData {
  freeSpots: number
  shareUrl: string
}

/**
 * `null` quando não há o que oferecer: sem slot ativo hoje (academia não usa
 * day use, ou não tem nada marcado hoje) ou sem vaga livre nenhuma. Não
 * precisa checar nenhuma flag de `system_settings` à parte — se não há slot,
 * não há o que compartilhar, ponto.
 */
export async function getOpenSlotsToday(
  client: AdminClient,
  input: { orgId: string; today: string },
): Promise<OpenSlotsData | null> {
  const { data: slotsRaw } = await client
    .from('dayuse_slots')
    .select('id, capacity, page_id')
    .eq('organization_id', input.orgId)
    .eq('date', input.today)
    .eq('is_active', true)
  const slots = (slotsRaw ?? []) as { id: string; capacity: number; page_id: string | null }[]
  if (slots.length === 0) return null

  const slotIds = slots.map((s) => s.id)
  const { data: bookingsRaw } = await client
    .from('dayuse_bookings')
    .select('slot_id, status, hold_until')
    .in('slot_id', slotIds)

  const now = Date.now()
  const occupiedBySlot = new Map<string, number>()
  for (const b of (bookingsRaw ?? []) as { slot_id: string; status: string; hold_until: string | null }[]) {
    const holdValid = b.hold_until ? new Date(b.hold_until).getTime() > now : false
    if (b.status === 'confirmed' || (b.status === 'pending_payment' && holdValid)) {
      occupiedBySlot.set(b.slot_id, (occupiedBySlot.get(b.slot_id) ?? 0) + 1)
    }
  }

  const occupancy: SlotOccupancy[] = slots.map((s) => ({
    slotId: s.id,
    capacity: s.capacity,
    occupied: occupiedBySlot.get(s.id) ?? 0,
  }))
  const freeSpots = totalFreeSpots(occupancy)
  if (freeSpots === 0) return null

  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://arenahub.website'
  const pageId = slots.find((s) => s.page_id)?.page_id ?? null

  let link = `${baseUrl}/d/${slots[0].id}`
  if (pageId) {
    const { data: page } = await client
      .from('dayuse_pages')
      .select('slug')
      .eq('id', pageId)
      .maybeSingle()
    if (page) link = `${baseUrl}/dayuse/${page.slug}`
  }

  const message = `Tem ${freeSpots} ${freeSpots === 1 ? 'vaga livre' : 'vagas livres'} de day use hoje! Reserve: ${link}`
  return { freeSpots, shareUrl: buildWhatsAppShareUrl(message) }
}
```

- [ ] **Step 2: Criar o componente**

```tsx
// features/painel/OpenSlotsCard.tsx
import { CalendarClock } from 'lucide-react'
import type { OpenSlotsData } from './openSlotsQuery'

export function OpenSlotsCard({ data }: { data: OpenSlotsData }) {
  return (
    <div className="glass rounded-2xl border border-white/[0.07] p-4">
      <div className="flex items-center gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-500/10 text-brand-300">
          <CalendarClock className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white">
            {data.freeSpots} {data.freeSpots === 1 ? 'vaga livre' : 'vagas livres'} de day use hoje
          </p>
          <p className="text-xs text-slate-400">Ainda dá tempo de preencher.</p>
        </div>
      </div>
      <a
        href={data.shareUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3 flex items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-brand-600 to-brand-700 px-4 py-2 text-sm font-semibold text-white transition-all hover:from-brand-500 hover:to-brand-600 active:scale-[0.98]"
      >
        Compartilhar link
      </a>
    </div>
  )
}
```

- [ ] **Step 3: Checar tipos**

Run: `npx tsc --noEmit`
Expected: sem erro novo nos dois arquivos.

- [ ] **Step 4: Commit**

```bash
git add features/painel/openSlotsQuery.ts features/painel/OpenSlotsCard.tsx
git commit -m "feat: consulta e card de horarios vagos de day use"
```

---

### Task 7: Day use na "Agenda de hoje"

**Files:**
- Modify: `features/painel/DayTimeline.tsx`
- Create: `features/painel/dayUseTodayQuery.ts`

`TimelineSession` ganha `kind` (pra mostrar um selo diferente de "KIDS") e `href` (pra
cada tipo de item linkar pro lugar certo — turma vai pra chamada, day use vai pra ficha
do slot).

- [ ] **Step 1: Atualizar o tipo e o JSX de `DayTimeline`**

Em `features/painel/DayTimeline.tsx`, troque a interface:

```ts
export interface TimelineSession {
  id: string
  className: string
  /** 'HH:MM:SS' ou 'HH:MM' — toMinutes() lê só as duas primeiras partes. */
  start: string
  end: string
  booked: number
  capacity: number
  kids: boolean
  kind: 'turma' | 'day_use'
  href: string
}
```

E troque o `<Link>` que hoje tem o href fixo:

```tsx
            <Link href={`/admin/grade/${session.id}`} className="group block">
```

por:

```tsx
            <Link href={session.href} className="group block">
```

E troque o rótulo da ação, que hoje é fixo:

```tsx
                    <span className="hidden sm:inline">Chamada</span>
```

por:

```tsx
                    <span className="hidden sm:inline">
                      {session.kind === 'turma' ? 'Chamada' : 'Ver'}
                    </span>
```

E, ao lado do badge `KIDS` existente, adicione o selo de day use. Troque:

```tsx
                      {session.kids && <Badge variant="kids">KIDS</Badge>}
```

por:

```tsx
                      {session.kids && <Badge variant="kids">KIDS</Badge>}
                      {session.kind === 'day_use' && (
                        <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold text-sky-300">
                          DAY USE
                        </span>
                      )}
```

- [ ] **Step 2: Criar a consulta de day use de hoje**

```ts
// features/painel/dayUseTodayQuery.ts
import type { createAdminClient } from '@/lib/supabase/server'
import type { TimelineSession } from './DayTimeline'

type AdminClient = ReturnType<typeof createAdminClient>

export async function getDayUseTimelineToday(
  client: AdminClient,
  input: { orgId: string; today: string },
): Promise<TimelineSession[]> {
  const { data: slotsRaw } = await client
    .from('dayuse_slots')
    .select('id, court, start_time, end_time, capacity')
    .eq('organization_id', input.orgId)
    .eq('date', input.today)
    .eq('is_active', true)
  const slots = (slotsRaw ?? []) as {
    id: string
    court: number
    start_time: string
    end_time: string
    capacity: number
  }[]
  if (slots.length === 0) return []

  const slotIds = slots.map((s) => s.id)
  const { data: bookingsRaw } = await client
    .from('dayuse_bookings')
    .select('slot_id, status, hold_until')
    .in('slot_id', slotIds)

  const now = Date.now()
  const bookedBySlot = new Map<string, number>()
  for (const b of (bookingsRaw ?? []) as { slot_id: string; status: string; hold_until: string | null }[]) {
    const holdValid = b.hold_until ? new Date(b.hold_until).getTime() > now : false
    if (b.status === 'confirmed' || (b.status === 'pending_payment' && holdValid)) {
      bookedBySlot.set(b.slot_id, (bookedBySlot.get(b.slot_id) ?? 0) + 1)
    }
  }

  return slots.map((s) => ({
    id: s.id,
    className: `Day use · Quadra ${s.court}`,
    start: s.start_time,
    end: s.end_time,
    booked: bookedBySlot.get(s.id) ?? 0,
    capacity: s.capacity,
    kids: false,
    kind: 'day_use' as const,
    href: `/admin/grade/dayuse/${s.id}`,
  }))
}
```

- [ ] **Step 3: Checar tipos**

Run: `npx tsc --noEmit`
Expected: aqui VAI aparecer erro em `app/(admin)/admin/dashboard/page.tsx`, porque o
`timeline` montado lá ainda não tem `kind`/`href` — normal, é resolvido no Task 8. Ignore
esse erro específico por enquanto; confira que não há erro em
`features/painel/DayTimeline.tsx` nem em `features/painel/dayUseTodayQuery.ts`.

- [ ] **Step 4: Commit**

```bash
git add features/painel/DayTimeline.tsx features/painel/dayUseTodayQuery.ts
git commit -m "feat: day use entra na agenda de hoje do painel"
```

---

### Task 8: Juntar tudo em `/admin/dashboard`

**Files:**
- Modify: `app/(admin)/admin/dashboard/page.tsx`

- [ ] **Step 1: Importar as peças novas**

No topo do arquivo, junto dos imports existentes:

```ts
import { getSetupChecklist } from '@/features/painel/setupChecklistQuery'
import { SetupChecklist } from '@/features/painel/SetupChecklist'
import { getAttentionQueue } from '@/features/painel/attentionQueueQuery'
import { AttentionQueue } from '@/features/painel/AttentionQueue'
import { getOpenSlotsToday } from '@/features/painel/openSlotsQuery'
import { OpenSlotsCard } from '@/features/painel/OpenSlotsCard'
import { getDayUseTimelineToday } from '@/features/painel/dayUseTodayQuery'
```

- [ ] **Step 2: Dar `kind`/`href` aos itens de turma e buscar os dados novos**

Troque o bloco inteiro abaixo (da declaração de `timeline` até a de `emptiest`), que
hoje é:

```ts
  const timeline: TimelineSession[] = sessions
    .map((s) => {
      const cls = Array.isArray(s.class) ? s.class[0] : s.class
      return {
        id: s.id,
        className: cls.name,
        start: cls.start_time,
        end: cls.end_time,
        booked: bookedBySession.get(s.id) ?? 0,
        capacity: cls.max_students,
        kids: cls.type === 'kids',
      }
    })
    .sort((a, b) => a.start.localeCompare(b.start))

  const dayBooked = timeline.reduce((sum, s) => sum + s.booked, 0)
  const dayCapacity = timeline.reduce((sum, s) => sum + s.capacity, 0)
  const byFill = [...timeline].sort(
    (a, b) => b.booked / (b.capacity || 1) - a.booked / (a.capacity || 1),
  )
  const fullest = byFill[0]
    ? { name: byFill[0].className, booked: byFill[0].booked, capacity: byFill[0].capacity }
    : null
  const emptiest = byFill.length > 1
    ? {
        name: byFill[byFill.length - 1].className,
        booked: byFill[byFill.length - 1].booked,
        capacity: byFill[byFill.length - 1].capacity,
      }
    : null
```

por (só a primeira linha e as duas que usavam `timeline` mudam, para `classTimeline` —
a "Ocupação de hoje" do painel continua sendo sobre TURMA, não muda de sentido com este
projeto):

```ts
  const classTimeline: TimelineSession[] = sessions
    .map((s) => {
      const cls = Array.isArray(s.class) ? s.class[0] : s.class
      return {
        id: s.id,
        className: cls.name,
        start: cls.start_time,
        end: cls.end_time,
        booked: bookedBySession.get(s.id) ?? 0,
        capacity: cls.max_students,
        kids: cls.type === 'kids',
        kind: 'turma' as const,
        href: `/admin/grade/${s.id}`,
      }
    })
    .sort((a, b) => a.start.localeCompare(b.start))

  const dayBooked = classTimeline.reduce((sum, s) => sum + s.booked, 0)
  const dayCapacity = classTimeline.reduce((sum, s) => sum + s.capacity, 0)
  const byFill = [...classTimeline].sort(
    (a, b) => b.booked / (b.capacity || 1) - a.booked / (a.capacity || 1),
  )
  const fullest = byFill[0]
    ? { name: byFill[0].className, booked: byFill[0].booked, capacity: byFill[0].capacity }
    : null
  const emptiest = byFill.length > 1
    ? {
        name: byFill[byFill.length - 1].className,
        booked: byFill[byFill.length - 1].booked,
        capacity: byFill[byFill.length - 1].capacity,
      }
    : null
```

Depois do bloco de `calendar` (que já faz `await`), busque os dados novos em paralelo —
o `trials` já existe mais acima, então pode entrar direto no `getAttentionQueue`:

```ts
  const [setupChecklist, attentionQueue, openSlots, dayUseTimeline] = await Promise.all([
    getSetupChecklist(adminClient, orgId!),
    getAttentionQueue(adminClient, { orgId: orgId!, trialsPending: trials.length }),
    getOpenSlotsToday(adminClient, { orgId: orgId!, today }),
    getDayUseTimelineToday(adminClient, { orgId: orgId!, today }),
  ])

  const timeline: TimelineSession[] = [...classTimeline, ...dayUseTimeline].sort(
    (a, b) => a.start.localeCompare(b.start),
  )
```

- [ ] **Step 3: Renderizar o checklist, logo depois do `AdminHero`**

Onde hoje está:

```tsx
      <Reveal step={0}>
        <AdminHero orgName={org?.name ?? 'Painel'} pulse={pulse} actions={heroActions} />
      </Reveal>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
```

Insira entre os dois:

```tsx
      {!setupChecklist.complete && (
        <Reveal step={1} as="section">
          <SetupChecklist items={setupChecklist.items} />
        </Reveal>
      )}

```

(Os `step={n}` dos `Reveal` abaixo deste ponto no arquivo precisam só continuar
crescentes — não precisa renumerar tudo com precisão, é só uma dica de ordem de
animação.)

- [ ] **Step 4: Substituir o card de experimentais pela fila "Precisa de você"**

Troque o bloco inteiro (da abertura `{trials.length > 0 && (` até o fechamento `)}`
correspondente), que hoje é:

```tsx
      {trials.length > 0 && (
        <Reveal step={7} as="section">
          <SectionHeader title="Aulas experimentais pendentes" href="/admin/alunos" linkLabel="ver alunos" />
          <div className="space-y-2">
            {trials.map((t) => (
              <Card key={t.id} glass className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-300">
                    <Sparkles className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-white">{t.name}</span>
                      <Badge variant="warning">Pendente</Badge>
                    </div>
                    <p className="truncate text-xs text-slate-400">{t.phone} · {t.email}</p>
                  </div>
                </div>
                <TrialCardActions trialId={t.id} />
              </Card>
            ))}
          </div>
        </Reveal>
      )}
```

por:

```tsx
      {attentionQueue.total > 0 && (
        <Reveal step={7} as="section">
          <SectionHeader title="Precisa de você" />
          <div className="space-y-2">
            <AttentionQueue signals={attentionQueue.signals} />
            {trials.map((t) => (
              <Card key={t.id} glass className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-300">
                    <Sparkles className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-white">{t.name}</span>
                      <Badge variant="warning">Pendente</Badge>
                    </div>
                    <p className="truncate text-xs text-slate-400">{t.phone} · {t.email}</p>
                  </div>
                </div>
                <TrialCardActions trialId={t.id} />
              </Card>
            ))}
          </div>
        </Reveal>
      )}
```

(A condição muda de `trials.length > 0` para `attentionQueue.total > 0`, que já é
verdadeira sempre que há experimental pendente — `trialsPending` entra na soma do
total em `getAttentionQueue`. O `import { SectionHeader }` perde o uso de
`href`/`linkLabel` aqui, mas continua sendo usado em outros pontos do arquivo — não
remova o import.)

- [ ] **Step 5: Adicionar o card de vagas na coluna Resumo**

Onde hoje está:

```tsx
            <OccupancyPanel
              booked={dayBooked}
              capacity={dayCapacity}
              fullest={fullest}
              emptiest={emptiest}
            />

            <div className="glass rounded-2xl border border-white/[0.07] p-4">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Ações rápidas
              </p>
```

Insira o card entre os dois:

```tsx
            <OccupancyPanel
              booked={dayBooked}
              capacity={dayCapacity}
              fullest={fullest}
              emptiest={emptiest}
            />

            {openSlots && <OpenSlotsCard data={openSlots} />}

            <div className="glass rounded-2xl border border-white/[0.07] p-4">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Ações rápidas
              </p>
```

- [ ] **Step 6: Checar tipos**

Run: `npx tsc --noEmit`
Expected: sem erro em `app/(admin)/admin/dashboard/page.tsx` nem em nenhum arquivo de
`features/painel/`.

- [ ] **Step 7: Rodar o lint**

Run: `npm run lint -- app/\(admin\)/admin/dashboard/page.tsx`
Expected: sem erro novo.

- [ ] **Step 8: Commit**

```bash
git add "app/(admin)/admin/dashboard/page.tsx"
git commit -m "feat: integra checklist, fila e vagas no dashboard do admin"
```

---

### Task 9: Build completo e verificação manual

**Files:** nenhum (só verificação)

- [ ] **Step 1: Build de produção**

Run: `npm run build`
Expected: `Compiled successfully`.

- [ ] **Step 2: Rodar a suíte toda uma vez**

Run: `npm run test:run`
Expected: todos os testes passam, incluindo os 13 novos deste plano (6 do checklist, 4
da fila, 3 de vagas).

- [ ] **Step 3: Verificação manual no dev server**

Run: `npm run dev`

Logar como admin de uma academia com dados reais (ou de teste) e conferir em
`/admin/dashboard`:

- Academia com poucos dados (sem turma, sem aluno): aparece o card "Implantação da
  arena" com os itens pendentes, cada um levando pra tela certa.
- Academia já configurada (turma, aluno, plano, grade gerada): o card de implantação
  **não** aparece.
- Se houver comprovante de day use pendente, check-in Wellhub "Conferir" ou day use
  confirmado sem pagar: aparecem como linhas em "Precisa de você", cada uma com
  contagem e levando pra tela certa ao clicar.
- Se houver day use marcado pra hoje: aparece misturado na "Agenda de hoje", com o selo
  "DAY USE" e horário certo, sem quebrar a ordenação por hora.
- Se houver vaga de day use livre hoje: aparece o card "N vagas livres" com o botão
  "Compartilhar link" abrindo o WhatsApp com o link certo.

- [ ] **Step 4: Parar o dev server**

Run: `Ctrl+C` no terminal onde o `npm run dev` está rodando.

---

## Depois de terminar

Mesma branch `claude/foto-fundo-login`, compartilhada com os outros 3 projetos. Sem PR
separado.
