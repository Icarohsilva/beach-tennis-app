'use server'
// features/duelos/duelActions.ts
// Criar duelo, convidar (por busca ou por link), responder a um convite, cancelar e buscar
// adversários (spec §7 "Convite por link", "Dupla e mista", "Cancelar", "Moderação e abuso"; §9).
//
// Tudo roda por service role (as tabelas dos Duelos têm RLS ligada e nenhuma policy) e a IDENTIDADE
// vem sempre de `getAuthUser`, nunca da entrada: o id que o navegador manda (alvo do convite, vaga,
// duelo) é só o QUE se pede, e cada um é conferido de novo aqui, na hora de gravar. Este arquivo é
// `'use server'`: só exporta ações assíncronas (cada export vira endpoint público). Constantes e
// regras puras moram em `lib/duelos/*`.
//
// VAGAS: todo convite (busca, link, reabrir a recusada ou a vencida) é gravado pela RPC
// `duel_invite_seat` (20261215120600_duelos_captain_flow.sql), que TRAVA A LINHA DO DUELO antes de
// ler e mexer nas vagas, a mesma ordem do aceite, da recusa, do bloqueio e da manutenção. Ela decide
// quem convida cada vaga (o criador: A2 e B1; o capitão adversário: B2, só depois de aceitar) e se a
// vaga está livre. O que fica aqui, conferido antes da chamada: perfis, bloqueios, dependentes, o
// GÊNERO da mista (`lib/duelos/mixed.ts`; o banco não o confere) e o limite diário de convites.
// As mesmas regras são repetidas antes da RPC só para dar a mensagem certa sem gastar convite.
// Toda vaga convidada ganha `expires_at` (72h): a RPC de aceite não aceita vaga sem prazo.
//
// LIMITES: `DUEL_LIMITS.maxPending` duelos em `pending_seats`/`scheduled` por criador e
// `DUEL_LIMITS.maxInvitesPerDay` vagas com `invited_by = eu` e `invited_at` a partir da meia-noite
// de hoje em BRT (o capitão adversário que convida o parceiro gasta convite DELE). Contados com
// `count/head`. A vaga conta uma vez por dia: reenviar o link (ou convidar por busca a vaga cujo link
// já saiu hoje) não gasta convite de novo. Os limites são checados antes de gravar, sem trava: duas
// chamadas simultâneas podem passar um a mais (aceito).
//
// TOKEN do link: nunca vai para log nem Sentry.
import * as Sentry from '@sentry/nextjs'
import { randomBytes } from 'crypto'
import { revalidatePath } from 'next/cache'
import { createAdminClient, getAuthUser } from '@/lib/supabase/server'
import { DUEL_TERMS_VERSION } from '@/lib/duelos/consent'
import { DUEL_SCORING_PRESETS } from '@/lib/duelos/scoring'
import { duelErrorCode, duelErrorMessage, DUEL_GENERIC_ERROR } from '@/lib/duelos/errors'
import { isUuid } from '@/lib/duelos/ids'
import {
  canTransition,
  DUEL_LIMITS,
  DUEL_STATUSES,
  isDuelSport,
  seatState,
  seatsFor,
  type DuelFormat,
  type DuelStatus,
  type SeatStatus,
} from '@/lib/duelos/rules'
import { canOpenPartnerSeat, mixedJoinError, MIXED_GENDER_REQUIRED, seatInviter } from '@/lib/duelos/mixed'
import type { DuelPlayerCard } from '@/lib/duelos/search'
import type { Gender } from '@/types'
import { sportLabel } from '@/lib/arenas/sports'
import { BRAND } from '@/lib/brand'
import { brtToday } from '@/lib/utils/gridSchedule'
import { buildWhatsAppShareUrl } from '@/lib/utils/whatsappLink'
import { getSiteUrl } from '@/lib/utils/siteUrl'
import { getMyDuelProfile } from '@/features/duelos/profileActions'
import { notifyDuel } from '@/features/duelos/notify'
import { searchDuelPlayers } from '@/features/duelos/searchQueries'

type Admin = ReturnType<typeof createAdminClient>

const NEEDS_PROFILE = 'Entre nos Duelos para desafiar.'
const DUEL_NOT_FOUND = 'Duelo não encontrado.'
const NOT_INVITABLE = 'Este duelo não está mais aguardando jogadores.'
const SEAT_TAKEN = 'Esta vaga já foi ocupada. Atualize a tela.'
const SEAT_NOT_FOUND = 'Vaga não encontrada.'
const CREATOR_SEAT = 'Esta vaga é convidada por quem criou o duelo.'
const INVITE_LIMIT = `Você já mandou ${DUEL_LIMITS.maxInvitesPerDay} convites hoje. Tente de novo amanhã.`
const PLAYER_UNAVAILABLE = 'Este jogador não está disponível para duelos neste esporte.'
const PLAYER_ALREADY_IN = 'Este jogador já está no duelo.'
const SELF_INVITE = 'Você não pode desafiar a si mesmo.'
const TARGET_NO_GENDER = 'Este jogador ainda não preencheu o gênero e não pode jogar mista.'
const SEARCH_ERROR = 'Não foi possível buscar agora. Tente de novo.'
/** Teto do texto livre "quando e onde" (é só combinação entre os jogadores). */
const WHEN_WHERE_MAX = 200

/** Estados de que um duelo ainda se cancela: `pending_seats` e `scheduled` (antes do placar). */
const CANCELLABLE = DUEL_STATUSES.filter((s) => canTransition(s, 'cancelled'))
/** Duelos que contam no limite de pendentes do criador: os mesmos que ainda podem ser cancelados. */
const PENDING_FOR_LIMIT: readonly DuelStatus[] = CANCELLABLE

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

/** Quem avisar: sem repetir, sem nulos e sem a própria pessoa. */
function recipients(ids: Array<string | null | undefined>, self: string): string[] {
  return Array.from(new Set(ids.filter((x): x is string => !!x && x !== self)))
}

const plusHours = (now: Date, h: number) => new Date(now.getTime() + h * 3600 * 1000).toISOString()

/** Meia-noite de hoje em Brasília, em ISO (UTC). Brasil sem horário de verão desde 2019. */
function brtDayStartIso(now: Date): string {
  return new Date(`${brtToday(now)}T00:00:00-03:00`).toISOString()
}

const asGender = (g: unknown): Gender | null => (g === 'M' || g === 'F' ? g : null)

// ---------------------------------------------------------------------------
// Leituras compartilhadas
// ---------------------------------------------------------------------------

interface DuelRow {
  id: string
  sport: string
  format: DuelFormat
  status: DuelStatus
  created_by: string | null
}

async function readDuel(admin: Admin, duelId: string): Promise<{ duel: DuelRow | null; failed: boolean }> {
  const { data, error } = await admin
    .from('duels')
    .select('id, sport, format, status, created_by')
    .eq('id', duelId)
    .maybeSingle()
  if (error) {
    logFailure('duel.read', error, { duelId })
    return { duel: null, failed: true }
  }
  return { duel: (data as DuelRow | null) ?? null, failed: false }
}

interface SeatRow {
  id: string
  duel_id: string
  side: 'A' | 'B'
  seat: 1 | 2
  status: SeatStatus
  profile_id: string | null
  invited_by: string | null
  invited_at: string | null
  expires_at: string | null
}

/** As vagas do duelo: no máximo 4, leitura direta. */
async function readSeats(admin: Admin, duelId: string): Promise<{ seats: SeatRow[]; failed: boolean }> {
  const { data, error } = await admin
    .from('duel_seats')
    .select('id, duel_id, side, seat, status, profile_id, invited_by, invited_at, expires_at')
    .eq('duel_id', duelId)
  if (error) {
    logFailure('seats.read', error, { duelId })
    return { seats: [], failed: true }
  }
  return { seats: (data ?? []) as SeatRow[], failed: false }
}

/**
 * Cabe mais um convite hoje? A vaga que já conta hoje (mesma pessoa, `invited_at` de hoje) não
 * gasta outro. Devolve a mensagem de erro, ou `null` se cabe.
 */
async function inviteLimitError(
  admin: Admin,
  userId: string,
  seat: Pick<SeatRow, 'invited_by' | 'invited_at'> | null,
  now: Date,
): Promise<string | null> {
  const dayStart = brtDayStartIso(now)
  const alreadyToday =
    !!seat &&
    seat.invited_by === userId &&
    seat.invited_at !== null &&
    Date.parse(seat.invited_at) >= Date.parse(dayStart)
  if (alreadyToday) return null
  const { count, error } = await admin
    .from('duel_seats')
    .select('id', { count: 'exact', head: true })
    .eq('invited_by', userId)
    .gte('invited_at', dayStart)
  if (error || count === null) {
    logFailure('invite.limit', error ?? new Error('contagem vazia'), { userId })
    return DUEL_GENERIC_ERROR
  }
  return count >= DUEL_LIMITS.maxInvitesPerDay ? INVITE_LIMIT : null
}

/**
 * A vaga, lida AGORA, para um convite: `taken` (aceita, ou convidada por busca ainda no prazo),
 * `reopen` (recusada, vencida, ou convite por busca que venceu antes do cron) ou `fresh` (aberta e
 * sem dono, com ou sem link). A mesma régua de `duel_invite_seat`, que decide de novo com o lock.
 */
function seatInviteState(seat: SeatRow, now: Date): 'fresh' | 'reopen' | 'taken' {
  if (seat.status === 'accepted') return 'taken'
  if (seat.status === 'invited' && seat.profile_id !== null && seatState(seat, now) === 'invited') return 'taken'
  if (seat.status === 'declined' || seat.status === 'expired' || seat.profile_id !== null) return 'reopen'
  return 'fresh'
}

/** Quem está no mesmo lado da vaga (na outra vaga do lado), contando quem aceitou ou tem convite vivo. */
function sideMate(seats: SeatRow[], seat: SeatRow, now: Date): SeatRow | null {
  return (
    seats.find(
      (s) =>
        s.id !== seat.id &&
        s.side === seat.side &&
        s.profile_id !== null &&
        (s.status === 'accepted' || (s.status === 'invited' && seatState(s, now) === 'invited')),
    ) ?? null
  )
}

/** O gênero de cada pessoa pedida (`null` = em branco). Lança se a leitura falhar. */
async function readGenders(admin: Admin, ids: string[]): Promise<Map<string, Gender | null>> {
  const out = new Map<string, Gender | null>()
  if (ids.length === 0) return out
  const { data, error } = await admin.from('profiles').select('id, gender').in('id', ids)
  if (error) throw error
  for (const r of (data ?? []) as Array<{ id: string; gender: unknown }>) out.set(r.id, asGender(r.gender))
  return out
}

/**
 * O alvo de um convite por busca (ou o parceiro escolhido ao criar), conferido na hora de gravar
 * (o id vem do navegador): perfil de duelo ativo, na versão corrente dos termos e com o esporte do
 * duelo; conta não apagada; nenhum vínculo de dependente; nenhum bloqueio em nenhum sentido com
 * quem convida. Qualquer falha de leitura recusa (falha fechada). Devolve o gênero do alvo.
 */
async function checkTarget(
  admin: Admin,
  inviterId: string,
  playerId: string,
  sport: string,
  scope: string,
): Promise<{ error: string } | { gender: Gender | null }> {
  const [target, person, dependents, blocks] = await Promise.all([
    admin
      .from('duel_profiles')
      .select('sports, terms_version, left_at')
      .eq('profile_id', playerId)
      .maybeSingle(),
    admin.from('profiles').select('deleted_at, gender').eq('id', playerId).maybeSingle(),
    admin.from('memberships').select('id', { count: 'exact', head: true }).eq('user_id', playerId).eq('is_dependent', true),
    // os dois sentidos numa consulta: blocker e blocked são, cada um, quem convida ou o alvo
    admin
      .from('duel_blocks')
      .select('blocker_id', { count: 'exact', head: true })
      .in('blocker_id', [inviterId, playerId])
      .in('blocked_id', [inviterId, playerId]),
  ])
  const readError = target.error ?? person.error ?? dependents.error ?? blocks.error
  if (readError || dependents.count === null || blocks.count === null) {
    logFailure(scope, readError ?? new Error('contagem vazia'))
    return { error: DUEL_GENERIC_ERROR }
  }
  const tp = target.data as { sports: string[] | null; terms_version: string; left_at: string | null } | null
  const pp = person.data as { deleted_at: string | null; gender?: unknown } | null
  if (
    !tp ||
    tp.left_at !== null ||
    tp.terms_version !== DUEL_TERMS_VERSION ||
    !(tp.sports ?? []).includes(sport) ||
    !pp ||
    pp.deleted_at !== null ||
    dependents.count > 0 ||
    blocks.count > 0
  ) {
    return { error: PLAYER_UNAVAILABLE }
  }
  return { gender: asGender(pp.gender) }
}

/** Mista: o alvo cabe neste lado? Alvo sem gênero tem texto próprio (não é a pessoa da sessão). */
function targetMixedError(present: (Gender | null)[], target: Gender | null): string | null {
  return target === null ? TARGET_NO_GENDER : mixedJoinError(present, target)
}

/** O erro de `duel_invite_seat` em português, no contexto de quem CONVIDA. */
function inviteRpcError(error: { message?: string; code?: string }, scope: string, extra: Record<string, unknown>): string {
  switch (duelErrorCode(error.message)) {
    case 'DUEL_SEAT_TAKEN':
      return SEAT_TAKEN
    case 'DUEL_NOT_JOINABLE':
      return NOT_INVITABLE
    case 'DUEL_ALREADY_IN':
      return PLAYER_ALREADY_IN
    case 'DUEL_SELF_CHALLENGE':
      return SELF_INVITE
    case 'DUEL_SEAT_NOT_FOUND':
      return SEAT_NOT_FOUND
    case 'DUEL_NOT_INVITER':
    case 'DUEL_PARTNER_SEAT_CLOSED':
    case 'DUEL_INVITE_INVALID':
      return duelErrorMessage(error.message)
    default:
      // Só o código e a mensagem do banco; os argumentos (o token) nunca entram no log.
      logFailure(scope, new Error(`${error.code ?? ''} ${error.message ?? 'falha ao convidar'}`.trim()), extra)
      return DUEL_GENERIC_ERROR
  }
}

/** Chama `duel_invite_seat`: busca (`profileId`) ou link (`token`), nunca os dois. */
function callInviteSeat(
  admin: Admin,
  args: { seatId: string; actorId: string; profileId: string | null; token: string | null; now: Date },
) {
  return admin.rpc('duel_invite_seat', {
    p_seat: args.seatId,
    p_actor: args.actorId,
    p_profile: args.profileId,
    p_token: args.token,
    p_now: args.now.toISOString(),
  })
}

/**
 * O que é comum a convidar por busca e a gerar link: login, meu perfil ativo, o duelo existe, eu
 * jogo nele (criador, ou tenho uma vaga) e ele ainda espera jogadores, a vaga é dele, e é a mim que
 * cabe convidá-la: A2 e B1 ao criador; B2 ao capitão adversário, só com a B1 aceita.
 */
async function loadInvitable(
  input: unknown,
): Promise<
  | { error: string }
  | { userId: string; admin: Admin; duel: DuelRow; seat: SeatRow; seats: SeatRow[] }
> {
  const user = await getAuthUser()
  if (!user) return { error: 'Faça login para convidar.' }
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  if (!isUuid(raw.duelId)) return { error: DUEL_NOT_FOUND }
  if (!isUuid(raw.seatId)) return { error: SEAT_NOT_FOUND }

  if (!(await getMyDuelProfile(user.id))) return { error: NEEDS_PROFILE }

  const admin = createAdminClient()
  const { duel, failed } = await readDuel(admin, raw.duelId)
  if (failed) return { error: DUEL_GENERIC_ERROR }
  if (!duel) return { error: DUEL_NOT_FOUND }
  const { seats, failed: seatsFailed } = await readSeats(admin, duel.id)
  if (seatsFailed) return { error: DUEL_GENERIC_ERROR }
  // quem não está no duelo não fica sabendo nada dele
  if (duel.created_by !== user.id && !seats.some((s) => s.profile_id === user.id)) return { error: DUEL_NOT_FOUND }
  if (duel.status !== 'pending_seats') return { error: NOT_INVITABLE }

  const seat = seats.find((s) => s.id === raw.seatId)
  if (!seat) return { error: SEAT_NOT_FOUND }
  const inviter = seatInviter(seat.side, seat.seat)
  if (inviter === null) return { error: SEAT_TAKEN }
  if (inviter === 'creator') {
    if (duel.created_by !== user.id) return { error: CREATOR_SEAT }
  } else {
    const b1 = seats.find((s) => s.side === 'B' && s.seat === 1) ?? null
    if (!canOpenPartnerSeat(duel, b1?.status ?? null) || !b1?.profile_id) {
      return { error: duelErrorMessage('DUEL_PARTNER_SEAT_CLOSED') }
    }
    if (b1.profile_id !== user.id) return { error: duelErrorMessage('DUEL_NOT_INVITER') }
  }
  return { userId: user.id, admin, duel, seat, seats }
}

// ---------------------------------------------------------------------------
// createDuel
// ---------------------------------------------------------------------------

/**
 * Cria o duelo e as vagas do formato (`seatsFor`): a vaga A1 é do criador, já aceita; as outras
 * nascem abertas, SEM token e SEM prazo, até serem convidadas ou ganharem link. `duels.expires_at`
 * é o prazo do duelo inteiro esperar jogadores (o cron expira o que passar dele). Se as vagas não
 * gravam, o duelo é apagado: nada de duelo sem vaga.
 *
 * Dupla e mista (4 vagas): o criador pode já escolher o parceiro (`partnerId`), que é conferido como
 * qualquer alvo de busca e convidado para a A2 na hora; sem ele, a tela convida a A2 depois (busca
 * ou link). Na mista o criador precisa de gênero e o parceiro escolhido, do gênero que falta.
 * Devolve os ids da vaga do adversário (B1) e, em dupla/mista, a do parceiro (A2).
 */
export async function createDuel(input: {
  sport: string
  format: DuelFormat
  ranked: boolean
  scoringKey: string
  whenWhere?: string
  partnerId?: string
}): Promise<{ error?: string; duelId?: string; opponentSeatId?: string; partnerSeatId?: string }> {
  const user = await getAuthUser()
  if (!user) return { error: 'Faça login para desafiar.' }
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>

  if (raw.format !== 'singles' && raw.format !== 'doubles' && raw.format !== 'mixed') {
    return { error: 'Escolha o formato do duelo.' }
  }
  const format: DuelFormat = raw.format
  if (typeof raw.sport !== 'string' || !isDuelSport(raw.sport)) return { error: 'Escolha um esporte com duelo.' }
  const sport = raw.sport
  if (typeof raw.ranked !== 'boolean') return { error: 'Escolha se o duelo vale pontos ou é amistoso.' }
  const preset = DUEL_SCORING_PRESETS.find((p) => p.key === raw.scoringKey)
  if (!preset) return { error: 'Escolha como o placar vai contar.' }
  let whenWhere: string | null = null
  if (raw.whenWhere !== undefined && raw.whenWhere !== null) {
    if (typeof raw.whenWhere !== 'string') return { error: 'Confira o campo "quando e onde".' }
    whenWhere = raw.whenWhere.trim() || null
    if (whenWhere && whenWhere.length > WHEN_WHERE_MAX) {
      return { error: `"Quando e onde" cabe em até ${WHEN_WHERE_MAX} caracteres.` }
    }
  }
  let partnerId: string | null = null
  if (raw.partnerId !== undefined && raw.partnerId !== null && raw.partnerId !== '') {
    if (!isUuid(raw.partnerId)) return { error: PLAYER_UNAVAILABLE }
    if (format === 'singles') return { error: 'Duelo simples não tem parceiro.' }
    if (raw.partnerId === user.id) return { error: 'Você não pode ser o próprio parceiro.' }
    partnerId = raw.partnerId
  }

  const profile = await getMyDuelProfile(user.id)
  if (!profile) return { error: NEEDS_PROFILE }
  if (!profile.sports.includes(sport)) {
    return { error: `Você não aceita duelos de ${sportLabel(sport)}. Inclua o esporte no seu perfil de duelo.` }
  }

  const admin = createAdminClient()

  if (format === 'mixed') {
    let myGender: Gender | null
    try {
      myGender = (await readGenders(admin, [user.id])).get(user.id) ?? null
    } catch (e) {
      logFailure('create.gender', e, { userId: user.id })
      return { error: DUEL_GENERIC_ERROR }
    }
    if (myGender === null) return { error: MIXED_GENDER_REQUIRED }
    if (partnerId) {
      const target = await checkTarget(admin, user.id, partnerId, sport, 'create.partner')
      if ('error' in target) return { error: target.error }
      const genderError = targetMixedError([myGender], target.gender)
      if (genderError) return { error: genderError }
    }
  } else if (partnerId) {
    const target = await checkTarget(admin, user.id, partnerId, sport, 'create.partner')
    if ('error' in target) return { error: target.error }
  }

  const { count, error: countError } = await admin
    .from('duels')
    .select('id', { count: 'exact', head: true })
    .eq('created_by', user.id)
    .in('status', PENDING_FOR_LIMIT as DuelStatus[])
  if (countError || count === null) {
    logFailure('create.limit', countError ?? new Error('contagem vazia'), { userId: user.id })
    return { error: DUEL_GENERIC_ERROR }
  }
  if (count >= DUEL_LIMITS.maxPending) {
    return {
      error: `Você já tem ${DUEL_LIMITS.maxPending} duelos em aberto. Termine ou cancele um antes de criar outro.`,
    }
  }

  const now = new Date()
  if (partnerId) {
    // o convite do parceiro é um convite como outro qualquer: conta no limite do dia
    const limitError = await inviteLimitError(admin, user.id, null, now)
    if (limitError) return { error: limitError }
  }

  const { data: created, error: duelError } = await admin
    .from('duels')
    .insert({
      sport,
      format,
      ranked: raw.ranked,
      scoring_mode: preset.mode,
      scoring_target: preset.target,
      when_where: whenWhere,
      created_by: user.id,
      status: 'pending_seats',
      expires_at: plusHours(now, DUEL_LIMITS.linkTtlHours),
    })
    .select('id')
    .single()
  if (duelError || !created) {
    logFailure('create.duel', duelError ?? new Error('insert sem linha'), { userId: user.id })
    return { error: DUEL_GENERIC_ERROR }
  }
  const duelId = (created as { id: string }).id

  /** Sem vagas (ou sem o convite do parceiro pedido) o duelo não serve e ocuparia o limite: some. */
  const rollback = async () => {
    const { error: seatsDel } = await admin.from('duel_seats').delete().eq('duel_id', duelId)
    if (seatsDel) logFailure('create.rollback.seats', seatsDel, { duelId })
    const { error: duelDel } = await admin.from('duels').delete().eq('id', duelId)
    if (duelDel) logFailure('create.rollback', duelDel, { duelId })
  }

  const seats = seatsFor(format).map((s) => {
    const mine = s.side === 'A' && s.seat === 1
    return {
      duel_id: duelId,
      side: s.side,
      seat: s.seat,
      role: s.role,
      profile_id: mine ? user.id : null,
      status: mine ? 'accepted' : 'open',
    }
  })
  const { data: createdSeats, error: seatsError } = await admin
    .from('duel_seats')
    .insert(seats)
    .select('id, side, seat')
  if (seatsError) {
    logFailure('create.seats', seatsError, { userId: user.id, duelId })
    await rollback()
    return { error: DUEL_GENERIC_ERROR }
  }

  const made = (createdSeats ?? []) as Array<{ id: string; side: string; seat: number }>
  // A vaga do adversário (B1) volta junto: a tela de Desafiar convida por ela logo em seguida.
  const opponent = made.find((s) => s.side === 'B' && s.seat === 1)
  const partnerSeat = made.find((s) => s.side === 'A' && s.seat === 2)

  if (partnerId) {
    if (!partnerSeat) {
      logFailure('create.partner.seat', new Error('vaga A2 não voltou do insert'), { duelId })
      await rollback()
      return { error: DUEL_GENERIC_ERROR }
    }
    const { error } = await callInviteSeat(admin, {
      seatId: partnerSeat.id,
      actorId: user.id,
      profileId: partnerId,
      token: null,
      now,
    })
    if (error) {
      const message = inviteRpcError(error, 'create.partner.invite', { duelId })
      await rollback()
      return { error: message }
    }
    await notifyBestEffort(admin, 'create.partner.notify', {
      userIds: [partnerId],
      kind: 'challenge_received',
      duelId,
    })
  }

  revalidatePath('/liga/duelos')
  return { duelId, opponentSeatId: opponent?.id, partnerSeatId: partnerSeat?.id }
}

// ---------------------------------------------------------------------------
// inviteSeatBySearch
// ---------------------------------------------------------------------------

/**
 * Convida um jogador achado na busca para uma vaga do duelo que cabe a mim convidar (aberta,
 * recusada ou vencida; a recusada e a vencida reabrem para o novo alvo). O alvo é conferido de novo
 * aqui (`checkTarget`); na mista, ele tem de ter o gênero que falta no lado da vaga. Avisa o alvo
 * por in-app e push.
 */
export async function inviteSeatBySearch(input: {
  duelId: string
  seatId: string
  playerId: string
}): Promise<{ error?: string }> {
  // Antes de ler o duelo: id que não é uuid nem chega ao banco (o Postgres responderia 22P02).
  const playerId = (input as { playerId?: unknown } | null)?.playerId
  if (!isUuid(playerId)) return { error: (await getAuthUser()) ? PLAYER_UNAVAILABLE : 'Faça login para convidar.' }
  const loaded = await loadInvitable(input)
  if ('error' in loaded) return { error: loaded.error }
  const { userId, admin, duel, seat, seats } = loaded
  if (playerId === userId) return { error: SELF_INVITE }
  const now = new Date()
  if (seatInviteState(seat, now) === 'taken') return { error: SEAT_TAKEN }
  if (seats.some((s) => s.id !== seat.id && s.profile_id === playerId)) return { error: PLAYER_ALREADY_IN }

  const target = await checkTarget(admin, userId, playerId, duel.sport, 'invite.target')
  if ('error' in target) return { error: target.error }

  if (duel.format === 'mixed') {
    const mate = sideMate(seats, seat, now)
    let present: (Gender | null)[] = []
    if (mate?.profile_id) {
      try {
        present = [(await readGenders(admin, [mate.profile_id])).get(mate.profile_id) ?? null]
      } catch (e) {
        logFailure('invite.gender', e, { duelId: duel.id })
        return { error: DUEL_GENERIC_ERROR }
      }
    }
    const genderError = targetMixedError(present, target.gender)
    if (genderError) return { error: genderError }
  }

  const limitError = await inviteLimitError(admin, userId, seat, now)
  if (limitError) return { error: limitError }

  const { error } = await callInviteSeat(admin, { seatId: seat.id, actorId: userId, profileId: playerId, token: null, now })
  if (error) return { error: inviteRpcError(error, 'invite.rpc', { duelId: duel.id }) }

  await notifyBestEffort(admin, 'invite.notify', { userIds: [playerId], kind: 'challenge_received', duelId: duel.id })
  revalidatePath('/liga/duelos')
  return {}
}

// ---------------------------------------------------------------------------
// createSeatLink
// ---------------------------------------------------------------------------

function newInviteToken(): string {
  return randomBytes(32).toString('hex')
}

/** Primeiro nome de quem convida, para o texto do WhatsApp. Nada além disso sai da pessoa. */
async function inviterFirstName(admin: Admin, userId: string): Promise<string | null> {
  const { data, error } = await admin.from('profiles').select('full_name').eq('id', userId).maybeSingle()
  if (error) {
    logFailure('link.name', error, { userId })
    return null
  }
  const full = ((data as { full_name: string | null } | null)?.full_name ?? '').trim()
  return full ? full.split(/\s+/)[0] : null
}

/**
 * (Re)gera o link de uma vaga que cabe a mim convidar: token novo de 64 hex (o anterior morre),
 * prazo de 72h a partir de agora. Vaga recusada ou vencida reabre (sem dono, com o link novo); vaga
 * com convite por busca ainda no prazo não ganha link. Devolve a URL pública e o link de
 * compartilhamento do WhatsApp (sem destinatário: quem escolhe o contato é a pessoa). O texto diz
 * "desafio" para o capitão adversário e "fazer dupla" para a vaga de parceiro (A2 ou B2). Na mista,
 * o gênero de quem abrir o link é conferido no aceite (`acceptInvite`).
 */
export async function createSeatLink(input: {
  duelId: string
  seatId: string
}): Promise<{ error?: string; url?: string; whatsappUrl?: string }> {
  const loaded = await loadInvitable(input)
  if ('error' in loaded) return { error: loaded.error }
  const { userId, admin, duel, seat } = loaded
  const now = new Date()
  if (seatInviteState(seat, now) === 'taken') {
    return { error: 'Esta vaga já tem jogador. O link só vale para vaga aberta.' }
  }

  const limitError = await inviteLimitError(admin, userId, seat, now)
  if (limitError) return { error: limitError }

  let token: string | null = null
  for (let attempt = 0; attempt < 2 && !token; attempt++) {
    const candidate = newInviteToken()
    const { error } = await callInviteSeat(admin, { seatId: seat.id, actorId: userId, profileId: null, token: candidate, now })
    if (error) {
      if (error.code === '23505' && attempt === 0) continue // token repetido: outro
      return { error: inviteRpcError(error, 'link.rpc', { duelId: duel.id }) }
    }
    token = candidate
  }
  if (!token) return { error: DUEL_GENERIC_ERROR }

  const url = `${getSiteUrl()}/duelo/${token}`
  const name = await inviterFirstName(admin, userId)
  const sport = sportLabel(duel.sport)
  const opening =
    seat.seat === 2
      ? `${name ? `${name} te chamou` : 'Você foi chamado'} para fazer dupla num duelo de ${sport}`
      : `${name ? `${name} te desafiou` : 'Você foi desafiado'} para um duelo de ${sport}`
  const message = `${opening} no ${BRAND.name}. Aceite pelo link (vale por ${DUEL_LIMITS.linkTtlHours} horas): ${url}`

  revalidatePath('/liga/duelos')
  return { url, whatsappUrl: buildWhatsAppShareUrl(message) }
}

// ---------------------------------------------------------------------------
// respondToSeat
// ---------------------------------------------------------------------------

/**
 * Mista: quem aceita o convite por busca ainda cabe no lado da vaga? O gênero foi conferido no
 * convite, mas pode ter mudado desde então; a mesma régua do aceite por link (`acceptInvite`).
 * Vaga que não é desta pessoa ou duelo que não é misto: `null` (a RPC responde). Leitura que falha
 * recusa (falha fechada).
 */
async function respondMixedError(admin: Admin, seatId: string, userId: string): Promise<string | null> {
  const { data: seatData, error: seatError } = await admin
    .from('duel_seats')
    .select('duel_id')
    .eq('id', seatId)
    .eq('profile_id', userId)
    .maybeSingle()
  if (seatError) {
    logFailure('respond.mixed.seat', seatError, { seatId })
    return DUEL_GENERIC_ERROR
  }
  const duelId = (seatData as { duel_id?: string } | null)?.duel_id
  if (!duelId) return null
  const { duel, failed } = await readDuel(admin, duelId)
  if (failed) return DUEL_GENERIC_ERROR
  if (duel?.format !== 'mixed') return null
  const { seats, failed: seatsFailed } = await readSeats(admin, duelId)
  if (seatsFailed) return DUEL_GENERIC_ERROR
  const seat = seats.find((x) => x.id === seatId)
  if (!seat) return null
  const mate = sideMate(seats, seat, new Date())
  try {
    const ids = mate?.profile_id ? [userId, mate.profile_id] : [userId]
    const genders = await readGenders(admin, ids)
    const present = mate?.profile_id ? [genders.get(mate.profile_id) ?? null] : []
    return mixedJoinError(present, genders.get(userId) ?? null)
  } catch (e) {
    logFailure('respond.mixed.gender', e, { seatId })
    return DUEL_GENERIC_ERROR
  }
}

/**
 * Aceita ou recusa o convite recebido por busca. A decisão é toda da RPC `duel_respond_seat`
 * (trava o duelo, confere dono da vaga, prazo e estado, e agenda o duelo quando todas as vagas
 * estão aceitas); aqui só entra a pessoa da sessão e o aviso. Quem é avisado: na recusa, quem
 * CONVIDOU (é quem reabre a vaga: o criador, ou o capitão adversário na B2); no aceite, quem convidou
 * e o criador.
 */
export async function respondToSeat(seatId: string, accept: boolean): Promise<{ error?: string }> {
  const user = await getAuthUser()
  if (!user) return { error: 'Faça login para responder ao convite.' }
  if (!isUuid(seatId)) return { error: duelErrorMessage('DUEL_SEAT_NOT_FOUND') }
  if (typeof accept !== 'boolean') return { error: duelErrorMessage('DUEL_ANSWER_REQUIRED') }

  const admin = createAdminClient()
  if (accept) {
    const genderError = await respondMixedError(admin, seatId, user.id)
    if (genderError) return { error: genderError }
  }
  const { data, error } = await admin.rpc('duel_respond_seat', {
    p_seat: seatId,
    p_profile: user.id,
    p_accept: accept,
  })
  if (error) {
    const message = duelErrorMessage(error.message)
    if (message === DUEL_GENERIC_ERROR) logFailure('respond.rpc', error, { seatId })
    return { error: message }
  }

  const row = (Array.isArray(data) ? data[0] : data) as { duel_id: string; scheduled: boolean } | null | undefined
  if (row?.duel_id) {
    const { duel } = await readDuel(admin, row.duel_id)
    // quem convidou esta vaga; se a leitura cair, o aviso vai ao criador (o aviso é best-effort)
    const { data: seatData, error: seatError } = await admin
      .from('duel_seats')
      .select('invited_by')
      .eq('id', seatId)
      .maybeSingle()
    if (seatError) logFailure('respond.inviter', seatError, { seatId })
    const inviter = (seatData as { invited_by?: string | null } | null)?.invited_by ?? null
    const to = accept
      ? recipients([duel?.created_by, inviter], user.id)
      : recipients([inviter ?? duel?.created_by], user.id)
    if (duel && to.length > 0) {
      await notifyBestEffort(admin, 'respond.notify', {
        userIds: to,
        kind: accept ? 'seat_accepted' : 'seat_declined',
        duelId: duel.id,
      })
    }
  }

  revalidatePath('/liga/duelos')
  return {}
}

// ---------------------------------------------------------------------------
// cancelDuel
// ---------------------------------------------------------------------------

/**
 * Cancela o duelo antes de o placar ser lançado. Pode o criador, ou quem tem vaga ACEITA (o
 * convidado que ainda não respondeu recusa o convite, não cancela o duelo). Um `update` só, guardado
 * pelo estado: se o placar entrar no meio do caminho, o duelo sai do `update` em vez de ser
 * cancelado por cima. Avisa os outros jogadores (criador e quem foi convidado ou aceitou).
 */
export async function cancelDuel(duelId: string): Promise<{ error?: string }> {
  const user = await getAuthUser()
  if (!user) return { error: 'Faça login para cancelar o duelo.' }
  if (!isUuid(duelId)) return { error: DUEL_NOT_FOUND }

  const admin = createAdminClient()
  const { duel, failed } = await readDuel(admin, duelId)
  if (failed) return { error: DUEL_GENERIC_ERROR }
  if (!duel) return { error: DUEL_NOT_FOUND }

  // Vagas de um duelo: no máximo 4, leitura direta.
  const { data: seatData, error: seatsError } = await admin
    .from('duel_seats')
    .select('profile_id, status')
    .eq('duel_id', duel.id)
  if (seatsError) {
    logFailure('cancel.seats', seatsError, { duelId })
    return { error: DUEL_GENERIC_ERROR }
  }
  const seats = (seatData ?? []) as Array<{ profile_id: string | null; status: string }>
  const isPlayer = seats.some((s) => s.profile_id === user.id && s.status === 'accepted')
  if (duel.created_by !== user.id && !isPlayer) return { error: DUEL_NOT_FOUND }

  if (!CANCELLABLE.includes(duel.status)) {
    return {
      error:
        duel.status === 'awaiting_confirmation'
          ? 'O placar já foi lançado: o duelo não pode mais ser cancelado.'
          : 'Este duelo não pode mais ser cancelado.',
    }
  }

  const { data: cancelled, error } = await admin
    .from('duels')
    .update({ status: 'cancelled' })
    .eq('id', duel.id)
    .in('status', CANCELLABLE as DuelStatus[])
    .select('id')
  if (error) {
    logFailure('cancel.update', error, { duelId })
    return { error: DUEL_GENERIC_ERROR }
  }
  if (!cancelled || (cancelled as unknown[]).length === 0) {
    return { error: 'O duelo mudou enquanto você cancelava. Atualize a tela.' }
  }

  const others = new Set<string>()
  if (duel.created_by) others.add(duel.created_by)
  for (const s of seats) {
    if (s.profile_id && (s.status === 'invited' || s.status === 'accepted')) others.add(s.profile_id)
  }
  others.delete(user.id)
  if (others.size > 0) {
    await notifyBestEffort(admin, 'cancel.notify', { userIds: Array.from(others), kind: 'cancelled', duelId: duel.id })
  }

  revalidatePath('/liga/duelos')
  return {}
}

// ---------------------------------------------------------------------------
// searchPlayers
// ---------------------------------------------------------------------------

/**
 * A busca de adversários exposta ao navegador. Quem busca é a pessoa da sessão (nunca um id da
 * entrada), e só quem está nos Duelos busca: `searchDuelPlayers` não confere o aceite de quem olha.
 * A busca falha fechado (lança) quando não consegue aplicar bloqueios ou filtros; aqui isso vira
 * mensagem, nunca lista sem filtro.
 */
export async function searchPlayers(input: {
  sport: string
  format: DuelFormat
  term: string
  needGender?: 'M' | 'F'
}): Promise<{ error?: string; players?: DuelPlayerCard[] }> {
  const user = await getAuthUser()
  if (!user) return { error: 'Faça login para buscar jogadores.' }
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  if (typeof raw.sport !== 'string' || !isDuelSport(raw.sport)) return { error: 'Escolha um esporte com duelo.' }
  if (raw.format !== 'singles' && raw.format !== 'doubles' && raw.format !== 'mixed') {
    return { error: 'Escolha o formato do duelo.' }
  }
  if (raw.needGender !== undefined && raw.needGender !== 'M' && raw.needGender !== 'F') {
    return { error: 'Busca inválida.' }
  }
  if (typeof raw.term !== 'string') return { players: [] }

  if (!(await getMyDuelProfile(user.id))) return { error: NEEDS_PROFILE }

  try {
    const players = await searchDuelPlayers({
      viewerId: user.id,
      sport: raw.sport,
      format: raw.format,
      term: raw.term,
      needGender: raw.needGender,
    })
    return { players }
  } catch (e) {
    logFailure('search.players', e, { userId: user.id })
    return { error: SEARCH_ERROR }
  }
}
