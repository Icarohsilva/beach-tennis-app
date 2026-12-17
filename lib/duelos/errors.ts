// lib/duelos/errors.ts
// Tradução dos códigos que as RPCs dos Duelos levantam (`raise exception 'DUEL_...'`) para o texto
// que a pessoa lê. Pura, sem I/O. A MENSAGEM da exceção é o código (ver os cabeçalhos de
// `20261215120200_duelos_seat_rpcs.sql`, `20261215120300_duelos_result_rpcs.sql`, `20261215120400_duelos_blocked_check.sql` e `20261215120600_duelos_captain_flow.sql`); o PostgREST a
// devolve em `error.message`. Código desconhecido nunca vaza para a tela: vira o texto genérico.

export const DUEL_ERROR_MESSAGES = {
  DUEL_SEAT_NOT_FOUND: 'Convite não encontrado. Ele pode ter sido respondido ou trocado por um link novo.',
  DUEL_SEAT_TAKEN: 'Outra pessoa já aceitou este desafio.',
  DUEL_SEAT_EXPIRED: 'Este convite venceu. Peça um link novo a quem desafiou.',
  DUEL_ALREADY_IN: 'Você já está neste duelo.',
  DUEL_SELF_CHALLENGE: 'Você não pode aceitar o próprio desafio.',
  DUEL_NOT_JOINABLE: 'Este duelo não aceita mais jogadores.',
  DUEL_PROFILE_REQUIRED: 'Entre nos Duelos para aceitar o desafio.',
  DUEL_ANSWER_REQUIRED: 'Escolha aceitar ou recusar o convite.',
  DUEL_NOT_A_PLAYER: 'Só quem joga este duelo pode fazer isso.',
  DUEL_SCORE_INVALID: 'Placar inválido. Confira os números.',
  DUEL_NOT_SCHEDULED: 'O placar só pode ser lançado em duelo agendado, e uma vez só.',
  DUEL_SCORE_TIE: 'Duelo não termina empatado. Confira o placar.',
  DUEL_NOT_AWAITING: 'Este placar não está mais aguardando confirmação.',
  DUEL_SAME_SIDE: 'Quem lançou o placar não pode confirmá-lo.',
  DUEL_RESULT_EXPIRED: 'O prazo para confirmar este placar acabou.',
  // genérico de propósito: quem lê não fica sabendo quem bloqueou quem (spec §7)
  DUEL_BLOCKED: 'Este desafio não está disponível para você.',
  DUEL_SELF_BLOCK: 'Você não pode bloquear a si mesmo.',
  DUEL_PLAYER_NOT_FOUND: 'Jogador não encontrado.',
  // convite de vaga (20261215120600_duelos_captain_flow.sql)
  DUEL_INVITE_INVALID: 'Convite inválido. Atualize a tela e tente de novo.',
  DUEL_NOT_INVITER: 'Quem convida o parceiro do adversário é o capitão do lado dele.',
  DUEL_PARTNER_SEAT_CLOSED: 'A vaga do parceiro abre depois que o capitão adversário aceitar o desafio.',
} as const

export type DuelErrorCode = keyof typeof DUEL_ERROR_MESSAGES

export const DUEL_GENERIC_ERROR = 'Não foi possível concluir agora. Tente de novo em instantes.'

function isDuelErrorCode(s: string): s is DuelErrorCode {
  return Object.prototype.hasOwnProperty.call(DUEL_ERROR_MESSAGES, s)
}

/**
 * O código `DUEL_*` contido na mensagem de erro, ou `null`. Tolera texto em volta (um driver que
 * prefixe "ERROR: "), mas só aceita código conhecido.
 */
export function duelErrorCode(message: string | null | undefined): DuelErrorCode | null {
  if (typeof message !== 'string') return null
  for (const m of message.match(/DUEL_[A-Z_]+/g) ?? []) {
    if (isDuelErrorCode(m)) return m
  }
  return null
}

/** Texto em português para o erro de uma RPC dos Duelos; desconhecido vira o genérico. */
export function duelErrorMessage(message: string | null | undefined): string {
  const code = duelErrorCode(message)
  return code ? DUEL_ERROR_MESSAGES[code] : DUEL_GENERIC_ERROR
}
