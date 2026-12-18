// lib/duelos/mixed.ts
// Regras puras de dupla e mista (spec §7 "Elegibilidade" e "Dupla e mista"). Sem I/O: as actions
// (features/duelos/duelActions.ts e inviteActions.ts) leem o gênero e as vagas e decidem por aqui.
//
// MISTA: cada lado tem um homem e uma mulher (a mesma ideia de `canPairUp` em
// lib/torneios/pairRules.ts), logo os quatro precisam de gênero preenchido. O banco não confere
// gênero (a RPC `duel_invite_seat` decide só quem convida e o estado da vaga): esta é a trava.
//
// QUEM CONVIDA: o criador escolhe o próprio parceiro (A2) e desafia UMA pessoa, o capitão
// adversário (B1); o capitão traz o parceiro dele (B2) pelo mesmo mecanismo, e só depois de aceitar.
// `seatInviter` e `canOpenPartnerSeat` espelham a RPC (20261215120600_duelos_captain_flow.sql),
// que é quem decide de verdade com o duelo travado; aqui servem à tela e à mensagem antes da chamada.
import type { Gender } from '@/types'
import type { DuelFormat, DuelStatus, SeatStatus } from './rules'

export const MIXED_GENDER_REQUIRED = 'Preencha o gênero para jogar mista.'
const MIXED_SIDE_RULE = 'Na mista, cada lado tem um homem e uma mulher.'

const isGender = (g: unknown): g is Gender => g === 'M' || g === 'F'

/**
 * O problema de um lado de mista com estas pessoas, ou `null` se não há. Gênero em branco (ou
 * qualquer valor que não seja `M`/`F`) pede para preencher; dois do mesmo gênero recusam. Lado
 * ainda incompleto (uma pessoa com gênero, ou ninguém) não é conflito: falta alguém, não sobra.
 */
export function mixedSideError(genders: (Gender | null)[]): string | null {
  if (genders.some((g) => !isGender(g))) return MIXED_GENDER_REQUIRED
  const men = genders.filter((g) => g === 'M').length
  const women = genders.length - men
  return men > 1 || women > 1 ? MIXED_SIDE_RULE : null
}

/**
 * O gênero que falta num lado de mista, dado quem já está nele. Lado vazio aceita qualquer um
 * (`null`); quem está no lado sem gênero, ou lado cheio, também dá `null` (não há gênero a pedir:
 * `mixedSideError` é quem recusa esses casos).
 */
export function neededGender(present: (Gender | null)[]): Gender | null {
  if (present.length !== 1) return null
  const [g] = present
  if (g === 'M') return 'F'
  if (g === 'F') return 'M'
  return null
}

/**
 * Pode quem tem `joining` entrar num lado de mista em que já estão `present`? Devolve o motivo da
 * recusa, ou `null`. Sem gênero pede para preencher; o gênero errado diz qual entra na vaga.
 */
export function mixedJoinError(present: (Gender | null)[], joining: Gender | null): string | null {
  if (!isGender(joining)) return MIXED_GENDER_REQUIRED
  const needed = neededGender(present)
  if (needed && joining !== needed) {
    return `${MIXED_SIDE_RULE.slice(0, -1)}: nesta vaga entra ${needed === 'F' ? 'uma jogadora' : 'um jogador'}.`
  }
  return mixedSideError([...present, joining])
}

/** Quem convida a vaga: o criador (A2, B1), o capitão adversário (B2) ou ninguém (A1, do criador). */
export function seatInviter(side: 'A' | 'B', seat: 1 | 2): 'creator' | 'opponent_captain' | null {
  if (side === 'A' && seat === 1) return null
  if (side === 'B' && seat === 2) return 'opponent_captain'
  return 'creator'
}

/** A vaga do parceiro do adversário (B2) só abre em dupla/mista que espera jogadores e com B1 aceita. */
export function canOpenPartnerSeat(
  duel: { format: DuelFormat; status: DuelStatus },
  seatB1Status: SeatStatus | null,
): boolean {
  return duel.format !== 'singles' && duel.status === 'pending_seats' && seatB1Status === 'accepted'
}
