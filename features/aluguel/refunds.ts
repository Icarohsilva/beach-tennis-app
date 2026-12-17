// features/aluguel/refunds.ts
// Estorno do aluguel de quadra: quanto a reserva pagou e a abertura da devolução.
//
// Reaproveita a regra do day use (`resolveRefundEligibility`, lib/dayuse/refundRules.ts) e
// a fila dele (`dayuse_refunds`, que ganhou `rental_id`): uma régua só de "cancelei em
// tempo" e uma fila só de "o que a academia deve". Cada parte do dinheiro volta por onde
// entrou — a do gateway vira estorno por PIX (humano: a dona paga e anexa o comprovante),
// a da carteira volta para a carteira na hora, nunca por PIX (devolver saldo interno em
// dinheiro transformaria vale em dinheiro).
//
// Sem 'use server' de propósito: quem abre estorno é o webhook, o cancelamento de quem
// reservou e o da dona, e tudo exportado de um arquivo 'use server' vira endpoint.
import * as Sentry from '@sentry/nextjs'
import type { createAdminClient } from '@/lib/supabase/server'
import {
  resolveRefundEligibility,
  type RefundCause,
  type RefundEligibility,
} from '@/lib/dayuse/refundRules'
import { WALLET_REASONS } from '@/lib/wallet/wallet'
import { refundWalletSpend } from '@/features/wallet/spendWallet'
import { getRefundWindowHours } from '@/features/dayuse/refunds'

type AdminClient = ReturnType<typeof createAdminClient>

export interface RentalPayment {
  /** Centavos que entraram por `payments` pagos deste aluguel (gateway ou baixa da linha). */
  gatewayCents: number
  /** Centavos debitados da carteira na reserva. */
  walletCents: number
  /**
   * Parte de `gatewayCents` que veio de fato do Mercado Pago (`gateway_payment_id`
   * preenchido). É o que se devolve quando o aluguel continua valendo e foi pago também
   * por outro caminho (ver `openRefundForRental`).
   */
  onlineCents: number
}

/**
 * O que o aluguel efetivamente pagou.
 *
 * Só `payments` com `status = 'paid'`: o pendente que nunca confirmou não é dinheiro na mão
 * da academia. A carteira é o DÉBITO da reserva (`source_table 'rentals'`, motivo
 * `rental_booking`); a devolução tem origem `rentals:reversal` e não entra na soma.
 */
export async function getRentalPayment(client: AdminClient, rentalId: string): Promise<RentalPayment> {
  const [{ data: payRows }, { data: walletRows }] = await Promise.all([
    client
      .from('payments')
      .select('amount, gateway_payment_id')
      .eq('rental_id', rentalId)
      .eq('status', 'paid')
      // Dinheiro recebido NA ARENA (baixa da dona) não entrou pelo app: devolver é com a
      // arena (offAppCents), nunca por um PIX de estorno.
      .neq('gateway', 'on_site'),
    client
      .from('wallet_transactions')
      .select('amount_cents')
      .eq('source_table', 'rentals')
      .eq('source_id', rentalId)
      .eq('reason', WALLET_REASONS.rentalBooking),
  ])

  let gatewayCents = 0
  let onlineCents = 0
  for (const p of (payRows ?? []) as { amount: number | string; gateway_payment_id: string | null }[]) {
    const cents = Math.round(Number(p.amount) * 100)
    gatewayCents += cents
    if (p.gateway_payment_id) onlineCents += cents
  }
  const walletCents = ((walletRows ?? []) as { amount_cents: number }[]).reduce(
    (sum, w) => sum + Math.abs(Number(w.amount_cents)),
    0,
  )
  return { gatewayCents, walletCents, onlineCents }
}

export interface OpenRentalRefundInput {
  orgId: string
  rentalId: string
  cause: RefundCause
  nowIso?: string
  /**
   * A reserva caiu ainda em `holding` (quem reservou cancelou antes de pagar). A carteira
   * volta inteira, com ou sem janela, como no vencimento do hold: esperar o prazo vencer
   * devolveria o saldo, e cancelar antes não pode sair mais caro do que esperar.
   */
  releasedHold?: boolean
}

export interface OpenRentalRefundResult {
  eligibility: RefundEligibility
  /** Id do estorno aberto (ou o já existente). Null quando não há estorno. */
  refundId: string | null
  /** Centavos devolvidos para a carteira nesta chamada. */
  walletRestoredCents: number
}

const NOTHING: OpenRentalRefundResult = {
  eligibility: { due: false, amountCents: 0, walletRestoreCents: 0 },
  refundId: null,
  walletRestoredCents: 0,
}

interface RentalForRefund {
  id: string
  organization_id: string
  booker_id: string | null
  status: 'holding' | 'confirmed' | 'cancelled' | 'expired'
  date: string
  start_time: string
  created_at: string
  refund_pix_key: string | null
  refund_pix_owner: string | null
  paid_method: string | null
}

/**
 * Abre o estorno devido de um aluguel — se for devido.
 *
 * Dois casos, decididos pelo status ATUAL do aluguel (lido aqui, não recebido de quem
 * chama):
 *
 * 1. Aluguel encerrado (`cancelled`/`expired`): o caso normal. Tudo que entrou por
 *    `payments` vira estorno por PIX, a carteira volta para a carteira, e a janela de
 *    cancelamento vale quando quem cancelou foi o jogador (`aluno_cancelou`).
 *
 * 2. Aluguel AINDA ativo (`holding`/`confirmed`): só acontece com pagamento em dobro — a
 *    dona deu baixa (dinheiro, PIX, maquininha) e o cliente também pagou o link do Mercado
 *    Pago, que chega como `'late'` do `record_rental_checkout_payment`. O horário continua
 *    valendo e a baixa da dona é o pagamento que conta: devolve-se SÓ o que veio do Mercado
 *    Pago (`onlineCents`), e a carteira, que é parte do aluguel que segue de pé, não volta.
 *    Se o próprio pagamento online foi o que confirmou o aluguel (`paid_method 'online'`),
 *    não há dobra e nada é estornado.
 *
 * Aluguel de balcão sem conta (`booker_id` nulo) não abre nada: não há para quem devolver
 * pelo app (e o balcão sem conta nem gera `payments`). A dona acerta por fora.
 *
 * Falha ao registrar o estorno devido LANÇA (e vai ao Sentry): o webhook depende disso para
 * o Mercado Pago reentregar e a abertura ser refeita.
 *
 * Idempotente: o estorno pela unicidade de `dayuse_refunds.rental_id` (segunda chamada
 * devolve o id existente); a carteira pela origem `rentals:reversal`, a MESMA que o
 * vencimento no SQL usa — vencer e cancelar nunca devolvem o saldo duas vezes.
 */
export async function openRefundForRental(
  client: AdminClient,
  input: OpenRentalRefundInput,
): Promise<OpenRentalRefundResult> {
  const nowIso = input.nowIso ?? new Date().toISOString()

  const { data: rentalRaw } = await client
    .from('rentals')
    .select('id, organization_id, booker_id, status, date, start_time, created_at, refund_pix_key, refund_pix_owner, paid_method')
    .eq('id', input.rentalId)
    .eq('organization_id', input.orgId)
    .maybeSingle()
  const rental = rentalRaw as RentalForRefund | null
  if (!rental || !rental.booker_id) return NOTHING
  const bookerId = rental.booker_id

  const [paid, windowHours] = await Promise.all([
    getRentalPayment(client, rental.id),
    getRefundWindowHours(client, input.orgId),
  ])

  const stillActive = rental.status === 'holding' || rental.status === 'confirmed'
  const gatewayCents = stillActive
    ? (rental.paid_method === 'online' ? 0 : paid.onlineCents)
    : paid.gatewayCents
  const walletCents = stillActive ? 0 : paid.walletCents

  let eligibility = resolveRefundEligibility({
    date: rental.date,
    start_time: rental.start_time,
    bookedAtIso: rental.created_at,
    nowIso,
    gatewayCents,
    walletCents,
    cause: input.cause,
    windowHours,
  })
  if (input.releasedHold && !stillActive && walletCents > 0) {
    eligibility = { ...eligibility, walletRestoreCents: walletCents }
  }

  let walletRestoredCents = 0
  if (eligibility.walletRestoreCents > 0) {
    const r = await refundWalletSpend(client, {
      orgId: input.orgId,
      studentId: bookerId,
      cents: eligibility.walletRestoreCents,
      reason: WALLET_REASONS.rentalBooking,
      sourceTable: 'rentals',
      sourceId: rental.id,
    })
    // Best-effort e barulhento, como no day use: o cancelamento já liberou o horário, e
    // sumir com dinheiro em silêncio é pior que um log.
    if (r.error) {
      console.error('[aluguel/estorno] devolução para a carteira falhou', { rentalId: rental.id, error: r.error })
    } else {
      walletRestoredCents = eligibility.walletRestoreCents
    }
  }

  if (!eligibility.due) return { eligibility, refundId: null, walletRestoredCents }

  const { data: created, error } = await client
    .from('dayuse_refunds')
    .insert({
      organization_id: input.orgId,
      booking_id: null,
      rental_id: rental.id,
      student_id: bookerId,
      amount_cents: eligibility.amountCents,
      cause: input.cause,
      method: 'pix',
      pix_key: rental.refund_pix_key || null,
      pix_owner: rental.refund_pix_owner || null,
      status: 'pendente',
    })
    .select('id')
    .single()

  if (error) {
    // unique_violation em rental_id: o estorno já existe. Devolve o que está GRAVADO (o
    // valor desta chamada pode diferir do da primeira: o estorno vale como foi aberto).
    const { data: existing } = await client
      .from('dayuse_refunds')
      .select('id, amount_cents')
      .eq('rental_id', rental.id)
      .maybeSingle()
    if (existing) {
      const stored = existing as { id: string; amount_cents: number }
      return {
        eligibility: { ...eligibility, due: true, amountCents: Number(stored.amount_cents) },
        refundId: stored.id,
        walletRestoredCents,
      }
    }
    // Dinheiro devido sem estorno registrado: barulhento e lançado, para quem chamou não
    // seguir como se nada fosse (o webhook relança e o Mercado Pago reentrega; a
    // reentrega refaz esta abertura, que é idempotente).
    const extra = { rentalId: rental.id, amountCents: eligibility.amountCents, error: error.message }
    console.error('[aluguel/estorno] insert de dayuse_refunds falhou', extra)
    Sentry.captureMessage('aluguel: estorno devido não foi registrado', { level: 'error', extra })
    throw new Error(`[aluguel/estorno] estorno do aluguel ${rental.id} não foi registrado: ${error.message}`)
  }

  return { eligibility, refundId: (created as { id: string }).id, walletRestoredCents }
}
