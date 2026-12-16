'use server'
// features/duelos/resultActions.ts
// Lançar, confirmar e contestar o placar de um duelo (spec §6-7 "Placar", "Pontos").
//
// A regra mora nas RPCs (`20261215120300_duelos_result_rpcs.sql`: trava do duelo, lado de quem lança,
// prazo, pontos e teto por par). Aqui entram só a identidade (`getAuthUser`, nunca um lado vindo do
// navegador: o lado de cada pessoa é lido das vagas), a validação do placar no modo do duelo ANTES
// da RPC e os avisos. Todo aviso depois de uma RPC gravada é best-effort: falha vai para o Sentry e
// nunca vira erro de uma ação já consumada. Só exporta ações assíncronas (cada export vira endpoint).
import * as Sentry from '@sentry/nextjs'
import { revalidatePath } from 'next/cache'
import { createAdminClient, getAuthUser } from '@/lib/supabase/server'
import { validateDuelScore } from '@/lib/duelos/scoring'
import { duelErrorCode, duelErrorMessage, DUEL_GENERIC_ERROR } from '@/lib/duelos/errors'
import { notifyDuel } from '@/features/duelos/notify'
import type { ScoringMode } from '@/types'

type Admin = ReturnType<typeof createAdminClient>
type Side = 'A' | 'B'

const DUEL_NOT_FOUND = 'Duelo não encontrado.'
const CONTEST_SAME_SIDE = 'Quem lançou o placar não pode contestá-lo.'

function logFailure(scope: string, error: unknown, extra?: Record<string, unknown>) {
  const err = error instanceof Error ? error : new Error(String((error as { message?: string })?.message ?? error))
  console.error(`[duelos/${scope}]`, err.message, extra)
  Sentry.captureException(err, { tags: { feature: 'duelos', scope }, extra })
}

function notifyBestEffort(admin: Admin, scope: string, input: Parameters<typeof notifyDuel>[1]) {
  return notifyDuel(admin, input).catch((e) =>
    Sentry.captureException(e, { tags: { feature: 'duelos', scope }, extra: { duelId: input.duelId } }),
  )
}

const isText = (v: unknown): v is string => typeof v === 'string' && v.length > 0

interface Loaded {
  scoring: { scoring_mode: ScoringMode; scoring_target: number }
  seats: Array<{ profile_id: string; side: Side }>
}

/** O duelo (modo de contagem) e as vagas aceitas, ou a mensagem de erro. */
async function load(admin: Admin, duelId: string): Promise<Loaded | { error: string }> {
  const { data: duel, error } = await admin
    .from('duels')
    .select('id, scoring_mode, scoring_target')
    .eq('id', duelId)
    .maybeSingle()
  if (error) {
    logFailure('result.duel', error, { duelId })
    return { error: DUEL_GENERIC_ERROR }
  }
  if (!duel) return { error: DUEL_NOT_FOUND }
  const { data: seatData, error: seatsError } = await admin
    .from('duel_seats')
    .select('profile_id, side, status')
    .eq('duel_id', duelId)
  if (seatsError) {
    logFailure('result.seats', seatsError, { duelId })
    return { error: DUEL_GENERIC_ERROR }
  }
  const seats = ((seatData ?? []) as Array<{ profile_id: string | null; side: Side; status: string }>)
    .filter((s) => s.status === 'accepted' && s.profile_id)
    .map((s) => ({ profile_id: s.profile_id as string, side: s.side }))
  const d = duel as { scoring_mode: ScoringMode; scoring_target: number }
  return { scoring: { scoring_mode: d.scoring_mode, scoring_target: d.scoring_target }, seats }
}

function rpcFailure(scope: string, error: { message?: string }, duelId: string, overrideSameSide?: string): string {
  const code = duelErrorCode(error.message)
  if (code === 'DUEL_SAME_SIDE' && overrideSameSide) return overrideSameSide
  const message = duelErrorMessage(error.message)
  if (message === DUEL_GENERIC_ERROR) logFailure(scope, error, { duelId })
  return message
}

/**
 * Lança o placar (lado A x lado B). Valida no modo do duelo antes da RPC; a RPC trava o duelo e
 * grava o placar como pendente. Avisa os jogadores do outro lado.
 */
export async function submitDuelResult(duelId: string, scoreA: number, scoreB: number): Promise<{ error?: string }> {
  const user = await getAuthUser()
  if (!user) return { error: 'Faça login para lançar o placar.' }
  if (!isText(duelId)) return { error: DUEL_NOT_FOUND }
  if (!Number.isInteger(scoreA) || !Number.isInteger(scoreB) || scoreA < 0 || scoreB < 0) {
    return { error: duelErrorMessage('DUEL_SCORE_INVALID') }
  }

  const admin = createAdminClient()
  const loaded = await load(admin, duelId)
  if ('error' in loaded) return loaded

  const mine = loaded.seats.find((s) => s.profile_id === user.id)
  if (!mine) return { error: duelErrorMessage('DUEL_NOT_A_PLAYER') }

  const check = validateDuelScore(loaded.scoring, scoreA, scoreB)
  if (!check.ok) return { error: check.error }

  const { error } = await admin.rpc('duel_submit_result', {
    p_duel: duelId,
    p_by: user.id,
    p_score_a: scoreA,
    p_score_b: scoreB,
  })
  if (error) return { error: rpcFailure('submit.rpc', error, duelId) }

  const others = loaded.seats.filter((s) => s.side !== mine.side).map((s) => s.profile_id)
  if (others.length > 0) {
    await notifyBestEffort(admin, 'submit.notify', { userIds: others, kind: 'result_to_confirm', duelId })
  }

  revalidatePath('/liga/duelos')
  return {}
}

/**
 * Confirma o placar (jogador do outro lado de quem lançou) e paga os pontos. Avisa todos os
 * jogadores, cada um com os próprios pontos, e devolve os de quem confirmou. Confirmação repetida
 * (a RPC devolve zero linhas) é sucesso e não avisa de novo: devolve os pontos já pagos a quem
 * chamou, lidos do extrato, para a tela poder mostrá-los (amistoso não tem extrato: sem `points`).
 */
export async function confirmDuelResult(duelId: string): Promise<{ error?: string; points?: number }> {
  const user = await getAuthUser()
  if (!user) return { error: 'Faça login para confirmar o placar.' }
  if (!isText(duelId)) return { error: DUEL_NOT_FOUND }

  const admin = createAdminClient()
  const { data, error } = await admin.rpc('duel_confirm_result', { p_duel: duelId, p_by: user.id })
  if (error) return { error: rpcFailure('confirm.rpc', error, duelId) }

  const rows = (Array.isArray(data) ? data : data ? [data] : []) as Array<{ profile_id: string; points: number }>
  revalidatePath('/liga/duelos')

  if (rows.length === 0) {
    const { data: paid, error: paidError } = await admin
      .from('duel_points')
      .select('points')
      .eq('duel_id', duelId)
      .eq('profile_id', user.id)
      .maybeSingle()
    if (paidError) logFailure('confirm.points', paidError, { duelId })
    const points = (paid as { points: number } | null)?.points
    return typeof points === 'number' ? { points } : {}
  }

  // Um aviso por pessoa: o texto leva os pontos DELA.
  await Promise.all(
    rows.map((r) =>
      notifyBestEffort(admin, 'confirm.notify', {
        userIds: [r.profile_id],
        kind: 'result_confirmed',
        duelId,
        params: { points: r.points },
      }),
    ),
  )

  const mine = rows.find((r) => r.profile_id === user.id)
  return mine ? { points: mine.points } : {}
}

/** Contesta o placar (jogador do outro lado): anula o duelo, sem pontos. Avisa o lado de quem lançou. */
export async function contestDuelResult(duelId: string): Promise<{ error?: string }> {
  const user = await getAuthUser()
  if (!user) return { error: 'Faça login para contestar o placar.' }
  if (!isText(duelId)) return { error: DUEL_NOT_FOUND }

  const admin = createAdminClient()
  const { error } = await admin.rpc('duel_contest_result', { p_duel: duelId, p_by: user.id })
  if (error) return { error: rpcFailure('contest.rpc', error, duelId, CONTEST_SAME_SIDE) }

  const loaded = await load(admin, duelId)
  if (!('error' in loaded)) {
    const mine = loaded.seats.find((s) => s.profile_id === user.id)
    const others = loaded.seats.filter((s) => mine && s.side !== mine.side).map((s) => s.profile_id)
    if (others.length > 0) {
      await notifyBestEffort(admin, 'contest.notify', { userIds: others, kind: 'result_contested', duelId })
    }
  }

  revalidatePath('/liga/duelos')
  return {}
}
