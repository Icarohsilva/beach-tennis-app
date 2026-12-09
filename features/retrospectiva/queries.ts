// features/retrospectiva/queries.ts
// Leitura crua da Retrospectiva: as três fontes de treino, já dentro da janela.
//
// Fica de fora de `next/headers` de propósito (só `import type` do cliente admin): é
// o único arquivo que toca o banco e precisa ser importável por qualquer lugar e
// testável sem montar o ambiente do Next. Quem decide QUAL academia e QUAL aluno é o
// chamador (`loaders.ts`), e passa o cliente já criado.
import type { createAdminClient } from '@/lib/supabase/server'
import { fetchAllPages } from '@/lib/supabase/paginate'
import type { RetroWindow } from '@/lib/retrospectiva/period'
import type {
  AttendanceRow,
  PartnerCheckinRow,
  RetroRows,
  SelfCheckinRow,
} from '@/lib/retrospectiva/types'

export type AdminClient = ReturnType<typeof createAdminClient>

/** O PostgREST devolve um embed de 1-para-1 como objeto OU como array de um item. */
type OneOrMany<T> = T | T[] | null | undefined

function first<T>(value: OneOrMany<T>): T | null {
  if (Array.isArray(value)) return value[0] ?? null
  return value ?? null
}

interface ClassEmbed {
  name: string | null
  start_time: string | null
}

interface SessionEmbed {
  session_date: string
  start_time: string | null
  classes: OneOrMany<ClassEmbed>
}

interface AttendanceRaw {
  student_id: string
  session_id: string
  class_sessions: OneOrMany<SessionEmbed>
}

interface SelfCheckinRaw {
  student_id: string
  class_sessions: OneOrMany<{ session_date: string }>
}

interface PartnerCheckinRaw {
  student_id: string
  checkin_date: string
}

export interface FetchRetroRowsArgs {
  orgId: string
  window: RetroWindow
  /** Quando informado, lê só este aluno; senão, a academia inteira. */
  studentId?: string
}

/**
 * Lê presenças, confirmações do aluno e check-ins de parceiro da academia dentro da
 * janela (`from`/`to` inclusivos).
 *
 * - `attendance` só com `status = 'present'`: falta e presença cancelada não são treino.
 * - `self_checkins` só `validated`: pendente e recusada nunca entram, senão o aluno
 *   ganharia treino que o professor ainda não aprovou ou negou.
 * - Sessão `cancelled` fica de fora das duas leituras que passam por `class_sessions`
 *   (`.neq('class_sessions.status', 'cancelled')`, no embed de join interno): a aula não
 *   aconteceu, e os relatórios já a excluem, então contá-la faria a Retrospectiva
 *   contradizer um número que o app mostra. `status` é `not null`, o `neq` não perde linha.
 * - `self_checkins` não tem data própria: o dia é o da aula (`class_sessions.session_date`).
 * - `checkins` é o check-in de parceiro (Wellhub/TotalPass): uma linha, um check-in.
 *
 * Linha cuja sessão não veio no embed é descartada: sem a data ela não tem como ser
 * contada em dia nenhum, e quebrar a página inteira por uma linha seria pior.
 */
export async function fetchRetroRows(
  admin: AdminClient,
  { orgId, window, studentId }: FetchRetroRowsArgs,
): Promise<RetroRows> {
  const [attendanceRaw, selfRaw, partnerRaw] = await Promise.all([
    fetchAllPages<AttendanceRaw>(
      (from, to) => {
        let q = admin
          .from('attendance')
          .select(
            'student_id, session_id, class_sessions!inner(session_date, start_time, classes(name, start_time))',
          )
          .eq('organization_id', orgId)
          .eq('status', 'present')
          .neq('class_sessions.status', 'cancelled')
          .gte('class_sessions.session_date', window.from)
          .lte('class_sessions.session_date', window.to)
        if (studentId) q = q.eq('student_id', studentId)
        return q.order('id', { ascending: true }).range(from, to)
      },
      { label: 'retrospectiva:attendance' },
    ),
    fetchAllPages<SelfCheckinRaw>(
      (from, to) => {
        let q = admin
          .from('self_checkins')
          .select('student_id, class_sessions!inner(session_date)')
          .eq('organization_id', orgId)
          .eq('status', 'validated')
          .neq('class_sessions.status', 'cancelled')
          .gte('class_sessions.session_date', window.from)
          .lte('class_sessions.session_date', window.to)
        if (studentId) q = q.eq('student_id', studentId)
        return q.order('id', { ascending: true }).range(from, to)
      },
      { label: 'retrospectiva:self_checkins' },
    ),
    fetchAllPages<PartnerCheckinRaw>(
      (from, to) => {
        let q = admin
          .from('checkins')
          .select('student_id, checkin_date')
          .eq('organization_id', orgId)
          .gte('checkin_date', window.from)
          .lte('checkin_date', window.to)
        if (studentId) q = q.eq('student_id', studentId)
        return q.order('id', { ascending: true }).range(from, to)
      },
      { label: 'retrospectiva:checkins' },
    ),
  ])

  const attendance: AttendanceRow[] = []
  for (const row of attendanceRaw) {
    const session = first(row.class_sessions)
    if (!session) continue
    const cls = first(session.classes)
    attendance.push({
      studentId: row.student_id,
      sessionId: row.session_id,
      date: session.session_date,
      // A sessão pode ter sido remarcada (override); sem ele vale o horário da turma.
      startTime: session.start_time ?? cls?.start_time ?? null,
      className: cls?.name ?? null,
    })
  }

  const selfCheckins: SelfCheckinRow[] = []
  for (const row of selfRaw) {
    const session = first(row.class_sessions)
    if (!session) continue
    selfCheckins.push({ studentId: row.student_id, date: session.session_date })
  }

  const partnerCheckins: PartnerCheckinRow[] = partnerRaw.map((row) => ({
    studentId: row.student_id,
    date: row.checkin_date,
  }))

  return { attendance, selfCheckins, partnerCheckins }
}
