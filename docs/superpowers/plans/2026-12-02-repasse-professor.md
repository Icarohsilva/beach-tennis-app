# Repasse de professor por turma — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O admin (owner) define, por turma, um professor, um valor fixo por aula e um
percentual de repasse. Um relatório em `/admin/relatorios/repasse` mostra quanto cada
professor tem a receber no mês — o owner vê todos, o professor vê só o próprio valor.

**Architecture:** 3 colunas novas em `classes` (todas opcionais — turma sem repasse
simplesmente fica de fora do relatório). Cálculo em função pura testada
(`lib/financeiro/teacherPayout.ts`). Os campos de repasse só aparecem no formulário de
turma para o `owner`, e o servidor também os descarta se quem chamar a action não for
dono — a mesma trava nos dois lados, porque quem chama a server action direto (sem passar
pela UI) não respeita o que a UI esconde.

**Tech Stack:** Next.js 14 Server Components/Actions, Supabase (migration SQL), Vitest.

**Spec:** [docs/superpowers/specs/2026-12-02-repasse-professor-design.md](../specs/2026-12-02-repasse-professor-design.md)

**Decisão de implementação que simplifica o spec** (sem mudar o comportamento prometido
ao usuário): o spec menciona um default global em `system_settings.default_teacher_split_percent`
para pré-preencher o campo. Isso exigiria uma tela nova de configuração só para esse
número. Como o campo já é editável por turma com um valor inicial de 50%, o default
global vira só isso — **um `defaultValue="50"` no formulário**, sem linha nova em
`system_settings` nem tela de configuração. Se no futuro a academia quiser mudar o
default global, é um ajuste pequeno de adicionar depois; não vale construir uma tela só
para isso agora (YAGNI).

---

### Task 1: Migration — colunas de repasse em `classes`

**Files:**
- Create: `supabase/migrations/20261202120000_class_teacher_payout.sql`

- [ ] **Step 1: Escrever a migration**

```sql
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

comment on column public.classes.teacher_id is
  'Professor responsavel pela turma, para repasse. profiles.id de um staff (memberships.role = admin, nao-owner) da mesma organizacao.';
comment on column public.classes.teacher_class_value_cents is
  'Valor fixo da aula para calculo de repasse, independente de como os alunos pagaram. Null = repasse nao configurado.';
comment on column public.classes.teacher_split_percent is
  'Percentual (0-100) que fica com o professor. Null = repasse nao configurado para esta turma.';
```

- [ ] **Step 2: Aplicar a migration**

Run: `supabase db push`
Expected: a migration aplica sem erro (o usuário já tem o CLI autenticado — ver memória
"Supabase CLI auth" do projeto se pedir login).

- [ ] **Step 3: Conferir no banco**

Run: `supabase db push --dry-run` (ou abrir o painel do Supabase e checar a tabela
`classes`)
Expected: as 3 colunas aparecem em `classes`, todas aceitando `null`.

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/20261202120000_class_teacher_payout.sql
git commit -m "feat: adiciona colunas de repasse de professor em classes"
```

---

### Task 2: Cálculo puro do repasse

**Files:**
- Create: `lib/financeiro/teacherPayout.ts`
- Test: `lib/financeiro/teacherPayout.test.ts`

- [ ] **Step 1: Escrever o teste**

```ts
// lib/financeiro/teacherPayout.test.ts
import { describe, it, expect } from 'vitest'
import { computeTeacherPayoutCents } from './teacherPayout'

describe('computeTeacherPayoutCents', () => {
  it('é zero sem nenhuma aula dada', () => {
    expect(computeTeacherPayoutCents(0, 4000, 50)).toBe(0)
  })

  it('é zero com percentual zero', () => {
    expect(computeTeacherPayoutCents(10, 4000, 0)).toBe(0)
  })

  it('com 100% o professor recebe o valor cheio das aulas dadas', () => {
    expect(computeTeacherPayoutCents(4, 4000, 100)).toBe(4 * 4000)
  })

  it('calcula a fração nos casos comuns', () => {
    // 3 aulas de R$40 (4000 centavos) a 50% = R$60 = 6000 centavos.
    expect(computeTeacherPayoutCents(3, 4000, 50)).toBe(6000)
  })

  it('arredonda centavos fracionados', () => {
    // 1 aula de R$9,99 (999 centavos) a 50% = 499,5 centavos → arredonda pra 500.
    expect(computeTeacherPayoutCents(1, 999, 50)).toBe(500)
  })
})
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm run test:run -- lib/financeiro/teacherPayout.test.ts`
Expected: FAIL — `Cannot find module './teacherPayout'`.

- [ ] **Step 3: Implementar**

```ts
// lib/financeiro/teacherPayout.ts
// Repasse = valor fixo da aula × percentual do professor × aulas dadas no
// período. Puro: quem chama já contou as aulas `completed` da turma.

export function computeTeacherPayoutCents(
  completedSessions: number,
  classValueCents: number,
  splitPercent: number,
): number {
  return Math.round(completedSessions * classValueCents * (splitPercent / 100))
}
```

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `npm run test:run -- lib/financeiro/teacherPayout.test.ts`
Expected: PASS — 5 testes.

- [ ] **Step 5: Commit**

```bash
git add lib/financeiro/teacherPayout.ts lib/financeiro/teacherPayout.test.ts
git commit -m "feat: calculo puro do repasse de professor"
```

---

### Task 3: Trava de servidor — só o dono edita os campos de repasse

**Files:**
- Create: `lib/aulas/classTeacherFields.ts`
- Test: `lib/aulas/classTeacherFields.test.ts`
- Modify: `features/aulas/class-form-actions.ts`
- Modify: `types/index.ts`

- [ ] **Step 1: Escrever o teste da trava pura**

```ts
// lib/aulas/classTeacherFields.test.ts
import { describe, it, expect } from 'vitest'
import { sanitizeTeacherFields } from './classTeacherFields'

describe('sanitizeTeacherFields', () => {
  const data = {
    name: 'Turma X',
    teacher_id: 'prof-1',
    teacher_class_value_cents: 4000,
    teacher_split_percent: 50,
  }

  it('mantém os campos de repasse quando quem chama é dono', () => {
    expect(sanitizeTeacherFields(data, true)).toEqual(data)
  })

  it('remove os campos de repasse quando quem chama não é dono', () => {
    const result = sanitizeTeacherFields(data, false)
    expect(result).toEqual({ name: 'Turma X' })
  })

  it('não quebra quando os campos de repasse já vêm ausentes', () => {
    const { teacher_id: _t, teacher_class_value_cents: _v, teacher_split_percent: _p, ...rest } = data
    expect(sanitizeTeacherFields(rest, false)).toEqual(rest)
  })
})
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm run test:run -- lib/aulas/classTeacherFields.test.ts`
Expected: FAIL — `Cannot find module './classTeacherFields'`.

- [ ] **Step 3: Implementar**

```ts
// lib/aulas/classTeacherFields.ts
// Repasse é dado de compensação do PRÓPRIO professor — deixá-lo editar o
// próprio percentual ou valor por aula é conflito de interesse direto. A UI
// já esconde esses campos para quem não é dono; isto é a mesma trava no
// servidor, para quem chamar a server action direto (sem passar pela UI).

export interface TeacherPayoutFields {
  teacher_id?: string | null
  teacher_class_value_cents?: number | null
  teacher_split_percent?: number | null
}

export function sanitizeTeacherFields<T extends TeacherPayoutFields>(data: T, isOwner: boolean): T {
  if (isOwner) return data
  const { teacher_id: _teacherId, teacher_class_value_cents: _value, teacher_split_percent: _percent, ...rest } = data
  return rest as T
}
```

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `npm run test:run -- lib/aulas/classTeacherFields.test.ts`
Expected: PASS — 3 testes.

- [ ] **Step 5: Adicionar os 3 campos ao tipo `Class`**

Em `types/index.ts`, no `export interface Class { ... }` (a mesma que já tem `court:
number` como último campo), acrescente logo depois de `court: number`:

```ts
  /** Repasse de professor (opcional). Null em qualquer um = turma sem repasse configurado. */
  teacher_id: string | null
  teacher_class_value_cents: number | null
  teacher_split_percent: number | null
```

- [ ] **Step 6: Adicionar os 3 campos ao `ClassFormData` e aplicar a trava em `createClass`/`updateClass`**

Em `features/aulas/class-form-actions.ts`, troque a linha de import:

```ts
import { createAdminClient, getCurrentOrgId } from '@/lib/supabase/server'
```

por:

```ts
import { createAdminClient, getCurrentOrgId, getStaffContext } from '@/lib/supabase/server'
import { sanitizeTeacherFields } from './classTeacherFields'
```

Na interface `ClassFormData`, depois de `court: number`, acrescente:

```ts
  teacher_id?: string | null
  teacher_class_value_cents?: number | null
  teacher_split_percent?: number | null
```

Em `createClass`, troque a assinatura e a primeira linha do corpo:

```ts
export async function createClass(data: ClassFormData): Promise<{ error?: string }> {
  if (!data.name.trim()) return { error: 'Nome é obrigatório' }
```

por:

```ts
export async function createClass(rawData: ClassFormData): Promise<{ error?: string }> {
  const staff = await getStaffContext()
  const data = sanitizeTeacherFields(rawData, staff?.isOwner ?? false)
  if (!data.name.trim()) return { error: 'Nome é obrigatório' }
```

(O resto de `createClass` continua igual — já usa `data` daqui pra frente, e o `insert`
já faz `{ ...data, sport, level: 'iniciante', is_active: true, organization_id: orgId }`,
que agora inclui os 3 campos de repasse quando `data` os tiver.)

Em `updateClass`, troque a assinatura e a primeira linha do corpo:

```ts
export async function updateClass(
  classId: string,
  data: Partial<ClassFormData>,
): Promise<{ error?: string }> {
  if (data.name !== undefined && !data.name.trim()) return { error: 'Nome é obrigatório' }
```

por:

```ts
export async function updateClass(
  classId: string,
  rawData: Partial<ClassFormData>,
): Promise<{ error?: string }> {
  const staff = await getStaffContext()
  const data = sanitizeTeacherFields(rawData, staff?.isOwner ?? false)
  if (data.name !== undefined && !data.name.trim()) return { error: 'Nome é obrigatório' }
```

(O resto de `updateClass` já usa `data` em tudo — incluindo o `let payload:
Partial<ClassFormData> = data` logo abaixo — então nada mais muda.)

- [ ] **Step 7: Checar tipos**

Run: `npx tsc --noEmit`
Expected: sem erro novo.

- [ ] **Step 8: Commit**

```bash
git add lib/aulas/classTeacherFields.ts lib/aulas/classTeacherFields.test.ts \
  features/aulas/class-form-actions.ts types/index.ts
git commit -m "feat: trava de servidor para campos de repasse de professor"
```

---

### Task 4: Lista de professores elegíveis

**Files:**
- Create: `features/aulas/teacherOptions.ts`

- [ ] **Step 1: Criar a consulta**

Mesma leitura de `app/(admin)/admin/equipe/page.tsx` (professores = staff admin que não
é o dono), reaproveitada aqui para o seletor do formulário de turma.

```ts
// features/aulas/teacherOptions.ts
import type { createAdminClient } from '@/lib/supabase/server'

type AdminClient = ReturnType<typeof createAdminClient>

export interface TeacherOption {
  id: string
  fullName: string
}

export async function getTeacherOptions(
  client: AdminClient,
  input: { orgId: string; ownerId: string | null },
): Promise<TeacherOption[]> {
  const { data } = await client
    .from('memberships')
    .select('user_id, profiles:profiles!memberships_user_id_fkey!inner(full_name)')
    .eq('organization_id', input.orgId)
    .eq('role', 'admin')

  type Row = {
    user_id: string
    profiles: { full_name: string } | { full_name: string }[] | null
  }
  return ((data ?? []) as unknown as Row[])
    .map((m) => {
      const prof = Array.isArray(m.profiles) ? m.profiles[0] : m.profiles
      return { id: m.user_id, fullName: prof?.full_name ?? '' }
    })
    .filter((p) => p.id !== input.ownerId)
    .sort((a, b) => a.fullName.localeCompare(b.fullName, 'pt-BR'))
}
```

- [ ] **Step 2: Checar tipos**

Run: `npx tsc --noEmit`
Expected: sem erro novo.

- [ ] **Step 3: Commit**

```bash
git add features/aulas/teacherOptions.ts
git commit -m "feat: consulta de professores elegiveis para repasse"
```

---

### Task 5: Bloco de repasse em "Nova turma"

**Files:**
- Modify: `features/aulas/ClassForm.tsx`
- Modify: `app/(admin)/admin/grade/nova-turma/page.tsx`

- [ ] **Step 1: `ClassForm` recebe `isOwner` e `teachers`, com o bloco de repasse**

Troque a assinatura do componente:

```tsx
export function ClassForm({ orgSports }: { orgSports: string[] }) {
```

por:

```tsx
import type { TeacherOption } from './teacherOptions'

interface ClassFormProps {
  orgSports: string[]
  isOwner: boolean
  teachers: TeacherOption[]
}

export function ClassForm({ orgSports, isOwner, teachers }: ClassFormProps) {
```

Troque a chamada de `createClass` dentro de `handleSubmit`:

```ts
    const result = await createClass({
      name: fd.get('name') as string,
      description: fd.get('description') as string,
      type,
      gender_restriction,
      sport: (fd.get('sport') as string) || null,
      day_of_week: Number(fd.get('day_of_week')),
      start_time: fd.get('start_time') as string,
      end_time: fd.get('end_time') as string,
      max_students: Number(fd.get('max_students')),
      court: Number(fd.get('court')),
    })
```

por:

```ts
    const teacherId = (fd.get('teacher_id') as string) || null
    const teacherValueReais = fd.get('teacher_class_value') as string
    const teacherSplit = fd.get('teacher_split_percent') as string
    const result = await createClass({
      name: fd.get('name') as string,
      description: fd.get('description') as string,
      type,
      gender_restriction,
      sport: (fd.get('sport') as string) || null,
      day_of_week: Number(fd.get('day_of_week')),
      start_time: fd.get('start_time') as string,
      end_time: fd.get('end_time') as string,
      max_students: Number(fd.get('max_students')),
      court: Number(fd.get('court')),
      teacher_id: teacherId,
      teacher_class_value_cents: teacherId && teacherValueReais ? Math.round(Number(teacherValueReais) * 100) : null,
      teacher_split_percent: teacherId && teacherSplit ? Number(teacherSplit) : null,
    })
```

(Quando `isOwner` é falso o bloco abaixo não é renderizado, então `fd.get('teacher_id')`
etc. vêm `null`/vazios naturalmente — a action ainda tem a trava do Task 3 por cima.)

E, na marcação, logo depois do bloco "Vagas *" (antes de `{error && ...}`), acrescente:

```tsx
      {isOwner && (
        <div className="rounded-lg border border-surface-border p-3 space-y-3">
          <p className="text-sm font-semibold text-white">Repasse (opcional)</p>
          <p className="text-xs text-slate-500">
            Defina um professor e um valor por aula pra calcular o repasse mensal. Deixe
            em branco se esta turma não tem repasse.
          </p>
          <div>
            <label className="text-sm text-slate-400 block mb-1">Professor</label>
            <select name="teacher_id" className={SELECT_CLS} defaultValue="">
              <option value="">Sem professor</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>{t.fullName}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm text-slate-400 block mb-1">Valor da aula (R$)</label>
              <Input name="teacher_class_value" type="number" min="0" step="0.01" placeholder="40.00" />
            </div>
            <div>
              <label className="text-sm text-slate-400 block mb-1">% do professor</label>
              <Input name="teacher_split_percent" type="number" min="0" max="100" step="1" defaultValue="50" />
            </div>
          </div>
        </div>
      )}

```

- [ ] **Step 2: Página busca `isOwner` e `teachers`**

Em `app/(admin)/admin/grade/nova-turma/page.tsx`, troque:

```tsx
import Link from 'next/link'
import { ClassForm } from '@/features/aulas/ClassForm'
import { requirePlatformAccess } from '@/lib/billing/guard'
import { getCurrentOrgId } from '@/lib/supabase/server'
import { getOrgSports } from '@/lib/arenas/orgSports'

export default async function NovaTurmaPage() {
  await requirePlatformAccess() // gate de cobranca; ver lib/billing/guard.ts
  const orgSports = await getOrgSports(await getCurrentOrgId())
  return (
```

por:

```tsx
import Link from 'next/link'
import { ClassForm } from '@/features/aulas/ClassForm'
import { requirePlatformAccess } from '@/lib/billing/guard'
import { createAdminClient, getCurrentOrgId, getStaffContext } from '@/lib/supabase/server'
import { getOrgSports } from '@/lib/arenas/orgSports'
import { getTeacherOptions } from '@/features/aulas/teacherOptions'

export default async function NovaTurmaPage() {
  await requirePlatformAccess() // gate de cobranca; ver lib/billing/guard.ts
  const adminClient = createAdminClient()
  const orgId = await getCurrentOrgId()
  const [orgSports, staff, { data: org }] = await Promise.all([
    getOrgSports(orgId),
    getStaffContext(),
    adminClient.from('organizations').select('owner_id').eq('id', orgId).single(),
  ])
  const teachers = staff?.isOwner
    ? await getTeacherOptions(adminClient, { orgId: orgId!, ownerId: org?.owner_id ?? null })
    : []
  return (
```

E troque a chamada do form:

```tsx
      <ClassForm orgSports={orgSports} />
```

por:

```tsx
      <ClassForm orgSports={orgSports} isOwner={staff?.isOwner ?? false} teachers={teachers} />
```

- [ ] **Step 3: Checar tipos**

Run: `npx tsc --noEmit`
Expected: sem erro novo.

- [ ] **Step 4: Commit**

```bash
git add features/aulas/ClassForm.tsx "app/(admin)/admin/grade/nova-turma/page.tsx"
git commit -m "feat: bloco de repasse no formulario de nova turma"
```

---

### Task 6: Bloco de repasse em "Editar turma"

**Files:**
- Modify: `features/aulas/EditClassForm.tsx`
- Modify: `app/(admin)/admin/grade/turma/[classId]/editar/page.tsx`

Mesmo padrão do Task 5, com valores pré-preenchidos a partir da turma existente.

- [ ] **Step 1: `EditClassForm` recebe `isOwner` e `teachers`, com o bloco de repasse**

Troque a assinatura:

```tsx
interface Props {
  class_: Class
  orgSports: string[]
}

export function EditClassForm({ class_: c, orgSports }: Props) {
```

por:

```tsx
import type { TeacherOption } from './teacherOptions'

interface Props {
  class_: Class
  orgSports: string[]
  isOwner: boolean
  teachers: TeacherOption[]
}

export function EditClassForm({ class_: c, orgSports, isOwner, teachers }: Props) {
```

Troque a chamada de `updateClass`:

```ts
    const result = await updateClass(c.id, {
      name: fd.get('name') as string,
      description: fd.get('description') as string,
      type,
      gender_restriction,
      sport: (fd.get('sport') as string) || null,
      day_of_week: Number(fd.get('day_of_week')),
      start_time: fd.get('start_time') as string,
      end_time: fd.get('end_time') as string,
      max_students: Number(fd.get('max_students')),
      court: Number(fd.get('court')),
    })
```

por:

```ts
    const teacherId = (fd.get('teacher_id') as string) || null
    const teacherValueReais = fd.get('teacher_class_value') as string
    const teacherSplit = fd.get('teacher_split_percent') as string
    const result = await updateClass(c.id, {
      name: fd.get('name') as string,
      description: fd.get('description') as string,
      type,
      gender_restriction,
      sport: (fd.get('sport') as string) || null,
      day_of_week: Number(fd.get('day_of_week')),
      start_time: fd.get('start_time') as string,
      end_time: fd.get('end_time') as string,
      max_students: Number(fd.get('max_students')),
      court: Number(fd.get('court')),
      teacher_id: teacherId,
      teacher_class_value_cents: teacherId && teacherValueReais ? Math.round(Number(teacherValueReais) * 100) : null,
      teacher_split_percent: teacherId && teacherSplit ? Number(teacherSplit) : null,
    })
```

E, na marcação, depois do bloco "Vagas *" (antes de `{error && ...}`), acrescente (note
os `defaultValue` vindo da turma atual — diferença do Task 5):

```tsx
      {isOwner && (
        <div className="rounded-lg border border-surface-border p-3 space-y-3">
          <p className="text-sm font-semibold text-white">Repasse (opcional)</p>
          <p className="text-xs text-slate-500">
            Defina um professor e um valor por aula pra calcular o repasse mensal. Deixe
            em branco se esta turma não tem repasse.
          </p>
          <div>
            <label className="text-sm text-slate-400 block mb-1">Professor</label>
            <select name="teacher_id" className={SELECT_CLS} defaultValue={c.teacher_id ?? ''}>
              <option value="">Sem professor</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>{t.fullName}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm text-slate-400 block mb-1">Valor da aula (R$)</label>
              <Input
                name="teacher_class_value"
                type="number"
                min="0"
                step="0.01"
                placeholder="40.00"
                defaultValue={c.teacher_class_value_cents != null ? (c.teacher_class_value_cents / 100).toFixed(2) : ''}
              />
            </div>
            <div>
              <label className="text-sm text-slate-400 block mb-1">% do professor</label>
              <Input
                name="teacher_split_percent"
                type="number"
                min="0"
                max="100"
                step="1"
                defaultValue={c.teacher_split_percent ?? 50}
              />
            </div>
          </div>
        </div>
      )}

```

- [ ] **Step 2: Página busca `isOwner` e `teachers`**

Em `app/(admin)/admin/grade/turma/[classId]/editar/page.tsx`, troque:

```tsx
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { createAdminClient, getCurrentOrgId } from '@/lib/supabase/server'
import { EditClassForm } from '@/features/aulas/EditClassForm'
import { ClassRosterSection } from '@/features/aulas/ClassRosterSection'
import type { Class } from '@/types'
import { requirePlatformAccess } from '@/lib/billing/guard'
import { getOrgSports } from '@/lib/arenas/orgSports'
```

por:

```tsx
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { createAdminClient, getCurrentOrgId, getStaffContext } from '@/lib/supabase/server'
import { EditClassForm } from '@/features/aulas/EditClassForm'
import { ClassRosterSection } from '@/features/aulas/ClassRosterSection'
import type { Class } from '@/types'
import { requirePlatformAccess } from '@/lib/billing/guard'
import { getOrgSports } from '@/lib/arenas/orgSports'
import { getTeacherOptions } from '@/features/aulas/teacherOptions'
```

E troque o corpo da função:

```tsx
export default async function EditClassPage({ params }: { params: { classId: string } }) {
  await requirePlatformAccess() // gate de cobranca; ver lib/billing/guard.ts
  const { classId } = params
  const adminClient = createAdminClient()
  const orgId = await getCurrentOrgId()
  const { data } = await adminClient.from('classes').select('*').eq('id', classId).eq('organization_id', orgId).single()
  if (!data) notFound()
  const orgSports = await getOrgSports(orgId)
  return (
    <div className="space-y-6 max-w-2xl">
      <Link href="/admin/grade" className="text-slate-400 hover:text-white text-sm">← Grade</Link>
      <h1 className="text-2xl font-bold text-white">Editar Turma</h1>
      <EditClassForm class_={data as Class} orgSports={orgSports} />
      <div className="border-t border-surface-border pt-6">
        <ClassRosterSection classId={classId} orgId={orgId!} />
      </div>
    </div>
  )
}
```

por:

```tsx
export default async function EditClassPage({ params }: { params: { classId: string } }) {
  await requirePlatformAccess() // gate de cobranca; ver lib/billing/guard.ts
  const { classId } = params
  const adminClient = createAdminClient()
  const orgId = await getCurrentOrgId()
  const [{ data }, staff, orgSports] = await Promise.all([
    adminClient.from('classes').select('*').eq('id', classId).eq('organization_id', orgId).single(),
    getStaffContext(),
    getOrgSports(orgId),
  ])
  if (!data) notFound()
  const { data: org } = await adminClient.from('organizations').select('owner_id').eq('id', orgId).single()
  const teachers = staff?.isOwner
    ? await getTeacherOptions(adminClient, { orgId: orgId!, ownerId: org?.owner_id ?? null })
    : []
  return (
    <div className="space-y-6 max-w-2xl">
      <Link href="/admin/grade" className="text-slate-400 hover:text-white text-sm">← Grade</Link>
      <h1 className="text-2xl font-bold text-white">Editar Turma</h1>
      <EditClassForm
        class_={data as Class}
        orgSports={orgSports}
        isOwner={staff?.isOwner ?? false}
        teachers={teachers}
      />
      <div className="border-t border-surface-border pt-6">
        <ClassRosterSection classId={classId} orgId={orgId!} />
      </div>
    </div>
  )
}
```

- [ ] **Step 3: Checar tipos**

Run: `npx tsc --noEmit`
Expected: sem erro novo.

- [ ] **Step 4: Commit**

```bash
git add features/aulas/EditClassForm.tsx "app/(admin)/admin/grade/turma/[classId]/editar/page.tsx"
git commit -m "feat: bloco de repasse no formulario de editar turma"
```

---

### Task 7: Consulta do relatório de repasse

**Files:**
- Create: `features/relatorios/teacherPayoutQuery.ts`

- [ ] **Step 1: Criar a consulta**

```ts
// features/relatorios/teacherPayoutQuery.ts
import type { createAdminClient } from '@/lib/supabase/server'
import { computeTeacherPayoutCents } from '@/lib/financeiro/teacherPayout'
import type { DateWindow } from '@/lib/utils/monthWindow'

type AdminClient = ReturnType<typeof createAdminClient>

export interface TeacherPayoutRow {
  teacherId: string
  teacherName: string
  className: string
  classId: string
  completedSessions: number
  payoutCents: number
}

export interface TeacherPayoutReport {
  rows: TeacherPayoutRow[]
  totalCents: number
}

/**
 * `input.onlyTeacherId` restringe à própria linha — passado só quando quem
 * pede NÃO é dono, e sempre com o `user_id` autenticado no servidor, nunca
 * com um parâmetro vindo da URL.
 */
export async function getTeacherPayoutReport(
  client: AdminClient,
  input: { orgId: string; window: DateWindow; onlyTeacherId?: string },
): Promise<TeacherPayoutReport> {
  let query = client
    .from('classes')
    .select('id, name, teacher_id, teacher_class_value_cents, teacher_split_percent, profiles:profiles!classes_teacher_id_fkey(full_name)')
    .eq('organization_id', input.orgId)
    .not('teacher_id', 'is', null)
    .not('teacher_class_value_cents', 'is', null)
    .not('teacher_split_percent', 'is', null)
  if (input.onlyTeacherId) query = query.eq('teacher_id', input.onlyTeacherId)

  const { data: classesRaw } = await query
  type ClassRow = {
    id: string
    name: string
    teacher_id: string
    teacher_class_value_cents: number
    teacher_split_percent: number
    profiles: { full_name: string } | { full_name: string }[] | null
  }
  const classes = (classesRaw ?? []) as unknown as ClassRow[]
  if (classes.length === 0) return { rows: [], totalCents: 0 }

  const classIds = classes.map((c) => c.id)
  const { data: sessionsRaw } = await client
    .from('class_sessions')
    .select('class_id')
    .in('class_id', classIds)
    .eq('status', 'completed')
    .gte('session_date', input.window.from)
    .lte('session_date', input.window.to)

  const completedByClass = new Map<string, number>()
  for (const s of (sessionsRaw ?? []) as { class_id: string }[]) {
    completedByClass.set(s.class_id, (completedByClass.get(s.class_id) ?? 0) + 1)
  }

  const rows: TeacherPayoutRow[] = classes.map((c) => {
    const prof = Array.isArray(c.profiles) ? c.profiles[0] : c.profiles
    const completedSessions = completedByClass.get(c.id) ?? 0
    return {
      teacherId: c.teacher_id,
      teacherName: prof?.full_name ?? 'Professor',
      className: c.name,
      classId: c.id,
      completedSessions,
      payoutCents: computeTeacherPayoutCents(
        completedSessions,
        c.teacher_class_value_cents,
        c.teacher_split_percent,
      ),
    }
  })

  return { rows, totalCents: rows.reduce((sum, r) => sum + r.payoutCents, 0) }
}
```

- [ ] **Step 2: Checar tipos**

Run: `npx tsc --noEmit`
Expected: sem erro novo.

- [ ] **Step 3: Commit**

```bash
git add features/relatorios/teacherPayoutQuery.ts
git commit -m "feat: consulta do relatorio de repasse de professor"
```

---

### Task 8: Página do relatório e aba em "Relatórios"

**Files:**
- Create: `features/relatorios/ReportTabs.tsx`
- Create: `app/(admin)/admin/relatorios/repasse/page.tsx`
- Create: `app/(admin)/admin/relatorios/repasse/loading.tsx`
- Modify: `app/(admin)/admin/relatorios/page.tsx`

- [ ] **Step 1: Criar o componente de abas**

```tsx
// features/relatorios/ReportTabs.tsx
import Link from 'next/link'
import { cn } from '@/lib/utils/cn'

const TABS = [
  { id: 'frequencia', label: 'Frequência', href: '/admin/relatorios' },
  { id: 'repasse', label: 'Repasse', href: '/admin/relatorios/repasse' },
] as const

export function ReportTabs({ active }: { active: 'frequencia' | 'repasse' }) {
  return (
    <div className="flex gap-2">
      {TABS.map((tab) => (
        <Link
          key={tab.id}
          href={tab.href}
          className={cn(
            'rounded-full px-3 py-1.5 text-xs font-semibold transition-colors',
            active === tab.id
              ? 'bg-brand-600 text-white'
              : 'border border-white/[0.08] bg-white/[0.04] text-slate-400 hover:text-white',
          )}
        >
          {tab.label}
        </Link>
      ))}
    </div>
  )
}
```

- [ ] **Step 2: Adicionar a aba na página de Frequência**

Em `app/(admin)/admin/relatorios/page.tsx`, adicione o import:

```ts
import { ReportTabs } from '@/features/relatorios/ReportTabs'
```

E troque:

```tsx
      </Reveal>

      {/* Período */}
      <div className="flex flex-wrap items-center gap-2">
```

por:

```tsx
      </Reveal>

      <ReportTabs active="frequencia" />

      {/* Período */}
      <div className="flex flex-wrap items-center gap-2">
```

- [ ] **Step 3: Criar o `loading.tsx` da rota nova**

```tsx
// app/(admin)/admin/relatorios/repasse/loading.tsx
import { PageLoading } from '@/components/ui/PageLoading'

export default function Loading() {
  return <PageLoading variant="panel" />
}
```

- [ ] **Step 4: Criar a página do relatório**

```tsx
// app/(admin)/admin/relatorios/repasse/page.tsx
export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { Wallet } from 'lucide-react'
import { createAdminClient, getCurrentOrgId, getStaffContext } from '@/lib/supabase/server'
import { getTeacherPayoutReport } from '@/features/relatorios/teacherPayoutQuery'
import { ReportTabs } from '@/features/relatorios/ReportTabs'
import { StatCard } from '@/components/ui/StatCard'
import { Reveal } from '@/components/ui/Reveal'
import { SectionHeader } from '@/components/ui/SectionHeader'
import { getMonthWindow, shiftWindow } from '@/lib/utils/monthWindow'
import { formatDate } from '@/lib/utils/dateHelpers'
import { requirePlatformAccess } from '@/lib/billing/guard'

interface PageProps {
  searchParams: { offset?: string }
}

function formatCurrency(cents: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100)
}

export default async function RepassePage({ searchParams }: PageProps) {
  await requirePlatformAccess() // gate de cobranca; ver lib/billing/guard.ts
  const orgId = await getCurrentOrgId()
  const staff = await getStaffContext()
  const offset = Number.parseInt(searchParams.offset ?? '0', 10) || 0

  const current = getMonthWindow(new Date())
  const window = offset === 0 ? current : shiftWindow(current, 'month', offset)
  const label = formatDate(window.from, "MMMM 'de' yyyy")

  const adminClient = createAdminClient()
  const report = await getTeacherPayoutReport(adminClient, {
    orgId: orgId!,
    window,
    onlyTeacherId: staff?.isOwner ? undefined : staff?.userId,
  })

  const linkFor = (nextOffset: number) => `/admin/relatorios/repasse?offset=${nextOffset}`

  return (
    <div className="space-y-6">
      <Reveal step={0}>
        <div>
          <h1 className="text-2xl font-bold text-white">Repasse de professor</h1>
          <p className="mt-1 text-sm text-slate-400">
            Valor fixo por aula dada, multiplicado pelo percentual de cada turma.
          </p>
        </div>
      </Reveal>

      <ReportTabs active="repasse" />

      <div className="flex items-center gap-2">
        <Link
          href={linkFor(offset - 1)}
          className="rounded-lg border border-white/[0.08] bg-white/[0.04] px-2.5 py-1.5 text-xs text-slate-300 hover:text-white"
        >
          ← anterior
        </Link>
        <span className="text-sm font-semibold capitalize text-white">{label}</span>
        {offset < 0 && (
          <Link
            href={linkFor(offset + 1)}
            className="rounded-lg border border-white/[0.08] bg-white/[0.04] px-2.5 py-1.5 text-xs text-slate-300 hover:text-white"
          >
            seguinte →
          </Link>
        )}
      </div>

      <StatCard label="Total de repasse do mês" value={formatCurrency(report.totalCents)} icon={Wallet} step={1} />

      <Reveal step={2} as="section">
        <SectionHeader title={staff?.isOwner ? 'Por professor' : 'Suas turmas'} />
        {report.rows.length === 0 ? (
          <p className="text-sm text-slate-400">Nenhuma turma com repasse configurado neste período.</p>
        ) : (
          <div className="space-y-2">
            {report.rows.map((row) => (
              <div
                key={row.classId}
                className="glass flex items-center justify-between gap-3 rounded-2xl border border-white/[0.07] p-3.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">{row.className}</p>
                  <p className="text-xs text-slate-400">
                    {staff?.isOwner ? `${row.teacherName} · ` : ''}
                    {row.completedSessions} {row.completedSessions === 1 ? 'aula dada' : 'aulas dadas'}
                  </p>
                </div>
                <span className="shrink-0 text-sm font-bold text-emerald-400">
                  {formatCurrency(row.payoutCents)}
                </span>
              </div>
            ))}
          </div>
        )}
      </Reveal>
    </div>
  )
}
```

- [ ] **Step 5: Checar tipos**

Run: `npx tsc --noEmit`
Expected: sem erro novo.

- [ ] **Step 6: Rodar o lint**

Run: `npm run lint`
Expected: sem erro novo.

- [ ] **Step 7: Commit**

```bash
git add features/relatorios/ReportTabs.tsx \
  "app/(admin)/admin/relatorios/repasse/page.tsx" \
  "app/(admin)/admin/relatorios/repasse/loading.tsx" \
  "app/(admin)/admin/relatorios/page.tsx"
git commit -m "feat: pagina do relatorio de repasse de professor"
```

---

### Task 9: Build completo e verificação manual

**Files:** nenhum (só verificação)

- [ ] **Step 1: Build de produção**

Run: `npm run build`
Expected: `Compiled successfully`.

- [ ] **Step 2: Rodar a suíte toda uma vez**

Run: `npm run test:run`
Expected: todos os testes passam, incluindo os 13 novos deste plano (5 do cálculo de
repasse, 3 da trava de campos, mais os que já existiam).

- [ ] **Step 3: Verificação manual no dev server**

Run: `npm run dev`

Logado como **owner**:
- Em `/admin/grade/nova-turma`, o bloco "Repasse" aparece. Criar uma turma com
  professor, valor e percentual definidos.
- Em `/admin/grade/turma/[classId]/editar` dessa turma, os valores aparecem
  pré-preenchidos.
- Em `/admin/relatorios/repasse`, a turma aparece agrupada pelo professor, com "0 aulas
  dadas" (ainda não tem chamada feita) — fazer a chamada de uma sessão dessa turma como
  `completed` e confirmar que o número e o valor sobem.

Logado como **professor** (staff não-owner) da mesma academia:
- Em `/admin/grade/nova-turma` e na edição de turma, o bloco "Repasse" **não** aparece.
- Em `/admin/relatorios/repasse`, só a própria linha aparece (se o professor logado for
  o `teacher_id` da turma criada acima).

- [ ] **Step 4: Parar o dev server**

Run: `Ctrl+C` no terminal onde o `npm run dev` está rodando.

---

## Depois de terminar

Mesma branch `claude/foto-fundo-login`, compartilhada com os outros 3 projetos. Sem PR
separado.
