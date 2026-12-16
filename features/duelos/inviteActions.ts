'use server'
// features/duelos/inviteActions.ts
// Página pública do convite (`/duelo/[token]`): a prévia do desafio e o aceite (spec §7 "Convite
// por link"). Roda por service role e a IDENTIDADE do aceite vem de `getAuthUser`, nunca da entrada.
// Arquivo `'use server'`: só exporta ações assíncronas (cada export vira endpoint público).
//
// A prévia é PÚBLICA (quem abre o link ainda nem tem conta): devolve só o que o convite precisa
// dizer, o primeiro nome e a inicial do sobrenome de quem desafiou, esporte, formato, se vale
// ponto e o "quando e onde". Telefone, e-mail e data de nascimento nunca saem daqui.
//
// TOKEN: ao aceitar, a RPC regrava `invite_token` como `'used:' || token`; por isso a prévia
// procura os dois e devolve `taken` para o link já usado (o aceite repetido). O token nunca vai
// para log nem Sentry.
import * as Sentry from '@sentry/nextjs'
import { createAdminClient, getAuthUser } from '@/lib/supabase/server'
import { duelErrorCode, duelErrorMessage, DUEL_GENERIC_ERROR } from '@/lib/duelos/errors'
import { isDuelSport, seatState, type DuelFormat, type DuelSport } from '@/lib/duelos/rules'
import { enterDuelos, getMyDuelProfile } from '@/features/duelos/profileActions'
import { notifyDuel } from '@/features/duelos/notify'

export interface InvitePreview {
  /**
   * `already_in`: quem ABRE o link (e só ele) já está neste duelo; `duelId` leva à tela dele.
   * `unavailable`: vaga recusada ou fora de estado aceitável; texto neutro, nunca diz quem a tomou.
   */
  state: 'ok' | 'expired' | 'taken' | 'not_found' | 'already_in' | 'unavailable'
  duelId?: string
  challengerName?: string
  sport?: DuelSport
  format?: DuelFormat
  ranked?: boolean
  whenWhere?: string | null
}

/** Token de verdade tem 64 caracteres hex; o teto só barra lixo grande antes de ir ao banco. */
const TOKEN_MAX = 200
const USED_PREFIX = 'used:'

function cleanToken(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const t = raw.trim()
  if (!t || t.length > TOKEN_MAX || t.startsWith(USED_PREFIX)) return null
  return t
}

/** "Maria Souza Lima" -> "Maria S.". Só o que a pessoa já mostra na busca; nunca o nome inteiro. */
function shortName(full: unknown): string {
  const parts = typeof full === 'string' ? full.trim().split(/\s+/).filter(Boolean) : []
  if (parts.length === 0) return 'Alguém'
  if (parts.length === 1) return parts[0]
  return `${parts[0]} ${parts[parts.length - 1].charAt(0).toUpperCase()}.`
}

function logFailure(scope: string, error: unknown) {
  const err = error instanceof Error ? error : new Error(String((error as { message?: string })?.message ?? error))
  console.error(`[duelos/${scope}]`, err.message)
  Sentry.captureException(err, { tags: { feature: 'duelos', scope } })
}

type SeatRow = { duel_id: string; status: string; profile_id: string | null; invite_token: string | null; expires_at: string | null }
type DuelRow = {
  sport: string
  format: string
  ranked: boolean | null
  when_where: string | null
  status: string
  created_by: string | null
}

/**
 * O que o convite mostra, ou `null` se a leitura falhou (a página diz "tente de novo": dizer
 * "não encontrado" para um erro nosso mandaria a pessoa pedir um link novo à toa). Token
 * desconhecido ou que não é texto é `not_found`, nunca exceção.
 */
export async function getInvitePreview(token: string, viewerId?: string | null): Promise<InvitePreview | null> {
  const t = cleanToken(token)
  if (!t) return { state: 'not_found' }

  const admin = createAdminClient()
  const { data: seatData, error: seatError } = await admin
    .from('duel_seats')
    .select('duel_id, status, profile_id, invite_token, expires_at')
    .in('invite_token', [t, USED_PREFIX + t])
    .maybeSingle()
  if (seatError) {
    logFailure('invite.preview.seat', seatError)
    return null
  }
  const seat = seatData as SeatRow | null
  if (!seat) return { state: 'not_found' }

  // Quem já está no duelo (reabriu o próprio link) é levado a ele, em vez de ouvir "outra pessoa".
  if (viewerId) {
    const { data: mine, error: mineError } = await admin
      .from('duel_seats')
      .select('id')
      .eq('duel_id', seat.duel_id)
      .eq('profile_id', viewerId)
      .eq('status', 'accepted')
      .maybeSingle()
    if (mineError) {
      logFailure('invite.preview.mine', mineError)
      return null
    }
    if (mine) return { state: 'already_in', duelId: seat.duel_id }
  }

  if (seat.invite_token !== t || seat.profile_id !== null || seat.status === 'accepted') {
    return { state: 'taken' }
  }
  if (seat.status === 'declined') return { state: 'unavailable' }

  const { data: duelData, error: duelError } = await admin
    .from('duels')
    .select('sport, format, ranked, when_where, status, created_by')
    .eq('id', seat.duel_id)
    .maybeSingle()
  if (duelError) {
    logFailure('invite.preview.duel', duelError)
    return null
  }
  const duel = duelData as DuelRow | null
  if (!duel) return { state: 'not_found' }

  // Vaga vencida (ou sem prazo: falha fechada) e duelo que não espera mais ninguém são "vencido".
  const live = seatState({ status: seat.status as never, expires_at: seat.expires_at }, new Date())
  if ((live !== 'open' && live !== 'invited') || duel.status !== 'pending_seats') {
    return { state: 'expired' }
  }
  if (!isDuelSport(duel.sport) || (duel.format !== 'singles' && duel.format !== 'doubles' && duel.format !== 'mixed')) {
    return { state: 'not_found' }
  }

  let challengerName = 'Alguém'
  if (duel.created_by) {
    const { data: prof, error: profError } = await admin
      .from('profiles')
      .select('full_name')
      .eq('id', duel.created_by)
      .maybeSingle()
    if (profError) logFailure('invite.preview.profile', profError)
    else challengerName = shortName((prof as { full_name?: string } | null)?.full_name)
  }

  return {
    state: 'ok',
    challengerName,
    sport: duel.sport,
    format: duel.format,
    ranked: duel.ranked !== false,
    whenWhere: duel.when_where ?? null,
  }
}

/** O duelo do token em que `userId` tem vaga aceita, ou `null`. */
async function findMyDuelByToken(admin: ReturnType<typeof createAdminClient>, token: string, userId: string) {
  const { data: seat } = await admin
    .from('duel_seats')
    .select('duel_id')
    .in('invite_token', [token, USED_PREFIX + token])
    .maybeSingle()
  const duelId = (seat as { duel_id?: string } | null)?.duel_id
  if (!duelId) return null
  const { data: mine } = await admin
    .from('duel_seats')
    .select('id')
    .eq('duel_id', duelId)
    .eq('profile_id', userId)
    .eq('status', 'accepted')
    .maybeSingle()
  return mine ? duelId : null
}

/**
 * Aceita o convite: entra nos Duelos se ainda não entrou (com os dados do aceite) e toma a vaga
 * pela RPC, que decide a corrida. Erro da RPC vira texto em português; o aviso ao criador é
 * best-effort, porque o aceite já está gravado.
 */
export async function acceptInvite(input: {
  token: string
  sports: string[]
  birthDate: string
  acceptedTermsVersion: string
}): Promise<{ error?: string; duelId?: string }> {
  const user = await getAuthUser()
  if (!user) return { error: 'Entre na sua conta ou crie uma para aceitar o desafio.' }

  const raw = (input && typeof input === 'object' ? input : {}) as Partial<Record<keyof typeof input, unknown>>
  const token = cleanToken(raw.token)
  if (!token) return { error: duelErrorMessage('DUEL_SEAT_NOT_FOUND') }

  if (!(await getMyDuelProfile(user.id))) {
    const entered = await enterDuelos({
      sports: raw.sports as string[],
      birthDate: raw.birthDate as string,
      acceptedTermsVersion: raw.acceptedTermsVersion as string,
    })
    if (entered.error) return { error: entered.error }
  }

  const admin = createAdminClient()
  const { data, error } = await admin.rpc('duel_claim_seat', { p_token: token, p_profile: user.id })
  if (error) {
    if (duelErrorCode(error.message) === 'DUEL_ALREADY_IN') {
      // Reabriu o link do duelo em que já está: não é erro, é levado a ele.
      const mine = await findMyDuelByToken(admin, token, user.id)
      if (mine) return { duelId: mine }
    }
    const known = /DUEL_[A-Z_]+/.test(error.message ?? '')
    if (!known) logFailure('invite.claim', error)
    return { error: known ? duelErrorMessage(error.message) : DUEL_GENERIC_ERROR }
  }
  const row = (Array.isArray(data) ? data[0] : data) as { duel_id?: string } | null
  const duelId = row?.duel_id
  if (!duelId) {
    logFailure('invite.claim.empty', new Error('duel_claim_seat sem linha'))
    return { error: DUEL_GENERIC_ERROR }
  }

  // Aviso best-effort: o aceite já commitou.
  const { data: duel } = await admin.from('duels').select('created_by').eq('id', duelId).maybeSingle()
  const creator = (duel as { created_by?: string | null } | null)?.created_by
  if (creator && creator !== user.id) {
    await notifyDuel(admin, { userIds: [creator], kind: 'seat_accepted', duelId }).catch((e) =>
      Sentry.captureException(e, { tags: { feature: 'duelos', scope: 'invite.notify' }, extra: { duelId } }),
    )
  }
  return { duelId }
}
