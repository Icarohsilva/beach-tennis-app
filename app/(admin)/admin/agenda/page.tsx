// app/(admin)/admin/agenda/page.tsx
// Agenda única de quadras: planta ao vivo + grade do dia com tudo o que ocupa os espaços.
// Dono arrasta aula; professor só vê (mesma tela, sem arrastar e sem o link de espaços).
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { AlertTriangle, ChevronLeft, ChevronRight } from 'lucide-react'
import { createAdminClient, getStaffContext } from '@/lib/supabase/server'
import { requirePlatformAccess } from '@/lib/billing/guard'
import { courtsAddonError } from '@/lib/billing/courtsAddonAccess'
import { Button } from '@/components/ui/Button'
import { addDaysStr, brtToday } from '@/lib/utils/gridSchedule'
import { shortDate } from '@/lib/espacos/conflictText'
import { getAgendaDay, listConflictsAhead } from '@/features/espacos/agendaQuery'
import { AgendaGrid } from '@/features/espacos/AgendaGrid'
import { LivePlan } from '@/features/espacos/LivePlan'
import { ConflictList } from '@/features/espacos/ConflictList'
import { CounterRentalLayer } from '@/features/aluguel/CounterRentalLayer'
import { listCourtSpacesWithBands } from '@/features/aluguel/settingsQuery'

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

  // Aluguel de balcão: só o dono, e só com o adicional de quadras ligado.
  const canRent = staff.isOwner && (await courtsAddonError(staff.organizationId)) === null

  const [{ spaces, blocks, range, conflictsAhead }, conflictItems, rentSpaces] = await Promise.all([
    getAgendaDay(client, staff.organizationId, date),
    showConflicts ? listConflictsAhead(client, staff.organizationId) : Promise.resolve(null),
    canRent ? listCourtSpacesWithBands(client, staff.organizationId) : Promise.resolve([]),
  ])

  const href = (d: string, extra = '') => `/admin/agenda?data=${d}${extra}`
  // `tappable`: só espaço real, ativo e quadra. A coluna `legacy-N` é sintética e nunca vira
  // alvo de aluguel (o id dela não existe no banco).
  const rentable = new Set(rentSpaces.map((s) => s.number))
  const plainSpaces = spaces.map((s) => ({
    number: s.number,
    name: s.name,
    tappable: !s.id.startsWith('legacy-') && rentable.has(s.number),
  }))
  const nowDate = new Date()
  const nowMinutes = (((nowDate.getUTCHours() * 60 + nowDate.getUTCMinutes() - 180) % 1440) + 1440) % 1440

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
        canRent && rentSpaces.length > 0 ? (
          <CounterRentalLayer
            spaces={plainSpaces}
            blocks={blocks}
            range={range}
            date={date}
            rentSpaces={rentSpaces}
            todayBrt={today}
            nowMinutes={nowMinutes}
          >
            <LivePlan spaces={plainSpaces} blocks={blocks} range={range} date={date} />
          </CounterRentalLayer>
        ) : (
          <>
            <LivePlan spaces={plainSpaces} blocks={blocks} range={range} date={date} />
            <AgendaGrid spaces={plainSpaces} blocks={blocks} range={range} canDrag={staff.isOwner} />
          </>
        )
      )}
    </div>
  )
}
