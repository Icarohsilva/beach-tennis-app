// app/(dashboard)/agenda/page.tsx
// A Agenda do aluno: semana e mês numa tela só. Antes essas duas faixas empilhavam no fim da
// Home; a Home ficou com o resumo e a agenda ganhou lugar próprio na barra de baixo.
import { redirect } from 'next/navigation'
import { createClient, createAdminClient, getActiveMembership, getActiveOrgId, getAuthUser, getMemberships } from '@/lib/supabase/server'
import { hasStudentAccess } from '@/lib/org/activeOrg'
import { brtToday } from '@/lib/utils/gridSchedule'
import { buildScheduleHub } from '@/lib/agenda/scheduleHub'
import { AgendaView } from '@/features/agenda/AgendaView'
import { getStudentHistory } from '@/features/agenda/historyQuery'
import { getBookingContext, loadArenaAgenda, loadWeekAgendaSessions } from '@/features/agenda/studentAgendaQuery'
import type { Gender } from '@/types'

export default async function AgendaPage() {
  const user = await getAuthUser()
  if (!user) redirect('/login')

  // Quem não é aluno de nenhuma academia não tem agenda: a tela sairia vazia.
  const memberships = await getMemberships()
  if (!hasStudentAccess(memberships)) redirect('/explorar')
  const orgId = await getActiveOrgId()
  if (!orgId) redirect('/explorar')

  const supabase = createClient()
  const adminClient = createAdminClient()
  const today = brtToday(new Date())

  const [membership, { data: profile }, context, arena, { count: dayUseCount }, history] = await Promise.all([
    getActiveMembership(),
    supabase.from('profiles').select('gender').eq('id', user.id).single(),
    getBookingContext(adminClient, { orgId, userId: user.id, today }),
    loadArenaAgenda(adminClient, { orgId, userId: user.id, today }),
    // O hub só oferece Day use quando há data futura ativa: oferecer sem ter levaria a uma tela vazia.
    adminClient
      .from('dayuse_slots')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', orgId)
      .eq('is_active', true)
      .gte('date', today),
    getStudentHistory(adminClient, { orgId, userId: user.id, today }),
  ])
  const hub = buildScheduleHub({ dayUseAvailable: (dayUseCount ?? 0) > 0 })

  const sessions = await loadWeekAgendaSessions(
    { supabase, adminClient },
    {
      orgId,
      userId: user.id,
      today,
      partner: membership?.partner ?? null,
      creditsBalance: membership?.credits_balance ?? 0,
      gender: ((profile as { gender: Gender | null } | null)?.gender ?? null),
      context,
    },
  )

  return (
    <div className="space-y-4 p-4 pb-24">
      <AgendaView
        todayISO={today}
        sessions={sessions}
        weekEvents={arena.weekEvents}
        weekHolidays={arena.weekHolidays}
        monthEvents={arena.monthEvents}
        currentMonth={arena.currentMonth}
        orgHolidays={arena.orgHolidays}
        hub={hub}
        history={history}
      />
    </div>
  )
}
