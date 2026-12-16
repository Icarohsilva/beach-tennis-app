// features/duelos/withdraw.ts
// Tirar uma pessoa dos Duelos: o miolo comum de `leaveDuelos` (a própria pessoa sai,
// profileActions.ts) e de `removeFromDuelos` (a plataforma remove, safetyActions.ts). Os dois têm
// de ter o MESMO efeito para quem sai, por isso moram aqui uma vez só. Não é `'use server'`: recebe
// o id de quem sai e nunca pode virar endpoint; quem chama decide de quem é o id (sessão ou
// super-admin conferido).
import * as Sentry from '@sentry/nextjs'
import type { createAdminClient } from '@/lib/supabase/server'
import { chunk, IN_CHUNK_SIZE } from '@/lib/supabase/paginate'
import { canTransition, DUEL_STATUSES } from '@/lib/duelos/rules'
import { notifyDuel } from '@/features/duelos/notify'

type AdminClient = ReturnType<typeof createAdminClient>

/**
 * Estados de que um duelo ainda pode ser cancelado. Sai da máquina de estados, não de uma lista
 * copiada: hoje são `pending_seats` e `scheduled`. Depois do placar lançado (`awaiting_confirmation`)
 * não se cancela (spec §7 "Cancelar"); o fim dele é confirmar, contestar ou expirar.
 */
const CANCELLABLE = DUEL_STATUSES.filter((s) => canTransition(s, 'cancelled'))

/** Vagas em que a pessoa tem lugar no duelo: convidada (ainda pode aceitar) ou já aceita. */
const HELD_SEAT_STATUSES = ['invited', 'accepted']

function logFailure(scope: string, error: { message: string } | Error, extra?: Record<string, unknown>) {
  console.error(`[duelos/${scope}]`, error.message, extra)
  Sentry.captureException(error instanceof Error ? error : new Error(error.message), {
    tags: { feature: 'duelos', scope },
    extra,
  })
}

/**
 * Marca a saída (`left_at`) e cancela os duelos abertos da pessoa, avisando os outros jogadores.
 * `scope` prefixa o log (`leave`, `remove`).
 *
 * - Cancela só duelo em `pending_seats`/`scheduled` que a pessoa criou ou em que tem vaga ACEITA ou
 *   convite pendente AINDA NO PRAZO (convite vencido não é lugar no duelo: a RPC de aceite já o
 *   recusa, e cancelar o duelo dos outros por ele seria derrubar um duelo que segue vivo).
 *   Duelo com placar lançado fica como está, e as vagas dela (nos cancelados também) ficam como
 *   estão: o duelo cancelado é o registro.
 * - O app não segura trava de linha entre chamadas, então o cancelamento é UM `update` guardado pelo
 *   estado (`where id in (...) and status in (...)`): se o placar for lançado no meio do caminho, o
 *   duelo some do `update` em vez de ser cancelado por cima. O aviso sai DEPOIS e só para os duelos
 *   que de fato foram cancelados (o `returning` do update).
 * - Repetível: quem já saiu e ainda tem duelo aberto (a chamada anterior caiu no meio) cancela o que
 *   sobrou. `left_at` só é gravado uma vez, o instante da primeira saída fica.
 * - Aviso é best-effort: a falha vai para o Sentry e nunca vira erro de uma saída já gravada.
 *
 * Devolve `failed: 'mark'` se nem a saída foi gravada, `'open'` se a saída foi gravada mas os duelos
 * abertos não terminaram de ser cancelados (repetir é seguro).
 */
export async function withdrawFromDuelos(
  admin: AdminClient,
  profileId: string,
  scope: string,
): Promise<{ failed?: 'mark' | 'open' }> {
  const now = new Date().toISOString()

  // Primeiro a saída: a pessoa deixa de ser achada e de poder aceitar vaga (as RPCs de vaga
  // conferem `left_at`) antes de a lista de duelos ser montada.
  const { error: leaveError } = await admin
    .from('duel_profiles')
    .update({ left_at: now })
    .eq('profile_id', profileId)
    .is('left_at', null)
  if (leaveError) {
    logFailure(`${scope}.mark`, leaveError, { profileId })
    return { failed: 'mark' }
  }

  // Duelos candidatos: os que ela criou e os de que tem vaga. Listas com teto natural (os duelos
  // abertos de uma pessoa), então vão direto, sem `fetchAllPages`.
  const [created, accepted, invited] = await Promise.all([
    admin.from('duels').select('id').eq('created_by', profileId).in('status', CANCELLABLE),
    admin.from('duel_seats').select('duel_id').eq('profile_id', profileId).eq('status', 'accepted'),
    admin.from('duel_seats').select('duel_id').eq('profile_id', profileId).eq('status', 'invited').gt('expires_at', now),
  ])
  const lookupError = created.error ?? accepted.error ?? invited.error
  if (lookupError) {
    logFailure(`${scope}.lookup`, lookupError, { profileId })
    return { failed: 'open' }
  }
  const candidateIds = Array.from(
    new Set([
      ...((created.data ?? []) as Array<{ id: string }>).map((d) => d.id),
      ...((accepted.data ?? []) as Array<{ duel_id: string }>).map((s) => s.duel_id),
      ...((invited.data ?? []) as Array<{ duel_id: string }>).map((s) => s.duel_id),
    ]),
  )

  const cancelled: Array<{ id: string; created_by: string | null }> = []
  for (const ids of chunk(candidateIds, IN_CHUNK_SIZE)) {
    const { data, error } = await admin
      .from('duels')
      .update({ status: 'cancelled' })
      .in('id', ids)
      .in('status', CANCELLABLE)
      .select('id, created_by')
    if (error) {
      logFailure(`${scope}.cancel`, error, { profileId })
      return { failed: 'open' }
    }
    cancelled.push(...((data ?? []) as Array<{ id: string; created_by: string | null }>))
  }

  // Quem avisar: o criador e quem tem vaga (convidado ou aceito) em cada duelo cancelado, sem ela.
  const recipients = new Map<string, Set<string>>()
  for (const d of cancelled) {
    const set = new Set<string>()
    if (d.created_by) set.add(d.created_by)
    recipients.set(d.id, set)
  }
  for (const ids of chunk(cancelled.map((d) => d.id), IN_CHUNK_SIZE)) {
    const { data, error } = await admin
      .from('duel_seats')
      .select('duel_id, profile_id')
      .in('duel_id', ids)
      .in('status', HELD_SEAT_STATUSES)
    if (error) {
      // O cancelamento já está gravado; sem a lista de seats só o aviso se perde.
      logFailure(`${scope}.recipients`, error, { profileId })
      continue
    }
    for (const s of (data ?? []) as Array<{ duel_id: string; profile_id: string | null }>) {
      if (s.profile_id) recipients.get(s.duel_id)?.add(s.profile_id)
    }
  }

  await Promise.all(
    cancelled.map((d) => {
      const userIds = Array.from(recipients.get(d.id) ?? []).filter((id) => id !== profileId)
      if (userIds.length === 0) return Promise.resolve()
      return notifyDuel(admin, { userIds, kind: 'cancelled', duelId: d.id }).catch((e) =>
        Sentry.captureException(e, { tags: { feature: 'duelos', scope: `${scope}.notify` }, extra: { duelId: d.id } }),
      )
    }),
  )

  return {}
}
