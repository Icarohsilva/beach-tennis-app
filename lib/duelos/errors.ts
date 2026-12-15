// lib/duelos/errors.ts
// Tradução dos códigos que as RPCs dos Duelos levantam (`raise exception 'DUEL_...'`) para o texto
// que a pessoa lê. Pura, sem I/O. A MENSAGEM da exceção é o código (ver os cabeçalhos de
// `20261215120200_duelos_seat_rpcs.sql` e `20261215120300_duelos_result_rpcs.sql`); o PostgREST a
// devolve em `error.message`. Código desconhecido nunca vaza para a tela: vira o texto genérico.

export const DUEL_ERROR_MESSAGES = {
  DUEL_SEAT_NOT_FOUND: 'Convite não encontrado. Ele pode ter sido respondido ou trocado por um link novo.',
  DUEL_SEAT_TAKEN: 'Esta vaga já foi ocupada por outra pessoa.',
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
  DUEL_SAME_SIDE: 'Quem confirma o placar é um jogador do outro lado.',
  DUEL_RESULT_EXPIRED: 'O prazo para confirmar este placar acabou.',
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
