// features/aulas/recessCancel.ts
// Cancela, em lote, as aulas já geradas dentro de um recesso da arena.
//
// Cada aula passa pelo MESMO estorno do cancelamento avulso (refundSessionBookings): quem
// usou crédito recebe de volta, quem é de plano ou parceiro tem a aula isenta da cota, a
// Liga revoga o ponto e a fila de espera é dispensada. A diferença está no AVISO: o
// cancelamento avulso manda uma notificação por aula, e um recesso de duas semanas viraria
// dezenas de avisos para o mesmo aluno. Aqui cada aluno recebe UM, com o período.
//
// Não é 'use server' de propósito: tudo que um arquivo assim exporta vira endpoint público.
// Quem autentica é recessActions.ts.
import * as Sentry from '@sentry/nextjs'
import type { createAdminClient } from '@/lib/supabase/server'
import { fetchAllPages, chunk, IN_CHUNK_SIZE } from '@/lib/supabase/paginate'
import { mapWithConcurrency } from '@/lib/utils/concurrency'
import { notifyUsers } from '@/lib/notifications/dispatch'
import { recessNotice, sessionAlreadyStarted } from '@/lib/aulas/recess'
import { refundSessionBookings } from './cancelSessionBookings'
import { expectedStudentIds } from './sessionUtils'

type AdminClient = ReturnType<typeof createAdminClient>

/** Quanto tempo a função pode gastar antes de devolver "falta continuar" ao admin. */
export const RECESS_CANCEL_BUDGET_MS = 40_000

export interface RecessCancelResult {
  /** Aulas canceladas nesta passada. */
  sessionsCancelled: number
  /** Reservas confirmadas encerradas. */
  bookingsCancelled: number
  /** Quantas devolveram um crédito. */
  creditsRefunded: number
  /** Aulas de hoje que já tinham começado: ficam como estão, o aluno teve a aula. */
  alreadyStarted: number
  /** Aulas do período que ainda estão agendadas (prazo estourado ou falha): é só continuar. */
  remaining: number
  /** Alunos avisados nesta passada. */
  notified: number
}

interface SessionRow {
  id: string
  class_id: string
  session_date: string
  start_time: string | null
  class: { name: string; sport: string | null; start_time: string } | { name: string; sport: string | null; start_time: string }[] | null
}

function classOf(s: SessionRow) {
  return Array.isArray(s.class) ? s.class[0] ?? null : s.class
}

/**
 * Cancela as aulas agendadas de [start, end]. Idempotente: só mexe em aula `scheduled`,
 * então rodar de novo (depois de estourar o prazo, ou duas vezes por engano) continua de
 * onde parou e não devolve crédito duas vezes.
 */
export async function cancelRecessSessions(
  client: AdminClient,
  input: {
    orgId: string
    name: string
    start: string
    end: string
    now?: Date
    /** Instante (ms epoch) a partir do qual não se inicia aula nova. */
    deadline?: number
  },
): Promise<RecessCancelResult> {
  const { orgId, name, start, end } = input
  const now = input.now ?? new Date()
  const deadline = input.deadline ?? Date.now() + RECESS_CANCEL_BUDGET_MS

  // Volume cresce com o tamanho da academia (turmas x dias do recesso): sempre paginado.
  const sessions = await fetchAllPages<SessionRow>(
    (from, to) =>
      client
        .from('class_sessions')
        .select('id, class_id, session_date, start_time, class:classes(name, sport, start_time)')
        .eq('organization_id', orgId)
        .eq('status', 'scheduled')
        .gte('session_date', start)
        .lte('session_date', end)
        .order('session_date', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    { label: 'recess/sessions' },
  )

  // A aula de hoje que já começou aconteceu: cancelar devolveria crédito de aula dada.
  const toCancel: SessionRow[] = []
  let alreadyStarted = 0
  for (const s of sessions) {
    const startTime = s.start_time ?? classOf(s)?.start_time
    if (startTime && sessionAlreadyStarted(s.session_date, startTime, now)) alreadyStarted++
    else toCancel.push(s)
  }

  const audience = new Set<string>()
  let sessionsCancelled = 0
  let bookingsCancelled = 0
  let creditsRefunded = 0
  let failed = 0

  const { skipped } = await mapWithConcurrency(
    toCancel,
    async (s) => {
      const cls = classOf(s)
      try {
        // Quem avisar é levantado ANTES do estorno, que cancela as reservas confirmadas.
        const expected = await expectedStudentIds(client, { orgId, sessionId: s.id, classId: s.class_id })

        // `.eq('status','scheduled')` fecha a corrida com um cancelamento manual simultâneo:
        // quem perde a disputa não estorna de novo.
        const { data: updated, error } = await client
          .from('class_sessions')
          .update({ status: 'cancelled', cancelled_reason: `Recesso: ${name}` })
          .eq('id', s.id)
          .eq('organization_id', orgId)
          .eq('status', 'scheduled')
          .select('id')
        if (error) throw new Error(error.message)
        if (!updated || updated.length === 0) return

        const devolucao = await refundSessionBookings(client, {
          sessionId: s.id,
          orgId,
          reason: `Recesso da arena: ${cls?.name ?? 'aula'} (${s.session_date})`,
          sport: cls?.sport ?? null,
        })
        sessionsCancelled++
        bookingsCancelled += devolucao.cancelled
        creditsRefunded += devolucao.refunded
        for (const id of [...expected, ...devolucao.studentIds, ...devolucao.waitlistStudentIds]) audience.add(id)
      } catch (err) {
        failed++
        console.error('[cancelRecessSessions] aula falhou', {
          sessionId: s.id,
          error: err instanceof Error ? err.message : String(err),
        })
        Sentry.captureException(err, { tags: { feature: 'recess' }, extra: { sessionId: s.id, orgId } })
      }
    },
    { concurrency: 4, deadline },
  )

  const notified = await notifyRecess(client, { orgId, name, start, end, studentIds: Array.from(audience) })

  return {
    sessionsCancelled,
    bookingsCancelled,
    creditsRefunded,
    alreadyStarted,
    remaining: skipped + failed,
    notified,
  }
}

/**
 * Um aviso por aluno, pelos quatro canais (mesmo caminho do cancelamento de aula, para o
 * recado chegar a quem não vai abrir o app). Se o cancelamento precisou de mais de uma
 * passada, quem já recebeu este mesmo aviso não recebe de novo. Best-effort: falha de
 * envio nunca desfaz o cancelamento, que já está gravado.
 */
async function notifyRecess(
  client: AdminClient,
  input: { orgId: string; name: string; start: string; end: string; studentIds: string[] },
): Promise<number> {
  const { orgId, name, start, end, studentIds } = input
  if (studentIds.length === 0) return 0
  const { title, body } = recessNotice(name, start, end)

  try {
    // Dedupe pelo próprio texto: título e corpo trazem o nome e o período do recesso.
    const already = new Set<string>()
    for (const ids of chunk(studentIds, IN_CHUNK_SIZE)) {
      const { data } = await client
        .from('notifications')
        .select('user_id')
        .eq('organization_id', orgId)
        .eq('type', 'class_cancelled')
        .eq('title', title)
        .eq('body', body)
        .in('user_id', ids)
      for (const r of (data ?? []) as { user_id: string }[]) already.add(r.user_id)
    }
    const ids = studentIds.filter((id) => !already.has(id))
    if (ids.length === 0) return 0

    const emailById = new Map<string, string>()
    const phoneById = new Map<string, string | null>()
    for (const part of chunk(ids, IN_CHUNK_SIZE)) {
      const [{ data: emailRows }, { data: profileRows }] = await Promise.all([
        client.from('user_emails').select('id, email').in('id', part),
        client.from('profiles').select('id, phone').in('id', part),
      ])
      for (const r of (emailRows ?? []) as { id: string; email: string }[]) emailById.set(r.id, r.email)
      for (const r of (profileRows ?? []) as { id: string; phone: string | null }[]) phoneById.set(r.id, r.phone)
    }

    await notifyUsers(client, {
      orgId,
      recipients: ids.map((id) => ({ userId: id, email: emailById.get(id) ?? null, phone: phoneById.get(id) ?? null })),
      type: 'class_cancelled',
      title,
      body,
      channels: ['inapp', 'email', 'whatsapp', 'push'],
    })
    return ids.length
  } catch (err) {
    console.error('[cancelRecessSessions] aviso falhou', { orgId, error: err instanceof Error ? err.message : String(err) })
    Sentry.captureException(err, { tags: { channel: 'dispatch', notificationType: 'class_cancelled' }, extra: { orgId } })
    return 0
  }
}

/** Quantas aulas ainda agendadas e quantas reservas confirmadas há num período (prévia e "falta continuar"). */
export async function countRecessImpact(
  client: AdminClient,
  input: { orgId: string; start: string; end: string },
): Promise<{ sessions: number; bookings: number }> {
  const { orgId, start, end } = input
  const [{ count: sessions }, { count: bookings }] = await Promise.all([
    client
      .from('class_sessions')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', orgId)
      .eq('status', 'scheduled')
      .gte('session_date', start)
      .lte('session_date', end),
    client
      .from('session_bookings')
      .select('id, class_sessions!inner(session_date, status)', { count: 'exact', head: true })
      .eq('organization_id', orgId)
      .eq('status', 'confirmed')
      .eq('class_sessions.status', 'scheduled')
      .gte('class_sessions.session_date', start)
      .lte('class_sessions.session_date', end),
  ])
  return { sessions: sessions ?? 0, bookings: bookings ?? 0 }
}
