// app/(admin)/admin/agenda/page.tsx
// Agenda única de quadras: planta ao vivo + grade do dia com tudo o que ocupa os espaços.
// Dono arrasta aula; professor só vê (mesma tela, sem arrastar e sem o link de espaços).
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { AlertTriangle, ChevronLeft, ChevronRight } from 'lucide-react'
import { createAdminClient, getStaffContext } from '@/lib/supabase/server'
import { requirePlatformAccess } from '@/lib/billing/guard'
import { Button } from '@/components/ui/Button'
import { addDaysStr, brtToday } from '@/lib/utils/gridSchedule'
import { shortDate } from '@/lib/espacos/conflictText'
import { getAgendaDay, listConflictsAhead } from '@/features/espacos/agendaQuery'
import { AgendaGrid } from '@/features/espacos/AgendaGrid'
import { LivePlan } from '@/features/espacos/LivePlan'
import { ConflictList } from '@/features/espacos/ConflictList'

function validDate(s: string | undefined): string | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  const d = new Date(`${s}T12:00:00Z`)
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : s
}

export default async function AgendaPage({
  searchParams,
}: {
  searchParams: { data?: string; conflitos?: string }
}) {
  await requirePlatformAccess() // gate de cobranca; ver lib/billing/guard.ts
  const staff = await getStaffContext()
  if (!staff) redirect('/login')

  const today = brtToday(new Date())
  const date = validDate(searchParams.data) ?? today
  const client = createAdminClient()
  const showConflicts = searchParams.conflitos === '1'

  const [{ spaces, blocks, range, conflictsAhead }, conflictItems] = await Promise.all([
    getAgendaDay(client, staff.organizationId, date),
    showConflicts ? listConflictsAhead(client, staff.organizationId) : Promise.resolve(null),
  ])

  const href = (d: string, extra = '') => `/admin/agenda?data=${d}${extra}`
  const plainSpaces = spaces.map((s) => ({ number: s.number, name: s.name }))

  return (
    <div className="mx-auto min-w-0 max-w-6xl space-y-4">
      <div className="flex flex-col gap-3 xs:flex-row xs:items-start xs:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-white">Agenda de quadras</h1>
          <p className="text-sm text-slate-400">
            {shortDate(date)}{date === today ? ' · hoje' : ''}
          </p>
        </div>
        {staff.isOwner && (
          <Link href="/admin/agenda/espacos" className="shrink-0 self-start">
            <Button size="sm" variant="secondary">Espaços</Button>
          </Link>
        )}
      </div>

      <div className="flex items-center gap-2">
        <Link href={href(addDaysStr(date, -1))} aria-label="Dia anterior" className="shrink-0">
          <Button size="sm" variant="secondary"><ChevronLeft className="h-4 w-4" /></Button>
        </Link>
        <Link href={href(today)} className="shrink-0">
          <Button size="sm" variant="secondary" disabled={date === today}>Hoje</Button>
        </Link>
        <Link href={href(addDaysStr(date, 1))} aria-label="Próximo dia" className="shrink-0">
          <Button size="sm" variant="secondary"><ChevronRight className="h-4 w-4" /></Button>
        </Link>
      </div>

      {conflictsAhead > 0 && (
        <div className="flex flex-col gap-2 rounded-xl border border-red-500/40 bg-red-500/10 p-3 xs:flex-row xs:items-center xs:justify-between xs:gap-3">
          <p className="flex min-w-0 items-start gap-2 text-sm text-red-100">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="min-w-0">
              {conflictsAhead} {conflictsAhead === 1 ? 'horário com encaixe em conflito' : 'horários com encaixe em conflito'} daqui para frente
            </span>
          </p>
          <Link href={showConflicts ? href(date) : href(date, '&conflitos=1')} className="shrink-0 self-start">
            <Button size="sm" variant="secondary">{showConflicts ? 'Ocultar' : 'Ver lista'}</Button>
          </Link>
        </div>
      )}
      {conflictItems && <ConflictList items={conflictItems} total={conflictsAhead} closeHref={href(date)} />}

      {spaces.length === 0 ? (
        <p className="rounded-xl border border-surface-border bg-surface-card p-4 text-sm text-slate-400">
          Nenhum espaço cadastrado ainda.
        </p>
      ) : (
        <>
          <LivePlan spaces={plainSpaces} blocks={blocks} range={range} date={date} />
          <AgendaGrid spaces={plainSpaces} blocks={blocks} range={range} canDrag={staff.isOwner} />
        </>
      )}
    </div>
  )
}
