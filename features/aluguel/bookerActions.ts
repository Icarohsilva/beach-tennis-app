'use server'
// features/aluguel/bookerActions.ts
// O que quem reservou a quadra faz sozinho: mandar o comprovante do PIX, cancelar e
// informar a chave PIX do estorno.
//
// Escrita por service role (`rentals` não tem policy de escrita): a autorização é o filtro
// por `booker_id = usuário logado` em toda leitura e todo update. Só as três actions são
// exportadas — tudo que um arquivo 'use server' exporta vira endpoint público.
import { revalidatePath } from 'next/cache'
import { createAdminClient, getAuthUser } from '@/lib/supabase/server'
import { notifyUsers } from '@/lib/notifications/dispatch'
import { MAX_RECEIPT_BYTES, MIME_TO_EXT } from '@/lib/utils/receipt'
import { sessionStartIso } from '@/lib/utils/sessionTime'
import { openRefundForRental } from './refunds'
import { rentalOwnerIds } from './owners'

type Admin = ReturnType<typeof createAdminClient>

const NOT_FOUND = 'Reserva não encontrada.'
const RECEIPT_TOO_LATE = 'O prazo para enviar o comprovante acabou.'
const RECEIPT_IN_REVIEW =
  'Seu comprovante está em análise. Fale com a arena para cancelar ou aguarde a conferência.'

type One<T> = T | T[] | null
const one = <T,>(v: One<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v)

function revalidateRental(slug: string | null | undefined, rentalId: string) {
  if (slug) revalidatePath(`/reservar/${slug}/r/${rentalId}`)
  revalidatePath('/admin/aluguel')
  revalidatePath('/admin/agenda')
}

/**
 * Comprovante do PIX manual. Campos do form: `rentalId` e `file`.
 *
 * Enviar o comprovante SEGURA o horário (`hold_until = null`) até a dona conferir: sem
 * isso, quem pagou perderia a reserva às 24h enquanto a arena não abriu o painel. O
 * update é condicional (ainda `holding`, PIX manual, prazo não vencido ou já segurado por
 * um comprovante anterior): o prazo vencendo entre a leitura e a gravação não ressuscita
 * a reserva — a varredura pode já ter vendido o horário a outro.
 */
export async function uploadRentalReceipt(formData: FormData): Promise<{ error?: string }> {
  const user = await getAuthUser()
  if (!user) return { error: 'Não autenticado' }

  const rentalId = formData.get('rentalId')
  if (typeof rentalId !== 'string' || !rentalId) return { error: NOT_FOUND }
  const file = formData.get('file')
  if (!(file instanceof File)) return { error: 'Envie um arquivo.' }
  const ext = MIME_TO_EXT[file.type]
  if (!ext) return { error: 'Formato não suportado. Envie JPG, PNG ou WEBP.' }
  if (file.size > MAX_RECEIPT_BYTES) return { error: 'Arquivo muito grande (máx. 5MB).' }

  const admin = createAdminClient()
  const { data: raw } = await admin
    .from('rentals')
    .select('id, booker_id, status, payment_method, hold_until, organizations(slug)')
    .eq('id', rentalId)
    .eq('booker_id', user.id)
    .maybeSingle()
  const rental = raw as {
    id: string; status: string; payment_method: string; hold_until: string | null
    organizations: One<{ slug: string }>
  } | null
  if (!rental) return { error: NOT_FOUND }
  if (rental.status !== 'holding' || rental.payment_method !== 'pix_manual') {
    return { error: rental.status === 'holding' ? 'Esta reserva não é paga por PIX.' : RECEIPT_TOO_LATE }
  }
  const nowIso = new Date().toISOString()
  if (rental.hold_until && rental.hold_until <= nowIso) return { error: RECEIPT_TOO_LATE }

  const path = `rental/${rental.id}/receipt.${ext}`
  const bytes = new Uint8Array(await file.arrayBuffer())
  const { error: upErr } = await admin.storage
    .from('payment-receipts')
    .upload(path, bytes, { upsert: true, contentType: file.type })
  if (upErr) return { error: 'Erro ao enviar o comprovante. Tente novamente.' }

  const { data: updated, error: updErr } = await admin
    .from('rentals')
    .update({ receipt_url: path, receipt_uploaded_at: new Date().toISOString(), hold_until: null })
    .eq('id', rental.id)
    .eq('booker_id', user.id)
    .eq('status', 'holding')
    .eq('payment_method', 'pix_manual')
    // `hold_until` nulo só existe em `holding` depois de um comprovante: trocar o arquivo
    // enviado errado continua permitido.
    .or(`hold_until.gt.${nowIso},hold_until.is.null`)
    .select('id')
    .maybeSingle()
  if (updErr) return { error: 'Erro ao salvar o comprovante. Tente novamente.' }
  if (!updated) return { error: RECEIPT_TOO_LATE }

  revalidateRental(one(rental.organizations)?.slug, rental.id)
  return {}
}

/**
 * Devolve um uso do cupom. Sem RPC de decremento, o update é otimista (só grava se o
 * contador não mudou desde a leitura) e tenta de novo algumas vezes. Best-effort: falhar
 * aqui custa um uso de cupom à arena, não dinheiro a ninguém.
 */
async function releaseCouponUse(admin: Admin, couponId: string): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data } = await admin.from('rental_coupons').select('id, uses').eq('id', couponId).maybeSingle()
    const coupon = data as { id: string; uses: number } | null
    if (!coupon || coupon.uses <= 0) return
    const { data: done } = await admin
      .from('rental_coupons')
      .update({ uses: coupon.uses - 1 })
      .eq('id', couponId)
      .eq('uses', coupon.uses)
      .select('id')
      .maybeSingle()
    if (done) return
  }
  console.error('[aluguel] não foi possível devolver o uso do cupom', { couponId })
}

function brDate(date: string): string {
  const [, m, d] = date.split('-')
  return `${d}/${m}`
}

/**
 * Quem reservou cancela. Só a própria reserva, só `holding`/`confirmed` e só antes de
 * começar.
 *
 * Cancelada ainda em `holding` (não pagou): o uso do cupom volta e a carteira volta
 * inteira (`releasedHold`), como no vencimento do hold. Cancelada confirmada: o cupom não
 * volta, e o estorno segue a janela de cancelamento da academia.
 *
 * O pagamento pendente vira `failed` nos dois casos: no `holding`, um pagamento do Mercado
 * Pago que chegue depois cai no `'late'` do webhook e vira estorno; no `confirmed` com
 * pagamento na arena, não há mais nada a cobrar de um aluguel cancelado.
 */
export async function cancelRentalAsBooker(rentalId: string): Promise<{
  error?: string
  refund?: { amountCents: number; walletRestoredCents: number }
}> {
  const user = await getAuthUser()
  if (!user) return { error: 'Não autenticado' }
  if (typeof rentalId !== 'string' || !rentalId) return { error: NOT_FOUND }

  const admin = createAdminClient()
  const { data: raw } = await admin
    .from('rentals')
    .select('id, organization_id, booker_id, status, payment_method, receipt_uploaded_at, date, start_time, end_time, coupon_id, customer_name, spaces(name, number), organizations(slug)')
    .eq('id', rentalId)
    .eq('booker_id', user.id)
    .maybeSingle()
  const rental = raw as {
    id: string; organization_id: string; status: string; payment_method: string
    receipt_uploaded_at: string | null; date: string; start_time: string
    end_time: string; coupon_id: string | null; customer_name: string
    spaces: One<{ name: string; number: number }>
    organizations: One<{ slug: string }>
  } | null
  if (!rental) return { error: NOT_FOUND }
  if (rental.status === 'cancelled') return { error: 'Esta reserva já foi cancelada.' }
  if (rental.status !== 'holding' && rental.status !== 'confirmed') return { error: 'Esta reserva expirou.' }
  if (Date.parse(sessionStartIso(rental.date, rental.start_time.slice(0, 5))) <= Date.now()) {
    return { error: 'Essa reserva já começou.' }
  }
  // Comprovante enviado e ainda não conferido: o dinheiro pode já ter saído da conta de
  // quem reservou. Cancelar aqui liberaria o horário sem ninguém olhar o comprovante; o
  // cancelamento fica com a arena, que confere e decide o estorno.
  const receiptInReview = (r: { status: string; payment_method: string; receipt_uploaded_at: string | null }) =>
    r.status === 'holding' && r.payment_method === 'pix_manual' && Boolean(r.receipt_uploaded_at)
  if (receiptInReview(rental)) return { error: RECEIPT_IN_REVIEW }

  // Condicional no status lido: perde para o vencimento (que já devolveu cupom e carteira)
  // e para outro cancelamento no mesmo instante, em vez de passar por cima deles.
  let cancelQuery = admin
    .from('rentals')
    .update({
      status: 'cancelled',
      cancelled_at: new Date().toISOString(),
      cancelled_by: user.id,
      cancel_cause: 'aluno_cancelou',
    })
    .eq('id', rental.id)
    .eq('status', rental.status)
  // Comprovante chegando entre a leitura e a gravação também trava.
  if (rental.status === 'holding') cancelQuery = cancelQuery.is('receipt_uploaded_at', null)
  const { data: cancelled } = await cancelQuery.select('id').maybeSingle()
  if (!cancelled) return { error: 'Esta reserva mudou de estado. Recarregue a página.' }

  const wasHolding = rental.status === 'holding'
  if (wasHolding && rental.coupon_id) await releaseCouponUse(admin, rental.coupon_id)

  const { error: payErr } = await admin
    .from('payments')
    .update({ status: 'failed' })
    .eq('rental_id', rental.id)
    .eq('type', 'court_rental')
    .eq('status', 'pending')
  if (payErr) console.error('[aluguel] pagamento pendente não foi marcado como falho', { rentalId, error: payErr.message })

  let refund = { amountCents: 0, walletRestoredCents: 0 }
  try {
    const r = await openRefundForRental(admin, {
      orgId: rental.organization_id,
      rentalId: rental.id,
      cause: 'aluno_cancelou',
      releasedHold: wasHolding,
    })
    refund = {
      amountCents: r.eligibility.due ? r.eligibility.amountCents : 0,
      walletRestoredCents: r.walletRestoredCents,
    }
  } catch (e) {
    // O horário já foi liberado; o estorno que faltou aparece no log para a arena acertar.
    console.error('[aluguel] estorno do cancelamento falhou', { rentalId, error: String(e) })
  }

  try {
    const space = one(rental.spaces)
    const recipients = (await rentalOwnerIds(admin, rental.organization_id)).map((userId) => ({ userId }))
    await notifyUsers(admin, {
      orgId: rental.organization_id,
      recipients,
      type: 'rental_cancelled',
      title: 'Reserva de quadra cancelada',
      body: `${rental.customer_name} cancelou ${space?.name ?? 'a reserva'} em ${brDate(rental.date)}, `
        + `das ${rental.start_time.slice(0, 5)} às ${rental.end_time.slice(0, 5)}. O horário está livre.`,
      channels: ['inapp', 'push'],
    })
  } catch (e) {
    console.error('[aluguel] aviso de cancelamento à dona falhou', { rentalId, error: String(e) })
  }

  revalidateRental(one(rental.organizations)?.slug, rental.id)
  revalidatePath('/financeiro')
  return { refund }
}

/** Chave PIX do estorno: grava no aluguel e no estorno ainda pendente dele. */
export async function setRentalRefundPixKey(i: {
  rentalId: string
  pixKey: string
  pixOwner: string | null
}): Promise<{ error?: string }> {
  const user = await getAuthUser()
  if (!user) return { error: 'Não autenticado' }
  const key = (i.pixKey ?? '').trim().slice(0, 140)
  if (!key) return { error: 'Informe a chave PIX.' }
  const owner = (i.pixOwner ?? '').trim().slice(0, 140) || null

  const admin = createAdminClient()
  const { data: updated, error } = await admin
    .from('rentals')
    .update({ refund_pix_key: key, refund_pix_owner: owner })
    .eq('id', i.rentalId)
    .eq('booker_id', user.id)
    .select('id')
    .maybeSingle()
  if (error) return { error: 'Não foi possível salvar a chave. Tente novamente.' }
  if (!updated) return { error: NOT_FOUND }

  // Depois de pago o PIX já saiu: só o estorno pendente recebe a chave nova.
  const { error: refErr } = await admin
    .from('dayuse_refunds')
    .update({ pix_key: key, pix_owner: owner })
    .eq('rental_id', i.rentalId)
    .eq('student_id', user.id)
    .eq('status', 'pendente')
  if (refErr) return { error: 'Não foi possível salvar a chave. Tente novamente.' }

  revalidatePath('/financeiro')
  revalidatePath('/admin/aluguel')
  return {}
}
