'use server'
// features/duelos/duelActions.ts
// Criar duelo, convidar (por busca ou por link), responder a um convite, cancelar e buscar
// adversários (spec §7 "Convite por link", "Cancelar", "Moderação e abuso"; §9).
//
// Tudo roda por service role (as tabelas dos Duelos têm RLS ligada e nenhuma policy) e a IDENTIDADE
// vem sempre de `getAuthUser`, nunca da entrada: o id que o navegador manda (alvo do convite, vaga,
// duelo) é só o QUE se pede, e cada um é conferido de novo aqui, na hora de gravar. Este arquivo é
// `'use server'`: só exporta ações assíncronas (cada export vira endpoint público). Constantes e
// regras puras moram em `lib/duelos/*`.
//
// VAGAS: a posse é sempre um `update` guardado pelo estado (`where profile_id is null and status =
// ...`), como nas RPCs (`20261215120200_duelos_seat_rpcs.sql`). O app não trava a linha do duelo
// (PostgREST não dá `for update`), mas o `update` sozinho nunca entrega a mesma vaga a duas pessoas.
// Toda vaga convidável ganha `expires_at` (72h): a RPC não aceita vaga sem prazo (falha fechada).
//
// LIMITES (por criador): `DUEL_LIMITS.maxPending` duelos em `pending_seats`/`scheduled` e
// `DUEL_LIMITS.maxInvitesPerDay` vagas com `invited_by = eu` e `invited_at` a partir da meia-noite
// de hoje em BRT. Contados com `count/head`. A vaga conta uma vez por dia: reenviar o link (ou
// convidar por busca a vaga cujo link já saiu hoje) não gasta convite de novo. Os limites são
// checados antes de gravar, sem trava: duas chamadas simultâneas podem passar um a mais (aceito).
//
// TOKEN do link: nunca vai para log nem Sentry.
import * as Sentry from '@sentry/nextjs'
import { randomBytes } from 'crypto'
import { revalidatePath } from 'next/cache'
import { createAdminClient, getAuthUser } from '@/lib/supabase/server'
import { DUEL_TERMS_VERSION } from '@/lib/duelos/consent'
import { DUEL_SCORING_PRESETS } from '@/lib/duelos/scoring'
import { duelErrorMessage, DUEL_GENERIC_ERROR } from '@/lib/duelos/errors'
import {
  canTransition,
  DUEL_LIMITS,
  DUEL_STATUSES,
  isDuelSport,
  seatsFor,
  type DuelFormat,
  type DuelStatus,
} from '@/lib/duelos/rules'
import type { DuelPlayerCard } from '@/lib/duelos/search'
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
const INVITE_LIMIT = `Você já mandou ${DUEL_LIMITS.maxInvitesPerDay} convites hoje. Tente de novo amanhã.`
const PLAYER_UNAVAILABLE = 'Este jogador não está disponível para duelos neste esporte.'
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

const plusHours = (now: Date, h: number) => new Date(now.getTime() + h * 3600 * 1000).toISOString()

/** Meia-noite de hoje em Brasília, em ISO (UTC). Brasil sem horário de verão desde 2019. */
function brtDayStartIso(now: Date): string {
  return new Date(`${brtToday(now)}T00:00:00-03:00`).toISOString()
}

const isText = (v: unknown): v is string => typeof v === 'string' && v.length > 0

// ---------------------------------------------------------------------------
// Leituras compartilhadas
// ---------------------------------------------------------------------------

interface DuelRow {
  id: string
  sport: string
  format: string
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
  status: string
  profile_id: string | null
  invited_by: string | null
  invited_at: string | null
}

async function readSeat(admin: Admin, duelId: string, seatId: string): Promise<{ seat: SeatRow | null; failed: boolean }> {
  const { data, error } = await admin
    .from('duel_seats')
    .select('id, duel_id, status, profile_id, invited_by, invited_at')
    .eq('id', seatId)
    .eq('duel_id', duelId)
    .maybeSingle()
  if (error) {
    logFailure('seat.read', error, { duelId, seatId })
    return { seat: null, failed: true }
  }
  return { seat: (data as SeatRow | null) ?? null, failed: false }
}

/**
 * Cabe mais um convite hoje? A vaga que já conta hoje (mesmo criador, `invited_at` de hoje) não
 * gasta outro. Devolve a mensagem de erro, ou `null` se cabe.
 */
async function inviteLimitError(admin: Admin, userId: string, seat: SeatRow, now: Date): Promise<string | null> {
  const dayStart = brtDayStartIso(now)
  const alreadyToday =
    seat.invited_by === userId && seat.invited_at !== null && Date.parse(seat.invited_at) >= Date.parse(dayStart)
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
 * O que é comum a convidar por busca e a gerar link: login, meu perfil ativo, o duelo é meu e ainda
 * espera jogadores, e a vaga é dele e não tem dono.
 */
async function loadInvitable(
  input: unknown,
): Promise<
  | { error: string }
  | { userId: string; admin: Admin; duel: DuelRow; seat: SeatRow }
> {
  const user = await getAuthUser()
  if (!user) return { error: 'Faça login para convidar.' }
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  if (!isText(raw.duelId) || !isText(raw.seatId)) return { error: DUEL_NOT_FOUND }

  if (!(await getMyDuelProfile(user.id))) return { error: NEEDS_PROFILE }

  const admin = createAdminClient()
  const { duel, failed } = await readDuel(admin, raw.duelId)
  if (failed) return { error: DUEL_GENERIC_ERROR }
  if (!duel || duel.created_by !== user.id) return { error: DUEL_NOT_FOUND }
  if (duel.status !== 'pending_seats') return { error: NOT_INVITABLE }

  const { seat, failed: seatFailed } = await readSeat(admin, duel.id, raw.seatId)
  if (seatFailed) return { error: DUEL_GENERIC_ERROR }
  if (!seat) return { error: 'Vaga não encontrada.' }
  return { userId: user.id, admin, duel, seat }
}

/**
 * A trava do `update` de convite: a vaga tem de estar como foi lida. Aberta (status em `free` e sem
 * dono) ou RECUSADA pelo mesmo `profile_id` lido: a recusa não é beco sem saída, o criador reabre a
 * vaga por busca ou por link. Se alguém mexeu na vaga no meio do caminho, o `update` não acha linha
 * e quem chamou devolve "vaga ocupada". O estado do duelo (`pending_seats`) é conferido antes, na
 * leitura: o PostgREST não junta a linha do duelo no mesmo `update`.
 */
function guardSeat<Q extends { eq(c: string, v: unknown): Q; is(c: string, v: null): Q; in(c: string, v: unknown[]): Q }>(
  q: Q,
  seat: SeatRow,
  free: string[],
): Q {
  if (seat.status === 'declined') {
    const g = q.eq('status', 'declined')
    return seat.profile_id === null ? g.is('profile_id', null) : g.eq('profile_id', seat.profile_id)
  }
  return q.in('status', free).is('profile_id', null)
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
 * Na leva 1 só existe o formato simples. Devolve também o id da vaga do adversário (B1), por onde
 * a tela convida (busca ou link) logo depois de criar.
 */
export async function createDuel(input: {
  sport: string
  format: DuelFormat
  ranked: boolean
  scoringKey: string
  whenWhere?: string
}): Promise<{ error?: string; duelId?: string; opponentSeatId?: string }> {
  const user = await getAuthUser()
  if (!user) return { error: 'Faça login para desafiar.' }
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>

  if (raw.format === 'doubles' || raw.format === 'mixed') {
    return { error: 'Dupla e mista chegam em breve. Por enquanto, só duelo simples.' }
  }
  if (raw.format !== 'singles') return { error: 'Escolha o formato do duelo.' }
  const format: DuelFormat = 'singles'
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

  const profile = await getMyDuelProfile(user.id)
  if (!profile) return { error: NEEDS_PROFILE }
  if (!profile.sports.includes(sport)) {
    return { error: `Você não aceita duelos de ${sportLabel(sport)}. Inclua o esporte no seu perfil de duelo.` }
  }

  const admin = createAdminClient()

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
    // Sem vagas o duelo não serve para nada e ocuparia o limite de pendentes: some com ele.
    const { error: rollbackError } = await admin.from('duels').delete().eq('id', duelId)
    if (rollbackError) logFailure('create.rollback', rollbackError, { duelId })
    return { error: DUEL_GENERIC_ERROR }
  }

  // A vaga do adversário (B1) volta junto: a tela de Desafiar convida por ela logo em seguida.
  const opponent = ((createdSeats ?? []) as Array<{ id: string; side: string; seat: number }>).find(
    (s) => s.side === 'B' && s.seat === 1,
  )

  revalidatePath('/liga/duelos')
  return { duelId, opponentSeatId: opponent?.id }
}

// ---------------------------------------------------------------------------
// inviteSeatBySearch
// ---------------------------------------------------------------------------

/**
 * Convida um jogador achado na busca para uma vaga aberta do meu duelo. O alvo é conferido de novo
 * aqui (o id vem do navegador): perfil de duelo ativo, na versão corrente dos termos e com o esporte
 * do duelo; conta não apagada; nenhum vínculo de dependente; nenhum bloqueio em nenhum sentido; e
 * não sou eu. Avisa o alvo por in-app e push.
 */
export async function inviteSeatBySearch(input: {
  duelId: string
  seatId: string
  playerId: string
}): Promise<{ error?: string }> {
  const loaded = await loadInvitable(input)
  if ('error' in loaded) return { error: loaded.error }
  const { userId, admin, duel, seat } = loaded
  const playerId = (input as { playerId?: unknown }).playerId
  if (!isText(playerId)) return { error: PLAYER_UNAVAILABLE }
  if (playerId === userId) return { error: 'Você não pode desafiar a si mesmo.' }
  // Vaga aberta (sem dono) ou recusada (reabre para outra pessoa); qualquer outra está ocupada.
  if (!(seat.status === 'open' && seat.profile_id === null) && seat.status !== 'declined') {
    return { error: SEAT_TAKEN }
  }

  // O alvo, conferido na hora de gravar. Qualquer falha de leitura recusa (falha fechada).
  const [target, person, dependents, blocks] = await Promise.all([
    admin
      .from('duel_profiles')
      .select('sports, terms_version, left_at')
      .eq('profile_id', playerId)
      .maybeSingle(),
    admin.from('profiles').select('deleted_at').eq('id', playerId).maybeSingle(),
    admin.from('memberships').select('id', { count: 'exact', head: true }).eq('user_id', playerId).eq('is_dependent', true),
    // os dois sentidos numa consulta: blocker e blocked são, cada um, eu ou o alvo (e nunca o mesmo)
    admin
      .from('duel_blocks')
      .select('blocker_id', { count: 'exact', head: true })
      .in('blocker_id', [userId, playerId])
      .in('blocked_id', [userId, playerId]),
  ])
  const readError = target.error ?? person.error ?? dependents.error ?? blocks.error
  if (readError || dependents.count === null || blocks.count === null) {
    logFailure('invite.target', readError ?? new Error('contagem vazia'), { duelId: duel.id })
    return { error: DUEL_GENERIC_ERROR }
  }
  const tp = target.data as { sports: string[] | null; terms_version: string; left_at: string | null } | null
  const pp = person.data as { deleted_at: string | null } | null
  if (
    !tp ||
    tp.left_at !== null ||
    tp.terms_version !== DUEL_TERMS_VERSION ||
    !(tp.sports ?? []).includes(duel.sport) ||
    !pp ||
    pp.deleted_at !== null ||
    dependents.count > 0 ||
    blocks.count > 0
  ) {
    return { error: PLAYER_UNAVAILABLE }
  }

  const now = new Date()
  const limitError = await inviteLimitError(admin, userId, seat, now)
  if (limitError) return { error: limitError }

  // O link que a vaga tinha (se tinha) fica: com dono, quem o abrir recebe "vaga ocupada".
  const { data: updated, error } = await guardSeat(
    admin
      .from('duel_seats')
      .update({
        profile_id: playerId,
        status: 'invited',
        invited_by: userId,
        invited_at: now.toISOString(),
        expires_at: plusHours(now, DUEL_LIMITS.linkTtlHours),
        // convite novo, prazo novo: o lembrete de 24h do cron vale para ESTE convite
        reminded_at: null,
      })
      .eq('id', seat.id)
      .eq('duel_id', duel.id),
    seat,
    ['open'],
  ).select('id')
  if (error) {
    // (duel_id, profile_id) único: o alvo já tem outra vaga neste duelo
    if ((error as { code?: string }).code === '23505') return { error: 'Este jogador já está no duelo.' }
    logFailure('invite.update', error, { duelId: duel.id })
    return { error: DUEL_GENERIC_ERROR }
  }
  if (!updated || (updated as unknown[]).length === 0) return { error: SEAT_TAKEN }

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

/** Primeiro nome de quem desafia, para o texto do WhatsApp. Nada além disso sai da pessoa. */
async function challengerFirstName(admin: Admin, userId: string): Promise<string | null> {
  const { data, error } = await admin.from('profiles').select('full_name').eq('id', userId).maybeSingle()
  if (error) {
    logFailure('link.name', error, { userId })
    return null
  }
  const full = ((data as { full_name: string | null } | null)?.full_name ?? '').trim()
  return full ? full.split(/\s+/)[0] : null
}

/**
 * (Re)gera o link de uma vaga aberta e sem dono: token novo de 64 hex (o anterior morre), prazo de
 * 72h a partir de agora. Vaga convidada por busca (tem dono) não ganha link. Devolve a URL pública e
 * o link de compartilhamento do WhatsApp (sem destinatário: quem escolhe o contato é a pessoa).
 */
export async function createSeatLink(input: {
  duelId: string
  seatId: string
}): Promise<{ error?: string; url?: string; whatsappUrl?: string }> {
  const loaded = await loadInvitable(input)
  if ('error' in loaded) return { error: loaded.error }
  const { userId, admin, duel, seat } = loaded
  const reopening = seat.status === 'declined'
  // vaga vencida não reabre aqui (fica para a dupla, T18); dizer "já tem jogador" seria falso
  if (seat.status === 'expired') return { error: 'Esta vaga venceu.' }
  if (!reopening && (seat.profile_id !== null || (seat.status !== 'open' && seat.status !== 'invited'))) {
    return { error: 'Esta vaga já tem jogador. O link só vale para vaga aberta.' }
  }

  const now = new Date()
  const limitError = await inviteLimitError(admin, userId, seat, now)
  if (limitError) return { error: limitError }

  let token: string | null = null
  for (let attempt = 0; attempt < 2 && !token; attempt++) {
    const candidate = newInviteToken()
    const { data: updated, error } = await guardSeat(
      admin
        .from('duel_seats')
        .update({
          invite_token: candidate,
          invited_by: userId,
          invited_at: now.toISOString(),
          expires_at: plusHours(now, DUEL_LIMITS.linkTtlHours),
          // convite novo, prazo novo: o lembrete de 24h do cron vale para ESTE convite
          reminded_at: null,
          // a vaga recusada volta a ser aberta e sem dono; as outras já são
          ...(reopening ? { status: 'open', profile_id: null } : {}),
        })
        .eq('id', seat.id)
        .eq('duel_id', duel.id),
      seat,
      ['open', 'invited'],
    ).select('id')
    if (error) {
      if ((error as { code?: string }).code === '23505' && attempt === 0) continue // token repetido: outro
      // Só o código e a mensagem do banco; o token nunca entra no log.
      logFailure('link.update', new Error(`${(error as { code?: string }).code ?? ''} falha ao gravar o link`), {
        duelId: duel.id,
      })
      return { error: DUEL_GENERIC_ERROR }
    }
    if (!updated || (updated as unknown[]).length === 0) return { error: SEAT_TAKEN }
    token = candidate
  }
  if (!token) return { error: DUEL_GENERIC_ERROR }

  const url = `${getSiteUrl()}/duelo/${token}`
  const name = await challengerFirstName(admin, userId)
  const who = name ? `${name} te desafiou` : 'Você foi desafiado'
  const message =
    `${who} para um duelo de ${sportLabel(duel.sport)} no ${BRAND.name}. ` +
    `Aceite pelo link (vale por ${DUEL_LIMITS.linkTtlHours} horas): ${url}`

  revalidatePath('/liga/duelos')
  return { url, whatsappUrl: buildWhatsAppShareUrl(message) }
}

// ---------------------------------------------------------------------------
// respondToSeat
// ---------------------------------------------------------------------------

/**
 * Aceita ou recusa o convite recebido por busca. A decisão é toda da RPC `duel_respond_seat`
 * (trava o duelo, confere dono da vaga, prazo e estado, e agenda o duelo quando todas as vagas
 * estão aceitas); aqui só entra a pessoa da sessão e o aviso ao criador.
 */
export async function respondToSeat(seatId: string, accept: boolean): Promise<{ error?: string }> {
  const user = await getAuthUser()
  if (!user) return { error: 'Faça login para responder ao convite.' }
  if (!isText(seatId)) return { error: duelErrorMessage('DUEL_SEAT_NOT_FOUND') }
  if (typeof accept !== 'boolean') return { error: duelErrorMessage('DUEL_ANSWER_REQUIRED') }

  const admin = createAdminClient()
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
    if (duel?.created_by && duel.created_by !== user.id) {
      await notifyBestEffort(admin, 'respond.notify', {
        userIds: [duel.created_by],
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
  if (!isText(duelId)) return { error: DUEL_NOT_FOUND }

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
