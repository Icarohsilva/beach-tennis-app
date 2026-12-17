// lib/duelos/duelView.ts
// O que as telas dos Duelos decidem a partir de um duelo já lido: quem vê, que botão aparece, o
// estado de cada vaga e o texto do prazo. Pura, sem I/O (mesmo estilo de `lib/dayuse/pageView.ts`).
//
// A regra de verdade mora no servidor (actions e RPCs). Aqui ela é ESPELHADA para a tela não
// oferecer ação que o servidor recusaria: cancelar (`canTransition`, criador ou vaga aceita),
// convidar (criador nas vagas A2/B1, capitão adversário na B2 depois de aceitar; vaga aberta sem
// dono, recusada ou vencida), responder (dono da vaga
// convidada e no prazo), lançar placar (duelo agendado, jogador) e confirmar/contestar (lado
// OPOSTO a quem lançou, no prazo). Prazos são lidos AGORA (`seatState`): o cron só passa uma vez
// por dia, então a tela nunca trata vencido como aberto.
import type { Gender, ScoringMode } from '@/types'
import { canOpenPartnerSeat, neededGender, seatInviter } from './mixed'
import {
  canTransition,
  DUEL_LIMITS,
  isDuelSport,
  seatState,
  type DuelFormat,
  type DuelSport,
  type DuelStatus,
  type SeatStatus,
} from './rules'

export type DuelSide = 'A' | 'B'

export interface DuelSeatInfo {
  id: string
  side: DuelSide
  seat: 1 | 2
  /** Estado gravado (o efetivo sai de `seatState`). */
  status: SeatStatus
  expiresAt: string | null
  profileId: string | null
  /** Nome público de quem ocupa a vaga ("Jogador removido" se saiu); `null` sem dono. */
  name: string | null
  avatarUrl: string | null
  invitedAt: string | null
  /** A vaga tem link de convite gerado (o token nunca chega à tela). */
  hasLink: boolean
  /**
   * Mista: o gênero que esta vaga pede, dado quem está no outro lugar do lado (`neededGender`).
   * Serve só para a busca filtrar; o servidor confere de novo. Ausente fora da mista.
   */
  needGender?: Gender | null
}

export interface DuelResultInfo {
  submittedBy: string | null
  /**
   * O lado de quem lançou, gravado pela RPC (`duel_results.submitted_side`). Vale mesmo quando a
   * vaga de quem lançou não está mais lá (conta apagada: `submitted_by` vira nulo). Nulo em linha
   * antiga: aí o lado é deduzido pela vaga aceita de `submittedBy`, como a RPC faz.
   */
  submittedSide?: DuelSide | null
  scoreA: number
  scoreB: number
  status: 'pending' | 'confirmed' | 'contested' | 'expired'
  confirmBy: string
}

export interface DuelInfo {
  id: string
  sport: string
  format: DuelFormat
  ranked: boolean
  scoringMode: ScoringMode
  scoringTarget: number
  whenWhere: string | null
  createdBy: string | null
  status: DuelStatus
  expiresAt: string | null
  createdAt: string
  seats: DuelSeatInfo[]
  result: DuelResultInfo | null
  /** Pontos que o duelo deu a quem olha (extrato), quando já pagou. */
  myPoints: { points: number; capped: boolean } | null
}

const HOUR = 3600_000

/** `seatState` com os nomes de campo da tela. */
export function seatNow(seat: Pick<DuelSeatInfo, 'status' | 'expiresAt'>, now: Date): SeatStatus {
  return seatState({ status: seat.status, expires_at: seat.expiresAt }, now)
}

function deadlineMs(iso: string | null | undefined): number | null {
  if (!iso) return null
  const t = Date.parse(iso)
  return Number.isNaN(t) ? null : t
}

/** "vence em 69h" (arredonda para cima), "vence em menos de 1h" ou "venceu". */
export function dueInText(deadline: string | null | undefined, now: Date): string {
  const t = deadlineMs(deadline)
  if (t === null) return 'venceu'
  const left = t - now.getTime()
  if (left <= 0) return 'venceu'
  if (left < HOUR) return 'vence em menos de 1h'
  return `vence em ${Math.ceil(left / HOUR)}h`
}

function isLive(deadline: string | null | undefined, now: Date): boolean {
  const t = deadlineMs(deadline)
  return t !== null && t > now.getTime()
}

/** Só quem joga o duelo o vê: o criador e quem tem vaga convidada ou aceita. */
export function canViewDuel(d: Pick<DuelInfo, 'createdBy' | 'seats'>, viewerId: string | null | undefined): boolean {
  if (!viewerId) return false
  if (d.createdBy === viewerId) return true
  return d.seats.some((s) => s.profileId === viewerId && (s.status === 'invited' || s.status === 'accepted'))
}

/** O estado do duelo lido agora: espera de jogadores ou placar sem resposta vencidos são `expired`. */
export function effectiveDuelStatus(d: Pick<DuelInfo, 'status' | 'expiresAt' | 'result'>, now: Date): DuelStatus {
  if (d.status === 'pending_seats' && !isLive(d.expiresAt, now)) return 'expired'
  if (d.status === 'awaiting_confirmation' && d.result?.status === 'pending' && !isLive(d.result.confirmBy, now)) {
    return 'expired'
  }
  return d.status
}

function acceptedSeat(d: DuelInfo, viewerId: string): DuelSeatInfo | null {
  return d.seats.find((s) => s.profileId === viewerId && s.status === 'accepted') ?? null
}

export interface ViewerActions {
  canCancel: boolean
  canSubmitResult: boolean
  /** Confirmar e contestar andam juntos. */
  canConfirm: boolean
  /** Quem lançou (ou o lado dele) espera a resposta do adversário. */
  awaitingOpponent: boolean
  /** A vaga convidada que quem olha pode aceitar ou recusar. */
  answerSeatId: string | null
}

export function viewerActions(d: DuelInfo, viewerId: string, now: Date): ViewerActions {
  const status = effectiveDuelStatus(d, now)
  const mine = acceptedSeat(d, viewerId)
  const isCreator = d.createdBy === viewerId

  const answer =
    status === 'pending_seats'
      ? d.seats.find((s) => s.profileId === viewerId && seatNow(s, now) === 'invited') ?? null
      : null

  let canConfirm = false
  let awaitingOpponent = false
  if (status === 'awaiting_confirmation' && d.result?.status === 'pending' && mine) {
    const submitterSide =
      d.result.submittedSide ??
      d.seats.find((s) => s.profileId !== null && s.profileId === d.result?.submittedBy && s.status === 'accepted')?.side
    if (submitterSide) {
      if (submitterSide === mine.side) awaitingOpponent = true
      else canConfirm = true
    }
  }

  return {
    canCancel: canTransition(status, 'cancelled') && (isCreator || mine !== null),
    canSubmitResult: status === 'scheduled' && mine !== null,
    canConfirm,
    awaitingOpponent,
    answerSeatId: answer?.id ?? null,
  }
}

function seatAt(d: Pick<DuelInfo, 'seats'>, side: DuelSide, n: 1 | 2): DuelSeatInfo | null {
  return d.seats.find((s) => s.side === side && s.seat === n) ?? null
}

/**
 * Pode quem olha convidar (busca ou link) para esta vaga? Espelha `loadInvitable` +
 * `duel_invite_seat`: A2 e B1 são do criador; B2 é do capitão adversário (quem aceitou a B1), e
 * só depois do aceite dele (`canOpenPartnerSeat`). A vaga tem de estar livre: aberta sem dono (com
 * ou sem link), recusada ou vencida (gravada `expired` ou convite que venceu antes do cron), que
 * REABREM. Duelo que não espera jogadores não convida.
 */
export function seatCanBeInvited(d: DuelInfo, seat: DuelSeatInfo, viewerId: string, now: Date): boolean {
  if (effectiveDuelStatus(d, now) !== 'pending_seats') return false
  const inviter = seatInviter(seat.side, seat.seat)
  if (inviter === null) return false
  if (inviter === 'creator') {
    if (d.createdBy !== viewerId) return false
  } else {
    const b1 = seatAt(d, 'B', 1)
    if (!canOpenPartnerSeat(d, b1?.status ?? null) || b1?.profileId !== viewerId) return false
  }
  if (seat.status === 'accepted') return false
  const live = seatNow(seat, now)
  if (live === 'declined' || live === 'expired') return true
  return seat.status === 'open' && seat.profileId === null
}

/**
 * Mista: o gênero que cada vaga pede, pelo de quem está no outro lugar do lado (aceito ou com
 * convite por busca no prazo, a mesma régua de `sideMate` nas actions). Sem ninguém ao lado, ou
 * com gênero em branco, `null`: a busca não filtra e o servidor recusa o que não couber.
 */
export function mixedNeedGenders(
  seats: Pick<DuelSeatInfo, 'id' | 'side' | 'seat' | 'status' | 'expiresAt' | 'profileId'>[],
  genders: Map<string, Gender | null>,
  now: Date,
): Map<string, Gender | null> {
  const out = new Map<string, Gender | null>()
  for (const seat of seats) {
    const mate = seats.find(
      (s) =>
        s.id !== seat.id &&
        s.side === seat.side &&
        s.profileId !== null &&
        (s.status === 'accepted' || (s.status === 'invited' && seatNow(s, now) === 'invited')),
    )
    out.set(seat.id, mate?.profileId ? neededGender([genders.get(mate.profileId) ?? null]) : null)
  }
  return out
}

/**
 * A vaga do parceiro do adversário (B2) ainda FECHADA: dupla/mista esperando jogadores e a B1 sem
 * aceite. Só o capitão adversário a abre, e só depois de aceitar.
 */
export function partnerSeatClosed(d: DuelInfo, seat: DuelSeatInfo, now: Date): boolean {
  if (d.format === 'singles' || seat.side !== 'B' || seat.seat !== 2) return false
  if (effectiveDuelStatus(d, now) !== 'pending_seats') return false
  return seatAt(d, 'B', 1)?.status !== 'accepted'
}

function sideOf(d: DuelInfo, viewerId: string): DuelSide | null {
  return d.seats.find((s) => s.profileId === viewerId && (s.status === 'accepted' || s.status === 'invited'))?.side ?? null
}

/** Nome de uma vaga sem dono, do ponto de vista de quem olha ("Seu parceiro", "Parceiro de Bia"). */
export function emptySeatName(d: DuelInfo, seat: DuelSeatInfo, viewerId: string): string {
  if (seat.seat === 1) return seat.side === 'A' ? 'Criador' : 'Adversário'
  const mySide = sideOf(d, viewerId) ?? (d.createdBy === viewerId ? 'A' : null)
  if (mySide === seat.side) return 'Seu parceiro'
  const captain = seatAt(d, seat.side, 1)
  const captainName = captain?.profileId && captain.status === 'accepted' ? captain.name : null
  if (captainName) return `Parceiro de ${captainName}`
  return seat.side === 'B' ? 'Parceiro do adversário' : 'Parceiro do criador'
}

/** Os nomes de quem aceitou num lado ("Você + Davi"); sem ninguém, "Lado A"/"Lado B". */
export function sideNames(d: DuelInfo, side: DuelSide, viewerId: string): string {
  const names = d.seats
    .filter((s) => s.side === side && s.status === 'accepted')
    .sort((a, b) => a.seat - b.seat)
    .map((s) => (s.profileId === viewerId ? 'Você' : s.name ?? 'Jogador'))
  return names.length > 0 ? names.join(' + ') : `Lado ${side}`
}

/** A nota sob as vagas enquanto o duelo espera jogadores. */
export function pendingSeatsNote(d: Pick<DuelInfo, 'format'>): string {
  return d.format === 'singles'
    ? 'O duelo vale quando o adversário aceitar o convite.'
    : 'O duelo só vale quando as 4 vagas estão aceitas. O adversário traz o parceiro dele depois de aceitar.'
}

/**
 * O texto depois de confirmar um placar. Zero ponto num duelo valendo só acontece no teto do par
 * (derrota vale 3; o teto é `DUEL_LIMITS.pairMonthlyCap`): "+0 pontos" pareceria erro, então diz o motivo.
 */
export function confirmedPointsText(points: number | undefined): string {
  if (typeof points !== 'number') return 'Placar confirmado.'
  if (points <= 0) {
    return `Placar confirmado. Este duelo não somou pontos para você: já houve ${DUEL_LIMITS.pairMonthlyCap} duelos valendo contra o mesmo adversário neste mês.`
  }
  return `Placar confirmado: +${points} pontos para você.`
}

/** Rótulo curto do estado da vaga, lido agora. */
export function seatStateLabel(seat: DuelSeatInfo, now: Date): string {
  // vaga recém-criada nasce aberta, sem link e sem prazo: ainda não foi oferecida a ninguém
  if (seat.status === 'open' && !seat.hasLink && seat.profileId === null) return 'aberta'
  const state = seatNow(seat, now)
  switch (state) {
    case 'accepted':
      return 'aceitou'
    case 'declined':
      return 'recusou'
    case 'expired':
      return 'venceu'
    case 'invited':
      return 'convidado'
    case 'open':
      return seat.hasLink ? 'link enviado' : 'aberta'
  }
}

/** Os outros jogadores com dono (aceitos ou convidados), nunca quem olha. */
export function opponentsOf(d: DuelInfo, viewerId: string): DuelSeatInfo[] {
  return d.seats.filter(
    (s) => s.profileId !== null && s.profileId !== viewerId && (s.status === 'accepted' || s.status === 'invited'),
  )
}

export type PendingItem =
  | {
      kind: 'invite'
      duel: DuelInfo
      seatId: string
      deadline: string
      /** Quem convidou: o criador (A2, B1) ou o capitão adversário (B2). */
      opponentName: string
      /** Convite para a vaga de parceiro (A2 ou B2): "te chamou para fazer dupla". */
      asPartner: boolean
    }
  | { kind: 'confirm'; duel: DuelInfo; deadline: string; myScore: number; theirScore: number; opponentName: string }

const OPEN: readonly DuelStatus[] = ['pending_seats', 'scheduled', 'awaiting_confirmation']

function nameOf(d: DuelInfo, profileId: string | null): string {
  return d.seats.find((s) => s.profileId === profileId)?.name ?? 'Jogador'
}

/**
 * "Precisa de você" (convites a responder e placares a confirmar por quem olha) e o resto dos duelos
 * abertos. O que já venceu sai das duas listas.
 */
export function pendingForViewer(
  duels: DuelInfo[],
  viewerId: string,
  now: Date,
): { needsYou: PendingItem[]; others: DuelInfo[] } {
  const needsYou: PendingItem[] = []
  const others: DuelInfo[] = []
  for (const d of duels) {
    if (!OPEN.includes(effectiveDuelStatus(d, now))) continue
    const a = viewerActions(d, viewerId, now)
    if (a.answerSeatId) {
      const seat = d.seats.find((s) => s.id === a.answerSeatId)!
      const byCaptain = seatInviter(seat.side, seat.seat) === 'opponent_captain'
      needsYou.push({
        kind: 'invite',
        duel: d,
        seatId: seat.id,
        deadline: seat.expiresAt ?? '',
        opponentName: byCaptain ? seatAt(d, 'B', 1)?.name ?? 'Jogador' : nameOf(d, d.createdBy),
        asPartner: seat.seat === 2,
      })
    } else if (a.canConfirm && d.result) {
      const mine = acceptedSeat(d, viewerId)!
      needsYou.push({
        kind: 'confirm',
        duel: d,
        deadline: d.result.confirmBy,
        myScore: mine.side === 'A' ? d.result.scoreA : d.result.scoreB,
        theirScore: mine.side === 'A' ? d.result.scoreB : d.result.scoreA,
        opponentName: nameOf(d, d.result.submittedBy),
      })
    } else {
      others.push(d)
    }
  }
  return { needsYou, others }
}

export type DuelRankScope = { kind: 'br' } | { kind: 'city'; city: string } | { kind: 'arena'; orgId: string }

/** Um parâmetro de URL: `?x=a&x=b` chega como array no Next; vale o primeiro. */
type UrlParam = string | string[] | undefined

function firstParam(v: UrlParam): string | undefined {
  const x = Array.isArray(v) ? v[0] : v
  return typeof x === 'string' ? x : undefined
}

const FORMAT_PARAMS: Record<DuelFormat, string> = { singles: 'simples', doubles: 'dupla', mixed: 'mista' }

/** O valor do formato na URL do ranking (`?formato=`). */
export function formatParam(f: DuelFormat): string {
  return FORMAT_PARAMS[f]
}

/**
 * Filtros do ranking lidos da URL (`?esporte=&formato=&recorte=`). Esporte: qualquer esporte de
 * duelo, padrão o primeiro da pessoa. Formato: simples (padrão), dupla ou mista. Recorte: `br`,
 * `cidade` (só com cidade no perfil) ou `arena:<id>` (só arena da própria pessoa). Valor estranho
 * cai no padrão, nunca em erro; parâmetro repetido vale o primeiro.
 */
export function rankingFilters(
  params: { esporte?: UrlParam; recorte?: UrlParam; formato?: UrlParam },
  ctx: { sports: string[]; city: string | null; arenas: { id: string; name: string }[] },
): { sport: DuelSport; format: DuelFormat; scope: DuelRankScope; scopeKey: string } {
  const fallback = (ctx.sports.find(isDuelSport) ?? 'beach_tennis') as DuelSport
  const esporte = firstParam(params.esporte)
  const sport = esporte && isDuelSport(esporte) ? esporte : fallback
  const formato = firstParam(params.formato)
  const format = (Object.keys(FORMAT_PARAMS) as DuelFormat[]).find((f) => FORMAT_PARAMS[f] === formato) ?? 'singles'
  const r = firstParam(params.recorte) ?? 'br'
  const city = ctx.city?.trim()
  if (r === 'cidade' && city) return { sport, format, scope: { kind: 'city', city }, scopeKey: 'cidade' }
  if (r.startsWith('arena:')) {
    const orgId = r.slice('arena:'.length)
    if (ctx.arenas.some((a) => a.id === orgId)) return { sport, format, scope: { kind: 'arena', orgId }, scopeKey: r }
  }
  return { sport, format, scope: { kind: 'br' }, scopeKey: 'br' }
}

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

function shortDate(iso: string): string {
  const [, m, d] = iso.split('-').map(Number)
  return `${d} ${MONTHS[m - 1]}`
}

/** "1 out – 31 dez" para os limites da temporada (YYYY-MM-DD). */
export function seasonLabel(startsOn: string, endsOn: string): string {
  return `${shortDate(startsOn)} – ${shortDate(endsOn)}`
}

const FORMAT_LABELS: Record<DuelFormat, string> = { singles: 'Simples', doubles: 'Dupla', mixed: 'Mista' }

export function formatLabel(f: DuelFormat): string {
  return FORMAT_LABELS[f]
}
