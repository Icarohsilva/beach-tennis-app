// lib/duelos/rules.ts
// Regras puras dos Duelos: esportes, formatos, limites, vagas e estados (spec §6 e §7).
// Sem I/O, sem Supabase, sem React: é o que telas, actions e testes leem em comum.
//
// Os valores de estado abaixo são os `check` de `duels.status` e `duel_seats.status` em
// `supabase/migrations/20261215120000_duelos.sql`, e `rules.test.ts` confere que continuam iguais.

/** Esportes com duelo. Todos são slugs de `lib/arenas/sports.ts`. */
export const DUEL_SPORTS = ['beach_tennis', 'padel', 'tenis', 'futevolei', 'volei_praia'] as const

export type DuelSport = (typeof DUEL_SPORTS)[number]

export function isDuelSport(s: string): s is DuelSport {
  return (DUEL_SPORTS as readonly string[]).includes(s)
}

export type DuelFormat = 'singles' | 'doubles' | 'mixed'

export const DUEL_STATUSES = [
  'pending_seats',
  'scheduled',
  'awaiting_confirmation',
  'finished',
  'contested',
  'expired',
  'cancelled',
] as const

export type DuelStatus = (typeof DUEL_STATUSES)[number]

export const SEAT_STATUSES = ['open', 'invited', 'accepted', 'declined', 'expired'] as const

export type SeatStatus = (typeof SEAT_STATUSES)[number]

export const DUEL_LIMITS = {
  /** Duelos pendentes por criador. */
  maxPending: 5,
  /** Convites que o criador manda por dia. */
  maxInvitesPerDay: 20,
  /** Busca de jogador: mínimo de caracteres e teto de resultados. */
  searchMinChars: 3,
  searchMaxResults: 20,
  /** Prazo do link do convite e da confirmação do placar. */
  linkTtlHours: 72,
  confirmTtlHours: 72,
  /** Aviso antes de o convite ou o placar vencer. */
  reminderHoursBefore: 24,
  /** Duelos valendo confirmados na temporada para poder ser campeão. */
  championMinDuels: 5,
  /** Duelos valendo contra o mesmo jogador, no mês, a partir dos quais o ponto zera. */
  pairMonthlyCap: 3,
} as const

export interface SeatSlot {
  side: 'A' | 'B'
  seat: 1 | 2
  role: 'captain' | 'partner'
}

/**
 * As vagas de um duelo: simples tem A1 e B1 (capitães); dupla e mista somam A2 e B2 (parceiros).
 * Devolve uma lista nova a cada chamada, então quem a altera não mexe na próxima.
 */
export function seatsFor(format: DuelFormat): SeatSlot[] {
  const seats: SeatSlot[] = [
    { side: 'A', seat: 1, role: 'captain' },
    { side: 'B', seat: 1, role: 'captain' },
  ]
  if (format !== 'singles') {
    seats.push({ side: 'A', seat: 2, role: 'partner' }, { side: 'B', seat: 2, role: 'partner' })
  }
  return seats
}

/**
 * Estado da vaga lido AGORA. O cron só marca `expired` uma vez por dia, então a tela e as
 * actions passam por aqui e nunca mostram vaga vencida como aberta (spec §7, "Temporada").
 *
 * Só `open` e `invited` vencem. `accepted` nunca expira, `declined` e `expired` já são finais.
 * A régua é a do banco (`duel_claim_seat`): `expires_at <= now` venceu, e vaga sem prazo não vale
 * (falha fechada), do mesmo jeito que um prazo que não dá para ler.
 */
export function seatState(
  seat: { status: SeatStatus; expires_at: string | null },
  now: Date,
): SeatStatus {
  if (seat.status !== 'open' && seat.status !== 'invited') return seat.status
  if (seat.expires_at === null) return 'expired'
  const expiresAt = Date.parse(seat.expires_at)
  if (Number.isNaN(expiresAt) || expiresAt <= now.getTime()) return 'expired'
  return seat.status
}

// Estado do duelo (spec §6). Cancelar vale até o placar ser lançado (spec §7, "Cancelar"), então
// `awaiting_confirmation` não cancela: o fim dele é confirmar, contestar ou expirar. Convite que
// ninguém aceitou no prazo expira o duelo em `pending_seats`. Os quatro finais não saem do lugar.
const TRANSITIONS: Record<DuelStatus, readonly DuelStatus[]> = {
  pending_seats: ['scheduled', 'cancelled', 'expired'],
  scheduled: ['awaiting_confirmation', 'cancelled'],
  awaiting_confirmation: ['finished', 'contested', 'expired'],
  finished: [],
  contested: [],
  expired: [],
  cancelled: [],
}

export function canTransition(from: DuelStatus, to: DuelStatus): boolean {
  return TRANSITIONS[from].includes(to)
}

const STATUS_LABELS: Record<DuelStatus, string> = {
  pending_seats: 'Aguardando jogadores',
  scheduled: 'Agendado',
  awaiting_confirmation: 'Aguardando confirmação',
  finished: 'Finalizado',
  contested: 'Contestado',
  expired: 'Expirado',
  cancelled: 'Cancelado',
}

export function statusLabel(s: DuelStatus): string {
  return STATUS_LABELS[s]
}
