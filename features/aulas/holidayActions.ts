'use server'
// features/aulas/holidayActions.ts
// O admin marca (ou desmarca) um dia como feriado da academia. Os nacionais vêm
// do código (lib/aulas/holidays.ts) e não precisam ser marcados.
//
// Marcar só muda o que a grade GERA daqui para frente. As aulas que já foram
// geradas para o dia continuam lá até alguém cancelar; por isso marcar oferece
// cancelar as do dia pelo cancelamento de sempre (setSessionCancelled), que
// devolve crédito, isenta a cota e avisa os alunos.
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/server'
import { brtToday } from '@/lib/utils/gridSchedule'
import { requireAdmin } from './authGuards'
import { setSessionCancelled } from './adminActions'
import { MAX_HOLIDAY_NAME } from '@/lib/aulas/holidays'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function revalidateAgendas() {
  revalidatePath('/admin/dashboard')
  revalidatePath('/admin/grade')
  revalidatePath('/home')
}

export async function markHoliday(input: {
  date: string
  name: string
  /** Cancela as aulas já geradas para o dia, avisando os alunos. */
  cancelSessions: boolean
}): Promise<{ error?: string; cancelled?: number; failed?: number }> {
  const { userId, orgId, error } = await requireAdmin()
  if (error) return { error }

  if (!DATE_RE.test(input.date)) return { error: 'Data inválida.' }
  if (input.date < brtToday(new Date())) return { error: 'Não dá para marcar feriado num dia que já passou.' }
  const name = input.name.trim().replace(/\s+/g, ' ')
  if (!name) return { error: 'Dê um nome ao feriado (ex.: Aniversário da cidade).' }
  if (name.length > MAX_HOLIDAY_NAME) return { error: `Nome com no máximo ${MAX_HOLIDAY_NAME} caracteres.` }

  const admin = createAdminClient()
  const { error: upErr } = await admin
    .from('org_holidays')
    .upsert({ organization_id: orgId, date: input.date, name, created_by: userId }, { onConflict: 'organization_id,date' })
  if (upErr) return { error: 'Não foi possível marcar o feriado. Tente novamente.' }

  let cancelled = 0
  let failed = 0
  if (input.cancelSessions) {
    const { data: sessions } = await admin
      .from('class_sessions')
      .select('id')
      .eq('organization_id', orgId)
      .eq('session_date', input.date)
      .eq('status', 'scheduled')
    for (const s of (sessions ?? []) as { id: string }[]) {
      const r = await setSessionCancelled(s.id, true, `Feriado: ${name}`)
      if (r.error) failed++
      else cancelled++
    }
  }

  revalidateAgendas()
  return { cancelled, failed }
}

/**
 * Tira o feriado que a academia marcou. Não gera nem reabre aula: o admin decide
 * se quer aula naquele dia e gera pelo calendário.
 */
export async function removeHoliday(date: string): Promise<{ error?: string }> {
  const { orgId, error } = await requireAdmin()
  if (error) return { error }
  if (!DATE_RE.test(date)) return { error: 'Data inválida.' }

  const { error: delErr } = await createAdminClient()
    .from('org_holidays')
    .delete()
    .eq('organization_id', orgId)
    .eq('date', date)
  if (delErr) return { error: 'Não foi possível remover o feriado. Tente novamente.' }

  revalidateAgendas()
  return {}
}
