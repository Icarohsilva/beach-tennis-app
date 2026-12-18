'use server'
// features/aluguel/adminActions.ts
// Configuração do aluguel de quadra: preços, durações, pagamento, desconto de aluno e
// cupons. Só dono/co-dono (o professor vê a agenda, mas não mexe em aluguel) e só com o
// adicional de quadras ligado. Só as actions são exportadas: em arquivo 'use server' tudo
// que se exporta vira endpoint público.
import { revalidatePath } from 'next/cache'
import { createAdminClient, getStaffContext } from '@/lib/supabase/server'
import { courtsAddonError } from '@/lib/billing/courtsAddonAccess'
import { getPlatformAccess } from '@/lib/billing/access'
import { notifyUsers } from '@/lib/notifications/dispatch'
import type { Rental } from '@/types'
import { openRefundForRental } from './refunds'
import { releaseCouponUse, isDeadlock } from './coupons'
import {
  bestDiscount,
  normalizeCouponCode,
  rentalBaseCents,
  validatePriceBands,
  type PriceBand,
} from '@/lib/aluguel/pricing'
import { RENTAL_SLOT_TAKEN_MESSAGE, rentalErrorMessage } from '@/lib/aluguel/messages'
import { parseWhatsApp } from '@/lib/utils/phone'
import { conflictOutcome, findDateConflicts, NEW_SOURCE_ID } from '@/features/espacos/conflictQueries'
import type { ConflictLine } from '@/lib/espacos/conflictText'
import { getSpaceBands } from './settingsQuery'

const OWNER_ONLY = 'Só o dono pode mexer no aluguel.'
const PLATFORM_BLOCKED = 'A assinatura da plataforma não está ativa.'
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

type Guard = { orgId: string; userId: string } | { error: string }

/** Dono/co-dono com a assinatura da plataforma em dia (o painel é bloqueado sem ela). */
async function ownerGuard(): Promise<Guard> {
  const ctx = await getStaffContext()
  if (!ctx?.isOwner) return { error: OWNER_ONLY }
  const access = await getPlatformAccess(ctx.organizationId)
  if (!access.allowed) return { error: PLATFORM_BLOCKED }
  return { orgId: ctx.organizationId, userId: ctx.userId }
}

/**
 * Dono + adicional ligado: para CONFIGURAR (preço, cupom, durações). As actions sobre um
 * aluguel que já existe (baixa, comprovante, cancelamento) usam só `ownerGuard`: aluguel
 * feito continua valendo sem o adicional.
 */
async function guard(): Promise<Guard> {
  const g = await ownerGuard()
  if ('error' in g) return g
  const blocked = await courtsAddonError(g.orgId)
  if (blocked) return { error: blocked }
  return g
}

function refresh() {
  revalidatePath('/admin/aluguel')
  revalidatePath('/admin/aluguel/precos')
  revalidatePath('/admin/aluguel/cupons')
  revalidatePath('/admin/agenda')
}

function refreshRental(rentalId: string, slug: string | null) {
  revalidatePath('/admin/aluguel')
  revalidatePath(`/admin/aluguel/${rentalId}`)
  revalidatePath('/admin/agenda')
  revalidatePath('/financeiro')
  if (slug) revalidatePath(`/reservar/${slug}/r/${rentalId}`)
}

export async function updateSpaceRentalSettings(
  spaceId: string,
  i: { enabled: boolean; durations: number[]; stepMinutes: 30 | 60; paymentTiming: 'on_booking' | 'on_site' },
): Promise<{ error?: string }> {
  const g = await guard()
  if ('error' in g) return { error: g.error }

  const durations = Array.from(new Set(i.durations ?? [])).sort((a, b) => a - b)
  if (durations.length === 0) return { error: 'Escolha pelo menos uma duração.' }
  if (durations.some((d) => !Number.isInteger(d) || d < 30 || d > 480 || d % 30 !== 0)) {
    return { error: 'Duração inválida.' }
  }
  if (i.stepMinutes !== 30 && i.stepMinutes !== 60) return { error: 'Passo inválido.' }
  if (i.paymentTiming !== 'on_booking' && i.paymentTiming !== 'on_site') return { error: 'Forma de pagamento inválida.' }

  const admin = createAdminClient()
  const { data: space } = await admin
    .from('spaces')
    .select('id, kind')
    .eq('id', spaceId)
    .eq('organization_id', g.orgId)
    .maybeSingle()
  if (!space) return { error: 'Espaço não encontrado.' }
  if (i.enabled) {
    if (space.kind !== 'court') return { error: 'Só quadra pode ser alugada.' }
    const { count } = await admin
      .from('space_prices')
      .select('id', { count: 'exact', head: true })
      .eq('space_id', spaceId)
    if (!count) return { error: 'Cadastre o preço antes de abrir para reserva.' }
  }

  const { error } = await admin
    .from('spaces')
    .update({
      rental_enabled: i.enabled,
      rental_durations: durations,
      rental_step_minutes: i.stepMinutes,
      rental_payment_timing: i.paymentTiming,
    })
    .eq('id', spaceId)
    .eq('organization_id', g.orgId)
  if (error) return { error: 'Não foi possível salvar. Tente de novo.' }
  refresh()
  return {}
}

export async function saveSpacePrices(spaceId: string, bands: PriceBand[]): Promise<{ error?: string }> {
  const g = await guard()
  if ('error' in g) return { error: g.error }

  const valid = validatePriceBands(bands ?? [])
  if (!valid.ok) return { error: valid.error }

  const admin = createAdminClient()
  const { data: space } = await admin
    .from('spaces')
    .select('id, kind, rental_enabled')
    .eq('id', spaceId)
    .eq('organization_id', g.orgId)
    .maybeSingle()
  if (!space) return { error: 'Espaço não encontrado.' }
  if (space.kind !== 'court') return { error: 'Só quadra tem preço de aluguel.' }
  // Aluguel aberto sem faixa nenhuma venderia horário sem preço: apagar tudo exige fechar antes.
  if (space.rental_enabled && bands.length === 0) {
    return { error: 'Feche o aluguel deste espaço antes de apagar todas as faixas.' }
  }

  const rows = bands.map((b) => ({
    day_of_week: b.dayOfWeek,
    start_time: b.start,
    end_time: b.end,
    price_per_hour_cents: b.pricePerHourCents,
  }))
  const { error } = await admin.rpc('replace_space_prices', { p_org: g.orgId, p_space: spaceId, p_rows: rows })
  if (error) {
    if (error.message?.includes('PRICE_OVERLAP')) return { error: 'Faixas de preço se sobrepõem no mesmo dia.' }
    return { error: 'Não foi possível salvar os preços. Tente de novo.' }
  }
  refresh()
  return {}
}

export async function updateRentalOrgSettings(i: {
  studentDiscountPct: number
  horizonDays: number
}): Promise<{ error?: string }> {
  const g = await guard()
  if ('error' in g) return { error: g.error }
  if (!Number.isInteger(i.studentDiscountPct) || i.studentDiscountPct < 0 || i.studentDiscountPct > 100) {
    return { error: 'O desconto de aluno vai de 0 a 100%.' }
  }
  if (!Number.isInteger(i.horizonDays) || i.horizonDays < 1 || i.horizonDays > 120) {
    return { error: 'O horizonte de reserva vai de 1 a 120 dias.' }
  }
  const { error } = await createAdminClient()
    .from('system_settings')
    .upsert(
      [
        { organization_id: g.orgId, key: 'court_rental_student_discount_pct', value: String(i.studentDiscountPct) },
        { organization_id: g.orgId, key: 'court_rental_horizon_days', value: String(i.horizonDays) },
      ],
      { onConflict: 'organization_id,key' },
    )
  if (error) return { error: 'Não foi possível salvar. Tente de novo.' }
  refresh()
  return {}
}

export async function createRentalCoupon(i: {
  code: string
  kind: 'percent' | 'fixed'
  value: number
  validFrom: string | null
  validUntil: string | null
  maxUses: number | null
}): Promise<{ error?: string }> {
  const g = await guard()
  if ('error' in g) return { error: g.error }

  const code = normalizeCouponCode(i.code ?? '')
  if (!code) return { error: 'Use de 3 a 20 letras ou números, sem espaço.' }
  if (i.kind !== 'percent' && i.kind !== 'fixed') return { error: 'Tipo de desconto inválido.' }
  if (!Number.isInteger(i.value) || i.value < 1) return { error: 'Informe o valor do desconto.' }
  if (i.kind === 'percent' && i.value > 100) return { error: 'Desconto em % vai de 1 a 100.' }
  if (i.validFrom && !DATE_RE.test(i.validFrom)) return { error: 'Data inicial inválida.' }
  if (i.validUntil && !DATE_RE.test(i.validUntil)) return { error: 'Data final inválida.' }
  if (i.validFrom && i.validUntil && i.validUntil < i.validFrom) {
    return { error: 'A validade termina antes de começar.' }
  }
  if (i.maxUses !== null && (!Number.isInteger(i.maxUses) || i.maxUses < 1)) {
    return { error: 'O limite de usos deve ser 1 ou mais.' }
  }

  const { error } = await createAdminClient().from('rental_coupons').insert({
    organization_id: g.orgId,
    code,
    kind: i.kind,
    value: i.value,
    valid_from: i.validFrom || null,
    valid_until: i.validUntil || null,
    max_uses: i.maxUses,
  })
  if (error) {
    if (error.code === '23505') return { error: 'Já existe um cupom com esse código.' }
    return { error: 'Não foi possível criar o cupom. Tente de novo.' }
  }
  refresh()
  return {}
}

export async function setRentalCouponActive(couponId: string, active: boolean): Promise<{ error?: string }> {
  const g = await guard()
  if ('error' in g) return { error: g.error }
  const { data, error } = await createAdminClient()
    .from('rental_coupons')
    .update({ is_active: !!active })
    .eq('id', couponId)
    .eq('organization_id', g.orgId)
    .select('id')
  if (error) return { error: 'Não foi possível salvar. Tente de novo.' }
  if (!data || data.length === 0) return { error: 'Cupom não encontrado.' }
  refresh()
  return {}
}

// ---------------------------------------------------------------------------
// Aluguéis que já existem: comprovante, baixa e cancelamento
// ---------------------------------------------------------------------------

type Admin = ReturnType<typeof createAdminClient>
type One<T> = T | T[] | null
const one = <T,>(v: One<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v)

type LoadedRental = Rental & {
  spaces: One<{ name: string | null; number: number }>
  organizations: One<{ slug: string }>
}

const NOT_FOUND = 'Aluguel não encontrado.'

/** Sempre escopado pela academia de quem chama: id de outra academia é "não encontrado". */
async function loadRental(admin: Admin, orgId: string, rentalId: unknown): Promise<LoadedRental | null> {
  if (typeof rentalId !== 'string' || !rentalId) return null
  const { data } = await admin
    .from('rentals')
    .select('*, spaces(name, number), organizations(slug)')
    .eq('id', rentalId)
    .eq('organization_id', orgId)
    .maybeSingle()
  return (data as LoadedRental | null) ?? null
}

const spaceName = (r: LoadedRental) => {
  const sp = one(r.spaces)
  return sp?.name?.trim() || (sp ? `Espaço ${sp.number}` : 'a quadra')
}
const brDate = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`
const hhmm = (t: string) => t.slice(0, 5)

/** Aviso a quem reservou. Best-effort: o aluguel já mudou, o aviso nunca desfaz. */
async function tellBooker(
  admin: Admin,
  r: LoadedRental,
  n: { type: string; title: string; body: string },
): Promise<void> {
  if (!r.booker_id) return
  try {
    await notifyUsers(admin, {
      orgId: r.organization_id,
      recipients: [{ userId: r.booker_id }],
      channels: ['inapp', 'push'],
      ...n,
    })
  } catch (e) {
    console.error('[aluguel] aviso a quem reservou falhou', { rentalId: r.id, error: String(e) })
  }
}

/** Uma nova tentativa quando o banco derruba a transação por deadlock (webhook cruzando). */
async function withDeadlockRetry<T extends { error: { code?: string; message?: string } | null }>(
  run: () => PromiseLike<T>,
): Promise<T> {
  const first = await run()
  return isDeadlock(first.error) ? run() : first
}

/** Mensagem de quando o dinheiro devido não ficou registrado: a ação certa é refazer. */
const REFUND_NOT_RECORDED =
  'O aluguel foi cancelado, mas o estorno não foi registrado. Abra a ficha do aluguel e use "Refazer estorno".'

const PAYER_PHRASE = 'Fale com a arena se você já pagou.'

/**
 * Comprovante de PIX conferido: o aluguel vira `confirmed` e pago.
 *
 * Só `holding` + `pix_manual` com comprovante enviado. A liquidação mora no aluguel
 * (`payment_status`/`paid_method`) e o `payments` do PIX manual (que é a cobrança online
 * desta reserva) também vira `paid`, porque é ele que o estorno lê para saber o que entrou
 * por PIX.
 */
export async function confirmRentalReceipt(rentalId: string): Promise<{ error?: string }> {
  const g = await ownerGuard()
  if ('error' in g) return { error: g.error }
  const admin = createAdminClient()
  const rental = await loadRental(admin, g.orgId, rentalId)
  if (!rental) return { error: NOT_FOUND }
  if (rental.status !== 'holding' || rental.payment_method !== 'pix_manual' || !rental.receipt_uploaded_at) {
    return { error: 'Esse aluguel não está aguardando comprovante.' }
  }

  const nowIso = new Date().toISOString()
  const { data: updated, error } = await withDeadlockRetry(() =>
    admin
      .from('rentals')
      .update({
        status: 'confirmed',
        payment_status: 'paid',
        paid_at: nowIso,
        paid_method: 'pix',
        paid_by: g.userId,
        hold_until: null,
      })
      .eq('id', rental.id)
      .eq('organization_id', g.orgId)
      .eq('status', 'holding')
      .eq('payment_method', 'pix_manual')
      .not('receipt_uploaded_at', 'is', null)
      .select('id')
      .maybeSingle(),
  )
  if (error) return { error: 'Não foi possível confirmar. Tente de novo.' }
  if (!updated) return { error: 'Esse aluguel mudou de estado. Recarregue a página.' }

  const { data: paidRows, error: payErr } = await admin
    .from('payments')
    .update({ status: 'paid', paid_at: nowIso, settled_by: g.userId, settled_method: 'pix' })
    .eq('rental_id', rental.id)
    .eq('type', 'court_rental')
    .eq('gateway', 'pix_manual')
    .eq('status', 'pending')
    .select('id')
  // Nenhuma linha atualizada = o estorno não saberia que o PIX entrou: avisa como erro.
  if (payErr || !paidRows || paidRows.length === 0) {
    console.error('[aluguel] pagamento do PIX não foi marcado como pago', { rentalId, error: payErr?.message ?? 'nenhuma linha' })
    refreshRental(rental.id, one(rental.organizations)?.slug ?? null)
    return { error: 'Aluguel confirmado, mas o registro do pagamento falhou. Avise o suporte antes de cancelar.' }
  }

  await tellBooker(admin, rental, {
    type: 'rental_confirmed',
    title: 'Aluguel confirmado',
    body: `Seu aluguel de ${spaceName(rental)} em ${brDate(rental.date)}, das ${hhmm(rental.start_time)} `
      + `às ${hhmm(rental.end_time)}, está confirmado.`,
  })
  refreshRental(rental.id, one(rental.organizations)?.slug ?? null)
  return {}
}

interface CancelResult {
  error?: string
  refund?: { amountCents: number; walletRestoredCents: number }
  offAppCents?: number
}

/**
 * Cancela pela arena e abre o estorno devido. Serve à recusa de comprovante e ao
 * cancelamento da ficha.
 *
 * - O update é condicional no status lido: perde para o vencimento e para outro
 *   cancelamento no mesmo instante, em vez de passar por cima deles.
 * - Cancelado ainda em `holding`: o uso do cupom volta e a carteira volta inteira.
 * - O pagamento pendente vira `failed` (um Mercado Pago que chegue depois cai no `'late'`
 *   do webhook e vira estorno).
 * - `openRefundForRental` LANÇA quando o estorno devido não é gravado: aqui isso vira erro
 *   para a tela, com o aluguel já cancelado. A dona refaz pelo botão da ficha, que chama de
 *   novo (idempotente: um estorno por aluguel).
 */
async function cancelAsArena(
  admin: Admin,
  g: { orgId: string; userId: string },
  rental: LoadedRental,
  reason: string,
  title: string,
): Promise<CancelResult> {
  const wasHolding = rental.status === 'holding'
  const { data: cancelled, error } = await withDeadlockRetry(() =>
    admin
      .from('rentals')
      .update({
        status: 'cancelled',
        cancelled_at: new Date().toISOString(),
        cancelled_by: g.userId,
        cancel_cause: 'arena_cancelou',
        cancel_reason: reason,
      })
      .eq('id', rental.id)
      .eq('organization_id', g.orgId)
      .eq('status', rental.status)
      .select('id')
      .maybeSingle(),
  )
  if (error) return { error: 'Não foi possível cancelar. Tente de novo.' }
  if (!cancelled) return { error: 'Esse aluguel mudou de estado. Recarregue a página.' }

  if (wasHolding && rental.coupon_id) await releaseCouponUse(admin, rental.coupon_id)

  const { error: payErr } = await admin
    .from('payments')
    .update({ status: 'failed' })
    .eq('rental_id', rental.id)
    .eq('type', 'court_rental')
    .eq('status', 'pending')
  if (payErr) console.error('[aluguel] pagamento pendente não foi marcado como falho', { rentalId: rental.id, error: payErr.message })

  const slug = one(rental.organizations)?.slug ?? null
  let refund = { amountCents: 0, walletRestoredCents: 0 }
  let refundError: string | null = null
  try {
    const r = await openRefundForRental(admin, {
      orgId: g.orgId,
      rentalId: rental.id,
      cause: 'arena_cancelou',
      releasedHold: wasHolding,
    })
    refund = {
      amountCents: r.eligibility.due ? r.eligibility.amountCents : 0,
      walletRestoredCents: r.walletRestoredCents,
    }
  } catch (e) {
    refundError = REFUND_NOT_RECORDED
    console.error('[aluguel] estorno do cancelamento pela arena falhou', { rentalId: rental.id, error: String(e) })
  }

  // O que foi acertado NA ARENA (dinheiro, PIX na hora, maquininha) não passa pelo app:
  // quem devolve é a dona, e a tela precisa dizer quanto.
  const offAppCents =
    rental.payment_method === 'on_site' && rental.payment_status === 'paid'
      ? Math.max(0, rental.total_cents - rental.wallet_cents)
      : 0

  await tellBooker(admin, rental, {
    type: 'rental_cancelled_by_arena',
    title,
    body: `A arena cancelou o seu aluguel de ${spaceName(rental)} em ${brDate(rental.date)}, `
      + `das ${hhmm(rental.start_time)} às ${hhmm(rental.end_time)}. Motivo: ${reason}. `
      + (refund.amountCents > 0 || refund.walletRestoredCents > 0 || offAppCents > 0
        ? 'O que você pagou será devolvido. '
        : '')
      + PAYER_PHRASE,
  })
  refreshRental(rental.id, slug)
  return { error: refundError ?? undefined, refund, offAppCents }
}

function cleanReason(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().slice(0, 200) : ''
}

/**
 * Comprovante recusado: cancela o aluguel (`arena_cancelou`), falha o pagamento pendente,
 * devolve a parte da carteira e avisa. Só `holding` + `pix_manual` com comprovante.
 */
export async function rejectRentalReceipt(rentalId: string, reason: string): Promise<{ error?: string }> {
  const g = await ownerGuard()
  if ('error' in g) return { error: g.error }
  const motivo = cleanReason(reason)
  if (!motivo) return { error: 'Informe o motivo da recusa.' }
  const admin = createAdminClient()
  const rental = await loadRental(admin, g.orgId, rentalId)
  if (!rental) return { error: NOT_FOUND }
  if (rental.status !== 'holding' || rental.payment_method !== 'pix_manual' || !rental.receipt_uploaded_at) {
    return { error: 'Esse aluguel não está aguardando comprovante.' }
  }
  const r = await cancelAsArena(admin, g, rental, motivo, 'Comprovante recusado')
  return r.error ? { error: r.error } : {}
}

/**
 * Baixa de aluguel pago NA ARENA (dinheiro, PIX na hora, maquininha).
 *
 * A liquidação fica no aluguel (`payment_status 'paid'` + `paid_method`) e a cobrança
 * `gateway 'on_site'` do aluguel (quando existe) vira `paid` com `settled_by`/`settled_method`,
 * para não sobrar cobrança pendente em /financeiro. `getRentalPayment` ignora
 * `gateway 'on_site'`: dinheiro recebido na mão nunca abre PIX de estorno — quem devolve é a
 * arena (`offAppCents` no cancelamento). Só `payment_status 'pending'` + `payment_method
 * 'on_site'`.
 */
export async function markRentalPaidOnSite(
  rentalId: string,
  method: 'dinheiro' | 'pix' | 'maquininha',
): Promise<{ error?: string }> {
  const g = await ownerGuard()
  if ('error' in g) return { error: g.error }
  if (method !== 'dinheiro' && method !== 'pix' && method !== 'maquininha') return { error: 'Forma de pagamento inválida.' }
  const admin = createAdminClient()
  const rental = await loadRental(admin, g.orgId, rentalId)
  if (!rental) return { error: NOT_FOUND }
  if (rental.status === 'cancelled' || rental.status === 'expired') return { error: 'Esse aluguel foi encerrado.' }
  if (rental.payment_status === 'paid') return { error: 'Esse aluguel já está pago.' }
  if (rental.payment_status !== 'pending' || rental.payment_method !== 'on_site') {
    return { error: 'Esse aluguel não é pago na arena.' }
  }

  const { data: updated, error } = await withDeadlockRetry(() =>
    admin
      .from('rentals')
      .update({ payment_status: 'paid', paid_at: new Date().toISOString(), paid_method: method, paid_by: g.userId })
      .eq('id', rental.id)
      .eq('organization_id', g.orgId)
      .in('status', ['holding', 'confirmed'])
      .eq('payment_status', 'pending')
      .eq('payment_method', 'on_site')
      .select('id')
      .maybeSingle(),
  )
  if (error) return { error: 'Não foi possível dar baixa. Tente de novo.' }
  if (!updated) return { error: 'Esse aluguel mudou de estado. Recarregue a página.' }

  const { error: payErr } = await admin
    .from('payments')
    .update({ status: 'paid', paid_at: new Date().toISOString(), settled_by: g.userId, settled_method: method })
    .eq('rental_id', rental.id)
    .eq('type', 'court_rental')
    .eq('gateway', 'on_site')
    .eq('status', 'pending')
  if (payErr) {
    console.error('[aluguel] cobrança na arena não foi marcada como paga', { rentalId, error: payErr.message })
    refreshRental(rental.id, one(rental.organizations)?.slug ?? null)
    return { error: 'Baixa registrada no aluguel, mas a cobrança na arena não foi atualizada. Avise o suporte.' }
  }

  refreshRental(rental.id, one(rental.organizations)?.slug ?? null)
  return {}
}

/**
 * Cancelamento pela arena, qualquer aluguel `holding`/`confirmed`.
 *
 * Aluguel JÁ cancelado: é o "Refazer estorno" (a primeira tentativa pode ter falhado ao
 * gravar o estorno). Lê a causa gravada (`cancel_cause`) e a hora do cancelamento, e roda
 * `openRefundForRental` de novo com a causa REAL — um aluguel que o jogador cancelou não
 * pode virar `arena_cancelou` só porque a dona clicou, e a janela de cancelamento vale
 * até o instante em que ele cancelou, não até hoje.
 */
export async function cancelRentalAsArena(rentalId: string, reason: string): Promise<CancelResult> {
  const g = await ownerGuard()
  if ('error' in g) return { error: g.error }
  const admin = createAdminClient()
  const rental = await loadRental(admin, g.orgId, rentalId)
  if (!rental) return { error: NOT_FOUND }

  if (rental.status === 'cancelled') {
    try {
      const r = await openRefundForRental(admin, {
        orgId: g.orgId,
        rentalId: rental.id,
        cause: rental.cancel_cause ?? 'arena_cancelou',
        nowIso: rental.cancelled_at ?? undefined,
        // Reserva online que caiu sem pagar era um hold: a carteira volta inteira, como na hora.
        releasedHold: rental.payment_method !== 'on_site' && rental.payment_status === 'pending',
      })
      refreshRental(rental.id, one(rental.organizations)?.slug ?? null)
      return {
        refund: {
          amountCents: r.eligibility.due ? r.eligibility.amountCents : 0,
          walletRestoredCents: r.walletRestoredCents,
        },
      }
    } catch (e) {
      console.error('[aluguel] refazer estorno falhou', { rentalId, error: String(e) })
      return { error: 'Não foi possível registrar o estorno. Tente de novo.' }
    }
  }
  if (rental.status !== 'holding' && rental.status !== 'confirmed') return { error: 'Esse aluguel expirou.' }
  // Comprovante em análise: a tela só oferece confirmar ou recusar, e aqui o servidor faz
  // valer. Cancelar por este caminho pularia a conferência; recusar (rejectRentalReceipt)
  // cancela do mesmo jeito, com o motivo registrado como recusa.
  if (rental.status === 'holding' && rental.payment_method === 'pix_manual' && rental.receipt_uploaded_at) {
    return { error: 'Há um comprovante em análise. Confirme ou recuse o comprovante em vez de cancelar.' }
  }

  const motivo = cleanReason(reason)
  if (!motivo) return { error: 'Informe o motivo do cancelamento.' }
  return cancelAsArena(admin, g, rental, motivo, 'Aluguel cancelado pela arena')
}

// ---------------------------------------------------------------------------
// Aluguel de balcão: a dona toca num horário vazio da agenda
// ---------------------------------------------------------------------------

const TIME_RE = /^([01]\d|2[0-3]):(00|30)$/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** Teto do valor digitado à mão (sem faixa de preço): pega zero a mais digitado sem querer. */
const MAX_MANUAL_BASE_CENTS = 500_000
const COUNTER_METHODS = ['dinheiro', 'pix', 'maquininha'] as const
type CounterMethod = (typeof COUNTER_METHODS)[number]

function realDate(s: unknown): s is string {
  if (typeof s !== 'string' || !DATE_RE.test(s)) return false
  const d = new Date(`${s}T12:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))
const hhmmOf = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`

/**
 * Aluguel criado pela dona no balcão. Mesmo RPC da reserva online (trava o espaço e recusa
 * sobreposição, inclusive com linha forçada), com `origin 'counter'`.
 *
 * - Sem conta: NÃO gera `payments` (`student_id` é obrigatório). A baixa mora em
 *   `rentals.payment_status`/`paid_method`, e o caixa (fase 6) tem de ler as duas fontes.
 * - Preço da tabela não se edita aqui: com faixa cobrindo o horário `manualBaseCents` é
 *   ignorado, e o que muda o total é o desconto avulso com motivo. Sem faixa, vale
 *   `manualBaseCents`.
 * - Ocupação já gravada (inclusive forçada) é recusada pelo RPC e nunca passa por
 *   `allowConflicts`; esse só cobre o molde de aula/day use que ainda vai gerar a data.
 */
export async function createCounterRental(i: {
  spaceId: string
  date: string
  start: string
  durationMin: number
  customerName: string
  customerPhone: string | null
  discount: { kind: 'percent' | 'fixed'; value: number; reason: string } | null
  paid: { method: CounterMethod } | null
  manualBaseCents: number | null
  allowConflicts?: boolean
}): Promise<{ rentalId?: string; error?: string; conflicts?: ConflictLine[] }> {
  const g = await guard()
  if ('error' in g) return { error: g.error }

  const name = typeof i.customerName === 'string' ? i.customerName.trim().slice(0, 80) : ''
  if (!name) return { error: 'Informe o nome do cliente.' }

  let phone: string | null = null
  if (typeof i.customerPhone === 'string' && i.customerPhone.trim()) {
    const parsed = parseWhatsApp(i.customerPhone)
    if (!parsed.ok) return { error: parsed.error }
    phone = parsed.formatted
  }

  if (typeof i.spaceId !== 'string' || !UUID_RE.test(i.spaceId)) return { error: 'Espaço não encontrado.' }
  // Data passada ou horário fora do funcionamento do espaço são aceitos DE PROPÓSITO: o balcão
  // também serve para registrar aluguel que já aconteceu ou fora do horário de abertura.
  if (!realDate(i.date) || typeof i.start !== 'string' || !TIME_RE.test(i.start)) {
    return { error: 'Horário inválido. Escolha outro.' }
  }
  if (!Number.isInteger(i.durationMin) || i.durationMin < 30 || i.durationMin > 480 || i.durationMin % 30 !== 0) {
    return { error: 'Duração inválida.' }
  }
  const endMin = minutesOf(i.start) + i.durationMin
  if (endMin > 1440) return { error: 'O aluguel não pode passar da meia-noite.' }
  const end = hhmmOf(endMin)

  let adminOffer: { kind: 'percent' | 'fixed'; value: number } | null = null
  let discountReason: string | null = null
  if (i.discount) {
    const { kind, value } = i.discount
    discountReason = typeof i.discount.reason === 'string' ? i.discount.reason.trim().slice(0, 200) : ''
    if (kind !== 'percent' && kind !== 'fixed') return { error: 'Tipo de desconto inválido.' }
    if (!Number.isInteger(value) || value < 1) return { error: 'Informe o valor do desconto.' }
    if (kind === 'percent' && value > 100) return { error: 'Desconto em % vai de 1 a 100.' }
    if (!discountReason) return { error: 'Diga o motivo do desconto.' }
    adminOffer = { kind, value }
  }
  if (i.paid && !COUNTER_METHODS.includes(i.paid.method)) return { error: 'Forma de pagamento inválida.' }

  const admin = createAdminClient()
  const { data: spaceRow } = await admin
    .from('spaces')
    .select('id, number, kind, is_active')
    .eq('id', i.spaceId)
    .eq('organization_id', g.orgId)
    .maybeSingle()
  const space = spaceRow as { id: string; number: number; kind: string; is_active: boolean } | null
  if (!space) return { error: 'Espaço não encontrado.' }
  if (space.kind !== 'court' || !space.is_active) return { error: 'Só quadra ativa pode ser alugada.' }

  const bands = await getSpaceBands(admin, g.orgId, space.id)
  let baseCents = rentalBaseCents(bands, i.date, i.start, i.durationMin)
  if (baseCents === null) {
    const manual = i.manualBaseCents
    if (typeof manual !== 'number' || !Number.isInteger(manual) || manual <= 0) {
      return { error: 'Informe o valor do aluguel.' }
    }
    if (manual > MAX_MANUAL_BASE_CENTS) return { error: 'O valor do aluguel passa de R$ 5.000,00. Confira.' }
    baseCents = manual
  }
  const discount = bestDiscount({ baseCents, studentPct: 0, coupon: null, admin: adminOffer })
  const totalCents = baseCents - discount.cents

  // Horário já ocupado de verdade (aula, day use, torneio, outro aluguel, linha forçada):
  // o RPC recusaria de qualquer jeito, e "salvar mesmo assim" não existe para isto.
  const startIso = new Date(`${i.date}T${i.start}:00-03:00`).toISOString()
  const endIso = new Date(new Date(`${i.date}T${i.start}:00-03:00`).getTime() + i.durationMin * 60_000).toISOString()
  const { data: taken } = await admin
    .from('space_occupancies')
    .select('id, expires_at')
    .eq('organization_id', g.orgId)
    .eq('space_id', space.id)
    .overlaps('period', `[${startIso},${endIso})`)
  const live = ((taken ?? []) as Array<{ expires_at: string | null }>)
    .some((o) => !o.expires_at || new Date(o.expires_at).getTime() > Date.now())
  if (live) return { error: RENTAL_SLOT_TAKEN_MESSAGE }

  // Molde (turma, recorrência de day use) que ainda vai gerar a data: o aluguel entra, e a
  // aula gerada depois vira encaixe. A dona confirma antes.
  const gate = conflictOutcome(
    i.allowConflicts ? [] : await findDateConflicts(admin, g.orgId, {
      spaceNumber: space.number, date: i.date, start: i.start, end,
      source: 'rental', sourceId: NEW_SOURCE_ID, label: 'Aluguel',
    }),
    i.allowConflicts,
    true,
  )
  if (gate) return 'error' in gate ? { error: gate.error } : { conflicts: gate.conflicts }

  const paid = totalCents > 0 && i.paid ? i.paid.method : null
  const free = totalCents === 0
  const args = {
    p_org: g.orgId,
    p_space: space.id,
    p_date: i.date,
    p_start: i.start,
    p_end: end,
    p_origin: 'counter',
    p_status: 'confirmed',
    p_booker: null,
    p_customer_name: name,
    p_customer_phone: phone,
    p_base_cents: baseCents,
    p_discount_cents: discount.cents,
    p_discount_source: discount.cents > 0 ? 'admin' : null,
    p_discount_reason: discount.cents > 0 ? discountReason : null,
    p_coupon: null,
    p_wallet_cents: 0,
    p_payment_method: free ? 'free' : 'on_site',
    p_payment_status: free ? 'not_required' : paid ? 'paid' : 'pending',
    p_paid_method: paid,
    p_hold_until: null,
    p_created_by: g.userId,
  }
  const res = await withDeadlockRetry(() => admin.rpc('book_rental_atomic', args))
  if (res.error || !res.data) return { error: rentalErrorMessage(res.error?.message ?? '') }

  revalidatePath('/admin/aluguel')
  revalidatePath('/admin/agenda')
  return { rentalId: res.data as string }
}
