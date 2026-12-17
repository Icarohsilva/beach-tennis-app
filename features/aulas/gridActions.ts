// features/aulas/gridActions.ts
'use server'
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/server'
import { requireAdmin } from './authGuards'
import { generateGrid } from './gridGeneration'
import { getClassRoster, type Roster } from './enrollmentRoster'
import { notifyGridGenerated } from './gridNotify'
import { brtToday, addDaysStr, nextDateForDayOfWeek } from '@/lib/utils/gridSchedule'
import { getHolidayMap } from './holidayQueries'
import type { Holiday } from '@/lib/aulas/holidays'

interface GridActionResult {
  error?: string
  sessionsCreated?: number
  /** Aulas que estavam canceladas e voltaram. Aparece na resposta ao admin porque gerar agora pode DESFAZER um cancelamento. */
  sessionsReopened?: number
  // reservados/aConfirmar/semPlano/semCota ficam em pt-BR de propósito: são o
  // shape direto do texto exibido ao admin, diferente do inglês interno de
  // enrollmentRoster.ts.
  reservados?: number
  aConfirmar?: number
  semPlano?: number
  semCota?: number
  comPendenciaCheckin?: number
  /**
   * A data pedida é feriado e nada foi gerado: a tela pergunta se é para gerar
   * mesmo assim e chama de novo com `evenIfHoliday`.
   */
  holiday?: Holiday
  /** Feriados que a geração em lote pulou. */
  holidaysSkipped?: Holiday[]
  /** Aulas canceladas que não voltaram porque o espaço tem aluguel no horário. */
  rentalBlocked?: number
}

/**
 * A geração de UMA data apontada pelo admin cai num feriado? Então não gera e
 * devolve o feriado para a tela confirmar. Gerar em silêncio seria o contrário
 * do que a academia pediu ao não abrir no feriado; pular em silêncio deixaria o
 * admin apertando o botão sem entender por que nada aparece.
 */
async function holidayOn(orgId: string, date: string): Promise<Holiday | null> {
  return (await getHolidayMap(createAdminClient(), orgId, date, date))[date] ?? null
}

/**
 * Busca o roster com blindagem: se falhar (qualquer uma das queries internas,
 * ou até createAdminClient()), degrada para contagens zeradas em vez de
 * derrubar a Server Action. Importante: generateGrid já inseriu as sessões de
 * forma durável ANTES deste ponto, e o gate de notificação (sessionsCreated >
 * 0) depende de um upsert idempotente — se a action rejeitar aqui, um retry
 * encontra as sessões já existentes, sessionsCreated volta 0, e a notificação
 * daquelas sessões específicas NUNCA mais dispara. Perder o roster não deveria
 * também bloquear o push.
 */
async function getRosterSafe(orgId: string, opts: { dayOfWeek?: number } = {}): Promise<Roster> {
  try {
    return await getClassRoster(createAdminClient(), orgId, opts)
  } catch (err) {
    console.error('[gridActions] getClassRoster falhou', { orgId, error: err instanceof Error ? err.message : String(err) })
    return { byClass: new Map(), totals: { enrolled: 0, eligible: 0, pendingConfirmation: 0, noPlan: 0 } }
  }
}

/**
 * Roster (blindado) + notify (best-effort, gated) + revalidate + shape do retorno
 * — cauda compartilhada pelas actions de geração.
 *
 * `notifyScope: null` desliga o push de "a grade está no ar". Serve para a
 * geração de UMA turma: o escopo mais estreito de `notifyGridGenerated` é o dia
 * inteiro da academia, e anunciar a grade da terça porque uma turma foi gerada
 * avisaria muita gente sobre nada.
 */
async function finishGeneration(
  orgId: string,
  counts: {
    sessionsCreated: number
    sessionsReopened: number
    quotaSkipped: number
    missedCheckinSkipped: number
    holidaysSkipped?: Holiday[]
    rentalBlocked?: number
  },
  rosterOpts: { dayOfWeek?: number },
  notifyScope: { kind: 'week' } | { kind: 'day'; dayOfWeek: number } | null,
): Promise<GridActionResult> {
  const roster = await getRosterSafe(orgId, rosterOpts)
  if (counts.sessionsCreated > 0 && notifyScope) await notifyGridGenerated(orgId, notifyScope)

  revalidatePath('/admin/grade')
  // O calendário do painel mostra o "gerei / não gerei" e precisa refletir o
  // botão que o admin acabou de apertar.
  revalidatePath('/admin/dashboard')
  // Aula reaberta volta para a agenda do aluno.
  if (counts.sessionsReopened > 0) revalidatePath('/home')
  return {
    sessionsCreated: counts.sessionsCreated,
    sessionsReopened: counts.sessionsReopened,
    reservados: roster.totals.eligible,
    aConfirmar: roster.totals.pendingConfirmation,
    semPlano: roster.totals.noPlan,
    semCota: counts.quotaSkipped,
    comPendenciaCheckin: counts.missedCheckinSkipped,
    holidaysSkipped: counts.holidaysSkipped ?? [],
    rentalBlocked: counts.rentalBlocked ?? 0,
  }
}

/** Gera a próxima ocorrência de um dia-da-semana (todas as turmas do dia). */
export async function generateGridDay(dayOfWeek: number, evenIfHoliday = false): Promise<GridActionResult> {
  const { orgId, error } = await requireAdmin()
  if (error) return { error }

  if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6) {
    return { error: 'Dia inválido.' }
  }

  const today = brtToday(new Date())
  const target = nextDateForDayOfWeek(today, dayOfWeek)
  if (!evenIfHoliday) {
    const holiday = await holidayOn(orgId, target)
    if (holiday) return { holiday }
  }
  const r = await generateGrid(orgId, target, target, { dayOfWeek, includeHolidays: evenIfHoliday })
  if (r.error) return { error: r.error }

  return finishGeneration(orgId, r, { dayOfWeek }, { kind: 'day', dayOfWeek })
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/**
 * Gera UMA data específica (todas as turmas do dia da semana dela).
 *
 * É o que o calendário do painel dispara: lá o admin aponta para o dia 27, não
 * para "a próxima terça". `generateGridDay` não serve porque sempre resolve
 * para a ocorrência mais próxima — apertar no dia 27 geraria o dia 13.
 */
export async function generateGridDate(dateISO: string, evenIfHoliday = false): Promise<GridActionResult> {
  const { orgId, error } = await requireAdmin()
  if (error) return { error }

  if (!DATE_RE.test(dateISO)) return { error: 'Data inválida.' }
  // Gerar o passado cria sessão para aula que já aconteceu e dispara o push de
  // "já dá pra agendar" para um dia que não existe mais.
  if (dateISO < brtToday(new Date())) return { error: 'Não dá para gerar grade de um dia que já passou.' }

  const dayOfWeek = new Date(`${dateISO}T12:00:00Z`).getUTCDay()
  if (!evenIfHoliday) {
    const holiday = await holidayOn(orgId, dateISO)
    if (holiday) return { holiday }
  }
  const r = await generateGrid(orgId, dateISO, dateISO, { includeHolidays: evenIfHoliday })
  if (r.error) return { error: r.error }

  return finishGeneration(orgId, r, { dayOfWeek }, { kind: 'day', dayOfWeek })
}

/** Gera a semana toda (7 datas a partir de hoje, todas as turmas). */
export async function generateGridWeek(): Promise<GridActionResult> {
  const { orgId, error } = await requireAdmin()
  if (error) return { error }

  const from = brtToday(new Date())
  const to = addDaysStr(from, 6)
  const r = await generateGrid(orgId, from, to)
  if (r.error) return { error: r.error }

  return finishGeneration(orgId, r, {}, { kind: 'week' })
}

/**
 * Gera a próxima aula de UMA turma — não o dia inteiro da academia.
 *
 * É o botão ao lado de "Excluir turma": o admin aponta para aquela turma e quer
 * só ela. `generateGridDay` geraria todas as turmas daquele dia da semana, o que
 * é mais do que ele pediu e dispara o push de grade para a academia inteira.
 *
 * Também é o caminho de volta de uma aula cancelada: como a geração agora reabre
 * o que estava cancelado, este botão traz a aula (e os alunos fixos) de volta na
 * hora, sem esperar a passada automática, que só roda uma vez por semana e só
 * alcança os próximos 7 dias.
 */
export async function generateGridClass(classId: string, evenIfHoliday = false): Promise<GridActionResult> {
  const { orgId, error } = await requireAdmin()
  if (error) return { error }

  // O classId vem do cliente: confere posse antes de gerar, como deleteClass.
  const { data: cls } = await createAdminClient()
    .from('classes')
    .select('id, day_of_week, is_active')
    .eq('id', classId)
    .eq('organization_id', orgId)
    .maybeSingle()

  const turma = cls as { day_of_week: number; is_active: boolean } | null
  if (!turma) return { error: 'Turma não encontrada.' }
  // Turma excluída tem as aulas futuras canceladas de propósito. Gerar aqui
  // seria desfazer a exclusão pela porta dos fundos.
  if (!turma.is_active) return { error: 'Esta turma foi excluída. Crie a turma de novo para voltar a gerar aulas.' }

  const target = nextDateForDayOfWeek(brtToday(new Date()), turma.day_of_week)
  if (!evenIfHoliday) {
    const holiday = await holidayOn(orgId, target)
    if (holiday) return { holiday }
  }
  const r = await generateGrid(orgId, target, target, { classId, includeHolidays: evenIfHoliday })
  if (r.error) return { error: r.error }

  return finishGeneration(orgId, r, { dayOfWeek: turma.day_of_week }, null)
}
