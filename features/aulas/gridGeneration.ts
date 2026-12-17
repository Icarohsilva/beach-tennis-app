// features/aulas/gridGeneration.ts
// Núcleo ÚNICO de geração semanal da grade. Chamado por: criar turma, botão
// "gerar dia", botão "gerar semana", botão "gerar aula" da turma e o cron de
// auto-geração. Gera as sessões (idempotente) e reserva os alunos fixos elegíveis.
//
// Gerar tem DUAS metades, e por muito tempo só a primeira existia:
//
//   1. criar a sessão que falta — o upsert com `ignoreDuplicates`;
//   2. reabrir a sessão que foi cancelada — o update logo abaixo.
//
// A segunda existe porque o teste de existência da primeira é o índice único
// (class_id, session_date), e índice não olha `status`. Sessão cancelada era
// conflito, era pulada, e ficava cancelada para sempre: quem cancelasse a aula
// esperando que a geração a reconstruísse esperava sentado.
import { createAdminClient } from '@/lib/supabase/server'
import { chunk, IN_CHUNK_SIZE } from '@/lib/supabase/paginate'
import { buildSessionRows } from './sessionUtils'
import { reconcileAllActiveEnrollments } from './creditReconciliation'
import { restoreSessionBookings } from './reopenSessionBookings'
import { getHolidayMap } from './holidayQueries'
import { parsePeriod, utcRange } from '@/features/espacos/conflictQueries'
import { addDaysStr } from '@/lib/utils/gridSchedule'
import type { Holiday } from '@/lib/aulas/holidays'

type AdminClient = ReturnType<typeof createAdminClient>

/** Resultado neutro — usado nas saídas antecipadas e no erro de upsert. */
const EMPTY = {
  sessionsCreated: 0,
  sessionsReopened: 0,
  studentsBooked: 0,
  quotaSkipped: 0,
  missedCheckinSkipped: 0,
  rentalBlocked: 0,
  holidaysSkipped: [] as Holiday[],
}

export interface GenerateGridResult {
  /**
   * Sessões efetivamente INSERIDAS nesta chamada — não conta as que já existiam
   * e foram puladas pelo upsert idempotente, nem as reabertas (essas têm campo
   * próprio). É o que libera o push de "a grade está no ar", que só faz sentido
   * para aula que passou a existir agora.
   */
  sessionsCreated: number
  /**
   * Sessões que estavam canceladas e voltaram a `scheduled` nesta chamada.
   *
   * Separado de `sessionsCreated` porque o público é outro: quem precisa saber
   * de uma aula reaberta são os alunos daquela aula, que já receberam o aviso de
   * cancelamento — não a academia inteira.
   */
  sessionsReopened: number
  studentsBooked: number
  /** Alunos fixos que ficaram sem vínculo nesta rodada por falta de cota. */
  quotaSkipped: number
  /** Alunos fixos que ficaram sem vínculo por pendência de check-in em aberto. */
  missedCheckinSkipped: number
  /**
   * Aulas canceladas que NÃO foram reabertas porque o espaço tem um aluguel vivo no
   * horário delas. Reabrir gravaria a aula como encaixe forçado por cima do aluguel pago,
   * em silêncio; a aula fica cancelada e o admin decide (cancelar o aluguel ou deixar).
   */
  rentalBlocked?: number
  /**
   * Feriados da janela que a geração pulou (nem criou nem reabriu aula). Vai
   * para a resposta do admin: sem isso "gerei a semana e a quinta ficou vazia"
   * pareceria defeito.
   */
  holidaysSkipped?: Holiday[]
  /** Presente quando o upsert de class_sessions falhou — chamador não deve tratar como sucesso. */
  error?: string
}

/**
 * Gera as sessões das turmas ativas da org no intervalo [from, to] e reserva os
 * fixos. `opts.dayOfWeek` restringe às turmas daquele dia; `opts.classId` a uma
 * turma.
 *
 * Idempotente nas duas metades: o upsert com `ignoreDuplicates` não duplica
 * sessão existente, e a reabertura só toca em quem está `cancelled` — rodar duas
 * vezes seguidas não muda nada na segunda.
 */
export async function generateGrid(
  orgId: string,
  from: string, // yyyy-MM-dd
  to: string, // yyyy-MM-dd
  opts: {
    dayOfWeek?: number
    classId?: string
    /**
     * Gera também nos feriados. É o "gerar mesmo assim" do admin, que apontou
     * para aquele dia ou aquela turma sabendo que é feriado. Toda geração em
     * lote (semana, cron, turma nova) deixa desligado.
     */
    includeHolidays?: boolean
  } = {},
  injectedClient?: AdminClient,
): Promise<GenerateGridResult> {
  const client = injectedClient ?? createAdminClient()

  let q = client
    .from('classes')
    .select('id, day_of_week')
    .eq('organization_id', orgId)
    .eq('is_active', true)
  if (opts.dayOfWeek !== undefined) q = q.eq('day_of_week', opts.dayOfWeek)
  if (opts.classId !== undefined) q = q.eq('id', opts.classId)

  const { data: classesRaw } = await q
  const classes = (classesRaw ?? []) as { id: string; day_of_week: number }[]
  if (classes.length === 0) return EMPTY

  // Feriado (nacional ou marcado pela academia) fica fora das linhas, e por isso
  // fora das DUAS metades: não cria a aula e não reabre a que foi cancelada. A
  // segunda é a que importa no dia a dia: antes, o feriado cancelado à mão
  // voltava sozinho na geração seguinte.
  const allRows = classes.flatMap((c) => buildSessionRows(c.id, c.day_of_week, from, to))
  const holidays = opts.includeHolidays ? {} : await getHolidayMap(client, orgId, from, to)
  const rows = allRows.filter((r) => !holidays[r.session_date])
  const holidaysSkipped = Object.values(holidays)
    .filter((h) => allRows.some((r) => r.session_date === h.date))
    .sort((a, b) => a.date.localeCompare(b.date))
  let sessionsCreated = 0
  let sessionsReopened = 0
  let rentalBlocked = 0
  if (rows.length > 0) {
    // organization_id é preenchido pelo trigger trg_set_org (deriva de class_id).
    // .select() com ignoreDuplicates devolve SÓ as linhas inseridas (conflitos
    // são pulados e não voltam) → contagem real de sessões novas, não tentadas.
    const { data: inserted, error: upsertErr } = await client
      .from('class_sessions')
      .upsert(rows, { onConflict: 'class_id,session_date', ignoreDuplicates: true })
      .select('id')

    if (upsertErr) {
      console.error('[generateGrid] upsert de class_sessions falhou', {
        orgId, from, to, error: upsertErr.message,
      })
      return { ...EMPTY, holidaysSkipped, error: upsertErr.message }
    }
    sessionsCreated = inserted?.length ?? 0

    const { reopened, blockedByRental } = await reopenCancelledSessions(client, orgId, rows)
    sessionsReopened = reopened.length
    rentalBlocked = blockedByRental
    if (blockedByRental > 0) {
      console.warn('[generateGrid] aula cancelada não reaberta: há aluguel no horário', {
        orgId, from, to, blocked: blockedByRental,
      })
    }

    // Devolve as reservas que o cancelamento tirou, ANTES da reconciliação: é
    // ela que re-reserva os fixos, e ela só reserva quem não tem reserva
    // nenhuma na sessão.
    if (reopened.length > 0) {
      await restoreSessionBookings(client, { sessionIds: reopened, orgId })
    }
  }

  const rec = await reconcileAllActiveEnrollments(from, to, orgId)

  return {
    sessionsCreated,
    sessionsReopened,
    studentsBooked: rec.booked,
    quotaSkipped: rec.quotaSkipped,
    missedCheckinSkipped: rec.missedCheckinSkipped,
    rentalBlocked,
    holidaysSkipped,
  }
}

/**
 * Volta para `scheduled` as sessões canceladas que a geração acabou de cobrir.
 *
 * Recebe as MESMAS linhas do upsert, e não um intervalo de datas, porque essa
 * lista é a definição de "sessão que deveria existir": ela já é o produto de
 * (turma ativa no escopo × datas do dia da semana dela). Duas consequências que
 * são o ponto todo desta função:
 *
 * - aula de turma **excluída** não ressuscita. `deleteClass` cancela as futuras e
 *   faz `is_active = false`; a turma sai da consulta lá em cima, então não está
 *   nas linhas, então não é reaberta. Sem isso, "Gerar semana" desfaria a
 *   exclusão de uma turma.
 * - aula de uma data que não bate mais com o dia da turma (a turma mudou de
 *   terça para quarta) também não volta: aquela data não é mais gerada.
 *
 * `.eq('status', 'cancelled')` é a terceira trava, e a mais importante: aula
 * `completed` tem chamada feita e presença gravada em cima dela. Reabrir
 * reescreveria um fato passado.
 *
 * Agrupa por data para não fazer uma consulta por turma: numa janela de 7 dias
 * são no máximo 7 updates, independentemente do tamanho da academia.
 */
async function reopenCancelledSessions(
  client: AdminClient,
  orgId: string,
  rows: { class_id: string; session_date: string }[],
): Promise<{ reopened: string[]; blockedByRental: number }> {
  const classIdsByDate = new Map<string, string[]>()
  for (const r of rows) {
    const list = classIdsByDate.get(r.session_date)
    if (list) list.push(r.class_id)
    else classIdsByDate.set(r.session_date, [r.class_id])
  }

  const reopened: string[] = []
  let blockedByRental = 0
  let rentals: Map<string, { spaceNumber: number; start: string; end: string }[]>
  try {
    rentals = await liveRentalsByDate(client, orgId, Array.from(classIdsByDate.keys()))
  } catch (err) {
    // Sem saber se há aluguel NÃO se reabre (é justamente o que se evita), mas a falha não
    // derruba a geração: as sessões novas já estão gravadas e a reabertura é retentável
    // na próxima passada.
    console.error('[generateGrid] leitura dos aluguéis falhou; reabertura adiada', {
      orgId, error: err instanceof Error ? err.message : String(err),
    })
    return { reopened: [], blockedByRental: 0 }
  }

  for (const [date, classIds] of Array.from(classIdsByDate.entries())) {
    // chunk porque a lista de ids vai na URL do PostgREST.
    for (const ids of chunk(classIds, IN_CHUNK_SIZE)) {
      // Dia com aluguel vivo: reabrir só quem NÃO se sobrepõe a ele. Sem aluguel no dia
      // (o caso comum) o update segue o caminho de sempre, por turma.
      let sessionIds: string[] | null = null
      const dayRentals = rentals.get(date)
      if (dayRentals && dayRentals.length > 0) {
        const { data: cancelled } = await client
          .from('class_sessions')
          .select('id, start_time, end_time, court, class:classes(court, start_time, end_time)')
          .eq('organization_id', orgId)
          .eq('session_date', date)
          .in('class_id', ids)
          .eq('status', 'cancelled')
        const allowed: string[] = []
        for (const c of (cancelled ?? []) as CancelledRow[]) {
          const cls = Array.isArray(c.class) ? c.class[0] : c.class
          if (!cls) continue
          // O efetivo da data (override ou turma): é ele que ocupa o espaço.
          const court = c.court ?? cls.court
          const start = (c.start_time ?? cls.start_time).slice(0, 5)
          const end = (c.end_time ?? cls.end_time).slice(0, 5)
          const hit = court != null && dayRentals.some((rt) =>
            rt.spaceNumber === court && rt.start < end && start < rt.end)
          if (hit) blockedByRental++
          else allowed.push(c.id)
        }
        if (allowed.length === 0) continue
        sessionIds = allowed
      }

      let upd = client
        .from('class_sessions')
        .update({ status: 'scheduled', cancelled_reason: null })
        .eq('organization_id', orgId)
        .eq('session_date', date)
      upd = sessionIds ? upd.in('id', sessionIds) : upd.in('class_id', ids)
      const { data, error } = await upd
        .eq('status', 'cancelled')
        .select('id')

      if (error) {
        // Não derruba a geração: as sessões novas já estão gravadas, e a
        // reabertura é retentável na próxima passada (é idempotente).
        console.error('[generateGrid] reabertura de sessões falhou', {
          orgId, date, error: error.message,
        })
        continue
      }

      for (const s of (data ?? []) as { id: string }[]) reopened.push(s.id)
    }
  }

  return { reopened, blockedByRental }
}

interface CancelledRow {
  id: string
  start_time: string | null
  end_time: string | null
  court: number | null
  class:
    | { court: number | null; start_time: string; end_time: string }
    | { court: number | null; start_time: string; end_time: string }[]
    | null
}

/**
 * Aluguéis VIVOS (confirmados ou com hold ainda válido) por data de parede em BRT, para as
 * datas dadas. Uma leitura só para a janela inteira; sem aluguel devolve mapa vazio.
 * Falha de leitura propaga: reabrir sem saber se há aluguel é justamente o que se evita.
 */
async function liveRentalsByDate(
  client: AdminClient,
  orgId: string,
  dates: string[],
): Promise<Map<string, { spaceNumber: number; start: string; end: string }[]>> {
  const out = new Map<string, { spaceNumber: number; start: string; end: string }[]>()
  if (dates.length === 0) return out
  const sorted = [...dates].sort()
  const { data, error } = await client
    .from('space_occupancies')
    .select('period, expires_at, spaces(number)')
    .eq('organization_id', orgId)
    .eq('source_type', 'rental')
    .overlaps('period', utcRange(addDaysStr(sorted[0], -1), addDaysStr(sorted[sorted.length - 1], 1)))
  if (error) throw new Error(`aluguéis da janela: ${error.message}`)
  const nowMs = Date.now()
  const wanted = new Set(dates)
  type R = { period: string; expires_at: string | null; spaces: { number: number } | { number: number }[] | null }
  for (const r of (data ?? []) as R[]) {
    if (r.expires_at) {
      const ms = new Date(r.expires_at.trim().replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')).getTime()
      if (!Number.isNaN(ms) && ms <= nowMs) continue
    }
    const sp = Array.isArray(r.spaces) ? r.spaces[0] : r.spaces
    const per = parsePeriod(r.period)
    if (!sp || !per || !wanted.has(per.date)) continue
    const list = out.get(per.date) ?? []
    list.push({ spaceNumber: sp.number, start: per.start, end: per.end })
    out.set(per.date, list)
  }
  return out
}

/**
 * Há aluguel VIVO sobrepondo esta aula (quadra e horário EFETIVOS da data) ou não? Usado ao
 * REABRIR uma aula à mão: a aula cancelada não ocupa o espaço, então o horário pôde ser alugado,
 * e reabrir por cima gravaria a aula como `forced` sem ninguém ver (a mesma proteção que
 * `generateGrid` aplica na reabertura em lote). Falha de leitura propaga: reabrir sem saber é o
 * que se evita.
 */
export async function hasLiveRentalOverlap(
  client: AdminClient,
  orgId: string,
  slot: { date: string; court: number | null; start: string; end: string },
): Promise<boolean> {
  if (slot.court == null) return false
  const rentals = await liveRentalsByDate(client, orgId, [slot.date])
  const start = slot.start.slice(0, 5)
  const end = slot.end.slice(0, 5)
  return (rentals.get(slot.date) ?? []).some(
    (rt) => rt.spaceNumber === slot.court && rt.start < end && start < rt.end,
  )
}
