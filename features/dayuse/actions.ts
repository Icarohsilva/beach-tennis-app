'use server'

import { revalidatePath } from 'next/cache'
import { awardLigaExtra } from '@/features/liga/extraPoints'
import { createAdminClient, createClient, getStaffContext } from '@/lib/supabase/server'
import {
  conflictOutcome, findDateConflicts, NEW_SOURCE_ID, type ConflictSummary,
} from '@/features/espacos/conflictQueries'
import { validateDayUseSlot } from './validation'
import { requireAdmin } from '@/features/aulas/authGuards'
import { brtToday } from '@/lib/utils/gridSchedule'
import { mpCreatePreference } from '@/lib/billing/mpClient'
import { computeMarketplaceFee } from '@/lib/billing/fees'
import { getSiteUrl } from '@/lib/utils/siteUrl'
import {
  dayUseChargeCents,
  dayUseChargeTitle,
  reaisToCents,
} from '@/lib/dayuse/dayUseKind'
import { getDayUsePricing } from './pricing'
import { cancelDayUseSlotBookings } from './cancelSlot'
import { openRefundForBooking } from './refunds'
import { notifyUsers } from '@/lib/notifications/dispatch'
import { getWalletBalance } from '@/features/wallet/walletQueries'
import { refundWalletSpend, spendWallet } from '@/features/wallet/spendWallet'
import { splitWithWallet, WALLET_REASONS } from '@/lib/wallet/wallet'
import {
  holdUntilIso,
  resolveDayUsePaymentMethod,
  type DayUsePaymentTiming,
} from '@/lib/dayuse/paymentMethod'
import { sportLabel } from '@/lib/arenas/sports'
import type { DayUseKind } from '@/types'
import { isDayUsePartner, partnerOptionsFor, type DayUsePartner } from '@/lib/dayuse/partnerCheckin'

export { validateDayUseSlot }

export interface CreateDayUseSlotData {
  court: number
  date: string
  start_time: string
  end_time: string
  capacity: number
  /** Slug de lib/arenas/sports.ts. null = sem modalidade declarada. */
  sport?: string | null
  kind?: DayUseKind
  /**
   * Preço em REAIS como o admin digitou ('40', '39,90', '0'). String vazia ou
   * null = herda o padrão da academia; '0' = este day use é gratuito. A
   * distinção entre "não configurei" e "é de graça" é o que se perderia
   * mandando número direto.
   */
  price?: string | null
  /** Quando se paga. Default 'on_site', igual à coluna. */
  payment_timing?: DayUsePaymentTiming
  notes?: string
}

export async function createDayUseSlot(
  data: CreateDayUseSlotData,
  opts?: { allowConflicts?: boolean },
): Promise<{ error?: string; conflicts?: ConflictSummary[] }> {
  // requireAdmin e não getActiveOrgId: criar day use é ato de admin, e sem esta
  // guarda qualquer aluno logado criava slot na academia dele — o resto das
  // actions administrativas (features/aulas/adminActions.ts) já entra por aqui.
  const { orgId, userId, error: authErr } = await requireAdmin()
  if (authErr) return { error: authErr }

  const adminClient = createAdminClient()

  // Conflito de horário na MESMA quadra e data. A regra é pura
  // (validation.ts); aqui só se busca o que ela precisa comparar.
  const { data: sameCourtRaw } = await adminClient
    .from('dayuse_slots')
    .select('start_time, end_time')
    .eq('organization_id', orgId)
    .eq('date', data.date)
    .eq('court', data.court)
    .eq('is_active', true)

  const validation = validateDayUseSlot({
    start_time: data.start_time,
    end_time: data.end_time,
    capacity: data.capacity,
    date: data.date,
    today: brtToday(new Date()),
    sameCourtSlots: (sameCourtRaw ?? []) as { start_time: string; end_time: string }[],
  })
  if (validation.error) return validation

  // Conflito com aula, torneio ou molde projetado na mesma quadra e data. O dono pode
  // confirmar o encaixe; a ocupação sobreposta vira `forced/conflict` pelo trigger.
  const isOwner = (await getStaffContext())?.isOwner ?? false
  const gate = conflictOutcome(
    opts?.allowConflicts && !isOwner ? [] : await findDateConflicts(adminClient, orgId, {
      spaceNumber: data.court, date: data.date, start: data.start_time, end: data.end_time,
      source: 'dayuse_slot', sourceId: NEW_SOURCE_ID, label: 'Day use',
    }),
    opts?.allowConflicts,
    isOwner,
  )
  if (gate) return gate

  // Preço: vazio herda o padrão da academia (price_cents null), '0' é escolha
  // explícita de day use gratuito. Ver reaisToCents/dayUsePriceCents.
  const priceRaw = (data.price ?? '').trim()
  const priceCents = priceRaw === '' ? null : reaisToCents(priceRaw)

  const fields = {
    capacity: data.capacity,
    end_time: data.end_time,
    sport: data.sport || null,
    kind: data.kind ?? 'scheduled',
    price_cents: priceCents,
    payment_timing: data.payment_timing ?? 'on_site',
    notes: data.notes || null,
  }

  // Slot REMOVIDO no mesmo espaço, data e horário de início: reativa em vez de
  // inserir. Sem isto o admin que remove um day use e recria o mesmo horário
  // levava violação do índice único dayuse_slots_org_court_date_start_key
  // ("duplicate key value") — a validação de conflito acima só olha slot ativo,
  // e o índice, o horário físico, ativo ou não.
  const { data: removed } = await adminClient
    .from('dayuse_slots')
    .select('id')
    .eq('organization_id', orgId)
    .eq('date', data.date)
    .eq('court', data.court)
    .eq('start_time', data.start_time)
    .eq('is_active', false)
    .maybeSingle()

  if (removed) {
    const { error: reErr } = await adminClient
      .from('dayuse_slots')
      .update({ ...fields, is_active: true, created_by: userId })
      .eq('id', (removed as { id: string }).id)
    if (reErr) return { error: reErr.message }
    revalidatePath('/admin/grade/dayuse')
    revalidatePath('/agendar/dayuse')
    return {}
  }

  // organization_id é informado explicitamente: o trigger trg_set_org de dayuse_slots
  // foi removido no cutover de identidade (plano 3).
  const { error } = await adminClient.from('dayuse_slots').insert({
    ...fields,
    court: data.court,
    date: data.date,
    start_time: data.start_time,
    organization_id: orgId,
    created_by: userId,
    is_active: true,
  })

  if (error) return { error: error.message }
  revalidatePath('/admin/grade/dayuse')
  revalidatePath('/agendar/dayuse')
  return {}
}

export async function deactivateDayUseSlot(slotId: string): Promise<{
  error?: string
  cancelled?: number
  refundsOpened?: number
}> {
  // Sem requireAdmin + escopo por organização, esta action desativava slot de
  // QUALQUER academia para qualquer usuário logado que soubesse o id.
  const { orgId, error: authErr } = await requireAdmin()
  if (authErr) return { error: authErr }

  const adminClient = createAdminClient()

  // Encerra as reservas e abre o estorno ANTES de desativar o horário: com o
  // slot já inativo, quem lê `dayuse_slots` para montar o aviso não o encontra.
  // Até aqui esta action só marcava is_active=false — a reserva ficava
  // `confirmed` num horário que sumiu da tela, sem aviso e sem devolução.
  const result = await cancelDayUseSlotBookings(adminClient, { slotId, orgId })

  const { error } = await adminClient
    .from('dayuse_slots')
    .update({ is_active: false })
    .eq('id', slotId)
    .eq('organization_id', orgId)
  if (error) return { error: error.message }

  revalidatePath('/admin/grade/dayuse')
  revalidatePath('/admin/financeiro/day-use')
  revalidatePath('/agendar/dayuse')
  revalidatePath(`/d/${slotId}`)
  return { cancelled: result.cancelled, refundsOpened: result.refundsOpened }
}

export interface BookDayUseResult {
  error?: string
  initPoint?: string
  /** Centavos abatidos do saldo quando ele cobriu a reserva inteira. */
  paidWithWalletCents?: number
  /** Reserva confirmada com pagamento na arena; centavos a levar na hora. */
  payOnSiteCents?: number
  /** Caminho PIX manual: a chave da arena e o valor a transferir. */
  pixKey?: string | null
  pixOwner?: string | null
  amountCents?: number
  bookingId?: string
  /** Reservado pelo check-in deste parceiro: nada a pagar à arena. */
  partner?: DayUsePartner
}

export async function bookDayUse(
  slotId: string,
  opts: { partner?: DayUsePartner | null } = {},
): Promise<BookDayUseResult> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }

  const adminClient = createAdminClient()

  // Org, preço e modalidade do slot: o preço é DESTE day use quando ele tem um,
  // e o da academia quando não (dayUsePriceCents).
  const { data: slot } = await adminClient
    .from('dayuse_slots')
    .select('organization_id, sport, date, price_cents, payment_timing')
    .eq('id', slotId)
    .eq('is_active', true)
    .maybeSingle()
  if (!slot) return { error: 'Slot não encontrado' }
  const slotRow = slot as {
    organization_id: string
    sport: string | null
    date: string
    price_cents: number | null
    payment_timing: DayUsePaymentTiming
  }
  const orgId = slotRow.organization_id

  // Reservar day use NÃO cria vínculo com a arena. Antes daqui saía um upsert
  // de membership 'athlete', justificado por RLS — e a justificativa não se
  // sustenta: `dayuse_bookings_select` é `student_id = auth.uid() or
  // is_org_admin(...)`, então ler a própria reserva nunca dependeu de vínculo,
  // e o insert passa pela RPC `book_dayuse_atomic` com service role.
  //
  // A decisão é do produto: quem paga um avulso ganha conta no APLICATIVO, não
  // matrícula na academia. Criar o vínculo colocava essa pessoa nas listas da
  // arena e no motor da Liga sem ela ter se tornado aluna de ninguém.
  //
  // Consequência tratada logo abaixo: sem membership não há Liga a creditar.
  const { data: membership } = await adminClient
    .from('memberships')
    .select('user_id')
    .eq('user_id', user.id)
    .eq('organization_id', orgId)
    .maybeSingle()
  const isMember = Boolean(membership)

  // Mesma resolução que o card do aluno e a página pública usam para EXIBIR o
  // preço, para tela e cobrança não divergirem.
  const pricing = await getDayUsePricing(orgId)
  // Centavos são a unidade de verdade (price_cents do slot); os reais só existem
  // porque a preferência do Mercado Pago e payments.amount são em reais.
  // O preço é o preço (dayUseChargeCents = dayUsePriceCents): o que varia é
  // onde ele é pago, e isso é o método logo abaixo.
  const priceCents = dayUseChargeCents(slotRow, pricing)

  // Check-in de parceiro (Wellhub/TotalPass): confirma na hora e não toca em
  // carteira nem em `payments` — quem paga é o app do parceiro. Vem ANTES da
  // carteira de propósito: senão o saldo seria abatido de quem não deve nada.
  if (opts.partner) {
    const partner = opts.partner
    // A régua é a mesma que a tela usa para oferecer a opção: parceiro que a
    // arena não liga, ou day use gratuito, não aceita reserva por parceiro —
    // senão bastava chamar a action para reservar um day use pago de graça.
    const offered = partnerOptionsFor({ priceCents, accepted: pricing.acceptedPartners })
    if (!isDayUsePartner(partner) || !offered.includes(partner)) {
      return { error: 'Esta arena não aceita este parceiro neste day use.' }
    }
    const { error: partnerErr } = await adminClient.rpc('book_dayuse_atomic', {
      p_student_id: user.id,
      p_slot_id: slotId,
      p_status: 'confirmed',
      p_payment_method: partner,
      p_hold_until: null,
    })
    if (partnerErr) {
      if (partnerErr.message.includes('SLOT_FULL')) return { error: 'Este horário está lotado.' }
      if (partnerErr.message.includes('ALREADY_BOOKED')) return { error: 'Você já tem uma reserva neste horário' }
      if (partnerErr.message.includes('SLOT_NOT_FOUND')) return { error: 'Slot não encontrado' }
      return { error: 'Erro ao reservar. Tente novamente.' }
    }
    revalidatePath('/agendar/dayuse')
    revalidatePath('/home')
    revalidatePath('/agenda')
    revalidatePath(`/d/${slotId}`)
    revalidatePath(`/admin/grade/dayuse/${slotId}`)
    return { partner }
  }

  // Carteira: crédito em dinheiro abate o day use antes do cartão. Aqui o
  // abatimento pode ser PARCIAL (ao contrário da compra de créditos e da
  // inscrição de torneio) porque day use é o único dos três com prazo: a
  // reserva pendente expira em 30 min e o caminho de expiração devolve o saldo
  // (expireStalePendingDayUse). Sem esse prazo, aluno abandonando o checkout
  // deixaria o saldo preso para sempre.
  const balanceCents = await getWalletBalance(adminClient, orgId, user.id)
  const split = splitWithWallet(priceCents, balanceCents)

  const gatewayCents = split.gatewayCents
  const price = gatewayCents / 100

  // Qual caminho de cobrança (lib/dayuse/paymentMethod.ts): Checkout Pro quando
  // há gateway, PIX manual na chave da arena quando não, gratuito quando a
  // academia não tem nenhuma forma de cobrar.
  const method = resolveDayUsePaymentMethod({
    gatewayCents,
    walletCents: split.walletCents,
    hasMpToken: Boolean(pricing.mpToken),
    hasPixKey: Boolean(pricing.pixKey),
    // A escolha da academia manda: day use marcado para pagar na arena não
    // abre cobrança online nem com gateway conectado.
    timing: slotRow.payment_timing,
  })
  const token = method === 'mercadopago' ? pricing.mpToken : null
  // Só o Checkout Pro abre preferência aqui; o PIX manual espera comprovante.
  const isPaid = Boolean(token)
  // `on_site` confirma na hora: não há pagamento online a esperar, e segurar a
  // vaga por prazo derrubaria a reserva de quem já está indo para a quadra.
  const pendingPayment = method === 'mercadopago' || method === 'pix_manual'

  // Saldo cobrindo o total: a reserva nasce confirmada e não há cobrança.
  const paidByWalletOnly = method === 'wallet'

  // Capacidade + insert atômicos via RPC (advisory lock por slot). Caminho
  // pago reserva como pending_payment: ocupa a vaga por 30 min (a RPC conta
  // pendentes frescos) até o webhook confirmar.
  const { data: bookingId, error } = await adminClient.rpc('book_dayuse_atomic', {
    p_student_id: user.id,
    p_slot_id: slotId,
    p_status: pendingPayment ? 'pending_payment' : 'confirmed',
    p_payment_method: method,
    // A janela de hold vem do método: 30 min para o webhook do Checkout Pro,
    // 24h para o PIX manual, que depende de gente conferir comprovante.
    p_hold_until: pendingPayment ? holdUntilIso(method) : null,
  })

  if (error) {
    if (error.message.includes('SLOT_FULL')) return { error: 'Este horário está lotado.' }
    if (error.message.includes('ALREADY_BOOKED')) return { error: 'Você já tem uma reserva neste horário' }
    if (error.message.includes('SLOT_NOT_FOUND')) return { error: 'Slot não encontrado' }
    return { error: 'Erro ao reservar. Tente novamente.' }
  }

  // Debita o saldo DEPOIS de a vaga estar garantida: a capacidade é o recurso
  // escasso e é ela que pode falhar (SLOT_FULL). Debitar antes e não conseguir
  // a vaga exigiria desfazer dinheiro por causa de lotação.
  if (split.walletCents > 0) {
    const w = await spendWallet(adminClient, {
      orgId,
      studentId: user.id,
      cents: split.walletCents,
      reason: WALLET_REASONS.dayuseBooking,
      sourceTable: 'dayuse_bookings',
      sourceId: bookingId as string,
    })
    if (w.error) {
      // Saldo gasto em outra aba entre a leitura e agora: desfaz a reserva em
      // vez de dar a vaga de graça.
      await adminClient
        .from('dayuse_bookings')
        .update({ status: 'cancelled', cancelled_at: new Date().toISOString() })
        .eq('id', bookingId as string)
      return { error: w.error }
    }
  }

  if (method === 'on_site') {
    // Dívida registrada para o admin dar baixa na tela do day use. Sem esta
    // linha a arena não teria onde marcar quem pagou na porta — era a pergunta
    // "como o admin sabe quem pagou?" sem resposta.
    const { error: payErr } = await adminClient.from('payments').insert({
      organization_id: orgId,
      student_id: user.id,
      subscription_id: null,
      session_id: null,
      amount: price,
      currency: 'BRL',
      status: 'pending',
      type: 'day_use',
      gateway: 'on_site',
      gateway_payment_id: null,
      dayuse_booking_id: bookingId as string,
    })
    if (payErr) {
      console.error('[dayuse] payment on_site falhou', { bookingId, error: payErr.message })
      // A reserva vale: o aluno tem a vaga e paga na arena. Perder a vaga por
      // causa do registro da dívida seria pior que a dívida sem registro.
    }

    revalidatePath('/agendar/dayuse')
    revalidatePath('/home')
    revalidatePath('/agenda')
    revalidatePath(`/d/${slotId}`)
    return { payOnSiteCents: gatewayCents }
  }

  if (method === 'pix_manual') {
    // Pagamento manual: cria a pendência para o admin conferir depois e devolve
    // a chave da arena para a tela. Nada de Liga aqui — a reserva ainda pode
    // não virar nada, igual ao caminho do Checkout Pro.
    const { error: payErr } = await adminClient.from('payments').insert({
      organization_id: orgId,
      student_id: user.id,
      subscription_id: null,
      session_id: null,
      amount: price,
      currency: 'BRL',
      status: 'pending',
      type: 'day_use',
      gateway: 'pix_manual',
      gateway_payment_id: null,
      dayuse_booking_id: bookingId as string,
    })
    if (payErr) {
      await adminClient
        .from('dayuse_bookings')
        .update({ status: 'cancelled', cancelled_at: new Date().toISOString() })
        .eq('id', bookingId as string)
      await undoWalletSpend(adminClient, {
        orgId, studentId: user.id, cents: split.walletCents, bookingId: bookingId as string,
      })
      return { error: 'Erro ao registrar o pagamento. Tente novamente.' }
    }

    revalidatePath('/agendar/dayuse')
    revalidatePath('/financeiro')
    revalidatePath(`/d/${slotId}`)
    return {
      pixKey: pricing.pixKey,
      pixOwner: pricing.pixOwner,
      amountCents: gatewayCents,
      bookingId: bookingId as string,
    }
  }

  if (!isPaid) {
    // Liga: só o caminho gratuito credita. No caminho pago a reserva nasce
    // pending_payment e ainda pode não virar nada, e hoje NADA credita depois —
    // o webhook (checkoutHandlers.ts) só confirma a reserva. Day use pago não
    // pontua na Liga; está anotado aqui para não parecer esquecimento.
    //
    // E só para quem É da academia: a Liga é o ranking DELA, e pontuar avulso
    // sem vínculo criaria extrato de pontos de quem não está em ranking nenhum.
    if (isMember) {
      await awardLigaExtra(adminClient, {
        orgId,
        studentId: user.id,
        reason: 'dayuse',
        sourceId: bookingId as string,
      })
    }

    revalidatePath('/agendar/dayuse')
    revalidatePath('/home')
    revalidatePath('/agenda')
    revalidatePath('/financeiro')
    revalidatePath(`/d/${slotId}`)
    return { paidWithWalletCents: paidByWalletOnly ? split.walletCents : 0 }
  }

  // Caminho pago: payment pending + preferência de checkout.
  const { data: payment, error: payErr } = await adminClient
    .from('payments')
    .insert({
      organization_id: orgId,
      student_id: user.id,
      subscription_id: null,
      session_id: null,
      // Só a parte do GATEWAY: `amount` é o que o Mercado Pago vai cobrar, e é
      // esse número que o estorno devolve por PIX. A parte paga com saldo tem
      // extrato próprio (wallet_transactions) e volta para o saldo.
      amount: price,
      currency: 'BRL',
      status: 'pending',
      type: 'day_use',
      gateway: 'mercadopago',
      gateway_payment_id: null,
      dayuse_booking_id: bookingId as string,
    })
    .select('id')
    .single()

  if (payErr || !payment) {
    await adminClient
      .from('dayuse_bookings')
      .update({ status: 'cancelled', cancelled_at: new Date().toISOString() })
      .eq('id', bookingId as string)
    await undoWalletSpend(adminClient, {
      orgId, studentId: user.id, cents: split.walletCents, bookingId: bookingId as string,
    })
    return { error: 'Erro ao iniciar o pagamento. Tente novamente.' }
  }

  const { data: org } = await adminClient
    .from('organizations')
    .select('platform_fee_pct')
    .eq('id', orgId)
    .single()
  const feePct = Number((org as { platform_fee_pct?: number } | null)?.platform_fee_pct ?? 0)

  try {
    const pref = await mpCreatePreference(token as string, {
      items: [{
        title: dayUseChargeTitle({
          sportLabel: slotRow.sport ? sportLabel(slotRow.sport) : null,
          date: slotRow.date,
        }),
        quantity: 1,
        unit_price: price,
        currency_id: 'BRL',
      }],
      external_reference: payment.id as string,
      notification_url: `${getSiteUrl()}/api/webhooks/mercadopago?org=${orgId}`,
      back_urls: { success: getSiteUrl(), pending: getSiteUrl(), failure: getSiteUrl() },
      marketplace_fee: computeMarketplaceFee(price, feePct),
    })
    revalidatePath('/agendar/dayuse')
    revalidatePath(`/d/${slotId}`)
    return { initPoint: pref.init_point }
  } catch (e) {
    console.error('[dayuse] preference falhou', e)
    await adminClient
      .from('dayuse_bookings')
      .update({ status: 'cancelled', cancelled_at: new Date().toISOString() })
      .eq('id', bookingId as string)
    await adminClient.from('payments').update({ status: 'failed' }).eq('id', payment.id)
    await undoWalletSpend(adminClient, {
      orgId, studentId: user.id, cents: split.walletCents, bookingId: bookingId as string,
    })
    return { error: 'Não foi possível iniciar o pagamento. Tente novamente.' }
  }
}

export interface CancelDayUseResult {
  error?: string
  /** Abriu estorno de dinheiro? */
  refundDue?: boolean
  refundId?: string | null
  /** Por que não abriu, quando não abriu (fora do prazo, sem pagamento). */
  refundNote?: string
}

export async function cancelDayUseBooking(bookingId: string): Promise<CancelDayUseResult> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }

  // Devolve o slot para revalidar a página pública dele. A policy de update é
  // `student_id = auth.uid()`, então o `.select()` só volta se a reserva for
  // mesmo desta pessoa — a checagem de dono continua no banco.
  const { data: cancelled, error } = await supabase
    .from('dayuse_bookings')
    .update({ status: 'cancelled', cancelled_at: new Date().toISOString() })
    .eq('id', bookingId)
    .eq('student_id', user.id)
    .select('slot_id, organization_id, booked_at, refund_pix_key, refund_pix_owner')
    .maybeSingle()

  if (error) return { error: error.message }
  if (!cancelled) return { error: 'Reserva não encontrada.' }
  const row = cancelled as {
    slot_id: string
    organization_id: string
    booked_at: string
    refund_pix_key: string | null
    refund_pix_owner: string | null
  }

  // Estorno do que foi pago, quando devido. `cause: 'aluno_cancelou'` faz a
  // janela da academia valer (resolveRefundEligibility) — a arena cancelando é
  // o outro caminho, em cancelSlot.ts, e lá não há janela.
  const adminClient = createAdminClient()
  const { data: slot } = await adminClient
    .from('dayuse_slots')
    .select('date, start_time')
    .eq('id', row.slot_id)
    .maybeSingle()

  let refund: { due: boolean; refundId: string | null; reason?: string } = {
    due: false, refundId: null,
  }
  if (slot) {
    const r = await openRefundForBooking(adminClient, {
      orgId: row.organization_id,
      bookingId,
      studentId: user.id,
      slot: slot as { date: string; start_time: string },
      bookedAtIso: row.booked_at,
      cause: 'aluno_cancelou',
      pixKey: row.refund_pix_key,
      pixOwner: row.refund_pix_owner,
    })
    refund = {
      due: r.eligibility.due,
      refundId: r.refundId,
      reason: r.eligibility.denyReason,
    }
  }

  revalidatePath('/agendar/dayuse')
  revalidatePath('/home')
  revalidatePath('/agenda')
  revalidatePath('/financeiro')
  // A página pública mostra vagas e "quem já vai": sem isto o cancelamento só
  // aparecia lá depois de o cache expirar.
  revalidatePath(`/d/${row.slot_id}`)
  return { refundDue: refund.due, refundId: refund.refundId, refundNote: refund.reason }
}

/**
 * Devolve o saldo debitado por uma reserva que não vingou.
 *
 * Separada porque os dois caminhos de falha do checkout precisam da mesma
 * compensação, e esquecer um deles significa aluno sem a vaga E sem o saldo.
 */
async function undoWalletSpend(
  client: ReturnType<typeof createAdminClient>,
  input: { orgId: string; studentId: string; cents: number; bookingId: string },
): Promise<void> {
  if (input.cents <= 0) return
  const r = await refundWalletSpend(client, {
    orgId: input.orgId,
    studentId: input.studentId,
    cents: input.cents,
    reason: WALLET_REASONS.dayuseBooking,
    sourceTable: 'dayuse_bookings',
    sourceId: input.bookingId,
  })
  if (r.error) {
    console.error('[dayuse] devolução do saldo falhou', {
      bookingId: input.bookingId, error: r.error,
    })
  }
}

export interface UpdateDayUseSlotData {
  capacity: number
  sport?: string | null
  kind?: DayUseKind
  /** Reais como o admin digitou. Vazio volta a herdar o padrão da academia. */
  price?: string | null
  payment_timing?: DayUsePaymentTiming
  notes?: string | null
}

/**
 * Edita um day use já criado.
 *
 * Data, horário e quadra ficam FORA de propósito: mudar isso com gente
 * reservada é remarcar a vida de outras pessoas sem avisar, e o índice único
 * (org, quadra, data, início) faria a mudança colidir em silêncio com outro
 * horário. Para mover o day use, cancele e crie — assim os alunos são avisados
 * e o estorno acontece.
 */
export async function updateDayUseSlot(
  slotId: string,
  data: UpdateDayUseSlotData,
): Promise<{ error?: string }> {
  const { orgId, error: authErr } = await requireAdmin()
  if (authErr) return { error: authErr }
  if (data.capacity < 1) return { error: 'capacidade mínima é 1' }

  const adminClient = createAdminClient()

  // Reduzir capacidade abaixo de quem já está dentro deixaria a aula "lotada
  // negativa" e a fila do admin sem explicação.
  const { count } = await adminClient
    .from('dayuse_bookings')
    .select('id', { count: 'exact', head: true })
    .eq('slot_id', slotId)
    .in('status', ['confirmed', 'pending_payment'])
  if ((count ?? 0) > data.capacity) {
    return { error: `Já há ${count} reservas neste horário. A capacidade não pode ser menor.` }
  }

  const priceRaw = (data.price ?? '').trim()

  const { error } = await adminClient
    .from('dayuse_slots')
    .update({
      capacity: data.capacity,
      sport: data.sport || null,
      kind: data.kind ?? 'scheduled',
      price_cents: priceRaw === '' ? null : reaisToCents(priceRaw),
      payment_timing: data.payment_timing ?? 'on_site',
      notes: data.notes || null,
    })
    .eq('id', slotId)
    .eq('organization_id', orgId)
  if (error) return { error: error.message }

  revalidatePath(`/admin/grade/dayuse/${slotId}`)
  revalidatePath('/admin/grade/dayuse')
  revalidatePath('/agendar/dayuse')
  revalidatePath(`/d/${slotId}`)
  return {}
}

/** Capa do day use (bucket público dayuse-images). */
export async function updateDayUseCover(
  slotId: string,
  coverImageUrl: string | null,
): Promise<{ error?: string }> {
  const { orgId, error: authErr } = await requireAdmin()
  if (authErr) return { error: authErr }

  const { error } = await createAdminClient()
    .from('dayuse_slots')
    .update({ cover_image_url: coverImageUrl })
    .eq('id', slotId)
    .eq('organization_id', orgId)
  if (error) return { error: error.message }

  revalidatePath(`/admin/grade/dayuse/${slotId}`)
  revalidatePath(`/d/${slotId}`)
  return {}
}

/**
 * Admin dá baixa num pagamento feito NA ARENA (dinheiro, maquininha, PIX na
 * hora). É a resposta operacional para "quem já pagou?" no day use cobrado na
 * porta — sem isto a lista de inscritos não distingue quem acertou de quem não.
 */
export async function markDayUsePaidOnSite(
  bookingId: string,
  method: 'dinheiro' | 'pix' | 'maquininha' = 'dinheiro',
): Promise<{ error?: string }> {
  const { orgId, userId, error: authErr } = await requireAdmin()
  if (authErr) return { error: authErr }

  const adminClient = createAdminClient()
  const { data: booking } = await adminClient
    .from('dayuse_bookings')
    .select('id, slot_id')
    .eq('id', bookingId)
    .eq('organization_id', orgId)
    .maybeSingle()
  if (!booking) return { error: 'Reserva não encontrada.' }

  const { data: updated } = await adminClient
    .from('payments')
    .update({
      status: 'paid',
      paid_at: new Date().toISOString(),
      settled_by: userId,
      settled_method: method,
    })
    .eq('dayuse_booking_id', bookingId)
    .eq('status', 'pending')
    .select('id')
    .maybeSingle()
  if (!updated) return { error: 'Não há pagamento pendente nesta reserva.' }

  revalidatePath(`/admin/grade/dayuse/${(booking as { slot_id: string }).slot_id}`)
  return {}
}

/**
 * Admin cancela a inscrição de UMA pessoa por falta de pagamento.
 *
 * O terceiro caminho de "não pagou", ao lado de cobrar por WhatsApp e de
 * recusar um comprovante (`rejectDayUseReceipt`). Existe porque os dois que já
 * havia não cobriam o caso mais comum do day use cobrado na inscrição: quem
 * reservou, nunca pagou e **nem comprovante enviou** — não há comprovante a
 * recusar, e a vaga ficava presa até o horário passar.
 *
 * Serve também a reserva `confirmed` de pagamento na arena: quem não apareceu
 * nem acertou continua ocupando vaga.
 *
 * Passa por `openRefundForBooking` (`cause: 'arena_cancelou'`) pelo mesmo
 * motivo da recusa de comprovante: o aluno pode ter abatido crédito da carteira
 * antes de deixar de pagar o resto, e cancelar sem devolver esse crédito é
 * ficar com dinheiro dele. Sem nada pago por gateway, nenhum estorno PIX abre.
 */
export async function cancelDayUseBookingAsAdmin(
  bookingId: string,
  reason: string,
): Promise<{ error?: string }> {
  const { orgId, error: authErr } = await requireAdmin()
  if (authErr) return { error: authErr }

  const adminClient = createAdminClient()
  const { data: bookingRaw } = await adminClient
    .from('dayuse_bookings')
    .select('id, slot_id, student_id, booked_at, status, refund_pix_key, refund_pix_owner, dayuse_slots(date, start_time)')
    .eq('id', bookingId)
    .eq('organization_id', orgId)
    .maybeSingle()
  if (!bookingRaw) return { error: 'Reserva não encontrada.' }
  const booking = bookingRaw as {
    slot_id: string
    student_id: string
    booked_at: string
    refund_pix_key: string | null
    refund_pix_owner: string | null
    dayuse_slots: { date: string; start_time: string } | { date: string; start_time: string }[] | null
  }

  // A troca de status é a trava de concorrência: dois admins clicando, ou o
  // aluno cancelando junto, e só o primeiro encontra a linha para atualizar.
  const { data: cancelled } = await adminClient
    .from('dayuse_bookings')
    .update({ status: 'cancelled', cancelled_at: new Date().toISOString(), hold_until: null })
    .eq('id', bookingId)
    .in('status', ['confirmed', 'pending_payment'])
    .select('id')
    .maybeSingle()
  if (!cancelled) return { error: 'Esta reserva já não está ativa.' }

  await adminClient
    .from('payments')
    .update({ status: 'failed' })
    .eq('dayuse_booking_id', bookingId)
    .eq('status', 'pending')

  const slot = Array.isArray(booking.dayuse_slots) ? booking.dayuse_slots[0] : booking.dayuse_slots
  if (slot) {
    await openRefundForBooking(adminClient, {
      orgId,
      bookingId,
      studentId: booking.student_id,
      slot,
      bookedAtIso: booking.booked_at,
      cause: 'arena_cancelou',
      pixKey: booking.refund_pix_key,
      pixOwner: booking.refund_pix_owner,
    })
  }

  const motivo = reason.trim().slice(0, 200)
  await notifyUsers(adminClient, {
    orgId,
    recipients: [{ userId: booking.student_id }],
    type: 'dayuse_cancelled',
    title: 'Reserva de day use cancelada',
    body: 'A academia cancelou sua reserva de day use por falta de pagamento.'
      + (motivo ? ` Motivo: ${motivo}` : '')
      + ' Fale com a arena se você já pagou.',
    channels: ['inapp', 'push'],
  })

  revalidatePath(`/admin/grade/dayuse/${booking.slot_id}`)
  revalidatePath('/admin/financeiro/day-use')
  revalidatePath(`/d/${booking.slot_id}`)
  revalidatePath('/agendar/dayuse')
  return {}
}

/**
 * Quiosque confirma que o check-in do parceiro (Wellhub/TotalPass) passou.
 *
 * É o controle que a arena fazia de cabeça ("avisa os meninos do quiosque"): a
 * reserva por parceiro não gera cobrança, e sem esta marca não havia como
 * saber, no fim do dia, quem entrou pelo parceiro e teve o check-in aceito.
 * Idempotente: marcar de novo não reescreve quem validou primeiro.
 */
export async function markDayUsePartnerCheckin(bookingId: string): Promise<{ error?: string }> {
  const { orgId, userId, error: authErr } = await requireAdmin()
  if (authErr) return { error: authErr }

  const adminClient = createAdminClient()
  const { data: booking } = await adminClient
    .from('dayuse_bookings')
    .select('id, slot_id, payment_method, status, partner_checkin_at')
    .eq('id', bookingId)
    .eq('organization_id', orgId)
    .maybeSingle()
  if (!booking) return { error: 'Reserva não encontrada.' }
  const row = booking as {
    slot_id: string
    payment_method: string
    status: string
    partner_checkin_at: string | null
  }
  if (!isDayUsePartner(row.payment_method)) return { error: 'Esta reserva não é de parceiro.' }
  if (row.status !== 'confirmed') return { error: 'Esta reserva já não está ativa.' }

  if (!row.partner_checkin_at) {
    await adminClient
      .from('dayuse_bookings')
      .update({ partner_checkin_at: new Date().toISOString(), partner_checkin_by: userId })
      .eq('id', bookingId)
      .is('partner_checkin_at', null)
  }

  revalidatePath(`/admin/grade/dayuse/${row.slot_id}`)
  return {}
}

/**
 * O check-in do parceiro não passou (plano vencido, sem crédito no app, limite
 * do dia): a reserva continua, mas vira cobrança NA ARENA, pelo preço deste day
 * use. É o mesmo destino de quem escolheu pagar na porta — `on_site` com
 * `payments` pendente —, então a baixa sai pelo "Marcar como pago" de sempre.
 *
 * O preço é lido agora, pela mesma régua da reserva (dayUseChargeCents): foi o
 * valor que o aviso antes da reserva prometeu cobrar se o check-in falhasse.
 */
export async function convertPartnerBookingToOnSite(bookingId: string): Promise<{ error?: string }> {
  const { orgId, error: authErr } = await requireAdmin()
  if (authErr) return { error: authErr }

  const adminClient = createAdminClient()
  const { data: booking } = await adminClient
    .from('dayuse_bookings')
    .select('id, slot_id, student_id, payment_method, status, dayuse_slots(price_cents)')
    .eq('id', bookingId)
    .eq('organization_id', orgId)
    .maybeSingle()
  if (!booking) return { error: 'Reserva não encontrada.' }
  const row = booking as {
    slot_id: string
    student_id: string
    payment_method: string
    status: string
    dayuse_slots: { price_cents: number | null } | { price_cents: number | null }[] | null
  }
  if (!isDayUsePartner(row.payment_method)) return { error: 'Esta reserva não é de parceiro.' }
  if (row.status !== 'confirmed') return { error: 'Esta reserva já não está ativa.' }

  const slot = Array.isArray(row.dayuse_slots) ? row.dayuse_slots[0] : row.dayuse_slots
  const pricing = await getDayUsePricing(orgId)
  const priceCents = dayUseChargeCents({ price_cents: slot?.price_cents ?? null }, pricing)
  if (priceCents <= 0) return { error: 'Este day use não tem preço a cobrar.' }

  // A troca de método é a trava: dois cliques (ou dois admins) e só o primeiro
  // encontra a reserva ainda como parceiro — senão nasceriam duas cobranças.
  const { data: switched } = await adminClient
    .from('dayuse_bookings')
    .update({ payment_method: 'on_site', partner_checkin_at: null, partner_checkin_by: null })
    .eq('id', bookingId)
    .eq('payment_method', row.payment_method)
    .select('id')
    .maybeSingle()
  if (!switched) return { error: 'Esta reserva já foi alterada.' }

  const { error: payErr } = await adminClient.from('payments').insert({
    organization_id: orgId,
    student_id: row.student_id,
    subscription_id: null,
    session_id: null,
    amount: priceCents / 100,
    currency: 'BRL',
    status: 'pending',
    type: 'day_use',
    gateway: 'on_site',
    gateway_payment_id: null,
    dayuse_booking_id: bookingId,
  })
  if (payErr) {
    // Sem a cobrança registrada, a reserva volta a ser de parceiro: melhor o
    // admin tentar de novo do que a pessoa ficar "a pagar" sem dívida anotada.
    await adminClient
      .from('dayuse_bookings')
      .update({ payment_method: row.payment_method })
      .eq('id', bookingId)
    return { error: 'Não foi possível registrar a cobrança. Tente novamente.' }
  }

  revalidatePath(`/admin/grade/dayuse/${row.slot_id}`)
  revalidatePath(`/d/${row.slot_id}`)
  return {}
}
