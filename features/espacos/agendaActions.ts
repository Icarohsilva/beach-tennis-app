'use server'

// Mover uma aula pela agenda (arrastar no /admin/agenda). Só o dono.
// Tudo que não é `moveSessionOnAgenda` fica privado: o que um arquivo 'use server'
// exporta vira endpoint público.
import * as Sentry from '@sentry/nextjs'
import { revalidatePath } from 'next/cache'
import { createAdminClient, getStaffContext } from '@/lib/supabase/server'
import { updateSessionOverride } from '@/features/aulas/adminActions'
import { expectedStudentIds } from '@/features/aulas/sessionUtils'
import { notifyUsers } from '@/lib/notifications/dispatch'
import { resolveSession } from '@/lib/aulas/sessionOverride'
import { spaceLabel } from '@/lib/espacos/spaceLabel'
import { isCourtOption } from '@/lib/espacos/spaceOptions'
import { conflictOutcome, findDateConflicts, type ConflictSummary } from './conflictQueries'
import { getSpaceNames } from './queries'

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/

interface SessionRow {
  id: string
  class_id: string
  session_date: string
  status: string
  start_time: string | null
  end_time: string | null
  court: number | null
  max_students: number | null
  class: ClassRow | ClassRow[] | null
}
interface ClassRow {
  name: string
  start_time: string
  end_time: string
  court: number | null
  max_students: number
}

export async function moveSessionOnAgenda(
  sessionId: string,
  to: { spaceNumber: number; start: string; end: string },
  opts?: { allowConflicts?: boolean },
): Promise<{ error?: string; conflicts?: ConflictSummary[]; affected?: number; warning?: string }> {
  const staff = await getStaffContext()
  if (!staff) return { error: 'Academia não encontrada.' }
  if (!staff.isOwner) return { error: 'Só o dono da arena muda a agenda.' }
  const orgId = staff.organizationId

  const client = createAdminClient()

  const { data } = await client
    .from('class_sessions')
    .select('id, class_id, session_date, status, start_time, end_time, court, max_students, class:classes(name, start_time, end_time, court, max_students)')
    .eq('id', sessionId)
    .eq('organization_id', orgId)
    .maybeSingle()
  const session = data as SessionRow | null
  const cls = Array.isArray(session?.class) ? session?.class[0] : session?.class
  if (!session || !cls) return { error: 'Aula não encontrada.' }
  if (session.status !== 'scheduled') return { error: 'Esta aula não pode mais ser movida.' }

  // Aula que já começou tem gente na quadra (ou chamada a fazer): mover agora avisaria
  // os alunos de um horário que já passou. BRT é UTC-3 fixo desde 2019.
  const eff = resolveSession(session, cls)
  const startsAt = new Date(`${session.session_date}T${eff.startTime.slice(0, 5)}:00-03:00`).getTime()
  if (!(startsAt > Date.now())) return { error: 'Esta aula já começou.' }

  const start = String(to.start ?? '')
  const end = String(to.end ?? '')
  if (!HHMM.test(start) || !HHMM.test(end) || start >= end) {
    return { error: 'Horário inválido: o fim tem de ser depois do início.' }
  }
  const { data: space } = await client
    .from('spaces')
    .select('number, kind, is_active')
    .eq('organization_id', orgId)
    .eq('number', to.spaceNumber)
    .maybeSingle()
  if (!space) return { error: 'Espaço não encontrado.' }
  // Só o que o seletor da turma ofereceria (lib/espacos/spaceOptions): quadra ativa, ou a
  // quadra em que a aula já está — o seletor mantém a atual mesmo inativa, e mudar só o
  // horário dentro dela continua possível.
  if (!isCourtOption(space) && space.number !== eff.court) {
    return {
      error: space.is_active
        ? 'Este espaço não é quadra: aula só vai para uma quadra.'
        : 'Este espaço está desativado.',
    }
  }

  const classStart = cls.start_time.slice(0, 5)
  const classEnd = cls.end_time.slice(0, 5)
  if (
    to.spaceNumber === eff.court
    && start === eff.startTime.slice(0, 5)
    && end === eff.endTime.slice(0, 5)
  ) return {}

  // O dono já está garantido: sem a flag, conflito devolve a lista; com ela, segue.
  const found = await findDateConflicts(client, orgId, {
    spaceNumber: to.spaceNumber, date: session.session_date, start, end,
    source: 'class_session', sourceId: sessionId, label: `Turma ${cls.name}`,
  })
  const gate = conflictOutcome(found, opts?.allowConflicts, true)
  if (gate) return gate

  const inherits = start === classStart && end === classEnd
  // `allowConflicts`: a checagem acima já rodou (e quem chega aqui é dono, sem aluguel no
  // caminho). `updateSessionOverride` confere de novo, barato, para o dono: um aluguel que
  // entrou entre as duas leituras também é recusado.
  const result = await updateSessionOverride(sessionId, {
    start_time: inherits ? null : start,
    end_time: inherits ? null : end,
    court: to.spaceNumber === cls.court ? null : to.spaceNumber,
    // Lotação do override da sessão, intacta: nunca copia a da turma.
    max_students: session.max_students,
  }, { allowConflicts: true })
  if (result.error) return { error: result.error }

  // Avisar é best-effort: a mudança já foi gravada. (A aula é futura: a trava acima garante.)
  let affected = 0
  try {
    const ids = await expectedStudentIds(client, { orgId, sessionId, classId: session.class_id })
    if (ids.length > 0) {
      const names = await getSpaceNames(client, orgId)
      const [, mm, dd] = session.session_date.split('-')
      await notifyUsers(client, {
        orgId,
        recipients: ids.map((userId) => ({ userId })),
        type: 'session_moved',
        title: 'Aula remarcada',
        // "em": o nome do espaço é livre ("Quadra 1", "Salão", "Espaço 2") e "na" só
        // concordava com parte deles.
        body: `${cls.name} de ${dd}/${mm} agora é ${start}–${end} em ${spaceLabel(names, to.spaceNumber)}.`,
        channels: ['inapp', 'push'],
      })
      affected = ids.length
    }
  } catch (err) {
    console.error('[moveSessionOnAgenda] aviso falhou', {
      sessionId, error: err instanceof Error ? err.message : String(err),
    })
    Sentry.captureException(err, {
      tags: { channel: 'dispatch', notificationType: 'session_moved' },
      extra: { sessionId, orgId },
    })
  }

  revalidatePath('/admin/agenda')
  return { affected, ...(result.warning ? { warning: result.warning } : {}) }
}
