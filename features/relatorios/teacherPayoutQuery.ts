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
