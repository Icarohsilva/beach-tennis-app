// lib/duelos/duelView.ts
// O que as telas dos Duelos decidem a partir de um duelo já lido: quem vê, que botão aparece, o
// estado de cada vaga e o texto do prazo. Pura, sem I/O (mesmo estilo de `lib/dayuse/pageView.ts`).
//
// A regra de verdade mora no servidor (actions e RPCs). Aqui ela é ESPELHADA para a tela não
// oferecer ação que o servidor recusaria: cancelar (`canTransition`, criador ou vaga aceita),
// convidar (criador, duelo esperando, vaga aberta sem dono ou recusada), responder (dono da vaga
// convidada e no prazo), lançar placar (duelo agendado, jogador) e confirmar/contestar (lado
// OPOSTO a quem lançou, no prazo). Prazos são lidos AGORA (`seatState`): o cron só passa uma vez
// por dia, então a tela nunca trata vencido como aberto.
import type { ScoringMode } from '@/types'
import {
  canTransition,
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
}

export interface DuelResultInfo {
  submittedBy: string | null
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
    const submitterSide = d.seats.find((s) => s.profileId === d.result?.submittedBy && s.status === 'accepted')?.side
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

/** O criador pode convidar (busca ou link) para esta vaga? Espelha `inviteSeatBySearch`/`createSeatLink`. */
export function seatCanBeInvited(d: DuelInfo, seat: DuelSeatInfo, viewerId: string, now: Date): boolean {
  if (d.createdBy !== viewerId) return false
  if (effectiveDuelStatus(d, now) !== 'pending_seats') return false
  return (seat.status === 'open' && seat.profileId === null) || seat.status === 'declined'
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
  | { kind: 'invite'; duel: DuelInfo; seatId: string; deadline: string; opponentName: string }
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
      needsYou.push({
        kind: 'invite',
        duel: d,
        seatId: seat.id,
        deadline: seat.expiresAt ?? '',
        opponentName: nameOf(d, d.createdBy),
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

/**
 * Filtros do ranking lidos da URL (`?esporte=&recorte=`). Esporte: qualquer esporte de duelo,
 * padrão o primeiro da pessoa. Recorte: `br`, `cidade` (só com cidade no perfil) ou `arena:<id>`
 * (só arena da própria pessoa). Valor estranho cai no padrão, nunca em erro.
 */
export function rankingFilters(
  params: { esporte?: string; recorte?: string },
  ctx: { sports: string[]; city: string | null; arenas: { id: string; name: string }[] },
): { sport: DuelSport; scope: DuelRankScope; scopeKey: string } {
  const fallback = (ctx.sports.find(isDuelSport) ?? 'beach_tennis') as DuelSport
  const sport = params.esporte && isDuelSport(params.esporte) ? params.esporte : fallback
  const r = params.recorte ?? 'br'
  const city = ctx.city?.trim()
  if (r === 'cidade' && city) return { sport, scope: { kind: 'city', city }, scopeKey: 'cidade' }
  if (r.startsWith('arena:')) {
    const orgId = r.slice('arena:'.length)
    if (ctx.arenas.some((a) => a.id === orgId)) return { sport, scope: { kind: 'arena', orgId }, scopeKey: r }
  }
  return { sport, scope: { kind: 'br' }, scopeKey: 'br' }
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
