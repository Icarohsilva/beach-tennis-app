// lib/aluguel/messages.ts
// Textos do aluguel de quadra que mais de uma tela (e a action) precisam dizer igual.
// Puro, sem I/O.
import type { Rental } from '@/types'

export const RENTAL_SLOT_TAKEN_MESSAGE = 'Esse horário acabou de ser reservado. Escolha outro.'

/**
 * Deadlock (40P01) que persistiu depois da nova tentativa: duas reservas cruzando cupom e
 * carteira no mesmo instante. Não é erro de quem reserva; tentar de novo resolve.
 */
export const RENTAL_BUSY_RETRY_MESSAGE = 'Muita gente reservando ao mesmo tempo. Tente novamente.'

const GENERIC = 'Não foi possível reservar. Tente novamente.'

// Ordem importa só para mensagens que contenham mais de um código (não acontece hoje).
const BY_CODE: Array<[RegExp, string]> = [
  [/SLOT_TAKEN/, RENTAL_SLOT_TAKEN_MESSAGE],
  [/COUPON_EXHAUSTED/, 'Este cupom já foi usado o máximo de vezes.'],
  [/SPACE_NOT_RENTABLE/, 'Este espaço não está disponível para aluguel.'],
  [/INSUFFICIENT_BALANCE/, 'Seu saldo mudou e não cobre mais esta parte. Confira e tente de novo.'],
  [/INVALID_PERIOD/, 'Horário inválido. Escolha outro.'],
  [/deadlock detected|40P01/i, RENTAL_BUSY_RETRY_MESSAGE],
]

/** Traduz o erro do `book_rental_atomic` (que vem dentro da mensagem do Postgres). */
export function rentalErrorMessage(dbMessage: string): string {
  for (const [re, text] of BY_CODE) if (re.test(dbMessage ?? '')) return text
  return GENERIC
}

/** O que a reserva é, numa palavra ou duas, para quem reservou e para a dona. */
export function rentalStatusLabel(
  r: Pick<Rental, 'status' | 'payment_status' | 'payment_method' | 'receipt_uploaded_at'>,
): string {
  if (r.status === 'cancelled') return 'Cancelada'
  if (r.status === 'expired') return 'Expirou'
  if (r.status === 'holding') {
    return r.payment_method === 'pix_manual' && r.receipt_uploaded_at
      ? 'Comprovante em análise'
      : 'Aguardando pagamento'
  }
  // confirmed
  if (r.payment_status === 'pending' && r.payment_method === 'on_site') return 'Pagar na arena'
  return 'Confirmada'
}
