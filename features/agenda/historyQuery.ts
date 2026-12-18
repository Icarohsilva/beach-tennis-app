// features/agenda/historyQuery.ts
// O "Passados" da agenda do aluno: presença em aula, day use confirmado e torneio com inscrição
// confirmada, dos últimos 180 dias. Cada leitura tem teto natural (um aluno, uma janela), então
// usa `.select()` direto; o `limit` só impede um cadastro absurdo de trafegar a tabela.
import type { createAdminClient } from '@/lib/supabase/server'
import { sportChip } from '@/lib/torneios/sportProfile'
import { formatTime } from '@/lib/utils/dateHelpers'
import { addDaysISO } from '@/lib/utils/agenda'
import { getSpaceNames } from '@/features/espacos/queries'
import { spaceLabel } from '@/lib/espacos/spaceLabel'
import { ATTENDANCE_TRACKING_START } from '@/lib/utils/attendanceReport'
import { podiumOutcome, sortHistory, type HistoryItem } from '@/lib/agenda/history'

type AdminClient = ReturnType<typeof createAdminClient>

export const HISTORY_DAYS = 180
const ROW_LIMIT = 400

interface AttendanceRow {
  session_id: string
  class_sessions: {
    session_date: string
    status: string
    start_time: string | null
    classes: { name: string; start_time: string; sport: string | null } | { name: string; start_time: string; sport: string | null }[] | null
  } | null
}

interface DayUseRow {
  slot_id: string
  dayuse_slots: { date: string; start_time: string; end_time: string; court: number; sport: string | null } | null
}

interface EntryRow {
  tournament_id: string
  tournaments: {
    id: string
    name: string
    date: string
    sport: string
    status: string
    winner1_id: string | null
    winner1_partner_id: string | null
    winner2_id: string | null
    winner2_partner_id: string | null
    winner3_id: string | null
    winner3_partner_id: string | null
  } | null
}

function one<T>(v: T | T[] | null): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : v
}

export async function getStudentHistory(
  admin: AdminClient,
  a: { orgId: string; userId: string; today: string },
): Promise<HistoryItem[]> {
  // Antes do corte do rastreio a presença não foi conferida: contar para trás seria chute.
  const from = [addDaysISO(a.today, -HISTORY_DAYS), ATTENDANCE_TRACKING_START].sort().at(-1) as string
  const fromDayUse = addDaysISO(a.today, -HISTORY_DAYS)

  const [attendance, dayUse, entries, spaceNames] = await Promise.all([
    admin
      .from('attendance')
      .select('session_id, class_sessions!inner(session_date, status, start_time, classes(name, start_time, sport))')
      .eq('organization_id', a.orgId)
      .eq('student_id', a.userId)
      .eq('status', 'present')
      .gte('class_sessions.session_date', from)
      .lt('class_sessions.session_date', a.today)
      .neq('class_sessions.status', 'cancelled')
      .limit(ROW_LIMIT),
    admin
      .from('dayuse_bookings')
      .select('slot_id, dayuse_slots!inner(date, start_time, end_time, court, sport)')
      .eq('organization_id', a.orgId)
      .eq('student_id', a.userId)
      .eq('status', 'confirmed')
      .gte('dayuse_slots.date', fromDayUse)
      .lt('dayuse_slots.date', a.today)
      .limit(ROW_LIMIT),
    admin
      .from('tournament_entries')
      .select(
        'tournament_id, tournaments!inner(id, name, date, sport, status, winner1_id, winner1_partner_id, winner2_id, winner2_partner_id, winner3_id, winner3_partner_id)',
      )
      .eq('organization_id', a.orgId)
      .eq('entry_status', 'confirmed')
      .or(`player_id.eq.${a.userId},partner_id.eq.${a.userId}`)
      .neq('tournaments.status', 'draft')
      .gte('tournaments.date', fromDayUse)
      .lt('tournaments.date', a.today)
      .limit(ROW_LIMIT),
    getSpaceNames(admin, a.orgId),
  ])

  const items: HistoryItem[] = []

  for (const row of (attendance.data ?? []) as unknown as AttendanceRow[]) {
    const s = row.class_sessions
    const cls = s ? one(s.classes) : null
    if (!s || !cls) continue
    items.push({
      id: `aula:${row.session_id}`,
      kind: 'aula',
      date: s.session_date,
      start: s.start_time ?? cls.start_time,
      title: cls.name,
      subtitle: cls.sport ? sportChip(cls.sport).label : null,
      sport: cls.sport,
      outcome: 'Presente',
      href: null,
    })
  }

  for (const row of (dayUse.data ?? []) as unknown as DayUseRow[]) {
    const d = row.dayuse_slots
    if (!d) continue
    items.push({
      id: `dayuse:${row.slot_id}`,
      kind: 'dayuse',
      date: d.date,
      start: d.start_time,
      title: spaceLabel(spaceNames, d.court),
      subtitle: `${formatTime(d.start_time)} às ${formatTime(d.end_time)}`,
      sport: d.sport,
      outcome: 'Reservado',
      href: null,
    })
  }

  // A mesma inscrição pode vir como titular e como parceiro em duas linhas; um torneio, um item.
  const seen = new Set<string>()
  for (const row of (entries.data ?? []) as unknown as EntryRow[]) {
    const t = row.tournaments
    if (!t || seen.has(t.id)) continue
    seen.add(t.id)
    const position: 1 | 2 | 3 | null =
      t.status !== 'finished' ? null
      : t.winner1_id === a.userId || t.winner1_partner_id === a.userId ? 1
      : t.winner2_id === a.userId || t.winner2_partner_id === a.userId ? 2
      : t.winner3_id === a.userId || t.winner3_partner_id === a.userId ? 3
      : null
    items.push({
      id: `torneio:${t.id}`,
      kind: 'torneio',
      date: t.date,
      start: null,
      title: t.name,
      subtitle: sportChip(t.sport).label,
      sport: t.sport,
      outcome: podiumOutcome(position),
      href: `/torneios/${t.id}`,
    })
  }

  return sortHistory(items)
}
