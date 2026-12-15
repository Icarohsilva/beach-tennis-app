// lib/aluguel/messages.ts
// Textos do aluguel de quadra que mais de uma tela (e a action) precisam dizer igual.
// Puro, sem I/O.
import type { Rental } from '@/types'
import { cancelNoticeForStudent } from '@/lib/dayuse/refundRules'
import { buildWhatsAppUrl } from '@/lib/utils/whatsappLink'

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

/**
 * Frase que quem reservou lê ANTES de cancelar: o prazo tem de vir antes do clique.
 *
 * A mesma régua do day use (`cancelNoticeForStudent`), com a reserva feita em
 * `created_at` (carência de arrependimento). `paidCents` é o que entraria no estorno.
 */
export function rentalCancelNotice(
  r: Pick<Rental, 'date' | 'start_time' | 'created_at'>,
  paidCents: number,
  windowHours: number,
  nowIso: string,
): string {
  if (paidCents <= 0) return 'Cancelar libera o horário para outra pessoa.'
  return cancelNoticeForStudent({
    date: r.date,
    start_time: r.start_time,
    bookedAtIso: r.created_at,
    nowIso,
    paidCents,
    windowHours,
  })
}

const WEEKDAY = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

function brl(cents: number): string {
  return `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`
}

/** "seg 14/12" a partir de 'YYYY-MM-DD' (sem fuso: é um dia do calendário). */
function shortDay(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  return `${WEEKDAY[dow]} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`
}

export interface RentalWhatsAppInput {
  customerName: string
  spaceName: string
  date: string
  start: string
  end: string
  totalCents: number
  kind: 'cobranca' | 'confirmacao' | 'cancelamento' | 'comprovante_recebido'
  reason?: string
  link?: string
}

/** Mensagem pronta de WhatsApp da arena para quem alugou a quadra. */
export function rentalWhatsAppText(r: RentalWhatsAppInput): string {
  const quando = `${r.spaceName}, ${shortDay(r.date)}, ${r.start.slice(0, 5)}–${r.end.slice(0, 5)}`
  const valor = brl(r.totalCents)
  const first = r.customerName.trim().split(/\s+/)[0] || 'tudo bem'
  if (r.kind === 'comprovante_recebido') {
    return `Oi, ${first}! Recebemos o seu comprovante do aluguel de ${quando} e estamos conferindo. `
      + 'O horário fica seu até a conferência.'
  }
  if (r.kind === 'confirmacao') {
    return `Oi, ${first}! Seu aluguel está confirmado: ${quando} (${valor}). Até lá!`
  }
  if (r.kind === 'cancelamento') {
    return `Oi, ${first}. Precisamos cancelar o seu aluguel de ${quando}.`
      + (r.reason?.trim() ? ` Motivo: ${r.reason.trim()}.` : '')
      + ' Qualquer dúvida, é só responder aqui.'
  }
  return `Oi, ${first}! Passando para lembrar do pagamento do aluguel de ${quando}: ${valor}.`
    + (r.link ? ` Link: ${r.link}` : '')
}

/** Link wa.me com a mensagem; o número ganha o DDI 55 quando falta. */
export function whatsAppUrl(phone: string, text: string): string {
  return buildWhatsAppUrl(phone, text)
}
