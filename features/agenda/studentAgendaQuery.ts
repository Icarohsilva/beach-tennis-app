// features/agenda/studentAgendaQuery.ts
// A montagem dos dados da agenda do aluno. Mora aqui (e não na Home) porque a Home e a /agenda
// precisam da MESMA ficha de aula: duas montagens separadas divergiriam (mesmo motivo de
// `buildAgendaSessions`).
import type { createAdminClient, createClient } from '@/lib/supabase/server'
import { getActivePlan } from '@/lib/billing/planEligibility'
import { getQuotaSnapshot } from '@/features/aulas/quotaUsage'
import { isQuotaEnforced } from '@/features/aulas/quotaSettings'
import { getOrgHolidayRows } from '@/features/aulas/holidayQueries'
import { holidaysBetween, type HolidayMap } from '@/lib/aulas/holidays'
import { planQuotaAvailable } from '@/lib/aulas/planQuota'
import { addDaysISO } from '@/lib/utils/agenda'
import { monthOf, type ArenaEvent } from '@/lib/home/arenaAgenda'
import { getArenaExtras, getArenaMonth } from '@/features/home/arenaMonthQuery'
import { buildAgendaSessions, type SessionRowWithClass } from '@/features/home/sessionDetailQuery'
import type { AgendaSession } from '@/features/home/agendaTypes'
import type { CheckinPartner, Gender } from '@/types'

type AdminClient = ReturnType<typeof createAdminClient>
type ServerClient = ReturnType<typeof createClient>

export interface BookingContext {
  plan: Awaited<ReturnType<typeof getActivePlan>>
  quotaOn: boolean
  quota: Awaited<ReturnType<typeof getQuotaSnapshot>> | null
  /** O plano é um caminho possível para entrar numa aula (ver `planQuotaAvailable`). */
  hasPlanQuota: boolean
  selfCheckinEnabled: boolean
}

export const EMPTY_BOOKING_CONTEXT: BookingContext = {
  plan: null,
  quotaOn: false,
  quota: null,
  hasPlanQuota: false,
  selfCheckinEnabled: false,
}

/** Plano, cota e confirmação de presença da academia: o que a ficha da aula precisa saber. */
export async function getBookingContext(
  adminClient: AdminClient,
  a: { orgId: string; userId: string; today: string },
): Promise<BookingContext> {
  const plan = await getActivePlan(adminClient, a.userId, a.orgId)
  const quotaOn = await isQuotaEnforced(adminClient, a.orgId)
  // Só busca quando a academia ligou a regra e o aluno tem plano ativo (evita consulta à toa).
  const quota = quotaOn && plan ? await getQuotaSnapshot(adminClient, a.userId, a.orgId, plan, a.today) : null

  const { data: orgRow } = await adminClient
    .from('organizations')
    .select('self_checkin_enabled')
    .eq('id', a.orgId)
    .maybeSingle()
  const selfCheckinEnabled = (orgRow as { self_checkin_enabled: boolean } | null)?.self_checkin_enabled ?? false

  return {
    plan,
    quotaOn,
    quota,
    hasPlanQuota: planQuotaAvailable({ hasPlan: plan !== null, quotaEnforced: quotaOn, remaining: quota?.remaining ?? null }),
    selfCheckinEnabled,
  }
}

/** As aulas dos próximos 7 dias, já com a ficha (quem vai, fila, reserva do aluno). */
export async function loadWeekAgendaSessions(
  { supabase, adminClient }: { supabase: ServerClient; adminClient: AdminClient },
  a: {
    orgId: string
    userId: string
    today: string
    partner: CheckinPartner | null
    creditsBalance: number
    gender: Gender | null
    context: BookingContext
  },
): Promise<AgendaSession[]> {
  const { data: enrollmentsRaw } = await supabase
    .from('enrollments')
    .select('class_id')
    .eq('student_id', a.userId)
    .eq('organization_id', a.orgId)
    .eq('is_active', true)
  const enrolledClassIds = new Set((enrollmentsRaw ?? []).map((e: { class_id: string }) => e.class_id))

  const weekEnd = addDaysISO(a.today, 6)
  const { data: rowsRaw } = await adminClient
    .from('class_sessions')
    .select(
      'id, session_date, class_id, status, cancelled_reason, start_time, end_time, court, max_students, classes(name, start_time, end_time, type, sport, max_students, court)',
    )
    .eq('organization_id', a.orgId)
    .gte('session_date', a.today)
    .lte('session_date', weekEnd)
    // Cancelada entra junto, marcada: sumir da agenda fazia o aluno descobrir na quadra.
    .in('status', ['scheduled', 'cancelled'])
    .order('session_date', { ascending: true })

  return buildAgendaSessions(adminClient, {
    orgId: a.orgId,
    userId: a.userId,
    partner: a.partner,
    selfCheckinEnabled: a.context.selfCheckinEnabled,
    enrolledClassIds,
    rows: (rowsRaw ?? []) as unknown as SessionRowWithClass[],
    creditsBalance: a.creditsBalance,
    hasPlanQuota: a.context.hasPlanQuota,
    studentGender: a.gender,
  })
}

export interface ArenaAgenda {
  currentMonth: string
  weekEvents: ArenaEvent[]
  monthEvents: ArenaEvent[]
  orgHolidays: { date: string; name: string; recess?: boolean }[]
  weekHolidays: HolidayMap
}

/** Torneio e day use da semana, o mês corrente e os feriados: o que a arena tem além da aula. */
export async function loadArenaAgenda(
  adminClient: AdminClient,
  a: { orgId: string; userId: string; today: string },
): Promise<ArenaAgenda> {
  const weekEnd = addDaysISO(a.today, 6)
  const currentMonth = monthOf(a.today)
  const [weekEvents, monthEvents, orgHolidays] = await Promise.all([
    getArenaExtras({ orgId: a.orgId, userId: a.userId, from: a.today, to: weekEnd }),
    getArenaMonth({ orgId: a.orgId, userId: a.userId, monthISO: currentMonth }),
    // Janela larga: o calendário troca de mês no cliente, e os feriados da academia são poucos.
    getOrgHolidayRows(adminClient, a.orgId, addDaysISO(a.today, -62), addDaysISO(a.today, 400)),
  ])
  return { currentMonth, weekEvents, monthEvents, orgHolidays, weekHolidays: holidaysBetween(a.today, weekEnd, orgHolidays) }
}
