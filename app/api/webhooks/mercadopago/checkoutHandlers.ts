// app/api/webhooks/mercadopago/checkoutHandlers.ts
// Pagamentos de Checkout Pro (aula avulsa / day use / aluguel de quadra) das academias. A
// notificação chega com ?org=<id> (notification_url da preferência) e é
// tratada como GATILHO NÃO CONFIÁVEL: nada acontece sem re-consultar o
// pagamento na API do MP com o token da academia. O external_reference do
// pagamento aponta para a NOSSA linha de payments (criada pending no checkout).
import * as Sentry from '@sentry/nextjs'
import { createAdminClient } from '@/lib/supabase/server'
import { getMpAccount } from '@/lib/billing/gatewayAccounts'
import { mpGetPayment } from '@/lib/billing/mpClient'
import { openRefundForBooking } from '@/features/dayuse/refunds'
import { openRefundForRental } from '@/features/aluguel/refunds'
import { notifyUsers } from '@/lib/notifications/dispatch'

interface PaymentRow {
  id: string
  organization_id: string
  student_id: string
  status: string
  type: string
  amount: number
  credits_qty: number | null
  dayuse_booking_id: string | null
  session_id: string | null
  tournament_entry_id: string | null
  rental_id: string | null
  gateway_payment_id: string | null
}

export async function handleOrgCheckoutPayment(
  mpPaymentId: string,
  orgId: string,
): Promise<void> {
  const account = await getMpAccount(orgId)
  if (!account) {
    console.error('[webhook/mp] checkout sem conta MP', { orgId })
    Sentry.captureMessage('webhook/mp: checkout sem conta MP', {
      level: 'error',
      extra: { orgId },
    })
    return
  }

  const mpPay = await mpGetPayment(account.accessToken, mpPaymentId)
  if (mpPay.status !== 'approved') return
  const ref = mpPay.external_reference
  if (!ref) return

  const admin = createAdminClient()
  const { data: payRaw } = await admin
    .from('payments')
    .select('id, organization_id, student_id, status, type, amount, credits_qty, dayuse_booking_id, session_id, tournament_entry_id, rental_id, gateway_payment_id')
    .eq('id', ref)
    .eq('organization_id', orgId)
    .maybeSingle()
  const pay = payRaw as PaymentRow | null
  if (!pay) return
  if (pay.status === 'paid') {
    // Aluguel: `resumeRentalCheckout` pode abrir mais de uma preferência para o MESMO
    // payments.id, e quem pagar as duas tem o segundo pagamento aprovado no MP sem linha
    // nossa para registrá-lo. Reentrega do mesmo id é normal e passa calada; id diferente
    // é dinheiro a devolver, e a arena precisa ver.
    if (pay.type === 'court_rental') {
      if (pay.gateway_payment_id !== String(mpPay.id)) {
        alertDuplicateRentalPayment(pay, String(mpPay.id))
      } else {
        // Reentrega do MESMO pagamento: se a primeira entrega registrou o dinheiro mas não
        // conseguiu abrir o estorno (lançou), é esta que refaz. Idempotente.
        await retryLateRentalRefund(createAdminClient(), pay, orgId)
      }
    }
    return
  }

  // Valor não pode ser MENOR que o esperado (ref reaproveitada). Maior é
  // tolerado: cartão parcelado com juros faz o transaction_amount aprovado
  // exceder legitimamente o valor cobrado — rejeitar por excesso deixaria um
  // pagamento genuinamente aprovado preso em 'pending' para sempre.
  if (
    mpPay.transaction_amount != null &&
    Number(mpPay.transaction_amount) < Number(pay.amount) - 0.01
  ) {
    console.error('[webhook/mp] valor menor que o esperado', {
      payment: pay.id, esperado: pay.amount, recebido: mpPay.transaction_amount,
    })
    Sentry.captureMessage('webhook/mp: valor menor que o esperado', {
      level: 'error',
      extra: { payment: pay.id, esperado: pay.amount, recebido: mpPay.transaction_amount },
    })
    return
  }

  const gatewayPaymentId = String(mpPay.id)

  // Quitação de DÍVIDA de aula (session_id não nulo) — distinta da COMPRA de
  // créditos, que também é type='per_class' mas tem session_id null e
  // credits_qty preenchido. Aqui NÃO se concede crédito: o aluno está pagando
  // uma aula que já assistiu. Usar o record_checkout_credit_purchase daqui
  // daria crédito que ele não comprou.
  if (pay.type === 'per_class' && pay.session_id) {
    const { error: updErr } = await admin
      .from('payments')
      .update({
        status: 'paid',
        paid_at: new Date().toISOString(),
        gateway_payment_id: gatewayPaymentId,
        settled_method: 'mercadopago',
      })
      .eq('id', pay.id)
      .eq('status', 'pending') // idempotente: reentrega do MP não reescreve
    if (updErr) {
      throw new Error(`[webhook/mp] baixa de divida falhou: ${updErr.message}`)
    }
    return
  }

  if (pay.type === 'per_class') {
    // Marca paid + concede crédito (não expira, spec §3.4) na MESMA
    // transação (RPC) — as duas escritas eram chamadas separadas antes; se a
    // segunda falhasse (ou o processo caísse entre as duas), o pagamento
    // ficava "pago" para sempre sem crédito nenhum, e uma reentrega do MP
    // batia no status='paid' já setado e retornava sem tentar de novo.
    // Retorno (true = aplicado agora, false = reentrega já processada) não
    // muda a ação daqui — em ambos os casos não há mais nada a fazer.
    const { error: rpcErr } = await admin.rpc('record_checkout_credit_purchase', {
      p_payment_id: pay.id,
      p_gateway_payment_id: gatewayPaymentId,
    })
    if (rpcErr) {
      throw new Error(`[webhook/mp] record_checkout_credit_purchase falhou: ${rpcErr.message}`)
    }
    return
  }

  if (pay.type === 'day_use' && pay.dayuse_booking_id) {
    // Atômico (RPC record_dayuse_checkout_payment): marca o pagamento pago E
    // confirma/cancela a reserva conforme o prazo de 30min, na mesma
    // transação — mesma razão do record_checkout_credit_purchase acima.
    const { error: rpcErr } = await admin.rpc('record_dayuse_checkout_payment', {
      p_payment_id: pay.id,
      p_gateway_payment_id: gatewayPaymentId,
    })
    if (rpcErr) {
      throw new Error(`[webhook/mp] record_dayuse_checkout_payment falhou: ${rpcErr.message}`)
    }

    // O pagamento pode ter chegado DEPOIS de a reserva expirar: a RPC cancela
    // nesse caso (a vaga já pode ter sido retomada) e o dinheiro fica pago sem
    // reserva. O comentário da própria RPC previa "aparece como reembolso
    // pendente no financeiro" — desde dayuse_refunds isso deixou de ser
    // previsão e passou a ter tabela.
    const { data: bookingRaw } = await admin
      .from('dayuse_bookings')
      .select('id, student_id, status, booked_at, refund_pix_key, refund_pix_owner, dayuse_slots(date, start_time)')
      .eq('id', pay.dayuse_booking_id)
      .maybeSingle()
    const booking = bookingRaw as {
      id: string
      student_id: string
      status: string
      booked_at: string
      refund_pix_key: string | null
      refund_pix_owner: string | null
      dayuse_slots: { date: string; start_time: string } | { date: string; start_time: string }[] | null
    } | null

    if (booking?.status === 'cancelled') {
      const slot = Array.isArray(booking.dayuse_slots) ? booking.dayuse_slots[0] : booking.dayuse_slots
      if (slot) {
        // `arena_cancelou` de propósito: quem perdeu a vaga não escolheu nada,
        // então a janela de cancelamento do aluno não pode barrar a devolução.
        await openRefundForBooking(admin, {
          orgId,
          bookingId: booking.id,
          studentId: booking.student_id,
          slot,
          bookedAtIso: booking.booked_at,
          cause: 'arena_cancelou',
          pixKey: booking.refund_pix_key,
          pixOwner: booking.refund_pix_owner,
        })
      }
    }
    return
  }

  if (pay.type === 'court_rental') {
    await handleRentalPayment(admin, pay, gatewayPaymentId, orgId)
    return
  }

  if (pay.type === 'tournament_entry' && pay.tournament_entry_id) {
    // Atômico (RPC record_tournament_entry_checkout_payment): marca o
    // pagamento pago E o lado certo (titular/parceiro) da inscrição na mesma
    // transação — a dupla fixa é cobrada por atleta (Fase 2a), então dar
    // baixa sem saber o lado sobrescreveria a metade errada da dupla.
    const { error: rpcErr } = await admin.rpc('record_tournament_entry_checkout_payment', {
      p_payment_id: pay.id,
      p_gateway_payment_id: gatewayPaymentId,
    })
    if (rpcErr) {
      throw new Error(`[webhook/mp] record_tournament_entry_checkout_payment falhou: ${rpcErr.message}`)
    }
  }
}

type Admin = ReturnType<typeof createAdminClient>

const isDeadlock = (e: { code?: string; message?: string }) =>
  e.code === '40P01' || /deadlock detected/i.test(e.message ?? '')

/** Segundo pagamento aprovado no MP para uma cobrança de aluguel já paga por outro id. */
function alertDuplicateRentalPayment(
  pay: Pick<PaymentRow, 'id' | 'rental_id' | 'gateway_payment_id'>,
  gatewayPaymentId: string,
): void {
  if (pay.gateway_payment_id === gatewayPaymentId) return
  const extra = {
    payment: pay.id,
    rental: pay.rental_id,
    registrado: pay.gateway_payment_id,
    recebido: gatewayPaymentId,
  }
  console.error('[webhook/mp] pagamento de aluguel duplicado', extra)
  Sentry.captureMessage('webhook/mp: pagamento de aluguel duplicado (devolver pelo MP)', {
    level: 'error',
    extra,
  })
}

/**
 * Aluguel de quadra (`court_rental`). O RPC `record_rental_checkout_payment` marca o
 * pagamento pago e decide, sob o lock do espaço:
 *   'confirmed' → pago no prazo: o aluguel confirma. Avisa quem reservou.
 *   'late'      → o dinheiro entrou e o horário não está garantido (hold vencido, aluguel
 *                 cancelado/expirado) OU o aluguel já estava confirmado por outro caminho
 *                 (a dona deu baixa e o cliente pagou o link também). Abre o estorno como
 *                 `arena_cancelou` — quem pagou não escolheu nada, a janela não vale.
 *                 `openRefundForRental` lê o status do aluguel: confirmado, devolve só o
 *                 pagamento online e não mexe no aluguel.
 *   'noop'      → nada a fazer (reentrega), salvo se outra entrega gravou OUTRO id de
 *                 pagamento no meio: aí é pagamento em dobro.
 */
async function handleRentalPayment(
  admin: Admin,
  pay: PaymentRow,
  gatewayPaymentId: string,
  orgId: string,
): Promise<void> {
  const args = { p_payment_id: pay.id, p_gateway_payment_id: gatewayPaymentId }
  // Deadlock com a reserva ou a varredura do mesmo espaço aborta a transação inteira:
  // uma nova tentativa é segura. Persistindo, lança e o MP reentrega.
  let res = await admin.rpc('record_rental_checkout_payment', args)
  if (res.error && isDeadlock(res.error)) res = await admin.rpc('record_rental_checkout_payment', args)
  if (res.error) {
    throw new Error(`[webhook/mp] record_rental_checkout_payment falhou: ${res.error.message}`)
  }
  const outcome = res.data as 'confirmed' | 'late' | 'noop'

  if (outcome === 'noop') {
    const { data: after } = await admin
      .from('payments')
      .select('id, rental_id, status, gateway_payment_id')
      .eq('id', pay.id)
      .maybeSingle()
    const row = after as Pick<PaymentRow, 'id' | 'rental_id' | 'status' | 'gateway_payment_id'> | null
    if (row?.status === 'paid') alertDuplicateRentalPayment(row, gatewayPaymentId)
    return
  }

  if (outcome === 'late') {
    if (!pay.rental_id) {
      // O aluguel foi apagado (`on delete set null`): não há linha a que o estorno se
      // prenda. O dinheiro entrou e alguém precisa devolver por fora.
      console.error('[webhook/mp] aluguel pago sem aluguel', { payment: pay.id })
      Sentry.captureMessage('webhook/mp: pagamento de aluguel sem aluguel (devolver por fora)', {
        level: 'error',
        extra: { payment: pay.id, gatewayPaymentId },
      })
      return
    }
    await openRefundForRental(admin, { orgId, rentalId: pay.rental_id, cause: 'arena_cancelou' })
    return
  }

  if (outcome === 'confirmed' && pay.rental_id) {
    try {
      const { data } = await admin
        .from('rentals')
        .select('id, booker_id, date, start_time, end_time')
        .eq('id', pay.rental_id)
        .maybeSingle()
      const rental = data as {
        booker_id: string | null; date: string; start_time: string; end_time: string
      } | null
      if (rental?.booker_id) {
        const [, m, d] = rental.date.split('-')
        await notifyUsers(admin, {
          orgId,
          recipients: [{ userId: rental.booker_id }],
          type: 'rental_confirmed',
          title: 'Reserva confirmada',
          body: `Pagamento recebido. Sua quadra em ${d}/${m}, das ${rental.start_time.slice(0, 5)} `
            + `às ${rental.end_time.slice(0, 5)}, está garantida.`,
          channels: ['inapp', 'push'],
        })
      }
    } catch (e) {
      // Aviso é enfeite: o pagamento já está registrado e o aluguel confirmado.
      console.error('[webhook/mp] aviso de aluguel confirmado falhou', { payment: pay.id, error: String(e) })
    }
  }
}

/**
 * Reabre o estorno de um pagamento de aluguel já registrado, na reentrega do MP.
 *
 * Só quando o pagamento NÃO foi o que confirmou o aluguel (`paid_method !== 'online'`):
 * aí ele chegou atrasado (aluguel expirado/cancelado antes) ou em dobro (a dona deu baixa
 * por outro meio). Se foi ele que confirmou, um cancelamento posterior é assunto do
 * cancelamento (com a janela de quem cancelou) e reabrir aqui como `arena_cancelou`
 * devolveria o que a janela negou.
 */
async function retryLateRentalRefund(admin: Admin, pay: PaymentRow, orgId: string): Promise<void> {
  if (!pay.rental_id) return
  const { data } = await admin
    .from('rentals')
    .select('id, status, paid_method')
    .eq('id', pay.rental_id)
    .maybeSingle()
  const rental = data as { status: string; paid_method: string | null } | null
  if (!rental || rental.paid_method === 'online' || rental.status === 'holding') return
  await openRefundForRental(admin, { orgId, rentalId: pay.rental_id, cause: 'arena_cancelou' })
}
